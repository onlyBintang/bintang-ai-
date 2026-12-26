"""
Gemini API Integration Service for Bintang AI.
Uses the modern Gemini Interactions API (`gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`,
`gemini-3.5-flash-lite`, and `gemini-3.8-flash-lite-tts`).

Automatically uses the official `google-genai` SDK (>= 3.8.0) when installed, with a seamless
zero-dependency Interactions API v1beta SSE/REST client fallback using Python's standard library.
"""

from __future__ import annotations

import base64
import html
import json
import random
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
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

WEB_SEARCH_INTENT_RE = re.compile(
    r"\b(berita|terbaru|terkini|hari\s+ini|minggu\s+ini|bulan\s+ini|tahun\s+ini|"
    r"sekarang|saat\s+ini|2025|2026|2027|cari(?:kan)?\s+di\s+(?:web|google|internet)|"
    r"harga|promo|diskon|bandingkan\s+(?:harga|produk|hp|laptop)|rilis|keluaran\s+baru|"
    r"penerbangan|tiket\s+pesawat|hotel\s+di|cuaca|kurs|nilai\s+tukar|saham|bitcoin|"
    r"skor|klasemen|jadwal\s+pertandingan|tempat\s+nonton|platform\s+streaming|trending)\b",
    re.IGNORECASE,
)

MAPS_KEYWORDS_RE = re.compile(
    r"\b(google\s*maps|maps|lokasi|tempat\s+makan|restoran|kuliner|kafe|cafe|warkop|"
    r"hotel\s+dekat|penginapan|wisata|terdekat|dekat\s+sini|alamat|rute|arah\s+jalan|"
    r"navigasi|spbu|apotek|rumah\s+sakit|klinik|minimarket|bengkel|stasiun|bandara)\b",
    re.IGNORECASE,
)

CODE_EXEC_KEYWORDS_RE = re.compile(
    r"\b(jalankan\s+python|eksekusi\s+kode|jalankan\s+skrip|standar\s+deviasi|regresi\s+linier)\b",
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


# Models that support server-side Google Search / URL Context / Maps grounding tools
TOOL_CAPABLE_MODELS = {
    "gemini-4-hydrogen",
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-3.5-flash-lite",
}


def select_builtin_tools(
    user_text: str,
    mode: str = "general",
    web_search: bool = True,
    user_location: Optional[Dict[str, float]] = None,
    has_binary_attachments: bool = False,
    model: str = "gemini-4-hydrogen",
) -> List[Dict[str, Any]]:
    """
    Build the interaction-scoped `tools` list ONLY when the user's prompt genuinely needs
    live web search, URL reading, Maps, or Python execution.
    Never attaches `google_search` blindly to casual chat ("halo", "p", coding, writing) so
    Free-Tier API keys never burn or trip shared search-grounding rate limits!
    """
    if model and model not in TOOL_CAPABLE_MODELS:
        return []

    txt = (user_text or "").strip()
    if len(txt) < 4 and mode != "search":
        return []

    tools: List[Dict[str, Any]] = []

    has_url = bool(URL_REGEX.search(txt))
    wants_maps = bool(MAPS_KEYWORDS_RE.search(txt)) or (mode == "search" and bool(user_location))
    wants_code_exec = bool(CODE_EXEC_KEYWORDS_RE.search(txt))
    wants_live_web = bool(WEB_SEARCH_INTENT_RE.search(txt)) or mode == "search"

    if web_search and (wants_live_web or has_url or wants_maps):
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


def _fetch_free_web_fallback_context(user_text: str) -> tuple[str, List[Dict[str, str]]]:
    """
    Zero-API-Key Free Web & URL Context fallback used when Google AI Studio Free-Tier
    `google_search` / `url_context` grounding tool quota is exhausted (HTTP 429/403).
    Fetches direct URL text or DuckDuckGo Lite search snippets so Bintang AI stays real-time!
    """
    txt = (user_text or "").strip()
    citations: List[Dict[str, str]] = []
    snippets: List[str] = []
    ctx = ssl.create_default_context()

    # 1. Direct URL reading if user pasted a link
    urls = URL_REGEX.findall(txt)
    for u in urls[:2]:
        try:
            req = urllib.request.Request(
                url=u,
                headers={"User-Agent": "Mozilla/5.0 (compatible; BintangAI/2.0)"},
            )
            with urllib.request.urlopen(req, timeout=5, context=ctx) as resp:
                raw_html = resp.read(160_000).decode("utf-8", errors="replace")
            title_m = re.search(r"<title[^>]*>([\s\S]*?)</title>", raw_html, re.IGNORECASE)
            page_title = html.unescape(title_m.group(1).strip())[:100] if title_m else u
            cleaned = re.sub(r"<(?:script|style|noscript)[\s\S]*?</(?:script|style|noscript)>", " ", raw_html, flags=re.IGNORECASE)
            cleaned = html.unescape(re.sub(r"<[^>]+>", " ", cleaned))
            cleaned = re.sub(r"\s+", " ", cleaned).strip()[:3500]
            if cleaned:
                snippets.append(f"[Isi Halaman {u} — {page_title}]:\n{cleaned}")
                citations.append({"title": page_title, "url": u})
        except Exception:
            continue

    # 2. Live Web Search snippets via DuckDuckGo HTML if search intent
    if not snippets and len(txt) >= 4:
        try:
            q_enc = urllib.parse.quote_plus(txt[:140])
            ddg_url = f"https://html.duckduckgo.com/html/?q={q_enc}"
            req = urllib.request.Request(
                url=ddg_url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                    "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8",
                },
            )
            with urllib.request.urlopen(req, timeout=5, context=ctx) as resp:
                ddg_html = resp.read(180_000).decode("utf-8", errors="replace")

            link_matches = re.findall(
                r'<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)</a>',
                ddg_html,
                re.IGNORECASE,
            )
            snip_matches = re.findall(
                r'<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)</a>',
                ddg_html,
                re.IGNORECASE,
            )
            for idx, (raw_href, raw_title) in enumerate(link_matches[:5]):
                real_url = raw_href
                uddg_m = re.search(r"uddg=([^&]+)", raw_href)
                if uddg_m:
                    real_url = urllib.parse.unquote(uddg_m.group(1))
                clean_t = html.unescape(re.sub(r"<[^>]+>", "", raw_title)).strip()
                clean_s = (
                    html.unescape(re.sub(r"<[^>]+>", "", snip_matches[idx])).strip()
                    if idx < len(snip_matches)
                    else ""
                )
                if real_url.startswith(("http://", "https://")) and clean_t:
                    citations.append({"title": clean_t[:100], "url": real_url})
                    snippets.append(f"- {clean_t} ({real_url}): {clean_s}")
        except Exception:
            pass

    if not snippets:
        return "", []
    context_block = (
        "[Referensi Web Real-Time Terbaru untuk Menjawab Pertanyaan Pengguna:]\n"
        + "\n".join(snippets)
    )
    return context_block, citations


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
        "input": input_payload,
        "stream": True,
    }
    if system_instruction:
        kwargs["system_instruction"] = system_instruction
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
        "input": input_payload,
        "stream": True,
    }
    if system_instruction:
        body["system_instruction"] = system_instruction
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


def _detect_raster_mime(raw_bytes: bytes) -> Optional[tuple[str, str]]:
    """Verify genuine binary raster image magic headers (never accept HTML/JSON error bodies)."""
    if not raw_bytes or len(raw_bytes) < 2048:
        return None
    if raw_bytes[:3] == b"\xff\xd8\xff":
        return ("image/jpeg", "jpg")
    if raw_bytes[:8] == b"\x89PNG\r\n\x1a\n":
        return ("image/png", "png")
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        return ("image/webp", "webp")
    return None


def _sanitize_and_validate_svg(svg_xml: str, fallback_title: str) -> str:
    """
    Strictly validate SVG XML using ElementTree so iOS Safari / Chrome `<img>` NEVER fails with `[?]`.
    Repairs missing namespaces & bare ampersands, or returns a guaranteed-valid cosmic vector poster.
    """
    cleaned = (svg_xml or "").strip()
    if cleaned:
        if "xmlns=" not in cleaned[:260]:
            cleaned = cleaned.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"', 1)
        if "xlink:href" in cleaned and "xmlns:xlink" not in cleaned[:320]:
            cleaned = cleaned.replace(
                "<svg", '<svg xmlns:xlink="http://www.w3.org/1999/xlink"', 1
            )
        # Escape bare ampersands that aren't valid XML entities
        cleaned = re.sub(
            r"&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)", "&amp;", cleaned
        )
        try:
            ET.fromstring(cleaned.encode("utf-8"))
            return cleaned
        except ET.ParseError:
            pass

    # Deterministic 100%-valid XML fallback poster if LLM produced malformed SVG tags
    safe_title = (
        (fallback_title or "Bintang AI Visual")[:54]
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#050816"/>
      <stop offset="50%" stop-color="#0f1b3d"/>
      <stop offset="100%" stop-color="#2e1065"/>
    </linearGradient>
    <linearGradient id="acc" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#00d2ff"/>
      <stop offset="50%" stop-color="#3b82f6"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="45%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <circle cx="512" cy="430" r="420" fill="url(#glow)"/>
  <circle cx="210" cy="210" r="3" fill="#e0f2fe" opacity="0.8"/>
  <circle cx="820" cy="180" r="4" fill="#c084fc" opacity="0.85"/>
  <circle cx="760" cy="740" r="3" fill="#38bdf8" opacity="0.75"/>
  <circle cx="240" cy="790" r="3.5" fill="#818cf8" opacity="0.7"/>
  <g transform="translate(512,410)">
    <polygon points="0,-150 42,-42 150,0 42,42 0,150 -42,42 -150,0 -42,-42" fill="url(#acc)"/>
    <circle cx="0" cy="0" r="22" fill="#ffffff"/>
  </g>
  <rect x="112" y="650" width="800" height="170" rx="28" fill="#0b132b" fill-opacity="0.76" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="2"/>
  <text x="512" y="718" text-anchor="middle" fill="#38bdf8" font-family="sans-serif" font-size="24" font-weight="700" letter-spacing="3">BINTANG AI STUDIO</text>
  <text x="512" y="772" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="30" font-weight="700">{safe_title}</text>
</svg>"""


def _generate_image_turn(
    api_key: str,
    user_text: str,
    attachments: Optional[List[Dict[str, Any]]],
    user_name: str,
    language_pref: str,
) -> Generator[Dict[str, Any], None, None]:
    """
    3-Layer Bulletproof Image Generation & Editing Pipeline:
      Layer 1: Official Gemini Nano Banana (`gemini-nano-banana-2.1`, `gemini-3.1-flash-lite-image`).
      Layer 2: Free-Tier AI Photo/Illustration Engine — Gemini 4 acts as Multimodal Art Director
               (understanding user prompt + any attached reference photo) and renders a genuine
               1024x1024 JPEG/PNG raster image via Flux diffusion, verified by binary magic headers.
      Layer 3: Strict XML-validated SVG vector poster (guaranteed valid on iOS Safari & Chrome).
    """
    yield {"type": "tool_status", "label": "🎨 Sedang melukis gambar beresolusi tinggi…"}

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
        nano_input: Any = [{"type": "text", "text": prompt_clean}] + img_input_blocks
    else:
        nano_input = prompt_clean

    ctx = ssl.create_default_context()

    # ------------------------------------------------------------------
    # LAYER 1: Official Gemini Nano Banana Image Models (Interactions API)
    # ------------------------------------------------------------------
    ordered_nano_models = [
        "gemini-nano-banana-2.1",
        "gemini-3.1-flash-lite-image",
        "gemini-3.1-flash-image",
    ]
    for img_model in ordered_nano_models:
        try:
            if HAS_GENAI_SDK:
                client = google_genai_sdk.Client(
                    api_key=api_key,
                    http_options={"api_version": "v1beta"},
                )
                inter = client.interactions.create(model=img_model, input=nano_input)
                found_images: List[Dict[str, str]] = []
                found_texts: List[str] = []
                out_img = getattr(inter, "output_image", None)
                if out_img and getattr(out_img, "data", None):
                    found_images.append(
                        {
                            "mime_type": getattr(out_img, "mime_type", None) or "image/png",
                            "data": out_img.data,
                        }
                    )
                for st in getattr(inter, "steps", None) or []:
                    if getattr(st, "type", None) == "model_output":
                        for cb in getattr(st, "content", None) or []:
                            cb_type = getattr(cb, "type", None)
                            if cb_type == "image" and getattr(cb, "data", None) and not found_images:
                                found_images.append(
                                    {
                                        "mime_type": getattr(cb, "mime_type", None) or "image/png",
                                        "data": cb.data,
                                    }
                                )
                            elif cb_type == "text" and getattr(cb, "text", None):
                                found_texts.append(cb.text)
                inter_id = getattr(inter, "id", None)
                usage_obj = getattr(inter, "usage", None)
                tok_count = getattr(usage_obj, "total_tokens", None) if usage_obj else None
            else:
                body: Dict[str, Any] = {
                    "model": img_model,
                    "input": nano_input,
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
                with urllib.request.urlopen(req, timeout=45, context=ctx) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))

                found_images = []
                found_texts = []
                out_img_dict = payload.get("output_image")
                if isinstance(out_img_dict, dict) and out_img_dict.get("data"):
                    found_images.append(
                        {
                            "mime_type": out_img_dict.get("mime_type") or "image/png",
                            "data": out_img_dict["data"],
                        }
                    )
                for st in payload.get("steps") or []:
                    if st.get("type") == "model_output":
                        for cb in st.get("content") or []:
                            if cb.get("type") == "image" and cb.get("data") and not found_images:
                                found_images.append(
                                    {
                                        "mime_type": cb.get("mime_type") or "image/png",
                                        "data": cb["data"],
                                    }
                                )
                            elif cb.get("type") == "text" and cb.get("text"):
                                found_texts.append(cb["text"])
                inter_id = payload.get("id")
                tok_count = (payload.get("usage") or {}).get("total_tokens")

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
                        "Ketuk tombol **Unduh Gambar** di bawah gambar untuk menyimpannya ke HP/perangkatmu."
                    )
                yield {"type": "delta", "text": caption}
                yield {
                    "type": "completed",
                    "interaction_id": inter_id,
                    "total_tokens": tok_count,
                }
                return
        except Exception:
            continue

    # ------------------------------------------------------------------
    # LAYER 2: Free-Tier AI Photo / Illustration Raster Engine (Flux + Gemini 4 Art Director)
    # ------------------------------------------------------------------
    yield {
        "type": "tool_status",
        "label": "🎨 Merender foto/ilustrasi AI beresolusi tinggi…",
    }
    director_sys = (
        "You are Bintang AI's Multimodal Art Director. Convert the user's request (and any attached reference image) "
        "into a vivid, high-detail English image generation prompt (max 55 words, describing subjects, facial expressions, "
        "wardrobe, lighting, camera/art style, aesthetic quality) AND a warm 2-sentence caption in Bahasa Indonesia. "
        "Return ONLY valid JSON: {\"en_prompt\": \"...\", \"id_caption\": \"...\"}"
    )
    fallback_runner = _stream_via_sdk if HAS_GENAI_SDK else _stream_via_rest
    director_chunks: List[str] = []
    final_id: Optional[str] = None
    final_tokens: Optional[int] = None

    for dir_model in (
        "gemini-3.5-flash-lite",
        "gemini-4-hydrogen",
        "gemini-3.1-flash-lite",
        "gemma-4-31b-it",
        "gemma-4-26b-a4b-it",
    ):
        try:
            is_gemma_dir = dir_model.startswith("gemma-")
            dir_prompt_txt = (
                f"{director_sys}\n\nPermintaan gambar dari {user_name}: {prompt_clean}"
                if is_gemma_dir
                else f"Permintaan gambar dari {user_name}: {prompt_clean}"
            )
            for ev in fallback_runner(
                api_key=api_key,
                model=dir_model,
                system_instruction="" if is_gemma_dir else director_sys,
                input_payload=build_multimodal_input(
                    dir_prompt_txt,
                    attachments=attachments,
                    user_name=user_name,
                ),
            ):
                if ev.get("type") == "delta":
                    director_chunks.append(ev.get("text", ""))
                elif ev.get("type") == "completed":
                    final_id = ev.get("interaction_id")
                    final_tokens = ev.get("total_tokens")
            if director_chunks:
                break
        except Exception:
            director_chunks.clear()
            continue

    en_prompt = prompt_clean
    id_caption = (
        f"✨ Berikut hasil gambar untuk **\"{prompt_clean}\"**! "
        "Ketuk tombol **Unduh Gambar** di bawah gambar untuk menyimpannya ke galeri/perangkatmu."
    )
    raw_dir = "".join(director_chunks).strip()
    if raw_dir:
        json_match = re.search(r"\{[\s\S]*\}", raw_dir)
        if json_match:
            try:
                parsed_dir = json.loads(json_match.group(0))
                if isinstance(parsed_dir, dict):
                    if parsed_dir.get("en_prompt"):
                        en_prompt = str(parsed_dir["en_prompt"]).strip()[:380]
                    if parsed_dir.get("id_caption"):
                        id_caption = str(parsed_dir["id_caption"]).strip()
            except Exception:
                pass

    seed = random.randint(1000, 999999)
    encoded_p = urllib.parse.quote(en_prompt, safe="")
    raster_urls = [
        f"https://image.pollinations.ai/prompt/{encoded_p}?width=1024&height=1024&seed={seed}&nologo=true&model=flux",
        f"https://image.pollinations.ai/prompt/{encoded_p}?width=768&height=768&seed={seed}&nologo=true",
    ]

    for r_url in raster_urls:
        try:
            img_req = urllib.request.Request(
                url=r_url,
                method="GET",
                headers={
                    "User-Agent": "Mozilla/5.0 (compatible; BintangAI/2.0)",
                    "Accept": "image/jpeg,image/png,image/webp,image/*,*/*;q=0.8",
                },
            )
            with urllib.request.urlopen(img_req, timeout=28, context=ctx) as img_resp:
                img_bytes = img_resp.read()

            detected = _detect_raster_mime(img_bytes)
            if detected:
                r_mime, r_ext = detected
                r_b64 = base64.b64encode(img_bytes).decode("ascii")
                yield {
                    "type": "image",
                    "mime_type": r_mime,
                    "data": r_b64,
                    "name": f"bintang_ai_gambar.{r_ext}",
                }
                yield {"type": "delta", "text": id_caption}
                yield {
                    "type": "completed",
                    "interaction_id": final_id,
                    "total_tokens": final_tokens,
                }
                return
        except Exception:
            continue

    # ------------------------------------------------------------------
    # LAYER 3: Strict XML-Validated SVG Poster (Offline / Ultimate Fallback)
    # ------------------------------------------------------------------
    svg_sys = (
        "Buat SATU ilustrasi SVG ringkas & valid (maksimal 60 elemen XML, pastikan semua tag tertutup sempurna "
        "dan jangan gunakan `&` tanpa `&amp;` atau `xlink:href`). "
        "Gunakan `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1024 1024\" width=\"1024\" height=\"1024\">...</svg>`."
    )
    svg_chunks: List[str] = []
    for fallback_m in ("gemini-3.5-flash-lite", "gemini-4-hydrogen"):
        try:
            for ev in fallback_runner(
                api_key=api_key,
                model=fallback_m,
                system_instruction=svg_sys,
                input_payload=f"Desain vektor SVG untuk: {prompt_clean}",
            ):
                if ev.get("type") == "delta":
                    svg_chunks.append(ev.get("text", ""))
            if svg_chunks:
                break
        except Exception:
            svg_chunks.clear()
            continue

    combined_svg = "".join(svg_chunks)
    svg_match = re.search(r"(<svg\b[\s\S]*?</svg>)", combined_svg, re.IGNORECASE)
    raw_svg_candidate = svg_match.group(1) if svg_match else ""
    valid_svg_xml = _sanitize_and_validate_svg(raw_svg_candidate, prompt_clean)
    svg_b64 = base64.b64encode(valid_svg_xml.encode("utf-8")).decode("ascii")

    yield {
        "type": "image",
        "mime_type": "image/svg+xml",
        "data": svg_b64,
        "name": "bintang_desain.svg",
    }
    yield {"type": "delta", "text": id_caption}
    yield {"type": "completed", "interaction_id": final_id, "total_tokens": final_tokens}


# Prioritized Free-Tier & High-Availability Failover Order
# Includes Gemma 4 open-weights models which have independent, generous Free-Tier quota pools!
FALLBACK_MODEL_ORDER = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-4-hydrogen",
    "gemma-4-31b-it",
    "gemma-4-26b-a4b-it",
    "gemini-4-neon",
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
    is_verified_owner: bool = False,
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
    effective_user_name = "Alif" if is_verified_owner else user_name
    system_instruction = build_system_instruction(
        mode=mode,
        language_pref=language_pref,
        user_name=effective_user_name,
        is_verified_owner=is_verified_owner,
    )
    has_binary_att = any(
        not _is_text_attachment(a.get("name", ""), a.get("mime_type", ""))
        for a in (attachments or [])
    )
    initial_tools = select_builtin_tools(
        user_text=user_text,
        mode=mode,
        web_search=web_search,
        user_location=user_location,
        has_binary_attachments=has_binary_att,
        model=primary_model,
    )
    runner = _stream_via_sdk if HAS_GENAI_SDK else _stream_via_rest

    yield {"type": "start", "model": primary_model, "engine": get_engine_name()}

    last_error_message = "Server Gemini sedang sibuk. Silakan coba beberapa saat lagi."
    tools_disabled_due_to_quota = False
    injected_web_context = ""
    injected_web_citations: List[Dict[str, str]] = []

    def prepare_call_for_model(target_model: str, use_prev: Optional[str], allow_tools: bool) -> tuple[str, Any, Optional[List[Dict[str, Any]]]]:
        eff_text = (
            f"{injected_web_context}\n\nPertanyaan Pengguna:\n{user_text}"
            if injected_web_context
            else user_text
        )
        fallback_hist = prior_messages if (not use_prev and prior_messages) else None
        is_gemma = target_model.startswith("gemma-")
        if is_gemma:
            # Gemma models work most reliably statelessly with persona prepended into text input
            gemma_text = f"[Instruksi Sistem Bintang AI:]\n{system_instruction}\n\n---\n\n{eff_text}"
            inp = build_multimodal_input(
                user_text=gemma_text,
                attachments=attachments,
                prior_messages_fallback=prior_messages,
                user_name=user_name,
            )
            return ("", inp, None)

        inp = build_multimodal_input(
            user_text=eff_text,
            attachments=attachments,
            prior_messages_fallback=fallback_hist,
            user_name=user_name,
        )
        m_tools = (
            select_builtin_tools(
                user_text=user_text,
                mode=mode,
                web_search=web_search,
                user_location=user_location,
                has_binary_attachments=has_binary_att,
                model=target_model,
            )
            if (allow_tools and not tools_disabled_due_to_quota)
            else []
        )
        return (system_instruction, inp, m_tools or None)

    def stream_with_deferred_switch(
        target_model: str,
        is_fallback: bool,
        sys_inst: str,
        inp_payload: Any,
        prev_id: Optional[str],
        m_tools: Optional[List[Dict[str, Any]]],
    ) -> Generator[Dict[str, Any], None, bool]:
        """Run stream and emit `model_switched` ONLY after the fallback model actually succeeds!"""
        announced_switch = False
        got_output = False
        for ev in runner(
            api_key=api_key,
            model=target_model,
            system_instruction=sys_inst,
            input_payload=inp_payload,
            previous_interaction_id=prev_id,
            tools=m_tools,
        ):
            if ev.get("type") in ("delta", "image"):
                got_output = True
                if is_fallback and not announced_switch:
                    announced_switch = True
                    yield {"type": "model_switched", "model": target_model}
            yield ev
        if got_output and injected_web_citations:
            yield {"type": "citations", "citations": injected_web_citations[:8]}
        return got_output

    for idx, active_model in enumerate(candidate_models):
        if idx > 0:
            # Brief pause so rapid failovers don't trip per-second burst limiters
            time.sleep(0.35)

        is_gemma = active_model.startswith("gemma-")
        use_prev_id = previous_interaction_id if (idx == 0 and not is_gemma) else None
        sys_inst, input_payload, model_tools = prepare_call_for_model(
            active_model, use_prev_id, allow_tools=bool(initial_tools)
        )

        emitted_any_delta = False
        try:
            for ev in stream_with_deferred_switch(
                target_model=active_model,
                is_fallback=(idx > 0),
                sys_inst=sys_inst,
                inp_payload=input_payload,
                prev_id=use_prev_id,
                m_tools=model_tools,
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

            # CRITICAL FIX: If built-in tools (`google_search` / `maps` / `url_context`) caused 429/403/400
            # or `previous_interaction_id` expired, strip tools (+ fetch free web snippets if needed)
            # and IMMEDIATELY retry the SAME user-selected model with `tools=None`!
            if (use_prev_id or model_tools) and not emitted_any_delta and http_err.code in (400, 403, 404, 429):
                if model_tools:
                    tools_disabled_due_to_quota = True
                    if not injected_web_context:
                        yield {"type": "tool_status", "label": "🌐 Mengambil referensi web terbaru…"}
                        injected_web_context, injected_web_citations = _fetch_free_web_fallback_context(user_text)
                try:
                    r_sys, r_inp, _ = prepare_call_for_model(active_model, None, allow_tools=False)
                    for ev in stream_with_deferred_switch(
                        target_model=active_model,
                        is_fallback=(idx > 0),
                        sys_inst=r_sys,
                        inp_payload=r_inp,
                        prev_id=None,
                        m_tools=None,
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
                    if not emitted_any_delta and (
                        _is_transient_capacity_error(clean_retry, retry_http_err.code)
                        or retry_http_err.code in (400, 404)
                    ):
                        last_error_message = _friendly_api_error(clean_retry, status_code=retry_http_err.code)
                        continue
                    yield {"type": "error", "message": _friendly_api_error(clean_retry, status_code=retry_http_err.code)}
                    return
                except Exception as retry_exc:
                    clean_retry = _scrub_secret(str(retry_exc), api_key)
                    if not emitted_any_delta:
                        last_error_message = _friendly_api_error(clean_retry)
                        continue
                    yield {"type": "error", "message": _friendly_api_error(clean_retry)}
                    return

            # High demand / 503 / 429 / model unsupported -> seamlessly try next Free-Tier model (including Gemma 4!)
            if not emitted_any_delta and (
                _is_transient_capacity_error(clean_msg, http_err.code) or http_err.code in (400, 404)
            ):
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

            if (use_prev_id or model_tools) and not emitted_any_delta:
                if model_tools:
                    tools_disabled_due_to_quota = True
                    if not injected_web_context:
                        yield {"type": "tool_status", "label": "🌐 Mengambil referensi web terbaru…"}
                        injected_web_context, injected_web_citations = _fetch_free_web_fallback_context(user_text)
                try:
                    r_sys, r_inp, _ = prepare_call_for_model(active_model, None, allow_tools=False)
                    for ev in stream_with_deferred_switch(
                        target_model=active_model,
                        is_fallback=(idx > 0),
                        sys_inst=r_sys,
                        inp_payload=r_inp,
                        prev_id=None,
                        m_tools=None,
                    ):
                        if ev.get("type") in ("delta", "image"):
                            emitted_any_delta = True
                        yield ev
                    return
                except Exception as retry_exc:
                    clean_retry = _scrub_secret(str(retry_exc), api_key)
                    if not emitted_any_delta:
                        last_error_message = _friendly_api_error(clean_retry)
                        continue
                    yield {"type": "error", "message": _friendly_api_error(clean_retry)}
                    return

            if not emitted_any_delta and (
                _is_transient_capacity_error(clean_msg) or "400" in clean_msg or "404" in clean_msg
            ):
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
