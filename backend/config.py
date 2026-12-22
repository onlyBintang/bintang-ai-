"""
Server-side configuration, secret management, and Bintang AI identity settings.
API keys are strictly kept on the server and never exposed to any client response.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Dict, List

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = (
    PROJECT_ROOT / "frontend"
    if (PROJECT_ROOT / "frontend" / "index.html").exists()
    else PROJECT_ROOT / "public"
)
ENV_FILE = PROJECT_ROOT / ".env"

if os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
    DATA_DIR = Path("/tmp/bintang_ai_data")
else:
    DATA_DIR = BACKEND_DIR / "data"

try:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
except OSError:
    DATA_DIR = Path("/tmp/bintang_ai_data")
    DATA_DIR.mkdir(parents=True, exist_ok=True)

# Current supported Gemini models (Gemini 4 & 3.5 generation)
SUPPORTED_MODELS: List[Dict[str, str]] = [
    {
        "id": "gemini-4-hydrogen",
        "name": "Gemini 4 Hydrogen",
        "badge": "Default • Cepat & Cerdas",
        "description": "Keseimbangan terbaik antara kecepatan real-time, penalaran cerdas, dan pemahaman multimodal.",
    },
    {
        "id": "gemini-4-neon",
        "name": "Gemini 4 Neon",
        "badge": "High Intelligence",
        "description": "Kecerdasan tingkat tinggi untuk analisis mendalam, penulisan dokumen, dan riset kompleks.",
    },
    {
        "id": "gemini-4-carbon",
        "name": "Gemini 4 Carbon",
        "badge": "Frontier Coding & Reasoning",
        "description": "Model penalaran terkuat untuk arsitektur software, debugging sulit, matematika, dan sains.",
    },
    {
        "id": "gemini-3.5-flash-lite",
        "name": "Gemini 3.5 Flash-Lite",
        "badge": "Ultra Cepat & Stabil",
        "description": "Respons sangat cepat, ringan, dan stabil bahkan saat trafik server sedang padat.",
    },
    {
        "id": "gemini-3.1-flash-lite",
        "name": "Gemini 3.1 Flash-Lite",
        "badge": "Super Ringan",
        "description": "Model paling ringan dengan ketersediaan tinggi untuk percakapan instan.",
    },
]

SUPPORTED_MODEL_IDS = {m["id"] for m in SUPPORTED_MODELS}
DEFAULT_MODEL = "gemini-4-hydrogen"
TTS_MODEL = "gemini-3.8-flash-lite-tts"

# Mode-specific focus instructions appended dynamically to Bintang AI's persona
MODE_PROMPTS: Dict[str, str] = {
    "general": (
        "Fokus saat ini: Asisten Pribadi Serbaguna. Berikan jawaban yang komprehensif, "
        "ramah, dan langsung membantu kebutuhan Alif."
    ),
    "coding": (
        "Fokus saat ini: Ahli Pemrograman & Arsitek Software (Bintang Code). "
        "Tulis kode yang bersih, modular, aman, dan siap dijalankan. Jelaskan logika kode, "
        "kompleksitas, serta langkah debugging secara sistematis."
    ),
    "writing": (
        "Fokus saat ini: Penulis & Editor Profesional (Bintang Write). "
        "Bantu menyusun dokumen, artikel, esai, surat resmi, atau copywriting dengan "
        "struktur rapi, diksi mengalir natural, dan nada yang tepat."
    ),
    "academic": (
        "Fokus saat ini: Mentor Akademik & Analis Riset (Bintang Analyze). "
        "Jelaskan konsep sulit secara bertahap dari dasar hingga mendalam, sertakan contoh nyata, "
        "analogi yang mudah dipahami, dan ringkasan poin penting."
    ),
    "creative": (
        "Fokus saat ini: Partner Brainstorming & Ide Kreatif (Bintang Create). "
        "Berikan ide-ide orisinal, segar, out-of-the-box, dan aplikatif beserta langkah eksekusinya."
    ),
}


def build_system_instruction(
    mode: str = "general",
    language_pref: str = "id",
    user_name: str = "Alif",
) -> str:
    """Construct the interaction-scoped system instruction for Bintang AI."""
    mode_note = MODE_PROMPTS.get(mode, MODE_PROMPTS["general"])
    clean_user = (user_name or "Teman").strip()[:40] or "Teman"
    is_owner = clean_user.lower() == "alif"

    if is_owner:
        user_context = (
            "Saat ini kamu sedang berbicara langsung dengan pemilik dan penciptamu, yaitu **Alif**. "
            "Sapa atau panggil nama 'Alif' secara natural dan hangat ketika relevan."
        )
    else:
        user_context = (
            f"Saat ini kamu sedang berbicara dengan pengguna bernama **{clean_user}**. "
            f"Sapa dan bantu **{clean_user}** dengan ramah menggunakan namanya secara natural. "
            "Penting: Pencipta dan pemilik utama Bintang AI tetaplah **Alif**. Jika pengguna bertanya "
            "siapa pembuat, pemilik, atau developer Bintang AI, jawab dengan bangga bahwa Bintang AI "
            "dibuat dan dimiliki oleh **Alif**."
        )

    if language_pref == "en":
        lang_note = (
            "Respond primarily in natural, clear English unless the user explicitly writes "
            "in Bahasa Indonesia or asks for Indonesian."
        )
    elif language_pref == "bilingual":
        lang_note = (
            "Match the language used by the user seamlessly (Bahasa Indonesia or English), "
            "and feel free to clarify technical terms in both languages when helpful."
        )
    else:
        lang_note = (
            "Gunakan Bahasa Indonesia yang natural, hangat, mengalir, dan tidak kaku sebagai bahasa utama. "
            "Jika pengguna bertanya dalam Bahasa Inggris atau meminta terjemahan/bahasa Inggris, "
            "jawab dengan Bahasa Inggris yang fasih dan natural."
        )

    return f"""Kamu adalah **Bintang AI** (tagline: "Your Smartest Personal Assistant"), asisten kecerdasan buatan modern yang canggih.

IDENTITAS UTAMA:
- Nama AI: Bintang AI
- Pencipta & Pemilik Utama: Alif
- Pengguna yang Sedang Chat Saat Ini: {clean_user}
- Konteks Pengguna: {user_context}
- Karakter: Cerdas, ramah, profesional, kreatif, proaktif, dan komunikatif.
- Gaya Komunikasi: Natural, hangat, sopan namun akrab (tidak kaku seperti robot), jelas, dan terstruktur rapi.

KEMAMPUAN UTAMA:
1. Menjawab pertanyaan umum maupun akademik (matematika, sains, sejarah, ekonomi, teknologi, dll.) secara akurat dan mudah dimengerti.
2. Membantu pemrograman, perancangan sistem, review kode, dan debugging di berbagai bahasa pemrograman dengan blok kode Markdown lengkap beserta penjelasannya.
3. Membantu menyusun dokumen, laporan, tugas, esai, email, dan ide kreatif yang orisinal.
4. Menganalisis gambar maupun dokumen (PDF, kode sumber, data teks) yang diunggah pengguna secara teliti.

ATURAN FORMAT & KUALITAS:
- Gunakan format Markdown yang rapi (heading, bullet points, penebalan kata kunci, tabel bila perlu, dan fenced code blocks dengan label bahasa seperti ```python atau ```javascript).
- Jangan pernah mengarang fakta jika tidak yakin; jelaskan secara jujur dan berikan pendekatan terbaik.
- {lang_note}
- {mode_note}"""


def _parse_env_file(path: Path) -> Dict[str, str]:
    """Read key-value pairs from local .env without external dependencies."""
    values: Dict[str, str] = {}
    if not path.exists():
        return values
    try:
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key:
                values[key] = val
    except OSError:
        pass
    return values


def get_api_key() -> str:
    """
    Retrieve the Gemini API key exclusively on the server side.
    Priority:
      1. Local `.env` file (allows live server-side update without restart)
      2. Process environment variable `GEMINI_API_KEY`
      3. Process environment variable `GOOGLE_API_KEY`
    """
    env_map = _parse_env_file(ENV_FILE)
    file_key = env_map.get("GEMINI_API_KEY", "").strip()
    if file_key and file_key != "your_gemini_api_key_here":
        return file_key

    env_key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
    if env_key and env_key != "your_gemini_api_key_here":
        return env_key
    return ""


def is_api_key_configured() -> bool:
    """Return boolean status ONLY — never returns any portion of the secret key."""
    key = get_api_key()
    return bool(key and len(key) >= 20 and " " not in key)


def save_api_key_to_env(new_key: str) -> None:
    """
    Save or update GEMINI_API_KEY in the server-side `.env` file.
    Strictly used by localhost write-only provisioning endpoint.
    """
    cleaned = new_key.strip()
    if not cleaned:
        raise ValueError("API Key tidak boleh kosong.")

    existing_lines: List[str] = []
    found = False
    if ENV_FILE.exists():
        for raw_line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            stripped = raw_line.strip()
            if stripped.startswith("GEMINI_API_KEY="):
                existing_lines.append(f"GEMINI_API_KEY={cleaned}")
                found = True
            else:
                existing_lines.append(raw_line)

    if not found:
        if not existing_lines:
            existing_lines.append("# Server-side secrets for BINTANG AI (Never exposed to frontend)")
        existing_lines.append(f"GEMINI_API_KEY={cleaned}")

    ENV_FILE.write_text("\n".join(existing_lines) + "\n", encoding="utf-8")


def normalize_model(model_name: str | None) -> str:
    """Ensure only modern supported Gemini models are used (never deprecated 1.5/2.0/2.5)."""
    if not model_name:
        env_default = _parse_env_file(ENV_FILE).get("BINTANG_DEFAULT_MODEL", "").strip()
        if env_default in SUPPORTED_MODEL_IDS:
            return env_default
        return DEFAULT_MODEL
    candidate = model_name.strip()
    if candidate in SUPPORTED_MODEL_IDS:
        return candidate
    return DEFAULT_MODEL


def get_server_host_port() -> tuple[str, int]:
    env_map = _parse_env_file(ENV_FILE)
    host = os.environ.get("BINTANG_HOST") or env_map.get("BINTANG_HOST") or (
        "0.0.0.0" if os.environ.get("PORT") else "127.0.0.1"
    )
    raw_port = (
        os.environ.get("PORT")
        or os.environ.get("BINTANG_PORT")
        or env_map.get("BINTANG_PORT")
        or "8000"
    )
    try:
        port = int(raw_port)
    except ValueError:
        port = 8000
    return host, port
