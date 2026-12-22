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
import ssl
import urllib.error
import urllib.request
from typing import Any, Dict, Generator, List, Optional

from .config import (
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


def _stream_via_sdk(
    api_key: str,
    model: str,
    system_instruction: str,
    input_payload: Any,
    previous_interaction_id: Optional[str] = None,
) -> Generator[Dict[str, Any], None, None]:
    """Stream interaction using official `google-genai` SDK (>= 3.8.0)."""
    client = google_genai_sdk.Client(api_key=api_key)
    kwargs: Dict[str, Any] = {
        "model": model,
        "system_instruction": system_instruction,
        "input": input_payload,
        "stream": True,
    }
    if previous_interaction_id:
        kwargs["previous_interaction_id"] = previous_interaction_id

    stream = client.interactions.create(**kwargs)
    interaction_id: Optional[str] = None
    total_tokens: Optional[int] = None

    for event in stream:
        ev_type = getattr(event, "event_type", None)
        if ev_type == "interaction.created":
            inter = getattr(event, "interaction", None)
            if inter and getattr(inter, "id", None):
                interaction_id = inter.id
        elif ev_type == "step.delta":
            delta = getattr(event, "delta", None)
            if delta and getattr(delta, "type", None) == "text":
                chunk_text = getattr(delta, "text", "") or ""
                if chunk_text:
                    yield {"type": "delta", "text": chunk_text}
        elif ev_type == "interaction.completed":
            inter = getattr(event, "interaction", None)
            if inter:
                if getattr(inter, "id", None):
                    interaction_id = inter.id
                usage = getattr(inter, "usage", None)
                if usage and getattr(usage, "total_tokens", None) is not None:
                    total_tokens = usage.total_tokens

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
            elif ev_type == "step.delta":
                delta = payload.get("delta") or {}
                if delta.get("type") == "text":
                    txt = delta.get("text") or ""
                    if txt:
                        return {"type": "delta", "text": txt}
            elif ev_type == "interaction.completed":
                inter = payload.get("interaction") or {}
                if inter.get("id"):
                    interaction_id = inter["id"]
                usage = inter.get("usage") or {}
                if usage.get("total_tokens") is not None:
                    total_tokens = usage.get("total_tokens")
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

    yield {
        "type": "completed",
        "interaction_id": interaction_id,
        "total_tokens": total_tokens,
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
) -> Generator[Dict[str, Any], None, None]:
    """
    High-level streaming generator for Bintang AI chat turns.
    1. Automatically retries statelessly (using SQLite conversation history) if an older
       `previous_interaction_id` expired.
    2. Automatically fails over to backup Gemini models (`gemini-3.5-flash-lite`,
       `gemini-3.1-flash-lite`, `gemini-4-neon`, etc.) when the primary model experiences
       temporary Google server high-demand spikes (HTTP 503 / 429).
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

    primary_model = normalize_model(model_name)
    candidate_models = [primary_model] + [m for m in FALLBACK_MODEL_ORDER if m != primary_model]
    system_instruction = build_system_instruction(
        mode=mode,
        language_pref=language_pref,
        user_name=user_name,
    )
    runner = _stream_via_sdk if HAS_GENAI_SDK else _stream_via_rest

    yield {"type": "start", "model": primary_model, "engine": get_engine_name()}

    last_error_message = "Server Gemini sedang sibuk. Silakan coba beberapa saat lagi."

    for idx, active_model in enumerate(candidate_models):
        # Use server-side `previous_interaction_id` on the primary model; when failing over to a
        # different backup model, pass SQLite `prior_messages` cleanly to avoid cross-model ID issues.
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
            ):
                if ev.get("type") == "delta":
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

            # Case A: Expired previous_interaction_id on primary model -> retry same model statelessly
            if use_prev_id and not emitted_any_delta and http_err.code in (400, 404):
                try:
                    retry_input = build_multimodal_input(
                        user_text=user_text,
                        attachments=attachments,
                        prior_messages_fallback=prior_messages,
                    )
                    for ev in runner(
                        api_key=api_key,
                        model=active_model,
                        system_instruction=system_instruction,
                        input_payload=retry_input,
                        previous_interaction_id=None,
                    ):
                        if ev.get("type") == "delta":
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
                use_prev_id
                and not emitted_any_delta
                and ("not found" in err_str.lower() or "previous_interaction_id" in err_str.lower() or "404" in err_str)
            ):
                try:
                    retry_input = build_multimodal_input(
                        user_text=user_text,
                        attachments=attachments,
                        prior_messages_fallback=prior_messages,
                    )
                    for ev in runner(
                        api_key=api_key,
                        model=active_model,
                        system_instruction=system_instruction,
                        input_payload=retry_input,
                        previous_interaction_id=None,
                    ):
                        if ev.get("type") == "delta":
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
