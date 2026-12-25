/**
 * Editable Document & PDF Studio Modal for Bintang AI.
 * Allows users to directly edit any AI-generated document (headings, bullets, tables, text)
 * before printing / saving as a clean A4 PDF or downloading as Word (.docx).
 */

import { h, useState, useRef, useEffect } from "../lib/react-htm.js";
import { Icon } from "./StarLogo.js";
import {
  markdownToPrintableHtmlBody,
  printEditedDocumentToPdf,
  exportToDocx,
} from "../utils/fileExporter.js";

export function EditablePdfModal({ isOpen, onClose, initialTitle, initialMarkdown, onNotify }) {
  const [docTitle, setDocTitle] = useState(initialTitle || "Dokumen Bintang AI");
  const [docSubtitle, setDocSubtitle] = useState(
    "Dokumen disusun bersama Bintang AI — dapat diedit langsung sebelum disimpan sebagai PDF."
  );
  const editorRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setDocTitle(initialTitle || "Dokumen Bintang AI");
      if (editorRef.current) {
        editorRef.current.innerHTML = markdownToPrintableHtmlBody(initialMarkdown || "");
      }
    }
  }, [isOpen, initialTitle, initialMarkdown]);

  if (!isOpen) return null;

  const handlePrintPdf = () => {
    const htmlBody = editorRef.current ? editorRef.current.innerHTML : "";
    printEditedDocumentToPdf(docTitle, docSubtitle, htmlBody);
    if (onNotify) {
      onNotify("Jendela cetak dibuka — pilih 'Save as PDF' / 'Simpan sebagai PDF'.");
    }
  };

  const handleDownloadWord = () => {
    exportToDocx(docTitle, initialMarkdown || "");
    if (onNotify) onNotify("File Word (.docx) berhasil diunduh!");
  };

  const handleCopyToGoogleDocs = async () => {
    try {
      const plain = editorRef.current ? editorRef.current.innerText : initialMarkdown || "";
      await navigator.clipboard.writeText(`${docTitle}\n\n${plain}`);
      if (onNotify) onNotify("Teks disalin! Tempel (Ctrl+V) di dokumen Google Docs yang terbuka.");
    } catch (_) {}
    window.open("https://docs.google.com/document/create", "_blank", "noopener,noreferrer");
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
      { className: "settings-modal doc-studio-modal", role: "dialog", "aria-modal": "true" },
      h(
        "div",
        { className: "modal-header" },
        h(
          "div",
          { className: "modal-title" },
          h(Icon, { name: "file", size: 20 }),
          h("span", null, "Studio Edit Dokumen & Simpan PDF")
        ),
        h(
          "button",
          { type: "button", className: "icon-btn", onClick: onClose, title: "Tutup" },
          h(Icon, { name: "close", size: 18 })
        )
      ),

      h(
        "div",
        { className: "doc-studio-toolbar" },
        h(
          "button",
          { type: "button", className: "primary-btn", onClick: handlePrintPdf },
          "🖨️ Cetak / Simpan PDF"
        ),
        h(
          "button",
          { type: "button", className: "pill-toggle-btn", onClick: handleDownloadWord },
          "📘 Unduh Word (.docx)"
        ),
        h(
          "button",
          { type: "button", className: "pill-toggle-btn", onClick: handleCopyToGoogleDocs },
          "📝 Salin & Buka Google Docs"
        )
      ),

      h(
        "div",
        { className: "setting-hint" },
        "💡 Klik bagian teks mana pun pada kertas di bawah untuk mengedit langsung sebelum dicetak atau disimpan sebagai PDF."
      ),

      // A4-styled Editable Paper Sheet
      h(
        "div",
        { className: "doc-paper-sheet" },
        h("div", { className: "doc-paper-eyebrow" }, "DOKUMEN BINTANG AI"),
        h("input", {
          type: "text",
          className: "doc-paper-title-input",
          value: docTitle,
          onChange: (e) => setDocTitle(e.target.value),
          placeholder: "Judul Dokumen…",
        }),
        h("input", {
          type: "text",
          className: "doc-paper-sub-input",
          value: docSubtitle,
          onChange: (e) => setDocSubtitle(e.target.value),
          placeholder: "Subjudul / ringkasan opsional (kosongkan jika tidak perlu)…",
        }),
        h("div", { className: "doc-paper-divider" }),
        h("div", {
          ref: editorRef,
          className: "doc-paper-editable",
          contentEditable: true,
          suppressContentEditableWarning: true,
        })
      )
    )
  );
}
