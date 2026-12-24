/**
 * Top Workspace Header Bar for Bintang AI.
 * Controls mobile drawer, displays active conversation title & API status,
 * model selector, Auto-Speak TTS toggle, Dark/Light theme toggle, and Settings button.
 */

import { h } from "../lib/react-htm.js";
import { Icon } from "./StarLogo.js";

export function HeaderBar({
  title,
  apiConfigured,
  models,
  selectedModel,
  onSelectModel,
  theme,
  onToggleTheme,
  autoSpeak,
  onToggleAutoSpeak,
  onOpenMobileSidebar,
  onOpenSettings,
}) {
  return h(
    "header",
    { className: "topbar" },
    h(
      "div",
      { className: "topbar-left" },
      h(
        "button",
        {
          type: "button",
          className: "icon-btn mobile-menu-btn",
          onClick: onOpenMobileSidebar,
          title: "Buka Navigasi",
        },
        h(Icon, { name: "menu", size: 18 })
      ),
      h(
        "div",
        { className: "topbar-title-group" },
        h("div", { className: "topbar-title" }, title || "Bintang AI — Percakapan Baru"),
        h(
          "div",
          { className: "topbar-status" },
          h("span", { className: `status-dot ${apiConfigured ? "" : "warn"}` }),
          h(
            "span",
            null,
            apiConfigured
              ? "Gemini API Aktif • Server-Side Secret Aman"
              : "Menunggu Konfigurasi API Key Server"
          )
        )
      )
    ),

    h(
      "div",
      { className: "topbar-right" },
      // Model Selector (with status dot indicator visible on mobile)
      h(
        "div",
        { className: "model-select-wrap" },
        h("span", {
          className: `status-dot mobile-only-dot ${apiConfigured ? "" : "warn"}`,
          title: apiConfigured
            ? "Gemini API Aktif • Server-Side Secret Aman"
            : "Menunggu Konfigurasi API Key Server",
        }),
        h(
          "select",
          {
            className: "model-select",
            value: selectedModel,
            onChange: (e) => onSelectModel(e.target.value),
            title: "Pilih Model Otak Gemini API",
          },
          (models || []).map((m) =>
            h("option", { key: m.id, value: m.id }, m.name)
          )
        )
      ),

      // Auto-Speak Text-to-Speech Toggle
      h(
        "button",
        {
          type: "button",
          className: `pill-toggle-btn ${autoSpeak ? "active" : ""}`,
          onClick: onToggleAutoSpeak,
          title: "Bacakan jawaban AI secara otomatis (Text-to-Speech)",
        },
        h(Icon, { name: autoSpeak ? "volume" : "volumeOff", size: 16 }),
        h("span", { className: "hide-mobile" }, autoSpeak ? "Suara Aktif" : "Suara")
      ),

      // Dark / Light Theme Toggle
      h(
        "button",
        {
          type: "button",
          className: "icon-btn",
          onClick: onToggleTheme,
          title: theme === "dark" ? "Ubah ke Tema Terang (Light Mode)" : "Ubah ke Tema Gelap (Dark Mode)",
        },
        h(Icon, { name: theme === "dark" ? "sun" : "moon", size: 17 })
      ),

      // Settings Modal Trigger
      h(
        "button",
        {
          type: "button",
          className: "icon-btn",
          onClick: onOpenSettings,
          title: "Pengaturan Bintang AI",
        },
        h(Icon, { name: "settings", size: 17 })
      )
    )
  );
}
