/**
 * Interactive Feature Directory & Guide Modal for Bintang AI.
 * Showcases all 5 capability pillars with 1-tap "Coba Sekarang" prompts
 * AND 1-click export of the Feature Guide itself to the Editable PDF Studio!
 */

import { h } from "../lib/react-htm.js";
import { BintangStarIcon, Icon } from "./StarLogo.js";

export const FEATURE_CATALOG = [
  {
    category: "1. Pencarian & Informasi Real-Time",
    items: [
      {
        title: "🌐 Pencarian Web Terkini",
        desc: "Mencari berita terbaru, spesifikasi produk, tutorial, hingga fakta terkini langsung dari Google.",
        mode: "search",
        prompt: "Cari berita teknologi & AI terbaru minggu ini beserta ringkasan sumbernya.",
      },
      {
        title: "🛒 Belanja & Perbandingan Produk",
        desc: "Membandingkan harga, spesifikasi, kelebihan, dan kekurangan produk dalam tabel rapi.",
        mode: "search",
        prompt: "Bandingkan 3 HP terbaik harga 3 jutaan saat ini lengkap dalam tabel harga, spesifikasi, kelebihan & kekurangan.",
      },
      {
        title: "🗺️ Lokasi & Navigasi (Google Maps)",
        desc: "Mencari tempat makan, kafe, toko, fasilitas umum, ulasan tempat, hingga rute perjalanan.",
        mode: "search",
        prompt: "Rekomendasikan 5 tempat makan & kafe nyaman dengan rating tinggi di Bandung beserta tombol Google Maps-nya.",
      },
      {
        title: "✈️ Perjalanan (Flights & Hotels)",
        desc: "Mencari estimasi informasi penerbangan serta membandingkan harga dan fasilitas hotel.",
        mode: "search",
        prompt: "Bantu rencanakan perjalanan 3 hari ke Bali: estimasi penerbangan Jakarta–Bali dan perbandingan 3 hotel nyaman.",
      },
      {
        title: "🎬 Hiburan (Film, YouTube & Musik)",
        desc: "Mencari info tempat menonton film/serial resmi, video tutorial YouTube, atau lagu di YouTube Music.",
        mode: "search",
        prompt: "Rekomendasikan 5 film sci-fi terbaik beserta platform streaming resminya dan soundtrack-nya di YouTube Music.",
      },
    ],
  },
  {
    category: "2. Pembuatan Konten & Media",
    items: [
      {
        title: "🎨 Buat & Edit Gambar / Logo / Poster",
        desc: "Membuat gambar baru, logo, poster, kartu ucapan dari teks atau mengedit foto yang kamu upload.",
        mode: "image",
        prompt: "Desainkan poster futuristik bertema Bintang AI di luar angkasa dengan gradasi biru elektrik dan ungu kosmik.",
      },
      {
        title: "🎞️ Animasi & Visual Interaktif",
        desc: "Membuat animasi bergerak HTML5 Canvas / SVG interaktif yang langsung hidup di dalam chat.",
        mode: "coding",
        prompt: "Buatkan animasi HTML5 Canvas interaktif tata surya & bintang jatuh yang keren dan bisa digerakkan dengan sentuhan/mouse.",
      },
      {
        title: "🎵 Musik, Melodi Interaktif & Lirik",
        desc: "Membuat lirik lagu + chord beserta player musik WebAudio Synthesizer yang bisa langsung diputar!",
        mode: "creative",
        prompt: "Buatkan lagu pop semangat belajar beserta liriknya, lengkap dengan WebAudio synthesizer player HTML interaktif yang bisa diputar langsung!",
      },
    ],
  },
  {
    category: "3. Pembuatan File & Coding",
    items: [
      {
        title: "📄 Buat Dokumen Word, Excel, CSV, PDF & ZIP",
        desc: "Susun surat, laporan, tabel anggaran, lalu unduh 1-klik ke DOCX, XLSX, CSV, ZIP, atau Edit langsung jadi PDF.",
        mode: "writing",
        prompt: "Buatkan template tabel anggaran keuangan mahasiswa bulanan yang lengkap agar siap saya unduh ke Excel (.xlsx) dan PDF.",
      },
      {
        title: "🐍 Pemrograman & Eksekusi Python",
        desc: "Menulis & debugging C++, Python, JS, Apps Script, serta menjalankan perhitungan Python otomatis.",
        mode: "coding",
        prompt: "Hitung statistik (rata-rata, median, standar deviasi, dan proyeksi pertumbuhan) dari data penjualan: 120, 145, 160, 155, 190, 215, 240 dengan eksekusi Python.",
      },
      {
        title: "💻 Aplikasi Web Interaktif (Live Preview)",
        desc: "Membuat game, kalkulator, atau dashboard HTML/CSS/JS yang langsung bisa dimainkan di chat.",
        mode: "coding",
        prompt: "Buatkan aplikasi Kalkulator Ilmiah & Konversi Mata Uang modern dalam satu file HTML interaktif agar langsung tampil di Live Preview.",
      },
    ],
  },
  {
    category: "4. Produktivitas & Google Workspace",
    items: [
      {
        title: "✉️ Draf Email Gmail 1-Klik",
        desc: "Menyusun email profesional lengkap dengan tombol 1-klik membuka draf langsung di Gmail.",
        mode: "workspace",
        prompt: "Buatkan draf email profesional izin tidak masuk kuliah kepada dosen karena sakit, lengkap dengan tombol buka draf di Gmail.",
      },
      {
        title: "📅 Jadwal Google Calendar & Pengingat",
        desc: "Menyusun jadwal kegiatan harian/mingguan dengan tombol simpan ke Google Calendar & Pengingat Bintang AI.",
        mode: "workspace",
        prompt: "Buatkan jadwal belajar efektif besok jam 19:00–20:30 WIB beserta tombol simpan ke Google Calendar dan pengingat otomatis.",
      },
      {
        title: "✅ Catatan Keep & Checklist Tugas",
        desc: "Membuat daftar to-do list langkah demi langkah yang bisa disimpan ke Panel Checklist Bintang AI.",
        mode: "workspace",
        prompt: "Buatkan checklist tugas persiapan presentasi proyek kuliah lengkap dengan tombol simpan ke Checklist Tugas.",
      },
    ],
  },
  {
    category: "5. Bantuan Belajar, Menulis & Analisis",
    items: [
      {
        title: "📚 Rangkuman Web, PDF & Riset Ilmiah",
        desc: "Merangkum teks panjang, link web, atau file PDF, serta menyusun kerangka karya ilmiah/skripsi.",
        mode: "academic",
        prompt: "Bantu susun kerangka karya ilmiah lengkap beserta metodologi penelitian tentang pemanfaatan AI dalam pendidikan.",
      },
      {
        title: "✍️ Menulis CV, Surat & Terjemahan",
        desc: "Membuat CV ATS-friendly, surat lamaran, artikel, caption media sosial, & koreksi tata bahasa.",
        mode: "writing",
        prompt: "Buatkan draf CV ATS-friendly profesional untuk mahasiswa Teknik Informatika / Sistem Informasi yang siap diedit & disimpan jadi PDF.",
      },
      {
        title: "🧠 Penyelesaian Soal Langkah demi Langkah",
        desc: "Menjelaskan konsep pemrograman, akuntansi, matematika, & sistem informasi secara bertahap.",
        mode: "academic",
        prompt: "Jelaskan konsep algoritma rekursi dan Big-O Notation dari nol dengan analogi sederhana beserta contoh soal dan pembahasannya.",
      },
    ],
  },
];

export function buildGuideMarkdownForPdf() {
  const lines = [
    "Ringkasan kemampuan Bintang AI yang membantu pencarian informasi real-time, pembuatan konten, produktivitas, pemrograman, dan belajar.",
    "",
  ];
  for (const sec of FEATURE_CATALOG) {
    lines.push(`## ${sec.category}`);
    for (const it of sec.items) {
      const cleanTitle = it.title.replace(/^[^\wA-Za-z]+\s*/, "");
      lines.push(`- **${cleanTitle}:** ${it.desc}`);
    }
    lines.push("");
  }
  lines.push(
    "> Catatan: Semua teks di dalam dokumen ini dapat disesuaikan atau diedit secara langsung sebelum dicetak atau disimpan sebagai PDF."
  );
  return lines.join("\n");
}

export function FeaturesGuideModal({ isOpen, onClose, onTryFeature, onOpenGuideAsPdf }) {
  if (!isOpen) return null;

  return h(
    "div",
    {
      className: "modal-backdrop",
      onClick: (e) => {
        if (e.target === e.currentTarget) onClose();
      },
    },
    h(
      "div",
      { className: "settings-modal guide-modal", role: "dialog", "aria-modal": "true" },
      h(
        "div",
        { className: "modal-header" },
        h(
          "div",
          { className: "modal-title" },
          h(BintangStarIcon, { size: 23 }),
          h("span", null, "Daftar Fitur & Kemampuan Bintang AI")
        ),
        h(
          "button",
          { type: "button", className: "icon-btn", onClick: onClose, title: "Tutup" },
          h(Icon, { name: "close", size: 18 })
        )
      ),

      h(
        "div",
        { className: "guide-top-banner" },
        h(
          "div",
          { className: "setting-hint", style: { margin: 0 } },
          "Pilih salah satu kemampuan di bawah untuk langsung mencobanya di chat, atau cetak panduan ini sebagai PDF."
        ),
        h(
          "button",
          {
            type: "button",
            className: "pill-toggle-btn",
            onClick: () => {
              onClose();
              onOpenGuideAsPdf();
            },
          },
          "📄 Edit & Simpan Panduan PDF"
        )
      ),

      h(
        "div",
        { className: "guide-sections-wrap" },
        FEATURE_CATALOG.map((sec) =>
          h(
            "div",
            { key: sec.category, className: "guide-section" },
            h("div", { className: "guide-cat-title" }, sec.category),
            h(
              "div",
              { className: "guide-cards-grid" },
              sec.items.map((item) =>
                h(
                  "div",
                  { key: item.title, className: "guide-item-card" },
                  h(
                    "div",
                    { style: { flex: 1, minWidth: 0 } },
                    h("div", { className: "setting-label" }, item.title),
                    h("div", { className: "setting-hint" }, item.desc)
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      className: "mini-mode-chip active",
                      onClick: () => {
                        onTryFeature(item.mode, item.prompt);
                        onClose();
                      },
                    },
                    "Coba ✨"
                  )
                )
              )
            )
          )
        )
      )
    )
  );
}
