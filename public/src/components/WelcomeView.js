/**
 * Welcome Hero & Starter Prompts Screen for Bintang AI.
 * Displays the personalized greeting for Alif, the 4 required starter prompts,
 * and the 5 futuristic Bintang capability modes.
 */

import { h } from "../lib/react-htm.js";
import { BintangStarIcon, Icon } from "./StarLogo.js";

export const STARTER_QUESTIONS = [
  {
    label: "Bantu saya belajar.",
    prompt: "Bantu saya belajar. Tolong buatkan metode belajar yang efektif dan tanyakan topik apa yang sedang ingin saya kuasai hari ini.",
    desc: "Pelajari materi akademik, sains, matematika, atau bahasa secara bertahap.",
    icon: "book",
    mode: "academic",
  },
  {
    label: "Buatkan program komputer.",
    prompt: "Buatkan program komputer yang rapi dan modern, lengkap dengan penjelasan cara kerja kodenya.",
    desc: "Tulis kode bersih, arsitektur aplikasi, algoritma, dan solusi debugging.",
    icon: "code",
    mode: "coding",
  },
  {
    label: "Jelaskan sesuatu kepada saya.",
    prompt: "Jelaskan sesuatu kepada saya dengan bahasa yang sederhana, menarik, dan disertai analogi nyata: bagaimana cara kerja kecerdasan buatan modern?",
    desc: "Pahami konsep rumit dengan penjelasan jernih dan contoh sehari-hari.",
    icon: "sparkle",
    mode: "general",
  },
  {
    label: "Bantu saya mencari ide kreatif.",
    prompt: "Bantu saya mencari ide kreatif untuk proyek teknologi atau konten digital yang unik, segar, dan bermanfaat.",
    desc: "Brainstorming konsep proyek, konten, tulisan, bisnis, dan desain.",
    icon: "bulb",
    mode: "creative",
  },
];

export const CAPABILITY_MODES = [
  {
    id: "general",
    title: "Bintang Chat",
    sub: "Asisten pribadi serbaguna",
    icon: "sparkle",
  },
  {
    id: "writing",
    title: "Bintang Write",
    sub: "Dokumen, esai & tulisan",
    icon: "pen",
  },
  {
    id: "coding",
    title: "Bintang Code",
    sub: "Pemrograman & debugging",
    icon: "code",
  },
  {
    id: "academic",
    title: "Bintang Analyze",
    sub: "Akademik, data & dokumen",
    icon: "chart",
  },
  {
    id: "creative",
    title: "Bintang Create",
    sub: "Ide kreatif & inovasi",
    icon: "bulb",
  },
];

export function WelcomeView({ userName = "Alif", activeMode, onSelectMode, onTriggerPrompt }) {
  const displayUser = (userName || "Alif").trim() || "Teman";
  return h(
    "div",
    { className: "welcome-container" },
    h("div", { className: "hero-emblem" }, h(BintangStarIcon, { size: 42 })),
    h(
      "div",
      { className: "hero-tagline-pill" },
      h("span", null, "⭐ BINTANG AI • Your Smartest Personal Assistant • Created by Alif")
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
      "Siap menemani belajar, menulis dokumen, membuat kode & debugging, menganalisis gambar/PDF, hingga berdiskusi lewat suara dalam Bahasa Indonesia maupun Inggris."
    ),

    // 4 Required Example Questions
    h("div", { className: "starter-section-title" }, "Mulai Cepat — Pilih Contoh Pertanyaan"),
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
              onTriggerPrompt(item.label);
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

    // 5 Specialist Capability Mode Cards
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
