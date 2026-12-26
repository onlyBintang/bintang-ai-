/**
 * Owner Authentication & Admin Control Dashboard Modal for Bintang AI.
 * - Logged out: Secure password login form (verified server-side via PBKDF2-SHA256).
 * - Logged in: Exclusive Owner Dashboard for Alif (live server stats, global announcement banner,
 *   visitor default model configuration, and 1-click Owner logout).
 */

import { h, useState, useEffect } from "../lib/react-htm.js";
import { Icon } from "./StarLogo.js";
import {
  loginOwnerRequest,
  fetchOwnerStats,
  saveOwnerGlobalSettings,
  setOwnerToken,
} from "../services/api.js";

export function OwnerModal({
  isOpen,
  onClose,
  isVerifiedOwner,
  onOwnerAuthChanged,
  models,
  announcement,
  onAnnouncementUpdated,
  onNotify,
}) {
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState("");

  // Dashboard state when logged in
  const [stats, setStats] = useState(null);
  const [engineInfo, setEngineInfo] = useState("");
  const [draftAnnounce, setDraftAnnounce] = useState(announcement || "");
  const [draftDefaultModel, setDraftDefaultModel] = useState("gemini-4-hydrogen");
  const [savingAdmin, setSavingAdmin] = useState(false);

  useEffect(() => {
    setDraftAnnounce(announcement || "");
  }, [announcement]);

  useEffect(() => {
    if (isOpen && isVerifiedOwner) {
      (async () => {
        try {
          const data = await fetchOwnerStats();
          setStats(data.stats || null);
          setEngineInfo(data.engine || "Interactions API");
          if (data.announcement !== undefined) setDraftAnnounce(data.announcement);
          if (data.default_model) setDraftDefaultModel(data.default_model);
        } catch (_) {}
      })();
    }
  }, [isOpen, isVerifiedOwner]);

  if (!isOpen) return null;

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!password.trim()) return;
    setLoading(true);
    setErrorText("");
    try {
      const res = await loginOwnerRequest(password.trim());
      setPassword("");
      onOwnerAuthChanged(true, res.owner_name || "Alif");
      if (onNotify) onNotify("👑 Selamat datang kembali, Bos Alif! Mode Owner resmi aktif.");
    } catch (err) {
      setErrorText(err.message || "Password Owner tidak sesuai.");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveGlobal = async (e) => {
    e.preventDefault();
    setSavingAdmin(true);
    try {
      const res = await saveOwnerGlobalSettings({
        announcement: draftAnnounce,
        default_model: draftDefaultModel,
      });
      if (onAnnouncementUpdated) onAnnouncementUpdated(res.announcement || "");
      if (onNotify) onNotify("👑 Pengaturan global Owner berhasil diperbarui!");
    } catch (err) {
      if (onNotify) onNotify(err.message);
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleLogout = () => {
    setOwnerToken("");
    onOwnerAuthChanged(false, "");
    if (onNotify) onNotify("Anda telah keluar dari sesi Owner.");
    onClose();
  };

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
      {
        className: "settings-modal owner-modal",
        role: "dialog",
        "aria-modal": "true",
      },
      h(
        "div",
        { className: "modal-header" },
        h(
          "div",
          { className: "modal-title" },
          h("span", { style: { fontSize: "1.3rem" } }, "👑"),
          h(
            "span",
            null,
            isVerifiedOwner ? "Panel Kontrol Owner — Alif" : "Login Owner Bintang AI"
          )
        ),
        h(
          "button",
          { type: "button", className: "icon-btn", onClick: onClose, title: "Tutup" },
          h(Icon, { name: "close", size: 18 })
        )
      ),

      !isVerifiedOwner
        ? h(
            "form",
            { className: "owner-login-form", onSubmit: handleLoginSubmit },
            h(
              "div",
              { className: "owner-crown-hero" },
              h("div", { className: "owner-crown-circle" }, "👑"),
              h("div", { className: "setting-label" }, "Verifikasi Pencipta & Pemilik (Alif)"),
              h(
                "div",
                { className: "setting-hint", style: { maxWidth: "380px" } },
                "Masukkan password rahasia Owner untuk mengaktifkan lencana 👑 OWNER, pengenalan personal Bintang AI, dan Panel Kontrol Admin."
              )
            ),

            h(
              "div",
              { className: "owner-pwd-wrap" },
              h("input", {
                type: showPwd ? "text" : "password",
                autoFocus: true,
                autoComplete: "current-password",
                className: "secret-input owner-pwd-input",
                placeholder: "Masukkan Password Owner…",
                value: password,
                onChange: (e) => {
                  setPassword(e.target.value);
                  if (errorText) setErrorText("");
                },
              }),
              h(
                "button",
                {
                  type: "button",
                  className: "owner-eye-btn",
                  onClick: () => setShowPwd((v) => !v),
                  title: showPwd ? "Sembunyikan password" : "Lihat password",
                },
                showPwd ? "🙈" : "👁️"
              )
            ),

            errorText
              ? h("div", { className: "owner-error-box" }, `⚠️ ${errorText}`)
              : null,

            h(
              "button",
              {
                type: "submit",
                className: "owner-gold-btn",
                disabled: loading || !password.trim(),
              },
              loading ? "Memverifikasi…" : "👑 Masuk sebagai Owner (Alif)"
            ),

            h(
              "div",
              { className: "setting-hint", style: { textAlign: "center", fontSize: "0.72rem" } },
              "🔒 Dilindungi enkripsi PBKDF2-SHA256 & Anti-Peniru Server-Side"
            )
          )
        : h(
            "div",
            { className: "owner-dashboard" },
            // Verified Banner
            h(
              "div",
              { className: "owner-verified-banner" },
              h(
                "div",
                null,
                h("div", { className: "setting-label" }, "👑 Sesi Owner Resmi Aktif — Halo Bos Alif!"),
                h(
                  "div",
                  { className: "setting-hint" },
                  "Bintang AI kini mengenali Anda secara eksklusif sebagai Pencipta & Pemilik sah."
                )
              ),
              h("span", { className: "owner-gold-badge" }, "VERIFIED OWNER")
            ),

            // Live Server Stats
            h(
              "div",
              { className: "owner-stats-grid" },
              h(
                "div",
                { className: "owner-stat-card" },
                h("div", { className: "owner-stat-num" }, stats ? stats.total_conversations : "…"),
                h("div", { className: "owner-stat-lbl" }, "Total Chat")
              ),
              h(
                "div",
                { className: "owner-stat-card" },
                h("div", { className: "owner-stat-num" }, stats ? stats.total_messages : "…"),
                h("div", { className: "owner-stat-lbl" }, "Total Pesan")
              ),
              h(
                "div",
                { className: "owner-stat-card" },
                h("div", { className: "owner-stat-num" }, stats ? stats.unique_visitors : "…"),
                h("div", { className: "owner-stat-lbl" }, "Pengunjung")
              ),
              h(
                "div",
                { className: "owner-stat-card" },
                h(
                  "div",
                  { className: "owner-stat-num", style: { fontSize: "0.78rem" } },
                  engineInfo || "Gemini v1beta"
                ),
                h("div", { className: "owner-stat-lbl" }, "Mesin Server")
              )
            ),

            // Global Settings Form (Announcement & Default Model)
            h(
              "form",
              { className: "settings-group", onSubmit: handleSaveGlobal },
              h("div", { className: "settings-group-title" }, "Kontrol Web Global (Pengumuman & Model)"),
              h(
                "div",
                { className: "secret-box" },
                h("div", { className: "setting-label" }, "📢 Banner Pengumuman di Atas Web"),
                h(
                  "div",
                  { className: "setting-hint" },
                  "Tampilkan pesan sambutan/info dari Alif untuk seluruh pengunjung (kosongkan untuk menyembunyikan)."
                ),
                h("input", {
                  type: "text",
                  maxLength: 240,
                  className: "secret-input",
                  style: { fontFamily: "inherit", fontSize: "16px" },
                  placeholder: "Contoh: ✨ Selamat datang di Bintang AI v2.5 buatan Alif!",
                  value: draftAnnounce,
                  onChange: (e) => setDraftAnnounce(e.target.value),
                }),
                h(
                  "div",
                  { className: "setting-label", style: { marginTop: "6px" } },
                  "🧠 Model Default untuk Pengunjung"
                ),
                h(
                  "select",
                  {
                    className: "model-select",
                    style: { width: "100%", fontSize: "16px" },
                    value: draftDefaultModel,
                    onChange: (e) => setDraftDefaultModel(e.target.value),
                  },
                  (models || []).map((m) =>
                    h("option", { key: m.id, value: m.id }, `${m.name} (${m.badge || "Aktif"})`)
                  )
                ),
                h(
                  "button",
                  { type: "submit", className: "owner-gold-btn", disabled: savingAdmin },
                  savingAdmin ? "Menyimpan…" : "💾 Simpan Pengaturan Owner"
                )
              )
            ),

            // Logout Owner Button
            h(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" } },
              h(
                "span",
                { className: "setting-hint" },
                "Ingin kembali ke tampilan pengunjung biasa?"
              ),
              h(
                "button",
                { type: "button", className: "danger-btn", onClick: handleLogout },
                "🚪 Logout Owner"
              )
            )
          )
    )
  );
}
