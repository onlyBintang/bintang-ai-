/**
 * Welcome Hero & Starter Prompts Screen for Bintang AI.
 * Displays personalized greeting, quick-access buttons to the Full Feature Catalog
 * and Productivity Hub, starter questions, and specialist Bintang capability modes.
 */

import { h } from "../lib/react-htm.js";
import { BintangStarIcon, Icon } from "./StarLogo.js";

export const STARTER_QUESTIONS = [
  {
    label: "Cari info & perbandingan produk terbaru.",
    prompt:
      "Bandingkan 3 laptop terbaik untuk kuliah & coding harga di bawah 10 juta saat ini lengkap dalam tabel spesifikasi, harga, kelebihan & kekurangan.",
    desc: "Pencarian web real-time, belanja, lokasi Google Maps, travel & YouTube.",
    icon: "globe",
    mode: "search",
  },
  {
    label: "Desainkan gambar, poster, atau musik.",
    prompt:
      "Desainkan poster futuristik bertema Bintang AI di luar angkasa dengan gradasi biru elektrik dan ungu kosmik.",
    desc: "Buat & edit gambar AI, logo, kartu ucapan, animasi interaktif & lagu.",
    icon: "image",
    mode: "image",
  },
  {
    label: "Buat aplikasi web & dokumen siap unduh.",
    prompt:
      "Buatkan aplikasi Pomodoro Timer & To-Do List futuristik dalam satu file HTML interaktif agar langsung bisa saya pakai di Live Preview.",
    desc: "Live preview web HTML/JS, eksekusi Python, & unduh DOCX/XLSX/PDF/ZIP.",
    icon: "code",
    mode: "coding",
  },
  {
    label: "Bantu belajar, riset & produktivitas.",
    prompt:
      "Buatkan jadwal belajar efektif minggu ini lengkap dengan tabel harian, tombol simpan ke Google Calendar, dan checklist tugas.",
    desc: "Draf Gmail, jadwal Google Calendar, rangkuman web/PDF & solusi soal.",
    icon: "book",
    mode: "workspace",
  },
];

export const CAPABILITY_MODES = [
  {
    id: "general",
    title: "Bintang Chat",
    sub: "Asisten serbaguna",
    icon: "sparkle",
  },
  {
    id: "search",
    title: "Web & Maps",
    sub: "Info real-time & belanja",
    icon: "globe",
  },
  {
    id: "image",
    title: "Buat Gambar",
    sub: "Desain, media & musik",
    icon: "image",
  },
  {
    id: "coding",
    title: "File & Coding",
    sub: "DOCX/XLSX/PDF & Web",
    icon: "code",
  },
  {
    id: "workspace",
    title: "Workspace",
    sub: "Gmail, GCal & Tugas",
    icon: "calendar",
  },
  {
    id: "academic",
    title: "Belajar & Riset",
    sub: "Rangkuman & akademik",
    icon: "chart",
  },
];

export function WelcomeView({
  userName = "Teman",
  isVerifiedOwner = false,
  activeMode,
  onSelectMode,
  onTriggerPrompt,
  onOpenFeaturesGuide,
  onOpenProductivity,
  onOpenOwnerModal,
  activeTasksCount = 0,
}) {
  const displayUser = isVerifiedOwner ? "Bos Alif" : (userName || "Teman").trim() || "Teman";
  return h(
    "div",
    { className: "welcome-container" },
    h("div", { className: "hero-emblem" }, h(BintangStarIcon, { size: 42 })),
    h(
      "div",
      { className: "hero-tagline-pill" },
      h(
        "span",
        null,
        isVerifiedOwner
          ? "👑 MODE OWNER RESMI AKTIF • BINTANG AI • CREATED BY ALIF"
          : "⭐ BINTANG AI • Your Smartest Personal Assistant • Created by Alif"
      )
    ),
    h(
      "h1",
      { className: "hero-greeting" },
      `Halo ${displayUser}! Saya `,
      h("span", { className: "hero-greeting-highlight" }, "Bintang AI"),
      ". Ada yang bisa saya bantu hari ini?"
    ),
    h(
      "p",
      { className: "hero-subtext" },
      "Pencarian Web & Google Maps real-time, pembuatan Gambar & Aplikasi Web Interaktif, unduh dokumen Word/Excel/PDF, hingga asisten Gmail, Calendar & Tugas."
    ),

    // Quick Hub Launchers (1-Tap Feature Catalog & Productivity Hub)
    h(
      "div",
      { className: "hero-quick-hubs" },
      h(
        "button",
        {
          type: "button",
          className: "hub-pill-btn highlight",
          onClick: onOpenFeaturesGuide,
        },
        h(Icon, { name: "grid", size: 15 }),
        h("span", null, "Daftar Fitur & Kemampuan")
      ),
      h(
        "button",
        {
          type: "button",
          className: "hub-pill-btn",
          onClick: onOpenProductivity,
        },
        h(Icon, { name: "checkSquare", size: 15 }),
        h(
          "span",
          null,
          activeTasksCount > 0
            ? `Tugas & Pengingat (${activeTasksCount})`
            : "Tugas, Catatan & Workspace"
        )
      ),
      h(
        "button",
        {
          type: "button",
          className: `hub-pill-btn owner-hub-pill ${isVerifiedOwner ? "verified" : ""}`,
          onClick: onOpenOwnerModal,
        },
        h("span", null, "👑"),
        h("span", null, isVerifiedOwner ? "Panel Owner (Alif)" : "Login Owner")
      )
    ),

    // 4 Starter Example Prompts
    h("div", { className: "starter-section-title" }, "Mulai Cepat — Pilih Contoh Kemampuan"),
    h(
      "div",
      { className: "starter-grid" },
      STARTER_QUESTIONS.map((item, idx) =>
        h(
          "button",
          {
            key: idx,
            type: "button",
            className: "starter-card",
            onClick: () => {
              onSelectMode(item.mode);
              onTriggerPrompt(item.prompt);
            },
          },
          h("div", { className: "starter-icon-box" }, h(Icon, { name: item.icon, size: 19 })),
          h(
            "div",
            { className: "starter-text-wrap" },
            h("div", { className: "starter-label" }, item.label),
            h("div", { className: "starter-desc" }, item.desc)
          )
        )
      )
    ),

    // 6 Specialist Capability Mode Cards (Symmetrical 3x2 / 2x3 Grid!)
    h("div", { className: "starter-section-title" }, "Pilih Mode Keahlian Bintang AI"),
    h(
      "div",
      { className: "capabilities-grid" },
      CAPABILITY_MODES.map((cap) =>
        h(
          "button",
          {
            key: cap.id,
            type: "button",
            className: `cap-card ${activeMode === cap.id ? "selected" : ""}`,
            onClick: () => onSelectMode(cap.id),
          },
          h("div", { className: "cap-icon" }, h(Icon, { name: cap.icon, size: 19 })),
          h(
            "div",
            { className: "cap-text-wrap" },
            h("div", { className: "cap-title" }, cap.title),
            h("div", { className: "cap-sub" }, cap.sub)
          )
        )
      )
    )
  );
}
