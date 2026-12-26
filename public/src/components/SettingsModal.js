/**
 * Settings Modal Component for Bintang AI.
 * Inspired by the futuristic Star.AI settings panel:
 * - Owner Identity Card (Alif)
 * - Dark / Light Theme selector
 * - Gemini Model & Language preference
 * - Voice Input & Text-to-Speech settings (Browser vs Gemini 3.8 Neural TTS)
 * - Write-only Server-Side Secret (`.env`) provisioning (NEVER displays any API Key)
 * - Clear Conversation History
 */

import { h, useState } from "../lib/react-htm.js";
import { BintangStarIcon, Icon } from "./StarLogo.js";

export function SettingsModal({
  isOpen,
  onClose,
  userName,
  onChangeUserName,
  isVerifiedOwner = false,
  onOpenOwnerModal,
  theme,
  onSetTheme,
  models,
  selectedModel,
  onSelectModel,
  language,
  onSelectLanguage,
  speechLang,
  onSelectSpeechLang,
  ttsEngine,
  onSelectTtsEngine,
  speechRate,
  onChangeSpeechRate,
  apiConfigured,
  engineName,
  onSaveApiKey,
  onClearAllHistory,
}) {
  const [secretInput, setSecretInput] = useState("");
  const [savingSecret, setSavingSecret] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  if (!isOpen) return null;

  const handleSecretSubmit = async (e) => {
    e.preventDefault();
    const trimmed = secretInput.trim();
    if (!trimmed) return;
    setSavingSecret(true);
    try {
      await onSaveApiKey(trimmed);
      // Immediately purge input from memory so it never lingers in DOM state
      setSecretInput("");
    } finally {
      setSavingSecret(false);
    }
  };

  const isLocalAdmin =
    window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";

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
      { className: "settings-modal", role: "dialog", "aria-modal": "true" },
      // Modal Header
      h(
        "div",
        { className: "modal-header" },
        h(
          "div",
          { className: "modal-title" },
          h(BintangStarIcon, { size: 24 }),
          h("span", null, "Pengaturan Bintang AI")
        ),
        h(
          "button",
          { type: "button", className: "icon-btn", onClick: onClose, title: "Tutup" },
          h(Icon, { name: "close", size: 18 })
        )
      ),

      // User Profile & Creator Identity Section
      h(
        "div",
        { className: "settings-group" },
        h("div", { className: "settings-group-title" }, "Profil Pengguna & Identitas AI"),
        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            null,
            h("div", { className: "setting-label" }, "Nama Panggilan Kamu"),
            h(
              "div",
              { className: "setting-hint" },
              "Bintang AI akan menyapa sesuai nama yang kamu isi di sini"
            )
          ),
          h("input", {
            type: "text",
            maxLength: 32,
            className: "secret-input setting-name-input",
            placeholder: "Masukkan namamu…",
            value: userName || "",
            onChange: (e) => onChangeUserName(e.target.value),
          })
        ),
        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            { className: "owner-left" },
            h("div", { className: `owner-avatar ${isVerifiedOwner ? "gold" : ""}` }, "👑"),
            h(
              "div",
              null,
              h(
                "div",
                { className: "setting-label" },
                isVerifiedOwner
                  ? "Mode Owner Resmi Aktif (Bos Alif)"
                  : "Bintang AI — Created by Alif"
              ),
              h(
                "div",
                { className: "setting-hint" },
                isVerifiedOwner
                  ? "Anda masuk sebagai Pencipta & Pemilik sah Bintang AI"
                  : "Punya akses pemilik? Login untuk membuka Panel Kontrol Owner"
              )
            )
          ),
          h(
            "button",
            {
              type: "button",
              className: "owner-gold-btn compact",
              onClick: onOpenOwnerModal,
            },
            isVerifiedOwner ? "👑 Panel Owner" : "👑 Login Owner"
          )
        )
      ),

      // Appearance & Language
      h(
        "div",
        { className: "settings-group" },
        h("div", { className: "settings-group-title" }, "Tampilan & Bahasa"),

        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            null,
            h("div", { className: "setting-label" }, "Tema Aplikasi"),
            h("div", { className: "setting-hint" }, "Pilih nuansa kosmik gelap atau kristal terang")
          ),
          h(
            "div",
            { className: "theme-segmented" },
            h(
              "button",
              {
                type: "button",
                className: `theme-seg-btn ${theme === "dark" ? "active" : ""}`,
                onClick: () => onSetTheme("dark"),
              },
              "🌙 Gelap"
            ),
            h(
              "button",
              {
                type: "button",
                className: `theme-seg-btn ${theme === "light" ? "active" : ""}`,
                onClick: () => onSetTheme("light"),
              },
              "☀️ Terang"
            )
          )
        ),

        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            null,
            h("div", { className: "setting-label" }, "Model Kecerdasan Gemini"),
            h("div", { className: "setting-hint" }, "Otak utama Bintang AI untuk penalaran & multimodal")
          ),
          h(
            "select",
            {
              className: "model-select",
              value: selectedModel,
              onChange: (e) => onSelectModel(e.target.value),
            },
            (models || []).map((m) =>
              h("option", { key: m.id, value: m.id }, `${m.name} (${m.badge})`)
            )
          )
        ),

        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            null,
            h("div", { className: "setting-label" }, "Bahasa Respons Utama"),
            h("div", { className: "setting-hint" }, "Bintang AI tetap memahami Indonesia & Inggris")
          ),
          h(
            "select",
            {
              className: "model-select",
              value: language,
              onChange: (e) => onSelectLanguage(e.target.value),
            },
            h("option", { value: "id" }, "Bahasa Indonesia (Utama)"),
            h("option", { value: "bilingual" }, "Adaptif Bilingual (ID & EN)"),
            h("option", { value: "en" }, "English")
          )
        )
      ),

      // Voice Input & Text-to-Speech
      h(
        "div",
        { className: "settings-group" },
        h("div", { className: "settings-group-title" }, "Suara (Voice Input & Text-to-Speech)"),

        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            null,
            h("div", { className: "setting-label" }, "Bahasa Mikrofon & Pembacaan"),
            h("div", { className: "setting-hint" }, "Digunakan saat mendikte suara & membacakan jawaban")
          ),
          h(
            "select",
            {
              className: "model-select",
              value: speechLang,
              onChange: (e) => onSelectSpeechLang(e.target.value),
            },
            h("option", { value: "id-ID" }, "Indonesia (id-ID)"),
            h("option", { value: "en-US" }, "English (en-US)")
          )
        ),

        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            null,
            h("div", { className: "setting-label" }, "Mesin Text-to-Speech (TTS)"),
            h("div", { className: "setting-hint" }, "Suara instan browser atau Gemini 3.8 Neural TTS")
          ),
          h(
            "select",
            {
              className: "model-select",
              value: ttsEngine,
              onChange: (e) => onSelectTtsEngine(e.target.value),
            },
            h("option", { value: "browser" }, "Browser Web Speech (Instan)"),
            h("option", { value: "gemini" }, "Gemini 3.8 Neural TTS (Server)")
          )
        ),

        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            null,
            h("div", { className: "setting-label" }, `Kecepatan Bicara (${speechRate.toFixed(1)}x)`),
            h("div", { className: "setting-hint" }, "Atur tempo pembacaan jawaban AI")
          ),
          h("input", {
            type: "range",
            min: "0.7",
            max: "1.5",
            step: "0.1",
            value: speechRate,
            onChange: (e) => onChangeSpeechRate(parseFloat(e.target.value)),
          })
        )
      ),

      // Server-Side API Key Security Section
      h(
        "div",
        { className: "settings-group" },
        h("div", { className: "settings-group-title" }, "Keamanan Server-Side Secret (Gemini API)"),
        h(
          "div",
          { className: "secret-box" },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" } },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "8px" } },
              h("span", { className: `status-dot ${apiConfigured ? "" : "warn"}` }),
              h(
                "span",
                { className: "setting-label" },
                apiConfigured
                  ? "GEMINI_API_KEY Tersimpan Aman di Server"
                  : "GEMINI_API_KEY Belum Dikonfigurasi"
              )
            ),
            h("span", { className: "msg-model-tag" }, engineName || "Interactions API")
          ),
          h(
            "div",
            { className: "setting-hint" },
            "Demi keamanan, API Key disimpan eksklusif di file `.env` sisi server dan tidak pernah dikirim atau ditampilkan di frontend."
          ),
          isLocalAdmin
            ? h(
                "form",
                { className: "secret-input-row", onSubmit: handleSecretSubmit },
                h("input", {
                  type: "password",
                  autoComplete: "off",
                  className: "secret-input",
                  placeholder: apiConfigured
                    ? "Masukkan key baru untuk memperbarui server .env…"
                    : "Tempel GEMINI_API_KEY untuk disimpan ke server .env…",
                  value: secretInput,
                  onChange: (e) => setSecretInput(e.target.value),
                }),
                h(
                  "button",
                  {
                    type: "submit",
                    className: "primary-btn",
                    disabled: savingSecret || !secretInput.trim(),
                  },
                  savingSecret ? "Menyimpan…" : "Simpan di Server"
                )
              )
            : h(
                "div",
                { className: "setting-hint" },
                "🔒 Konfigurasi API Key dikunci hanya untuk perangkat pemilik (Alif)."
              )
        )
      ),

      // Data Management
      h(
        "div",
        { className: "settings-group" },
        h("div", { className: "settings-group-title" }, "Manajemen Data Percakapan"),
        h(
          "div",
          { className: "setting-row" },
          h(
            "div",
            null,
            h("div", { className: "setting-label" }, "Bersihkan Seluruh Riwayat"),
            h("div", { className: "setting-hint" }, "Hapus semua percakapan tersimpan dari database lokal")
          ),
          confirmClear
            ? h(
                "div",
                { style: { display: "flex", gap: "6px" } },
                h(
                  "button",
                  {
                    type: "button",
                    className: "danger-btn",
                    onClick: () => {
                      setConfirmClear(false);
                      onClearAllHistory();
                    },
                  },
                  "Ya, Hapus Semua"
                ),
                h(
                  "button",
                  {
                    type: "button",
                    className: "pill-toggle-btn",
                    onClick: () => setConfirmClear(false),
                  },
                  "Batal"
                )
              )
            : h(
                "button",
                {
                  type: "button",
                  className: "danger-btn",
                  onClick: () => setConfirmClear(true),
                },
                "Hapus Semua"
              )
        )
      )
    )
  );
}
