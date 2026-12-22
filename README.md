# ⭐ BINTANG AI
> **"Your Smartest Personal Assistant"** — Asisten Kecerdasan Buatan Pribadi milik **Alif**, ditenagai oleh **Google Gemini Interactions API**.

---

## ✨ Fitur Utama

1. **Chat AI Real-Time (Streaming SSE)** — Menggunakan model Gemini generasi terbaru (`gemini-4-hydrogen` default, dengan opsi `gemini-4-neon`, `gemini-4-carbon`, dan `gemini-3.5-flash-lite`).
2. **Identitas Personal Bintang AI** — Dikenal sebagai asisten cerdas, ramah, kreatif, profesional, dan komunikatif milik **Alif**, mendukung penuh Bahasa Indonesia (utama) dan Bahasa Inggris.
3. **Bantuan Akademik, Penulisan & Coding** — Dilengkapi 5 mode spesialis (*Bintang Chat*, *Bintang Write*, *Bintang Code*, *Bintang Analyze*, *Bintang Create*) serta renderer Markdown & syntax-highlighting blok kode dengan tombol **Salin Kode**.
4. **Konteks Percakapan Panjang** — Menyimpan `previous_interaction_id` dari Gemini Interactions API di database SQLite lokal disertai *fallback* riwayat percakapan otomatis.
5. **Multimodal Upload (Gambar & Dokumen)** — Unggah gambar (`PNG`, `JPG`, `WEBP`, `GIF`), dokumen `PDF`, maupun file kode/teks (`.py`, `.js`, `.cpp`, `.txt`, `.md`, `.csv`, `.json`, dll.) lewat tombol lampiran, *drag-and-drop*, atau *paste* clipboard (`Ctrl+V`).
6. **Voice Input & Text-to-Speech (TTS)** — Berbicara langsung lewat mikrofon (*Speech-to-Text* Bahasa Indonesia & Inggris) dan dengarkan jawaban AI lewat *Browser Web Speech* instan atau *Gemini 3.8 Neural TTS* (`gemini-3.8-flash-lite-tts`).
7. **Riwayat Percakapan Lengkap** — Buat percakapan baru, cari riwayat, ubah judul percakapan, salin jawaban, buat ulang jawaban (*regenerate*), dan hapus percakapan.
8. **Desain Futuristik + Dark & Light Mode** — Palet hitam obsidian, *midnight navy*, biru elektrik, dan ungu kosmik dengan animasi bintang halus serta responsif di desktop maupun perangkat mobile.
9. **Keamanan Server-Side Secret** — `GEMINI_API_KEY` hanya disimpan di sisi server (`.env` / environment variable) dan **tidak pernah dikirim, diekspos, atau ditampilkan di frontend**.

---

## 🚀 Cara Menjalankan Aplikasi

### 1. Konfigurasi `GEMINI_API_KEY` (Server-Side Secret)

Pilih salah satu cara berikut:
- **Cara A (Melalui File `.env`)**:
  Salin file `.env.example` menjadi `.env` di dalam folder `bintang_ai`, lalu isi API Key Gemini Anda:
  ```env
  GEMINI_API_KEY=AIzaSy...key_anda...
  ```
- **Cara B (Melalui Panel Pengaturan Lokal)**:
  Jalankan aplikasi terlebih dahulu, klik ikon **Pengaturan (⚙️)** di aplikasi, lalu tempel API Key pada kolom *Write-Only Server Secret*. Backend lokal (`127.0.0.1`) akan langsung menyimpannya ke file `.env` server tanpa pernah menampilkannya kembali di browser.

*(Opsional)* Jika ingin memasang SDK resmi `google-genai`:
```powershell
python3.15 -m pip install -r requirements.txt
```
*(Catatan: Server Bintang AI juga sudah dilengkapi klien bawaan Gemini Interactions API v1beta SSE sehingga tetap dapat langsung berjalan tanpa instalasi paket tambahan).*

### 2. Jalankan Server Bintang AI

**Klik 2x file:**
```text
JALANKAN_BINTANG_AI.bat
```
Atau jalankan melalui terminal PowerShell:
```powershell
cd "d:\Couple Simulator\bintang_ai"
python3.15 run.py --open-browser
```

Buka browser (Google Chrome / Microsoft Edge direkomendasikan untuk fitur Voice Input) di alamat:
**http://127.0.0.1:8000**

---

## 📁 Struktur Proyek Modular

```text
bintang_ai/
├── .env.example                 # Template konfigurasi server-side secret
├── .gitignore                   # Proteksi agar .env & database lokal tidak bocor
├── JALANKAN_BINTANG_AI.bat      # Peluncur cepat 1-klik untuk Windows
├── requirements.txt             # Dependensi opsional SDK google-genai >= 3.8.0
├── run.py                       # Entrypoint utama server Bintang AI
├── backend/
│   ├── config.py                # Pengelolaan secret server, model Gemini & sistem persona Bintang AI
│   ├── database.py              # Penyimpanan SQLite thread-safe untuk percakapan & pesan
│   ├── gemini_service.py        # Integrasi Gemini Interactions API (Streaming SSE, Multimodal & TTS)
│   └── server.py                # Multi-threaded HTTP API & host statis React
├── frontend/
│   ├── index.html               # Shell aplikasi web & runtime React 18
│   ├── styles/main.css          # Sistem desain kosmik futuristik (Dark & Light Mode)
│   └── src/
│       ├── App.js               # State utama aplikasi React
│       ├── main.js              # Bootstrap ReactDOM.createRoot
│       ├── lib/react-htm.js     # Binding modular React 18 Hooks
│       ├── services/api.js      # Komunikasi API & pembaca stream SSE
│       ├── hooks/useVoice.js    # Hook Voice Input & Text-to-Speech
│       ├── utils/markdown.js    # Parser Markdown & syntax highlighter kode
│       └── components/          # Komponen UI React modular
│           ├── StarLogo.js
│           ├── StarfieldBg.js
│           ├── Sidebar.js
│           ├── HeaderBar.js
│           ├── WelcomeView.js
│           ├── MessageBubble.js
│           ├── ChatComposer.js
│           └── SettingsModal.js
└── tests/
    └── test_backend.py          # Pengujian otomatis API, database, SSE & keamanan secret
```
