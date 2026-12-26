"""
Secure Multi-Threaded HTTP Backend Server for Bintang AI.
Serves both the REST/SSE API (`/api/*`) and the modular React frontend (`frontend/`).
Guarantees server-side secret isolation: the Gemini API key is NEVER exposed to clients.
"""

from __future__ import annotations

import json
import mimetypes
import re
import time
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Optional

from .config import (
    DEFAULT_MODEL,
    FRONTEND_DIR,
    SUPPORTED_MODELS,
    is_api_key_configured,
    issue_owner_token,
    normalize_model,
    save_api_key_to_env,
    verify_owner_password,
    verify_owner_token,
)
from .database import ConversationDB
from .gemini_service import (
    get_engine_name,
    stream_bintang_response,
    synthesize_gemini_tts,
)

# Ensure standard ESM JS / CSS / SVG MIME types on Windows
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/json", ".json")

MAX_REQUEST_BYTES = 35 * 1024 * 1024  # 35 MB max payload for images/PDF uploads


def generate_smart_title(user_text: str, attachments: list) -> str:
    """Create a concise, meaningful conversation title from the first message."""
    cleaned = re.sub(r"\s+", " ", (user_text or "").strip())
    if not cleaned and attachments:
        first_name = attachments[0].get("name", "Lampiran")
        return f"Analisis: {first_name}"[:64]
    if not cleaned:
        return "Percakapan Baru"
    # Strip markdown symbols
    cleaned = re.sub(r"[#*_`~>]+", "", cleaned).strip()
    if len(cleaned) <= 48:
        return cleaned
    truncated = cleaned[:48].rsplit(" ", 1)[0]
    return (truncated or cleaned[:48]) + "…"


class BintangHTTPServer(ThreadingHTTPServer):
    """ThreadingHTTPServer holding a reference to ConversationDB."""

    daemon_threads = True

    def __init__(
        self,
        server_address: tuple[str, int],
        handler_class: type[BaseHTTPRequestHandler],
        db: Optional[ConversationDB] = None,
    ) -> None:
        super().__init__(server_address, handler_class)
        self.db = db or ConversationDB()


_FALLBACK_DB: Optional[ConversationDB] = None


def _get_fallback_db() -> ConversationDB:
    global _FALLBACK_DB
    if _FALLBACK_DB is None:
        _FALLBACK_DB = ConversationDB()
    return _FALLBACK_DB


class BintangRequestHandler(BaseHTTPRequestHandler):
    server: BintangHTTPServer
    protocol_version = "HTTP/1.1"

    @property
    def db(self) -> ConversationDB:
        srv_db = getattr(self.server, "db", None)
        return srv_db if srv_db is not None else _get_fallback_db()

    def log_message(self, fmt: str, *args: Any) -> None:
        # Clean, concise console logging without query parameters or sensitive payloads
        print(f"[Bintang AI] {self.address_string()} - {fmt % args}")

    # ------------------------------------------------------------------
    # Response helpers
    # ------------------------------------------------------------------
    def _send_security_headers(self, is_api: bool = True) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        if is_api:
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")

    def _send_json(self, status: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_security_headers(is_api=True)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> Dict[str, Any]:
        length_str = self.headers.get("Content-Length", "0")
        try:
            length = int(length_str)
        except ValueError:
            raise ValueError("Header Content-Length tidak valid.")
        if length <= 0:
            return {}
        if length > MAX_REQUEST_BYTES:
            raise ValueError("Ukuran file/permintaan melebihi batas maksimum (35 MB).")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError("Format JSON tidak valid.") from exc
        if not isinstance(data, dict):
            raise ValueError("Body JSON harus berupa objek.")
        return data

    def _is_localhost_client(self) -> bool:
        client_ip = self.client_address[0]
        return client_ip in ("127.0.0.1", "::1", "localhost")

    def _get_visitor_id(self) -> str:
        raw_vid = (self.headers.get("X-Visitor-Id") or "").strip()
        if raw_vid and re.fullmatch(r"[A-Za-z0-9_-]{4,64}", raw_vid):
            return raw_vid
        return "default"

    def _is_verified_owner(self) -> bool:
        raw_token = (self.headers.get("X-Owner-Token") or "").strip()
        return verify_owner_token(raw_token)

    def _resolve_request_path_and_query(self) -> tuple[str, dict[str, list[str]]]:
        parsed = urllib.parse.urlparse(self.path)
        query = urllib.parse.parse_qs(parsed.query)
        path = parsed.path
        if "__route" in query and query["__route"]:
            routed = query["__route"][0]
            if not routed.startswith("/"):
                routed = "/" + routed
            path = routed
        return path, query

    # ------------------------------------------------------------------
    # HTTP Verbs
    # ------------------------------------------------------------------
    def do_GET(self) -> None:
        path, query = self._resolve_request_path_and_query()

        if path == "/api/status":
            saved_def_model = self.db.get_setting("default_model", "")
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "api_configured": is_api_key_configured(),
                    "engine": get_engine_name(),
                    "default_model": normalize_model(saved_def_model or None),
                    "models": SUPPORTED_MODELS,
                    "is_owner": self._is_verified_owner(),
                    "announcement": self.db.get_setting("announcement", ""),
                    "assistant": {
                        "name": "Bintang AI",
                        "tagline": "Your Smartest Personal Assistant",
                        "owner": "Alif",
                        "primary_language": "Indonesia",
                    },
                },
            )
            return

        if path == "/api/owner/stats":
            if not self._is_verified_owner():
                self._send_json(
                    HTTPStatus.UNAUTHORIZED,
                    {"ok": False, "error": "Sesi Owner belum terverifikasi. Silakan login terlebih dahulu."},
                )
                return
            stats = self.db.get_global_stats()
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "owner": "Alif",
                    "engine": get_engine_name(),
                    "api_configured": is_api_key_configured(),
                    "announcement": self.db.get_setting("announcement", ""),
                    "default_model": normalize_model(self.db.get_setting("default_model", "") or None),
                    "stats": stats,
                },
            )
            return

        if path == "/api/conversations":
            visitor_id = self._get_visitor_id()
            search_q = (query.get("q", [""])[0] or "").strip()
            items = self.db.list_conversations(search=search_q, visitor_id=visitor_id)
            self._send_json(HTTPStatus.OK, {"ok": True, "conversations": items})
            return

        conv_match = re.fullmatch(r"/api/conversations/([A-Za-z0-9_-]+)", path)
        if conv_match:
            visitor_id = self._get_visitor_id()
            conv_id = conv_match.group(1)
            conv = self.db.get_conversation(conv_id, visitor_id=visitor_id)
            if not conv:
                self._send_json(
                    HTTPStatus.NOT_FOUND,
                    {"ok": False, "error": "Percakapan tidak ditemukan."},
                )
                return
            self._send_json(HTTPStatus.OK, {"ok": True, "conversation": conv})
            return

        if path.startswith("/api/"):
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Endpoint API tidak ditemukan."})
            return

        self._serve_static_frontend(path)

    def do_POST(self) -> None:
        path, _ = self._resolve_request_path_and_query()

        try:
            body = self._read_json_body()
        except ValueError as err:
            self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(err)})
            return

        if path == "/api/config/secret":
            self._handle_save_secret(body)
            return

        if path == "/api/owner/login":
            self._handle_owner_login(body)
            return

        if path == "/api/owner/settings":
            self._handle_owner_settings(body)
            return

        if path == "/api/conversations":
            visitor_id = self._get_visitor_id()
            title = body.get("title") or "Percakapan Baru"
            mode = body.get("mode") or "general"
            model = normalize_model(body.get("model"))
            conv = self.db.create_conversation(
                title=title, mode=mode, model=model, visitor_id=visitor_id
            )
            self._send_json(HTTPStatus.CREATED, {"ok": True, "conversation": conv})
            return

        if path == "/api/chat/stream":
            self._handle_chat_stream(body)
            return

        if path == "/api/chat/regenerate":
            self._handle_chat_regenerate(body)
            return

        if path == "/api/tts":
            self._handle_tts(body)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Endpoint API tidak ditemukan."})

    def do_PATCH(self) -> None:
        path, _ = self._resolve_request_path_and_query()
        conv_match = re.fullmatch(r"/api/conversations/([A-Za-z0-9_-]+)", path)
        if not conv_match:
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Endpoint API tidak ditemukan."})
            return

        try:
            body = self._read_json_body()
        except ValueError as err:
            self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(err)})
            return

        visitor_id = self._get_visitor_id()
        conv_id = conv_match.group(1)
        model_val = normalize_model(body["model"]) if "model" in body and body["model"] else None
        updated = self.db.update_conversation(
            conv_id=conv_id,
            title=body.get("title"),
            mode=body.get("mode"),
            model=model_val,
            visitor_id=visitor_id,
        )
        if not updated:
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Percakapan tidak ditemukan."})
            return
        self._send_json(HTTPStatus.OK, {"ok": True, "conversation": updated})

    def do_DELETE(self) -> None:
        path, _ = self._resolve_request_path_and_query()

        visitor_id = self._get_visitor_id()
        if path == "/api/conversations":
            deleted_count = self.db.clear_all_conversations(visitor_id=visitor_id)
            self._send_json(HTTPStatus.OK, {"ok": True, "deleted_count": deleted_count})
            return

        conv_match = re.fullmatch(r"/api/conversations/([A-Za-z0-9_-]+)", path)
        if conv_match:
            conv_id = conv_match.group(1)
            deleted = self.db.delete_conversation(conv_id, visitor_id=visitor_id)
            if not deleted:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Percakapan tidak ditemukan."})
                return
            self._send_json(HTTPStatus.OK, {"ok": True, "deleted_id": conv_id})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Endpoint API tidak ditemukan."})

    # ------------------------------------------------------------------
    # Endpoint Implementations
    # ------------------------------------------------------------------
    def _handle_owner_login(self, body: Dict[str, Any]) -> None:
        candidate = str(body.get("password") or "").strip()
        if not verify_owner_password(candidate):
            time.sleep(0.25)
            self._send_json(
                HTTPStatus.UNAUTHORIZED,
                {"ok": False, "error": "Password Owner salah. Akses ditolak."},
            )
            return
        token = issue_owner_token()
        self._send_json(
            HTTPStatus.OK,
            {
                "ok": True,
                "owner_token": token,
                "owner_name": "Alif",
                "message": "Selamat datang kembali, Bos Alif! Mode Owner resmi aktif.",
            },
        )

    def _handle_owner_settings(self, body: Dict[str, Any]) -> None:
        if not self._is_verified_owner():
            self._send_json(
                HTTPStatus.UNAUTHORIZED,
                {"ok": False, "error": "Hanya Owner terverifikasi yang dapat mengubah pengaturan global."},
            )
            return
        if "announcement" in body:
            ann = str(body.get("announcement") or "").strip()[:280]
            self.db.set_setting("announcement", ann)
        if "default_model" in body and body.get("default_model"):
            def_m = normalize_model(str(body.get("default_model")))
            self.db.set_setting("default_model", def_m)
        self._send_json(
            HTTPStatus.OK,
            {
                "ok": True,
                "announcement": self.db.get_setting("announcement", ""),
                "default_model": normalize_model(self.db.get_setting("default_model", "") or None),
            },
        )

    def _handle_save_secret(self, body: Dict[str, Any]) -> None:
        """
        Write-only server-side secret configuration restricted to localhost or verified Owner.
        Never returns or echoes any portion of the API key.
        """
        if not (self._is_localhost_client() or self._is_verified_owner()):
            self._send_json(
                HTTPStatus.FORBIDDEN,
                {"ok": False, "error": "Konfigurasi API Key dikunci hanya untuk Owner (Alif)."},
            )
            return

        raw_key = str(body.get("api_key") or "").strip()
        if len(raw_key) < 20 or " " in raw_key:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {
                    "ok": False,
                    "error": (
                        "Format API Key belum tepat. Pastikan menyalin seluruh Gemini API Key "
                        "dari Google AI Studio secara utuh tanpa spasi."
                    ),
                },
            )
            return

        save_api_key_to_env(raw_key)
        self._send_json(
            HTTPStatus.OK,
            {
                "ok": True,
                "api_configured": is_api_key_configured(),
                "message": "API Key berhasil disimpan secara aman di server (`.env`).",
            },
        )

    def _write_sse_event(self, payload: Dict[str, Any]) -> bool:
        """Send a single SSE JSON frame; return False if client disconnected."""
        try:
            frame = f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
            self.wfile.write(frame)
            self.wfile.flush()
            return True
        except (BrokenPipeError, ConnectionResetError, OSError):
            return False

    def _handle_chat_stream(self, body: Dict[str, Any]) -> None:
        user_message = str(body.get("message") or "").strip()
        attachments = body.get("attachments") or []
        if not isinstance(attachments, list):
            attachments = []

        if not user_message and not attachments:
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"ok": False, "error": "Pesan atau lampiran tidak boleh kosong."},
            )
            return

        visitor_id = self._get_visitor_id()
        is_owner = self._is_verified_owner()
        mode = str(body.get("mode") or "general")
        language_pref = str(body.get("language") or "id")
        raw_uname = str(body.get("user_name") or "Teman").strip()[:40] or "Teman"
        user_name = "Alif" if is_owner else raw_uname
        model = normalize_model(body.get("model") or DEFAULT_MODEL)
        web_search = bool(body.get("web_search", True))
        user_location = body.get("location") if isinstance(body.get("location"), dict) else None
        conv_id = body.get("conversation_id")

        conv: Optional[Dict[str, Any]] = None
        if conv_id:
            conv = self.db.get_conversation(str(conv_id), visitor_id=visitor_id)

        is_new_conversation = False
        if not conv:
            title = generate_smart_title(user_message, attachments)
            conv = self.db.create_conversation(
                title=title, mode=mode, model=model, visitor_id=visitor_id
            )
            is_new_conversation = True
        else:
            # Auto-title if conversation existed with default placeholder and 0 messages
            if len(conv.get("messages") or []) == 0 and conv.get("title") in ("Percakapan Baru", "New Chat"):
                new_title = generate_smart_title(user_message, attachments)
                conv = self.db.update_conversation(conv["id"], title=new_title, mode=mode, model=model) or conv
            else:
                self.db.update_conversation(conv["id"], mode=mode, model=model)

        active_conv_id = conv["id"]
        previous_interaction_id = conv.get("last_interaction_id")
        prior_messages = conv.get("messages") or []

        # Persist user message immediately so conversation history is never lost
        saved_user_msg = self.db.add_message(
            conv_id=active_conv_id,
            role="user",
            content=user_message or "(Melampirkan file)",
            attachments=attachments,
            model=model,
        )

        # Start SSE response
        self.send_response(HTTPStatus.OK)
        self._send_security_headers(is_api=True)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        self.close_connection = True

        if not self._write_sse_event(
            {
                "type": "meta",
                "conversation_id": active_conv_id,
                "title": conv.get("title", "Percakapan Baru"),
                "is_new_conversation": is_new_conversation,
                "user_message": saved_user_msg,
                "model": model,
            }
        ):
            return

        collected_chunks: list[str] = []
        generated_attachments: list[Dict[str, Any]] = []
        final_interaction_id: Optional[str] = None
        total_tokens: Optional[int] = None
        had_error = False
        effective_model = model

        for ev in stream_bintang_response(
            user_text=user_message,
            attachments=attachments,
            model_name=model,
            mode=mode,
            language_pref=language_pref,
            user_name=user_name,
            previous_interaction_id=previous_interaction_id,
            prior_messages=prior_messages,
            web_search=web_search,
            user_location=user_location,
            is_verified_owner=is_owner,
        ):
            ev_type = ev.get("type")
            if ev_type == "model_switched":
                effective_model = ev.get("model") or effective_model
                self._write_sse_event({"type": "model_switched", "model": effective_model})
            elif ev_type == "tool_status":
                self._write_sse_event({"type": "tool_status", "label": ev.get("label", "")})
            elif ev_type == "image":
                img_mime = ev.get("mime_type") or "image/png"
                img_b64 = ev.get("data") or ""
                img_name = ev.get("name") or "bintang_image.png"
                if img_b64:
                    data_url = f"data:{img_mime};base64,{img_b64}"
                    att_item = {
                        "kind": "generated_image",
                        "name": img_name,
                        "mime_type": img_mime,
                        "preview_url": data_url,
                    }
                    generated_attachments.append(att_item)
                    if not self._write_sse_event({"type": "image", "attachment": att_item}):
                        break
            elif ev_type == "citations":
                cits = ev.get("citations") or []
                for c in cits:
                    if isinstance(c, dict) and c.get("url"):
                        generated_attachments.append(
                            {
                                "kind": "citation",
                                "title": c.get("title") or "Sumber Web",
                                "url": c["url"],
                            }
                        )
                self._write_sse_event({"type": "citations", "citations": cits})
            elif ev_type == "delta":
                txt = ev.get("text", "")
                collected_chunks.append(txt)
                if not self._write_sse_event({"type": "delta", "text": txt}):
                    break
            elif ev_type == "completed":
                final_interaction_id = ev.get("interaction_id")
                total_tokens = ev.get("total_tokens")
            elif ev_type == "error":
                had_error = True
                self._write_sse_event(
                    {
                        "type": "error",
                        "code": ev.get("code", "API_ERROR"),
                        "message": ev.get("message", "Terjadi kesalahan."),
                    }
                )
                break

        full_answer = "".join(collected_chunks).strip()
        if (full_answer or generated_attachments) and not had_error:
            saved_assistant_msg = self.db.add_message(
                conv_id=active_conv_id,
                role="assistant",
                content=full_answer or "✨ Berikut hasil gambar yang telah dibuat:",
                attachments=generated_attachments,
                interaction_id=final_interaction_id,
                model=effective_model,
            )
            self._write_sse_event(
                {
                    "type": "done",
                    "conversation_id": active_conv_id,
                    "assistant_message": saved_assistant_msg,
                    "interaction_id": final_interaction_id,
                    "total_tokens": total_tokens,
                }
            )
        elif not had_error and not full_answer:
            self._write_sse_event(
                {
                    "type": "error",
                    "code": "EMPTY_RESPONSE",
                    "message": "Bintang AI tidak menghasilkan teks jawaban untuk permintaan tersebut. Silakan coba ulangi.",
                }
            )

    def _handle_chat_regenerate(self, body: Dict[str, Any]) -> None:
        visitor_id = self._get_visitor_id()
        conv_id = str(body.get("conversation_id") or "").strip()
        if not conv_id:
            self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "conversation_id wajib diisi."})
            return

        conv = self.db.pop_last_assistant_message_for_regenerate(conv_id, visitor_id=visitor_id)
        if not conv:
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Percakapan tidak ditemukan."})
            return

        messages = conv.get("messages") or []
        if not messages or messages[-1]["role"] != "user":
            self._send_json(
                HTTPStatus.BAD_REQUEST,
                {"ok": False, "error": "Tidak ada pesan pengguna terakhir untuk dibuat ulang."},
            )
            return

        last_user_msg = messages[-1]
        prior_messages = messages[:-1]
        is_owner = self._is_verified_owner()
        mode = str(body.get("mode") or conv.get("mode") or "general")
        language_pref = str(body.get("language") or "id")
        raw_uname = str(body.get("user_name") or "Teman").strip()[:40] or "Teman"
        user_name = "Alif" if is_owner else raw_uname
        model = normalize_model(body.get("model") or conv.get("model") or DEFAULT_MODEL)
        web_search = bool(body.get("web_search", True))
        user_location = body.get("location") if isinstance(body.get("location"), dict) else None

        # Reconstruct inline image attachments from stored data-URL preview if present
        regen_attachments = []
        for att in last_user_msg.get("attachments") or []:
            if att.get("preview_url") and att["preview_url"].startswith("data:"):
                regen_attachments.append(
                    {
                        "name": att.get("name", "image.png"),
                        "mime_type": att.get("mime_type", "image/png"),
                        "data": att["preview_url"],
                    }
                )

        self.send_response(HTTPStatus.OK)
        self._send_security_headers(is_api=True)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        self.close_connection = True

        if not self._write_sse_event(
            {
                "type": "meta",
                "conversation_id": conv_id,
                "regenerating": True,
                "model": model,
            }
        ):
            return

        collected_chunks: list[str] = []
        generated_attachments: list[Dict[str, Any]] = []
        final_interaction_id: Optional[str] = None
        total_tokens: Optional[int] = None
        had_error = False
        effective_model = model

        for ev in stream_bintang_response(
            user_text=last_user_msg["content"],
            attachments=regen_attachments,
            model_name=model,
            mode=mode,
            language_pref=language_pref,
            user_name=user_name,
            previous_interaction_id=conv.get("last_interaction_id"),
            prior_messages=prior_messages,
            web_search=web_search,
            user_location=user_location,
            is_verified_owner=is_owner,
        ):
            ev_type = ev.get("type")
            if ev_type == "model_switched":
                effective_model = ev.get("model") or effective_model
                self._write_sse_event({"type": "model_switched", "model": effective_model})
            elif ev_type == "tool_status":
                self._write_sse_event({"type": "tool_status", "label": ev.get("label", "")})
            elif ev_type == "image":
                img_mime = ev.get("mime_type") or "image/png"
                img_b64 = ev.get("data") or ""
                img_name = ev.get("name") or "bintang_image.png"
                if img_b64:
                    data_url = f"data:{img_mime};base64,{img_b64}"
                    att_item = {
                        "kind": "generated_image",
                        "name": img_name,
                        "mime_type": img_mime,
                        "preview_url": data_url,
                    }
                    generated_attachments.append(att_item)
                    if not self._write_sse_event({"type": "image", "attachment": att_item}):
                        break
            elif ev_type == "citations":
                cits = ev.get("citations") or []
                for c in cits:
                    if isinstance(c, dict) and c.get("url"):
                        generated_attachments.append(
                            {
                                "kind": "citation",
                                "title": c.get("title") or "Sumber Web",
                                "url": c["url"],
                            }
                        )
                self._write_sse_event({"type": "citations", "citations": cits})
            elif ev_type == "delta":
                txt = ev.get("text", "")
                collected_chunks.append(txt)
                if not self._write_sse_event({"type": "delta", "text": txt}):
                    break
            elif ev_type == "completed":
                final_interaction_id = ev.get("interaction_id")
                total_tokens = ev.get("total_tokens")
            elif ev_type == "error":
                had_error = True
                self._write_sse_event(
                    {
                        "type": "error",
                        "code": ev.get("code", "API_ERROR"),
                        "message": ev.get("message", "Terjadi kesalahan saat membuat ulang jawaban."),
                    }
                )
                break

        full_answer = "".join(collected_chunks).strip()
        if (full_answer or generated_attachments) and not had_error:
            saved_assistant_msg = self.db.add_message(
                conv_id=conv_id,
                role="assistant",
                content=full_answer or "✨ Berikut hasil gambar yang telah dibuat:",
                attachments=generated_attachments,
                interaction_id=final_interaction_id,
                model=effective_model,
            )
            self._write_sse_event(
                {
                    "type": "done",
                    "conversation_id": conv_id,
                    "assistant_message": saved_assistant_msg,
                    "interaction_id": final_interaction_id,
                    "total_tokens": total_tokens,
                }
            )

    def _handle_tts(self, body: Dict[str, Any]) -> None:
        text = str(body.get("text") or "").strip()
        voice = str(body.get("voice") or "Kore").strip()
        if not text:
            self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Teks tidak boleh kosong."})
            return

        try:
            wav_bytes = synthesize_gemini_tts(text=text, voice=voice)
        except Exception as exc:
            self._send_json(HTTPStatus.BAD_GATEWAY, {"ok": False, "error": str(exc)})
            return

        self.send_response(HTTPStatus.OK)
        self._send_security_headers(is_api=True)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Content-Length", str(len(wav_bytes)))
        self.end_headers()
        self.wfile.write(wav_bytes)

    # ------------------------------------------------------------------
    # Static Frontend File Serving
    # ------------------------------------------------------------------
    def _serve_static_frontend(self, raw_path: str) -> None:
        rel = raw_path.lstrip("/")
        if not rel:
            target = FRONTEND_DIR / "index.html"
        else:
            candidate = (FRONTEND_DIR / rel).resolve()
            # Strict directory traversal check
            try:
                candidate.relative_to(FRONTEND_DIR.resolve())
            except ValueError:
                self._send_json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "Akses ditolak."})
                return
            target = candidate

        # SPA fallback to index.html for client routes
        if not target.exists() or target.is_dir():
            if "." not in Path(rel).name:
                target = FRONTEND_DIR / "index.html"
            else:
                self.send_response(HTTPStatus.NOT_FOUND)
                self.end_headers()
                return

        content_type, _ = mimetypes.guess_type(str(target))
        if not content_type:
            content_type = "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type = f"{content_type}; charset=utf-8"

        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self._send_security_headers(is_api=False)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)


def create_server(
    host: str = "127.0.0.1",
    port: int = 8000,
    db: Optional[ConversationDB] = None,
) -> BintangHTTPServer:
    return BintangHTTPServer((host, port), BintangRequestHandler, db=db)
