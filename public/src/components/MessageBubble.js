/**
 * Chat Message Bubble Component for Bintang AI.
 * Renders user prompts and Bintang AI responses with:
 * - Live Tool Status indicator (Google Search, Maps, URL Context, Python, Nano Banana)
 * - Generated AI Images / Designs with 1-click PNG & SVG download
 * - Markdown, syntax-highlighted code & interactive Live HTML/Web Preview
 * - Clickable Web & Maps Grounding Citations
 * - 1-Click Smart Action Cards (Gmail, Google Calendar, Maps, YouTube, Shopping, Tasks, Reminders)
 * - Universal File Export Bar (Editable PDF, Word .docx, Excel .xlsx, CSV, ZIP, Markdown)
 */

import { h, useState } from "../lib/react-htm.js";
import { BintangStarIcon, Icon } from "./StarLogo.js";
import { MarkdownContent, extractSmartActions } from "../utils/markdown.js";
import {
  exportToDocx,
  exportToXlsx,
  exportToCsv,
  exportToMarkdown,
  exportToZip,
  downloadImageAsPng,
  buildSmartActionUrl,
} from "../utils/fileExporter.js";

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const ACTION_ICONS = {
  gmail: "✉️",
  calendar: "📅",
  maps: "🗺️",
  youtube: "▶️",
  ytmusic: "🎵",
  shopping: "🛒",
  flights: "✈️",
  hotels: "🏨",
  task: "✅",
  reminder: "⏰",
};

export function MessageBubble({
  message,
  conversationTitle,
  userName = "Teman",
  isVerifiedOwner = false,
  isLastAssistant,
  isStreaming,
  toolStatus,
  isSpeaking,
  onSpeak,
  onRegenerate,
  onOpenPdfStudio,
  onSaveTasksFromAction,
  onSaveReminderFromAction,
  onNotify,
}) {
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [brokenImgIdx, setBrokenImgIdx] = useState({});

  const isUser = message.role === "user";
  const allAttachments = message.attachments || [];
  const userMediaAtts = allAttachments.filter(
    (a) => a.kind !== "generated_image" && a.kind !== "citation"
  );
  const generatedImages = allAttachments.filter((a) => a.kind === "generated_image");
  const citations = allAttachments.filter((a) => a.kind === "citation" && a.url);

  const cleanName = isVerifiedOwner ? "Alif" : (userName || "Teman").trim() || "Kamu";
  const userInitial = isVerifiedOwner ? "👑" : cleanName.charAt(0).toUpperCase();

  const { cleanedText, actions: smartActions } = isUser
    ? { cleanedText: message.content || "", actions: [] }
    : extractSmartActions(message.content || "");

  const docTitle = conversationTitle || "Dokumen Bintang AI";

  const handleCopyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(cleanedText || "");
      setCopied(true);
      if (onNotify) onNotify("Jawaban berhasil disalin ke clipboard.");
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {
      if (onNotify) onNotify("Gagal menyalin teks.");
    }
  };

  const handleSmartActionClick = (act) => {
    const type = String(act.type || "").toLowerCase();
    if (type === "task") {
      if (onSaveTasksFromAction) onSaveTasksFromAction(act);
      return;
    }
    if (type === "reminder") {
      if (onSaveReminderFromAction) onSaveReminderFromAction(act);
      return;
    }
    const url = buildSmartActionUrl(act);
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return h(
    "div",
    { className: `msg-row ${isUser ? "user" : "assistant"}` },
    h(
      "div",
      {
        className: `msg-avatar ${isUser ? "user" : "ai"} ${
          isUser && isVerifiedOwner ? "owner-gold-avatar" : ""
        }`,
      },
      isUser ? userInitial : h(BintangStarIcon, { size: 21 })
    ),
    h(
      "div",
      { className: "msg-body-col" },
      h(
        "div",
        { className: "msg-sender-line" },
        h("span", null, isUser ? cleanName : "Bintang AI"),
        isUser && isVerifiedOwner
          ? h("span", { className: "owner-gold-badge" }, "👑 OWNER")
          : null,
        !isUser && message.model
          ? h("span", { className: "msg-model-tag" }, message.model)
          : null
      ),

      // User Uploaded Attachments (Images & Documents)
      userMediaAtts.length > 0
        ? h(
            "div",
            { className: "msg-attachments" },
            userMediaAtts.map((att, idx) =>
              att.kind === "image" && att.preview_url
                ? h("img", {
                    key: idx,
                    src: att.preview_url,
                    alt: att.name,
                    className: "msg-att-image",
                  })
                : h(
                    "div",
                    { key: idx, className: "msg-att-doc" },
                    h(Icon, { name: "file", size: 15 }),
                    h(
                      "span",
                      null,
                      att.name,
                      att.size ? ` (${formatFileSize(att.size)})` : ""
                    )
                  )
            )
          )
        : null,

      // Bubble Content
      h(
        "div",
        { className: "msg-bubble" },
        // Live Tool Status Pill while streaming
        !isUser && isLastAssistant && isStreaming && toolStatus
          ? h("div", { className: "live-tool-pill" }, toolStatus)
          : null,

        // Generated AI Images / Visual Artwork Cards
        !isUser && generatedImages.length > 0
          ? h(
              "div",
              { className: "gen-images-grid" },
              generatedImages.map((img, idx) =>
                h(
                  "div",
                  { key: idx, className: "gen-image-card" },
                  brokenImgIdx[idx]
                    ? h(
                        "div",
                        {
                          style: {
                            padding: "26px 18px",
                            textAlign: "center",
                            color: "#a8b6d8",
                            fontSize: "0.84rem",
                          },
                        },
                        "⚠️ Pratinjau gambar versi lama tidak dapat dimuat. Ketuk tombol ",
                        h("strong", null, "Buat Ulang"),
                        " di bawah pesan ini untuk merender foto/gambar AI baru!"
                      )
                    : h("img", {
                        src: img.preview_url,
                        alt: "Gambar Bintang AI",
                        className: "gen-image-preview",
                        onError: () =>
                          setBrokenImgIdx((prev) => ({ ...prev, [idx]: true })),
                      }),
                  h(
                    "div",
                    { className: "gen-image-bar" },
                    h("span", { className: "gen-image-label" }, "🎨 Hasil Gambar Bintang AI"),
                    !brokenImgIdx[idx]
                      ? h(
                          "div",
                          { style: { display: "flex", gap: "6px" } },
                          h(
                            "button",
                            {
                              type: "button",
                              className: "copy-code-btn",
                              onClick: async () => {
                                try {
                                  await downloadImageAsPng(
                                    img.preview_url,
                                    img.name || `bintang_gambar_${idx + 1}`
                                  );
                                  if (onNotify) onNotify("Gambar berhasil diunduh!");
                                } catch (err) {
                                  if (onNotify) onNotify(err.message);
                                }
                              },
                            },
                            "⬇ Unduh Gambar"
                          )
                        )
                      : null
                  )
                )
              )
            )
          : null,

        isUser
          ? message.content
          : cleanedText
          ? h(MarkdownContent, { content: cleanedText })
          : generatedImages.length > 0
          ? null
          : h(
              "div",
              { className: "thinking-dots", title: "Bintang AI sedang berpikir…" },
              h("span", null),
              h("span", null),
              h("span", null)
            ),

        // Grounding Web & Google Maps Source Citations
        !isUser && citations.length > 0
          ? h(
              "div",
              { className: "citations-strip" },
              h("span", { className: "citations-label" }, "🌐 Sumber:"),
              citations.map((c, idx) =>
                h(
                  "a",
                  {
                    key: idx,
                    href: c.url,
                    target: "_blank",
                    rel: "noopener noreferrer",
                    className: "citation-chip",
                    title: c.url,
                  },
                  c.title || "Sumber Web"
                )
              )
            )
          : null,

        // 1-Click Smart Action Buttons (Gmail, Calendar, Maps, YouTube, Shopping, Tasks, Reminders)
        !isUser && smartActions.length > 0
          ? h(
              "div",
              { className: "smart-actions-bar" },
              smartActions.map((act, idx) => {
                const t = String(act.type || "").toLowerCase();
                const iconEmoji = ACTION_ICONS[t] || "⚡";
                return h(
                  "button",
                  {
                    key: idx,
                    type: "button",
                    className: "smart-action-btn",
                    onClick: () => handleSmartActionClick(act),
                  },
                  h("span", null, iconEmoji),
                  h("span", null, act.label || "Buka Aksi Pintar")
                );
              })
            )
          : null
      ),

      // Assistant Action Toolbar (Copy, Speak TTS, Download File Menu, Regenerate)
      !isUser && (cleanedText || generatedImages.length > 0)
        ? h(
            "div",
            { className: "msg-toolbar" },
            cleanedText
              ? h(
                  "button",
                  {
                    type: "button",
                    className: "msg-tool-btn",
                    onClick: handleCopyAnswer,
                    title: "Salin jawaban",
                  },
                  h(Icon, { name: copied ? "check" : "copy", size: 14 }),
                  h("span", null, copied ? "Tersalin" : "Salin")
                )
              : null,
            cleanedText
              ? h(
                  "button",
                  {
                    type: "button",
                    className: `msg-tool-btn ${isSpeaking ? "speaking" : ""}`,
                    onClick: () => onSpeak(message.id, cleanedText),
                    title: isSpeaking ? "Hentikan pembacaan suara" : "Bacakan jawaban (TTS)",
                  },
                  h(Icon, { name: isSpeaking ? "stop" : "volume", size: 14 }),
                  h("span", null, isSpeaking ? "Berhenti" : "Bacakan")
                )
              : null,
            cleanedText
              ? h(
                  "button",
                  {
                    type: "button",
                    className: `msg-tool-btn ${exportOpen ? "speaking" : ""}`,
                    onClick: () => setExportOpen((v) => !v),
                    title: "Unduh sebagai PDF (Bisa Diedit), Word (.docx), Excel (.xlsx), CSV, atau ZIP",
                  },
                  h(Icon, { name: "download", size: 14 }),
                  h("span", null, "Unduh File ▾")
                )
              : null,
            isLastAssistant && !isStreaming
              ? h(
                  "button",
                  {
                    type: "button",
                    className: "msg-tool-btn",
                    onClick: onRegenerate,
                    title: "Buat ulang jawaban",
                  },
                  h(Icon, { name: "refresh", size: 14 }),
                  h("span", null, "Buat Ulang")
                )
              : null
          )
        : null,

      // Expandable File Download Strip (PDF Editable, DOCX, XLSX, CSV, ZIP, MD)
      !isUser && exportOpen && cleanedText
        ? h(
            "div",
            { className: "file-export-strip" },
            h(
              "button",
              {
                type: "button",
                className: "export-pill-btn primary",
                onClick: () => {
                  onOpenPdfStudio(docTitle, cleanedText);
                  setExportOpen(false);
                },
              },
              "📝 Edit & Simpan PDF"
            ),
            h(
              "button",
              {
                type: "button",
                className: "export-pill-btn",
                onClick: () => {
                  exportToDocx(docTitle, cleanedText);
                  if (onNotify) onNotify("File Word (.docx) berhasil diunduh!");
                },
              },
              "📘 Word (.docx)"
            ),
            h(
              "button",
              {
                type: "button",
                className: "export-pill-btn",
                onClick: () => {
                  exportToXlsx(docTitle, cleanedText);
                  if (onNotify) onNotify("File Excel (.xlsx) berhasil diunduh!");
                },
              },
              "📗 Excel (.xlsx)"
            ),
            h(
              "button",
              {
                type: "button",
                className: "export-pill-btn",
                onClick: () => {
                  exportToCsv(docTitle, cleanedText);
                  if (onNotify) onNotify("File CSV (.csv) berhasil diunduh!");
                },
              },
              "📊 CSV"
            ),
            h(
              "button",
              {
                type: "button",
                className: "export-pill-btn",
                onClick: () => {
                  exportToZip(docTitle, cleanedText);
                  if (onNotify) onNotify("Paket ZIP (.zip) berhasil diunduh!");
                },
              },
              "📦 ZIP"
            ),
            h(
              "button",
              {
                type: "button",
                className: "export-pill-btn",
                onClick: () => {
                  exportToMarkdown(docTitle, cleanedText);
                  if (onNotify) onNotify("File Markdown (.md) berhasil diunduh!");
                },
              },
              "📄 Markdown"
            )
          )
        : null
    )
  );
}
