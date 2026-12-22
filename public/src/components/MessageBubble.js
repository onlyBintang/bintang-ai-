/**
 * Chat Message Bubble Component for Bintang AI.
 * Renders user prompts (with image/document previews) and Bintang AI responses
 * (with Markdown, syntax-highlighted code, Copy Answer, Text-to-Speech, and Regenerate).
 */

import { h, useState } from "../lib/react-htm.js";
import { BintangStarIcon, Icon } from "./StarLogo.js";
import { MarkdownContent } from "../utils/markdown.js";

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MessageBubble({
  message,
  userName = "Alif",
  isLastAssistant,
  isStreaming,
  isSpeaking,
  onSpeak,
  onRegenerate,
  onNotify,
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const attachments = message.attachments || [];
  const cleanName = (userName || "Alif").trim() || "Kamu";
  const userInitial = cleanName.charAt(0).toUpperCase();

  const handleCopyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(message.content || "");
      setCopied(true);
      if (onNotify) onNotify("Jawaban berhasil disalin ke clipboard.");
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {
      if (onNotify) onNotify("Gagal menyalin teks.");
    }
  };

  return h(
    "div",
    { className: `msg-row ${isUser ? "user" : "assistant"}` },
    h(
      "div",
      { className: `msg-avatar ${isUser ? "user" : "ai"}` },
      isUser ? userInitial : h(BintangStarIcon, { size: 21 })
    ),
    h(
      "div",
      { className: "msg-body-col" },
      h(
        "div",
        { className: "msg-sender-line" },
        h("span", null, isUser ? cleanName : "Bintang AI"),
        !isUser && message.model
          ? h("span", { className: "msg-model-tag" }, message.model)
          : null
      ),

      // Attachments display (Images & Documents)
      attachments.length > 0
        ? h(
            "div",
            { className: "msg-attachments" },
            attachments.map((att, idx) =>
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
        isUser
          ? message.content
          : message.content
          ? h(MarkdownContent, { content: message.content })
          : h(
              "div",
              { className: "thinking-dots", title: "Bintang AI sedang berpikir…" },
              h("span", null),
              h("span", null),
              h("span", null)
            )
      ),

      // Assistant Action Toolbar (Copy, Speak TTS, Regenerate)
      !isUser && message.content
        ? h(
            "div",
            { className: "msg-toolbar" },
            h(
              "button",
              {
                type: "button",
                className: "msg-tool-btn",
                onClick: handleCopyAnswer,
                title: "Salin jawaban",
              },
              h(Icon, { name: copied ? "check" : "copy", size: 14 }),
              h("span", null, copied ? "Tersalin" : "Salin")
            ),
            h(
              "button",
              {
                type: "button",
                className: `msg-tool-btn ${isSpeaking ? "speaking" : ""}`,
                onClick: () => onSpeak(message.id, message.content),
                title: isSpeaking ? "Hentikan pembacaan suara" : "Bacakan jawaban (Text-to-Speech)",
              },
              h(Icon, { name: isSpeaking ? "stop" : "volume", size: 14 }),
              h("span", null, isSpeaking ? "Berhenti" : "Bacakan")
            ),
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
        : null
    )
  );
}
