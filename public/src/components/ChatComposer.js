/**
 * Chat Composer Component for Bintang AI.
 * Supports auto-resizing text input, file/image upload button, drag-and-drop & clipboard paste,
 * active mode chips, live Voice Input microphone, and Send / Stop Streaming actions.
 */

import { h, useRef, useState, useEffect } from "../lib/react-htm.js";
import { Icon } from "./StarLogo.js";
import { CAPABILITY_MODES } from "./WelcomeView.js";

const ACCEPTED_FILES =
  "image/*,.pdf,.txt,.md,.csv,.json,.py,.js,.jsx,.ts,.tsx,.html,.css,.cpp,.c,.h,.java,.go,.rs,.php,.sql,.xml,.yaml,.yml,.log";

export function ChatComposer({
  inputText,
  onInputChange,
  interimSpeech,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  activeMode,
  onSelectMode,
  webSearch,
  onToggleWebSearch,
  hasLocation,
  onRequestLocation,
  isListening,
  onToggleListening,
  isStreaming,
  onSend,
  onStopStreaming,
}) {
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);

  const displayValue = interimSpeech
    ? `${inputText}${inputText && !inputText.endsWith(" ") ? " " : ""}${interimSpeech}`
    : inputText;

  // Auto-resize textarea smoothly (reset to single-line height when empty so iOS WebKit doesn't inflate height from placeholder)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!displayValue) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [displayValue]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (inputText.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles = [];
    for (const item of items) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      onAddFiles(pastedFiles);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer?.files?.length) {
      onAddFiles(Array.from(e.dataTransfer.files));
    }
  };

  const canSend = !isStreaming && (Boolean(inputText.trim()) || attachments.length > 0);

  return h(
    "div",
    { className: "composer-outer" },
    h(
      "div",
      {
        className: `composer-box ${dragActive ? "drag-active" : ""}`,
        onDragOver: (e) => {
          e.preventDefault();
          setDragActive(true);
        },
        onDragLeave: () => setDragActive(false),
        onDrop: handleDrop,
      },

      // Attachment Preview Chips
      attachments.length > 0
        ? h(
            "div",
            { className: "composer-attachments" },
            attachments.map((att) =>
              h(
                "div",
                { key: att.id, className: "att-chip" },
                att.kind === "image" && att.preview_url
                  ? h("img", { src: att.preview_url, alt: att.name, className: "att-thumb" })
                  : h(
                      "div",
                      { className: "att-file-badge" },
                      (att.name.split(".").pop() || "DOC").slice(0, 4).toUpperCase()
                    ),
                h("span", { className: "att-name", title: att.name }, att.name),
                h(
                  "button",
                  {
                    type: "button",
                    className: "att-remove-btn",
                    onClick: () => onRemoveAttachment(att.id),
                    title: "Hapus lampiran",
                  },
                  "×"
                )
              )
            )
          )
        : null,

      // Main Input Row
      h(
        "div",
        { className: "composer-main-row" },
        // Hidden File Input
        h("input", {
          ref: fileInputRef,
          type: "file",
          multiple: true,
          accept: ACCEPTED_FILES,
          style: { display: "none" },
          onChange: (e) => {
            if (e.target.files?.length) {
              onAddFiles(Array.from(e.target.files));
              e.target.value = "";
            }
          },
        }),

        // Upload Image & Document Button
        h(
          "button",
          {
            type: "button",
            className: "comp-btn",
            onClick: () => fileInputRef.current?.click(),
            title: "Upload Gambar (PNG/JPG/WEBP) atau Dokumen (PDF/Kode/Teks)",
          },
          h(Icon, { name: "paperclip", size: 18 })
        ),

        // Auto-resizing Textarea
        h("textarea", {
          ref: textareaRef,
          rows: 1,
          className: "composer-textarea",
          placeholder: isListening
            ? "Mendengarkan suara Anda…"
            : "Tanya apa saja pada Bintang AI…",
          value: displayValue,
          onChange: (e) => onInputChange(e.target.value),
          onKeyDown: handleKeyDown,
          onPaste: handlePaste,
        }),

        h(
          "div",
          { className: "composer-actions" },
          // Voice Input Button
          h(
            "button",
            {
              type: "button",
              className: `comp-btn ${isListening ? "listening" : ""}`,
              onClick: onToggleListening,
              title: isListening ? "Hentikan input suara" : "Bicara dengan Bintang AI (Voice Input)",
            },
            h(Icon, { name: "mic", size: 18 })
          ),

          // Send or Stop Button
          isStreaming
            ? h(
                "button",
                {
                  type: "button",
                  className: "send-btn stop",
                  onClick: onStopStreaming,
                  title: "Hentikan jawaban",
                },
                h(Icon, { name: "stop", size: 17 })
              )
            : h(
                "button",
                {
                  type: "button",
                  className: "send-btn",
                  disabled: !canSend,
                  onClick: onSend,
                  title: "Kirim pesan (Enter)",
                },
                h(Icon, { name: "send", size: 17 })
              )
        )
      )
    ),

    // Bottom Quick Mode Selector & Live Web/Maps Toggles
    h(
      "div",
      { className: "composer-meta-bar" },
      h(
        "div",
        { className: "mode-chips-bar" },
        h(
          "button",
          {
            type: "button",
            className: `mini-mode-chip web-toggle ${webSearch ? "active" : ""}`,
            onClick: onToggleWebSearch,
            title: "Pencarian Google Web & URL Real-Time",
          },
          webSearch ? "🌐 Web Aktif" : "🌐 Web Mati"
        ),
        h(
          "button",
          {
            type: "button",
            className: `mini-mode-chip ${hasLocation ? "active" : ""}`,
            onClick: onRequestLocation,
            title: "Aktifkan lokasi terdekat untuk pencarian Google Maps",
          },
          hasLocation ? "📍 Maps Aktif" : "📍 Lokasi Maps"
        ),
        CAPABILITY_MODES.map((m) =>
          h(
            "button",
            {
              key: m.id,
              type: "button",
              className: `mini-mode-chip ${activeMode === m.id ? "active" : ""}`,
              onClick: () => onSelectMode(m.id),
            },
            m.title
          )
        )
      ),
      h("span", { className: "hide-mobile" }, "Enter kirim • Shift+Enter baris baru")
    )
  );
}
