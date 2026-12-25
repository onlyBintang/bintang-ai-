"""
Gemini API Integration Service for Bintang AI.
Uses the modern Gemini Interactions API (`gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`,
`gemini-3.5-flash-lite`, and `gemini-3.8-flash-lite-tts`).

Automatically uses the official `google-genai` SDK (>= 3.8.0) when installed, with a seamless
zero-dependency Interactions API v1beta SSE/REST client fallback using Python's standard library.
"""

from __future__ import annotations

import base64
import json
import re
import ssl
import urllib.error
import urllib.request
from typing import Any, Dict, Generator, List, Optional

from .config import (
    IMAGE_MODELS,
    TTS_MODEL,
    build_system_instruction,
    get_api_key,
    normalize_model,
)

try:
    from google import genai as google_genai_sdk  # type: ignore

    HAS_GENAI_SDK = True
except ImportError:
    google_genai_sdk = None
    HAS_GENAI_SDK = False

INTERACTIONS_REST_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
API_REVISION_HEADER = "2026-05-20"

IMAGE_MIME_TYPES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
    "image/heic",
    "image/heif",
}

TEXT_EXTENSIONS = {
    ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".jsonl",
    ".py", ".js", ".jsx", ".ts", ".tsx", ".html", ".htm", ".css", ".scss",
    ".cpp", ".c", ".h", ".hpp", ".java", ".kt", ".swift", ".go", ".rs",
    ".php", ".rb", ".lua", ".sql", ".xml", ".yaml", ".yml", ".toml", ".ini",
    ".env.example", ".sh", ".bat", ".ps1", ".log",
}


def get_engine_name() -> str:
    return "google-genai-sdk" if HAS_GENAI_SDK else "gemini-interactions-rest"


def _scrub_secret(text: str, secret: str) -> str:
    """Ensure the server-side API key never leaks into any error message or log."""
    if not text:
        return ""
    if secret and len(secret) >= 8 and secret in text:
        text = text.replace(secret, "[REDACTED_SERVER_SECRET]")
    return text


def _friendly_api_error(raw_msg: str, status_code: Optional[int] = None) -> str:
    lowered = raw_msg.lower()
    if status_code in (401, 403) or "api_key_invalid" in lowered or "api key not valid" in lowered:
        return (
            "API Key Gemini tidak valid atau akses ditolak. "
            "Silakan periksa kembali `GEMINI_API_KEY` di pengaturan server (`.env`)."
        )
    if status_code == 429 or "quota" in lowered or "resource_exhausted" in lowered or "rate limit" in lowered:
        return (
            "Batas kuota atau rate-limit Gemini API tercapai sementara. "
            "Tunggu beberapa detik lalu coba lagi, atau ganti ke model `gemini-3.5-flash-lite`."
        )
    if "urlopen error" in lowered or "timed out" in lowered or "getaddrinfo failed" in lowered:
        return (
            "Tidak dapat terhubung ke server Google Gemini API. "
            "Pastikan koneksi internet Anda aktif lalu coba kembali."
        )
    return f"Terjadi kendala saat menghubungi Gemini API: {raw_msg}"


def _is_text_attachment(name: str, mime_type: str) -> bool:
    mime = (mime_type or "").lower()
    if mime.startswith("text/") or mime in {
        "application/json",
        "application/javascript",
        "application/typescript",
        "application/xml",
        "application/x-yaml",
        "application/sql",
    }:
        return True
    lower_name = (name or "").lower()
    return any(lower_name.endswith(ext) for ext in TEXT_EXTENSIONS)


def build_multimodal_input(
    user_text: str,
    attachments: Optional[List[Dict[str, Any]]] = None,
    prior_messages_fallback: Optional[List[Dict[str, Any]]] = None,
    user_name: str = "Alif",
) -> Any:
    """
    Build the `input` payload for `interactions.create`.
    Supports text, inline images (`type: image`), inline PDFs (`type: document`),
    audio/video blocks, and extracted text/source-code documents.
    """
    content_blocks: List[Dict[str, Any]] = []
    extracted_text_docs: List[str] = []

    for att in attachments or []:
        name = att.get("name", "dokumen")
        mime = (att.get("mime_type") or "application/octet-stream").lower().strip()
        if mime == "image/jpg":
            mime = "image/jpeg"
        raw_b64 = (att.get("data") or "").strip()
        # Strip data URL prefix if present
        if "," in raw_b64 and raw_b64.startswith("data:"):
            raw_b64 = raw_b64.split(",", 1)[1]

        if not raw_b64:
            continue

        if mime in IMAGE_MIME_TYPES or mime.startswith("image/"):
            content_blocks.append(
                {
                    "type": "image",
                    "data": raw_b64,
                    "mime_type": mime,
                }
            )
        elif mime == "application/pdf" or name.lower().endswith(".pdf"):
            content_blocks.append(
                {
                    "type": "document",
                    "data": raw_b64,
                    "mime_type": "application/pdf",
                }
            )
        elif mime.startswith("audio/"):
            content_blocks.append(
                {
                    "type": "audio",
                    "data": raw_b64,
                    "mime_type": mime,
                }
            )
        elif mime.startswith("video/"):
            content_blocks.append(
                {
                    "type": "video",
                    "data": raw_b64,
                    "mime_type": mime,
                }
            )
        elif _is_text_attachment(name, mime):
            try:
                raw_bytes = base64.b64decode(raw_b64)
                try:
                    decoded_text = raw_bytes.decode("utf-8")
                except UnicodeDecodeError:
                    decoded_text = raw_bytes.decode("latin-1", errors="replace")
                # Cap extremely large text files gracefully at 120,000 chars
                if len(decoded_text) > 120_000:
                    decoded_text = decoded_text[:120_000] + "\n\n... [Dokumen dipotong karena sangat panjang]"
                extracted_text_docs.append(
                    f"--- Lampiran Dokumen: `{name}` ({mime}) ---\n```\n{decoded_text}\n```"
                )
            except Exception:
                extracted_text_docs.append(f"[Gagal membaca lampiran teks `{name}`]")
        else:
            # Generic document attempt for Office/other document formats supported by Gemini document block
            content_blocks.append(
                {
                    "type": "document",
                    "data": raw_b64,
                    "mime_type": mime,
                }
            )

    # Assemble final prompt text
    clean_speaker_name = (user_name or "Pengguna").strip()[:40] or "Pengguna"
    prompt_parts: List[str] = []
    if prior_messages_fallback:
        # Used only if server-side `previous_interaction_id` is unavailable or expired
        history_lines = ["[Konteks Riwayat Percakapan Sebelumnya:]"]
        for pm in prior_messages_fallback[-16:]:
            speaker = f"{clean_speaker_name} (User)" if pm.get("role") == "user" else "Bintang AI"
            msg_txt = (pm.get("content") or "").strip()
            if msg_txt:
                history_lines.append(f"{speaker}: {msg_txt}")
        history_lines.append(f"[Pertanyaan Terbaru dari {clean_speaker_name}:]")
        prompt_parts.append("\n\n".join(history_lines))

    if extracted_text_docs:
        prompt_parts.append("\n\n".join(extracted_text_docs))

    clean_user_text = (user_text or "").strip()
    if clean_user_text:
        prompt_parts.append(clean_user_text)
    elif content_blocks:
        prompt_parts.append("Tolong analisis dan jelaskan lampiran ini secara detail.")

    combined_text = "\n\n".join(prompt_parts).strip()

    if not content_blocks:
        return combined_text

    content_blocks.append({"type": "text", "text": combined_text})
    return content_blocks


URL_REGEX = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)

MAPS_KEYWORDS_RE = re.compile(
    r"\b(google\s*maps|maps|lokasi|tempat\s+makan|restoran|kuliner|kafe|cafe|warkop|"
    r"hotel\s+dekat|penginapan|wisata|terdekat|dekat\s+sini|alamat|rute|arah\s+jalan|"
    r"navigasi|spbu|apotek|rumah\s+sakit|klinik|minimarket|bengkel|stasiun|bandara)\b",
    re.IGNORECASE,
)

CODE_EXEC_KEYWORDS_RE = re.compile(
    r"\b(hitung|kalkulasi|hitunglah|jalankan\s+python|eksekusi\s+kode|jalankan\s+skrip|"
    r"statistik|standar\s+deviasi|regresi|matriks|faktorial|bilangan\s+prima|grafik\s+plot|"
    r"olah\s+data|analisis\s+angka)\b",
    re.IGNORECASE,
)

IMAGE_CREATE_RE = re.compile(
    r"\b(buat(?:kan)?|bikin(?:in)?|lukis(?:kan)?|gambar(?:in|kan)|desain(?:kan)?|"
    r"generate|create|draw|design|render)\b[\s\S]{0,45}\b(gambar|foto|ilustrasi|lukisan|"
    r"logo|poster|kartu\s+ucapan|banner|flyer|stiker|wallpaper|ikon|icon|avatar|"
    r"image|picture|photo|artwork)\b",
    re.IGNORECASE,
)

IMAGE_EDIT_RE = re.compile(
    r"\b(edit(?:kan)?|ubah|ganti|hapus\s+background|tambahkan|modifikasi|percantik|warnai)\b"
    r"[\s\S]{0,40}\b(gambar|foto|latar|background|warna|objek|image|photo)\b",
    re.IGNORECASE,
)

IMAGE_ANALYZE_EXCLUDE_RE = re.compile(
    r"^\s*(jelaskan|analisis|analisa|baca(?:kan)?|apa\s+isi|terjemahkan|ringkas|rangkum|kerjakan|selesaikan)\b",
    re.IGNORECASE,
)

NON_IMAGE_MEDIA_RE = re.compile(
    r"\b(musik|lagu|lirik|melodi|instrumen|beat|chord|animasi|video|klip)\b",
    re.IGNORECASE,
)


def is_image_generation_request(
    user_text: str,
    mode: str = "general",
    attachments: Optional[List[Dict[str, Any]]] = None,
) -> bool:
    """Detect whether the user is asking Bintang AI to generate or edit a visual image."""
    txt = (user_text or "").strip()
    if not txt:
        return False
    if IMAGE_ANALYZE_EXCLUDE_RE.search(txt):
        return False
    if NON_IMAGE_MEDIA_RE.search(txt) and not IMAGE_CREATE_RE.search(txt):
        return False
    if IMAGE_CREATE_RE.search(txt):
        return True
    has_image_att = any(
        (a.get("kind") == "image" or str(a.get("mime_type") or "").startswith("image/"))
        for a in (attachments or [])
    )
    if has_image_att and IMAGE_EDIT_RE.search(txt):
        return True
    if mode == "image" and not NON_IMAGE_MEDIA_RE.search(txt):
        return True
    return False


def select_builtin_tools(
    user_text: str,
    mode: str = "general",
    web_search: bool = True,
    user_location: Optional[Dict[str, float]] = None,
    has_binary_attachments: bool = False,
) -> List[Dict[str, Any]]:
    """
    Build the interaction-scoped `tools` list for Gemini Interactions API.
    Combines `google_search`, `url_context`, `google_maps`, and `code_execution` safely.
    """
    txt = (user_text or "").strip()
    tools: List[Dict[str, Any]] = []

    has_url = bool(URL_REGEX.search(txt))
    wants_maps = bool(MAPS_KEYWORDS_RE.search(txt)) or (mode == "search" and bool(user_location))
    wants_code_exec = bool(CODE_EXEC_KEYWORDS_RE.search(txt))

    if web_search or mode == "search" or has_url or wants_maps:
        tools.append({"type": "google_search"})

    if has_url:
        tools.append({"type": "url_context"})

    if wants_maps and not has_binary_attachments:
        maps_tool: Dict[str, Any] = {"type": "google_maps"}
        if isinstance(user_location, dict):
            lat = user_location.get("latitude")
            lng = user_location.get("longitude")
            if isinstance(lat, (int, float)) and isinstance(lng, (int, float)):
                maps_tool["latitude"] = float(lat)
                maps_tool["longitude"] = float(lng)
        tools.append(maps_tool)
    elif wants_code_exec:
        tools.append({"type": "code_execution"})

    return tools


def _tool_status_label(step_type: str) -> Optional[str]:
    mapping = {
        "google_search_call": "🌐 Mencari informasi real-time di Google…",
        "url_context_call": "🔗 Membaca & merangkum isi tautan web…",
        "google_maps_call": "🗺️ Mencari lokasi & ulasan di Google Maps…",
        "code_execution_call": "🐍 Menjalankan kode Python untuk kalkulasi…",
    }
    return mapping.get(step_type)


def _extract_citations_from_annotations(
    annotations: Any,
    seen_urls: set[str],
    out_list: List[Dict[str, str]],
) -> None:
    if not isinstance(annotations, list):
        return
    for ann in annotations:
        if isinstance(ann, dict):
            url = str(ann.get("url") or "").strip()
            title = str(ann.get("title") or "").strip()
        else:
            url = str(getattr(ann, "url", "") or "").strip()
            title = str(getattr(ann, "title", "") or "").strip()
        if not url or not url.startswith(("http://", "https://")) or url in seen_urls:
            continue
        seen_urls.add(url)
        if not title:
            try:
                title = url.split("//", 1)[1].split("/", 1)[0].replace("www.", "")
            except Exception:
                title = "Sumber Web"
        out_list.append({"title": title[:120], "url": url[:1000]})


def _stream_via_sdk(
    api_key: str,
    model: str,
    system_instruction: str,
    input_payload: Any,
    previous_interaction_id: Optional[str] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
) -> Generator[Dict[str, Any], None, None]:
    """Stream interaction using official `google-genai` SDK (>= 3.8.0)."""
    client = google_genai_sdk.Client(
        api_key=api_key,
        http_options={"api_version": "v1beta"},
    )
    kwargs: Dict[str, Any] = {
        "model": model,
        "system_instruction": system_instruction,
        "input": input_payload,
        "stream": True,
    }
    if previous_interaction_id:
        kwargs["previous_interaction_id"] = previous_interaction_id
    if tools:
        kwargs["tools"] = tools

    stream = client.interactions.create(**kwargs)
    interaction_id: Optional[str] = None
    total_tokens: Optional[int] = None
    seen_urls: set[str] = set()
    citations: List[Dict[str, str]] = []

    for event in stream:
        ev_type = getattr(event, "event_type", None)
        if ev_type == "interaction.created":
            inter = getattr(event, "interaction", None)
            if inter and getattr(inter, "id", None):
                interaction_id = inter.id
        elif ev_type == "step.start":
            step = getattr(event, "step", None)
            st_type = getattr(step, "type", "") if step else ""
            lbl = _tool_status_label(st_type)
            if lbl:
                yield {"type": "tool_status", "label": lbl}
        elif ev_type == "step.delta":
            delta = getattr(event, "delta", None)
            d_type = getattr(delta, "type", None) if delta else None
            if d_type == "text":
                chunk_text = getattr(delta, "text", "") or ""
                _extract_citations_from_annotations(
                    getattr(delta, "annotations", None), seen_urls, citations
                )
                if chunk_text:
                    yield {"type": "delta", "text": chunk_text}
            elif d_type == "image":
                img_data = getattr(delta, "data", "") or ""
                img_mime = getattr(delta, "mime_type", "image/png") or "image/png"
                if img_data:
                    yield {
                        "type": "image",
                        "mime_type": img_mime,
                        "data": img_data,
                        "name": "bintang_plot.png",
                    }
        elif ev_type == "interaction.completed":
            inter = getattr(event, "interaction", None)
            if inter:
                if getattr(inter, "id", None):
                    interaction_id = inter.id
                usage = getattr(inter, "usage", None)
                if usage and getattr(usage, "total_tokens", None) is not None:
                    total_tokens = usage.total_tokens
                for step in getattr(inter, "steps", None) or []:
                    if getattr(step, "type", None) == "model_output":
                        for cb in getattr(step, "content", None) or []:
                            _extract_citations_from_annotations(
                                getattr(cb, "annotations", None), seen_urls, citations
                            )

    if citations:
        yield {"type": "citations", "citations": citations[:10]}

    yield {
        "type": "completed",
        "interaction_id": interaction_id,
        "total_tokens": total_tokens,
    }


def _stream_via_rest(
    api_key: str,
    model: str,
    system_instruction: str,
    input_payload: Any,
    previous_interaction_id: Optional[str] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
) -> Generator[Dict[str, Any], None, None]:
    """Stream interaction directly from Gemini Interactions API v1beta SSE endpoint."""
    body: Dict[str, Any] = {
        "model": model,
        "system_instruction": system_instruction,
        "input": input_payload,
        "stream": True,
    }
    if previous_interaction_id:
        body["previous_interaction_id"] = previous_interaction_id
    if tools:
        body["tools"] = tools

    data_bytes = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url=f"{INTERACTIONS_REST_URL}?alt=sse",
        data=data_bytes,
        method="POST",
        headers={
            "x-goog-api-key": api_key,
            "Content-Type": "application/json; charset=utf-8",
            "Accept": "text/event-stream",
            "Api-Revision": API_REVISION_HEADER,
        },
    )

    ctx = ssl.create_default_context()
    interaction_id: Optional[str] = None
    total_tokens: Optional[int] = None
    seen_urls: set[str] = set()
    citations: List[Dict[str, str]] = []

    with urllib.request.urlopen(req, timeout=180, context=ctx) as resp:
        current_data_lines: List[str] = []

        def process_sse_payload(raw_json_str: str) -> Optional[Dict[str, Any]]:
            nonlocal interaction_id, total_tokens
            if not raw_json_str or raw_json_str == "[DONE]":
                return None
            try:
                payload = json.loads(raw_json_str)
            except json.JSONDecodeError:
                return None

            ev_type = payload.get("event_type")
            if ev_type == "interaction.created":
                inter = payload.get("interaction") or {}
                if inter.get("id"):
                    interaction_id = inter["id"]
            elif ev_type == "step.start":
                step = payload.get("step") or {}
                lbl = _tool_status_label(str(step.get("type") or ""))
                if lbl:
                    return {"type": "tool_status", "label": lbl}
            elif ev_type == "step.delta":
                delta = payload.get("delta") or {}
                d_type = delta.get("type")
                if d_type == "text":
                    _extract_citations_from_annotations(
                        delta.get("annotations"), seen_urls, citations
                    )
                    txt = delta.get("text") or ""
                    if txt:
                        return {"type": "delta", "text": txt}
                elif d_type == "image":
                    img_data = delta.get("data") or ""
                    img_mime = delta.get("mime_type") or "image/png"
                    if img_data:
                        return {
                            "type": "image",
                            "mime_type": img_mime,
                            "data": img_data,
                            "name": "bintang_plot.png",
                        }
            elif ev_type == "interaction.completed":
                inter = payload.get("interaction") or {}
                if inter.get("id"):
                    interaction_id = inter["id"]
                usage = inter.get("usage") or {}
                if usage.get("total_tokens") is not None:
                    total_tokens = usage.get("total_tokens")
                for st in inter.get("steps") or []:
                    if st.get("type") == "model_output":
                        for cb in st.get("content") or []:
                            if isinstance(cb, dict):
                                _extract_citations_from_annotations(
                                    cb.get("annotations"), seen_urls, citations
                                )
            elif payload.get("error"):
                err_obj = payload["error"]
                err_msg = err_obj.get("message") if isinstance(err_obj, dict) else str(err_obj)
                raise RuntimeError(err_msg or "Unknown SSE stream error")
            return None

        for raw_line in resp:
            line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
            if not line:
                if current_data_lines:
                    joined = "\n".join(current_data_lines).strip()
                    current_data_lines.clear()
                    out = process_sse_payload(joined)
                    if out:
                        yield out
                continue
            if line.startswith("data:"):
                current_data_lines.append(line[5:].lstrip())

        if current_data_lines:
            joined = "\n".join(current_data_lines).strip()
            current_data_lines.clear()
            out = process_sse_payload(joined)
            if out:
                yield out

    if citations:
        yield {"type": "citations", "citations": citations[:10]}

    yield {
        "type": "completed",
        "interaction_id": interaction_id,
        "total_tokens": total_tokens,
    }


def _generate_image_turn(
    api_key: str,
    user_text: str,
    attachments: Optional[List[Dict[str, Any]]],
    user_name: str,
    language_pref: str,
) -> Generator[Dict[str, Any], None, None]:
    """
    Generate or edit images using Gemini Nano Banana models (`gemini-3.1-flash-lite-image`,
    `gemini-nano-banana-2.1`), with automatic high-detail SVG Vector Artwork fallback
    so Free-Tier Google AI Studio keys ALWAYS receive a downloadable visual artwork!
    """
    yield {"type": "tool_status", "label": "🎨 Sedang membuat gambar dengan Gemini Nano Banana…"}

    img_input_blocks: List[Dict[str, Any]] = []
    for att in attachments or []:
        mime = (att.get("mime_type") or "").lower().strip()
        if mime == "image/jpg":
            mime = "image/jpeg"
        raw_b64 = (att.get("data") or "").strip()
        if "," in raw_b64 and raw_b64.startswith("data:"):
            raw_b64 = raw_b64.split(",", 1)[1]
        if raw_b64 and (mime in IMAGE_MIME_TYPES or mime.startswith("image/")):
            img_input_blocks.append({"type": "image", "mime_type": mime, "data": raw_b64})

    prompt_clean = (user_text or "Buatkan ilustrasi kreatif").strip()
    if img_input_blocks:
        nano_input: Any = img_input_blocks + [{"type": "text", "text": prompt_clean}]
    else:
        nano_input = prompt_clean

    # 1. Attempt native Gemini Nano Banana image models via v1beta Interactions REST
    ctx = ssl.create_default_context()
    for img_model in IMAGE_MODELS:
        try:
            body: Dict[str, Any] = {
                "model": img_model,
                "input": nano_input,
                "response_modalities": ["text", "image"],
            }
            req = urllib.request.Request(
                url=INTERACTIONS_REST_URL,
                data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                method="POST",
                headers={
                    "x-goog-api-key": api_key,
                    "Content-Type": "application/json; charset=utf-8",
                    "Api-Revision": API_REVISION_HEADER,
                },
            )
            with urllib.request.urlopen(req, timeout=75, context=ctx) as resp:
                payload = json.loads(resp.read().decode("utf-8"))

            found_images: List[Dict[str, str]] = []
            found_texts: List[str] = []
            for st in payload.get("steps") or []:
                if st.get("type") == "model_output":
                    for cb in st.get("content") or []:
                        if cb.get("type") == "image" and cb.get("data"):
                            found_images.append(
                                {
                                    "mime_type": cb.get("mime_type") or "image/png",
                                    "data": cb["data"],
                                }
                            )
                        elif cb.get("type") == "text" and cb.get("text"):
                            found_texts.append(cb["text"])

            if found_images:
                yield {"type": "model_switched", "model": img_model}
                for idx, im in enumerate(found_images):
                    ext = "jpg" if "jpeg" in im["mime_type"] else "png"
                    yield {
                        "type": "image",
                        "mime_type": im["mime_type"],
                        "data": im["data"],
                        "name": f"bintang_image_{idx + 1}.{ext}",
                    }
                caption = "\n\n".join(found_texts).strip()
                if not caption:
                    caption = (
                        f"✨ Berikut hasil gambar untuk **\"{prompt_clean}\"**! "
                        "Kamu bisa mengunduhnya langsung lewat tombol **Unduh PNG** di bawah gambar."
                    )
                yield {"type": "delta", "text": caption}
                yield {
                    "type": "completed",
                    "interaction_id": payload.get("id"),
                    "total_tokens": (payload.get("usage") or {}).get("total_tokens"),
                }
                return
        except Exception:
            continue

    # 2. Bulletproof Free-Tier Fallback: High-Craft SVG Vector Artwork rendered as visual image
    yield {
        "type": "tool_status",
        "label": "🎨 Merancang ilustrasi visual resolusi tinggi (Mode Free-Tier)…",
    }
    svg_sys = (
        "Kamu adalah desainer grafis & ilustrator vektor kelas dunia di Bintang AI. "
        "Tugasmu membuat ilustrasi/logo/poster/kartu ucapan SVG yang SANGAT INDAH, detail, modern, "
        "kaya gradasi warna (`linearGradient`, `radialGradient`, efek glow, bayangan halus, komposisi artistik, "
        "dan tipografi rapi jika diminta poster/logo/kartu ucapan). "
        "WAJIB keluarkan tepat SATU tag `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1024 1024\" width=\"1024\" height=\"1024\">...</svg>` "
        "yang utuh dan valid (tanpa gambar eksternal), lalu setelah `</svg>` tuliskan 2 kalimat ramah menjelaskan desainnya."
    )
    svg_prompt = f"Buatkan karya visual SVG berkualitas tinggi sesuai permintaan {user_name}: {prompt_clean}"
    fallback_runner = _stream_via_sdk if HAS_GENAI_SDK else _stream_via_rest

    raw_chunks: List[str] = []
    final_id: Optional[str] = None
    final_tokens: Optional[int] = None
    for fallback_m in ("gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"):
        try:
            for ev in fallback_runner(
                api_key=api_key,
                model=fallback_m,
                system_instruction=svg_sys,
                input_payload=build_multimodal_input(svg_prompt, attachments=attachments, user_name=user_name),
            ):
                if ev.get("type") == "delta":
                    raw_chunks.append(ev.get("text", ""))
                elif ev.get("type") == "completed":
                    final_id = ev.get("interaction_id")
                    final_tokens = ev.get("total_tokens")
            if raw_chunks:
                break
        except Exception:
            raw_chunks.clear()
            continue

    combined_svg_resp = "".join(raw_chunks)
    svg_match = re.search(r"(<svg\b[\s\S]*?</svg>)", combined_svg_resp, re.IGNORECASE)
    if svg_match:
        svg_xml = svg_match.group(1).strip()
        if "xmlns=" not in svg_xml[:200]:
            svg_xml = svg_xml.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"', 1)
        svg_b64 = base64.b64encode(svg_xml.encode("utf-8")).decode("ascii")
        yield {
            "type": "image",
            "mime_type": "image/svg+xml",
            "data": svg_b64,
            "name": "bintang_desain.svg",
        }
        # Strip raw SVG / code fences so user gets a clean caption below their rendered image
        clean_caption = combined_svg_resp.replace(svg_match.group(0), "")
        clean_caption = re.sub(r"```(?:svg|xml|html)?\s*```", "", clean_caption, flags=re.IGNORECASE).strip()
        if not clean_caption:
            clean_caption = (
                f"✨ Berikut desain visual untuk **\"{prompt_clean}\"**! "
                "Kamu bisa langsung menyimpannya sebagai **PNG** resolusi tinggi atau **SVG** menggunakan tombol di atas."
            )
        yield {"type": "delta", "text": clean_caption}
        yield {"type": "completed", "interaction_id": final_id, "total_tokens": final_tokens}
        return

    # Ultimate text fallback if no SVG matched
    if combined_svg_resp.strip():
        yield {"type": "delta", "text": combined_svg_resp.strip()}
        yield {"type": "completed", "interaction_id": final_id, "total_tokens": final_tokens}
    else:
        yield {
            "type": "error",
            "message": "Maaf, kuota pembuatan gambar sedang penuh. Silakan coba beberapa saat lagi.",
        }


FALLBACK_MODEL_ORDER = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-4-neon",
    "gemini-4-hydrogen",
    "gemini-4-carbon",
]


def _is_transient_capacity_error(raw_msg: str, status_code: Optional[int] = None) -> bool:
    if status_code in (429, 500, 502, 503, 504):
        return True
    lowered = (raw_msg or "").lower()
    keywords = (
        "high demand",
        "overloaded",
        "unavailable",
        "resource_exhausted",
        "rate limit",
        "quota",
        "try again later",
        "503",
        "429",
    )
    return any(k in lowered for k in keywords)


def stream_bintang_response(
    user_text: str,
    attachments: Optional[List[Dict[str, Any]]] = None,
    model_name: Optional[str] = None,
    mode: str = "general",
    language_pref: str = "id",
    user_name: str = "Alif",
    previous_interaction_id: Optional[str] = None,
    prior_messages: Optional[List[Dict[str, Any]]] = None,
    web_search: bool = True,
    user_location: Optional[Dict[str, float]] = None,
) -> Generator[Dict[str, Any], None, None]:
    """
    High-level streaming generator for Bintang AI chat turns.
    1. Routes visual image creation & editing requests to Nano Banana (+ Free-Tier SVG fallback).
    2. Enables live Google Search, URL Context, Google Maps, and Python Code Execution tools.
    3. Automatically retries statelessly or without conflicting tools if needed, and fails over
       across Gemini models during temporary HTTP 503/429 demand spikes.
    """
    api_key = get_api_key()
    if not api_key:
        yield {
            "type": "error",
            "code": "MISSING_API_KEY",
            "message": (
                "GEMINI_API_KEY belum dikonfigurasi di server. "
                "Buka menu Pengaturan (⚙️) untuk menyimpan API Key ke server `.env`, "
                "atau isi `GEMINI_API_KEY` pada file `.env` di folder proyek."
            ),
        }
        return

    # Route dedicated Image Generation & Image Editing requests
    if is_image_generation_request(user_text=user_text, mode=mode, attachments=attachments):
        yield {"type": "start", "model": IMAGE_MODELS[0], "engine": get_engine_name()}
        yield from _generate_image_turn(
            api_key=api_key,
            user_text=user_text,
            attachments=attachments,
            user_name=user_name,
            language_pref=language_pref,
        )
        return

    primary_model = normalize_model(model_name)
    candidate_models = [primary_model] + [m for m in FALLBACK_MODEL_ORDER if m != primary_model]
    system_instruction = build_system_instruction(
        mode=mode,
        language_pref=language_pref,
        user_name=user_name,
    )
    has_binary_att = any(
        not _is_text_attachment(a.get("name", ""), a.get("mime_type", ""))
        for a in (attachments or [])
    )
    active_tools = select_builtin_tools(
        user_text=user_text,
        mode=mode,
        web_search=web_search,
        user_location=user_location,
        has_binary_attachments=has_binary_att,
    )
    runner = _stream_via_sdk if HAS_GENAI_SDK else _stream_via_rest

    yield {"type": "start", "model": primary_model, "engine": get_engine_name()}

    last_error_message = "Server Gemini sedang sibuk. Silakan coba beberapa saat lagi."

    for idx, active_model in enumerate(candidate_models):
        use_prev_id = previous_interaction_id if idx == 0 else None
        fallback_history = prior_messages if (not use_prev_id and prior_messages) else None
        input_payload = build_multimodal_input(
            user_text=user_text,
            attachments=attachments,
            prior_messages_fallback=fallback_history,
            user_name=user_name,
        )

        emitted_any_delta = False
        try:
            if idx > 0:
                yield {"type": "model_switched", "model": active_model}

            for ev in runner(
                api_key=api_key,
                model=active_model,
                system_instruction=system_instruction,
                input_payload=input_payload,
                previous_interaction_id=use_prev_id,
                tools=active_tools or None,
            ):
                if ev.get("type") in ("delta", "image"):
                    emitted_any_delta = True
                yield ev
            return

        except urllib.error.HTTPError as http_err:
            err_body = ""
            try:
                err_body = http_err.read().decode("utf-8", errors="replace")
            except Exception:
                pass

            parsed_msg = err_body
            try:
                err_json = json.loads(err_body)
                if isinstance(err_json, dict) and "error" in err_json:
                    parsed_msg = err_json["error"].get("message") or err_body
            except Exception:
                pass
            clean_msg = _scrub_secret(parsed_msg or str(http_err), api_key)

            # Case A: Expired previous_interaction_id OR unsupported tool combo (400/404) -> retry statelessly & safely
            if (use_prev_id or active_tools) and not emitted_any_delta and http_err.code in (400, 404):
                try:
                    retry_input = build_multimodal_input(
                        user_text=user_text,
                        attachments=attachments,
                        prior_messages_fallback=prior_messages,
                        user_name=user_name,
                    )
                    retry_tools = (
                        [{"type": "google_search"}]
                        if (active_tools and web_search and "tool" not in clean_msg.lower())
                        else None
                    )
                    for ev in runner(
                        api_key=api_key,
                        model=active_model,
                        system_instruction=system_instruction,
                        input_payload=retry_input,
                        previous_interaction_id=None,
                        tools=retry_tools,
                    ):
                        if ev.get("type") in ("delta", "image"):
                            emitted_any_delta = True
                        yield ev
                    return
                except urllib.error.HTTPError as retry_http_err:
                    retry_body = ""
                    try:
                        retry_body = retry_http_err.read().decode("utf-8", errors="replace")
                    except Exception:
                        pass
                    clean_retry = _scrub_secret(retry_body or str(retry_http_err), api_key)
                    if not emitted_any_delta and _is_transient_capacity_error(clean_retry, retry_http_err.code):
                        last_error_message = _friendly_api_error(clean_retry, status_code=retry_http_err.code)
                        continue
                    yield {"type": "error", "message": _friendly_api_error(clean_retry, status_code=retry_http_err.code)}
                    return
                except Exception as retry_exc:
                    clean_retry = _scrub_secret(str(retry_exc), api_key)
                    if not emitted_any_delta and _is_transient_capacity_error(clean_retry):
                        last_error_message = _friendly_api_error(clean_retry)
                        continue
                    yield {"type": "error", "message": _friendly_api_error(clean_retry)}
                    return

            # Case B: High demand / 503 / 429 overload -> seamlessly try next Gemini model!
            if not emitted_any_delta and _is_transient_capacity_error(clean_msg, http_err.code):
                last_error_message = _friendly_api_error(clean_msg, status_code=http_err.code)
                continue

            yield {
                "type": "error",
                "message": _friendly_api_error(clean_msg, status_code=http_err.code),
            }
            return

        except Exception as exc:
            err_str = str(exc)
            clean_msg = _scrub_secret(err_str, api_key)

            if (
                (use_prev_id or active_tools)
                and not emitted_any_delta
                and (
                    "not found" in err_str.lower()
                    or "previous_interaction_id" in err_str.lower()
                    or "404" in err_str
                    or "400" in err_str
                    or "tool" in err_str.lower()
                )
            ):
                try:
                    retry_input = build_multimodal_input(
                        user_text=user_text,
                        attachments=attachments,
                        prior_messages_fallback=prior_messages,
                        user_name=user_name,
                    )
                    for ev in runner(
                        api_key=api_key,
                        model=active_model,
                        system_instruction=system_instruction,
                        input_payload=retry_input,
                        previous_interaction_id=None,
                        tools=None,
                    ):
                        if ev.get("type") in ("delta", "image"):
                            emitted_any_delta = True
                        yield ev
                    return
                except Exception as retry_exc:
                    clean_retry = _scrub_secret(str(retry_exc), api_key)
                    if not emitted_any_delta and _is_transient_capacity_error(clean_retry):
                        last_error_message = _friendly_api_error(clean_retry)
                        continue
                    yield {"type": "error", "message": _friendly_api_error(clean_retry)}
                    return

            if not emitted_any_delta and _is_transient_capacity_error(clean_msg):
                last_error_message = _friendly_api_error(clean_msg)
                continue

            yield {"type": "error", "message": _friendly_api_error(clean_msg)}
            return

    yield {"type": "error", "message": last_error_message}


def synthesize_gemini_tts(text: str, voice: str = "Kore") -> bytes:
    """
    Generate expressive WAV audio via Gemini 3.8 Flash-Lite TTS (`gemini-3.8-flash-lite-tts`).
    Requires `v1beta`. Returns raw WAV bytes.
    """
    api_key = get_api_key()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY belum dikonfigurasi di server.")

    clean_text = (text or "").strip()
    if not clean_text:
        raise ValueError("Teks untuk pembacaan suara kosong.")
    # Cap TTS transcript length for fast responsiveness
    if len(clean_text) > 2500:
        clean_text = clean_text[:2500]

    tts_input = [
        {
            "type": "user_input",
            "content": [
                {
                    "type": "text",
                    "text": clean_text,
                    "annotations": [
                        {
                            "type": "speech_metadata",
                            "style": "warm, natural, clear, and friendly",
                        }
                    ],
                }
            ],
        }
    ]

    if HAS_GENAI_SDK:
        client = google_genai_sdk.Client(
            api_key=api_key,
            http_options={"api_version": "v1beta"},
        )
        interaction = client.interactions.create(
            model=TTS_MODEL,
            input=tts_input,
            response_format={"type": "audio"},
            generation_config={"speech_config": [{"voice": voice or "Kore"}]},
        )
        if getattr(interaction, "output_audio", None) and interaction.output_audio.data:
            return base64.b64decode(interaction.output_audio.data)
        raise RuntimeError("Model TTS tidak mengembalikan data audio.")

    body = {
        "model": TTS_MODEL,
        "input": tts_input,
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": voice or "Kore"}]},
    }
    req = urllib.request.Request(
        url=INTERACTIONS_REST_URL,
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "x-goog-api-key": api_key,
            "Content-Type": "application/json; charset=utf-8",
            "Api-Revision": API_REVISION_HEADER,
        },
    )
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=90, context=ctx) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as http_err:
        err_body = http_err.read().decode("utf-8", errors="replace")
        raise RuntimeError(_scrub_secret(err_body, api_key)) from http_err

    # Extract audio block from steps[].content[]
    for step in reversed(payload.get("steps") or []):
        if step.get("type") == "model_output":
            for item in reversed(step.get("content") or []):
                if item.get("type") == "audio" and item.get("data"):
                    return base64.b64decode(item["data"])

    raise RuntimeError("Respons TTS tidak memuat blok audio.")
