/**
 * Bintang AI Productivity & Google Workspace Hub Modal.
 * Provides built-in Checklist Tasks (Keep & Tasks), Automated Scheduled Reminders
 * with recurring alerts & 1-click Google Calendar export, Quick Notes, and Google Workspace launchers.
 */

import { h, useState } from "../lib/react-htm.js";
import { Icon } from "./StarLogo.js";
import { buildSmartActionUrl } from "../utils/fileExporter.js";

const WORKSPACE_SHORTCUTS = [
  { label: "Gmail Baru", icon: "✉️", url: "https://mail.google.com/mail/?view=cm&fs=1" },
  { label: "Google Calendar", icon: "📅", url: "https://calendar.google.com/calendar/u/0/r" },
  { label: "Google Docs", icon: "📝", url: "https://docs.google.com/document/create" },
  { label: "Google Sheets", icon: "📊", url: "https://docs.google.com/spreadsheets/create" },
  { label: "Google Drive", icon: "☁️", url: "https://drive.google.com/drive/my-drive" },
  { label: "Google Keep", icon: "📌", url: "https://keep.google.com/" },
  { label: "Google Maps", icon: "🗺️", url: "https://maps.google.com/" },
  { label: "Google Photos", icon: "🖼️", url: "https://photos.google.com/" },
];

export function ProductivityModal({
  isOpen,
  onClose,
  tasks,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  reminders,
  onAddReminder,
  onDeleteReminder,
  notes,
  onAddNote,
  onDeleteNote,
  onSendNoteToChat,
}) {
  const [tab, setTab] = useState("tasks");
  const [taskInput, setTaskInput] = useState("");
  const [remTitle, setRemTitle] = useState("");
  const [remTime, setRemTime] = useState("");
  const [remRepeat, setRemRepeat] = useState("none");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  if (!isOpen) return null;

  const submitTask = (e) => {
    e.preventDefault();
    if (!taskInput.trim()) return;
    onAddTask(taskInput.trim());
    setTaskInput("");
  };

  const submitReminder = (e) => {
    e.preventDefault();
    if (!remTitle.trim() || !remTime) return;
    onAddReminder({
      title: remTitle.trim(),
      datetime: remTime,
      repeat: remRepeat,
    });
    setRemTitle("");
    setRemTime("");
    setRemRepeat("none");
  };

  const submitNote = (e) => {
    e.preventDefault();
    if (!noteBody.trim() && !noteTitle.trim()) return;
    onAddNote({
      title: noteTitle.trim() || "Catatan Cepat",
      body: noteBody.trim(),
    });
    setNoteTitle("");
    setNoteBody("");
  };

  const openReminderInGCal = (rem) => {
    const dtClean = String(rem.datetime || "").replace(/[-:]/g, "");
    const startStr = dtClean.length >= 13 ? `${dtClean.slice(0, 13)}00` : "";
    const url = buildSmartActionUrl({
      type: "calendar",
      title: rem.title,
      start: startStr,
      end: startStr,
      details: `Pengingat dari Bintang AI (${rem.repeat || "sekali"})`,
    });
    if (url) window.open(url, "_blank", "noopener,noreferrer");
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
      { className: "settings-modal prod-modal", role: "dialog", "aria-modal": "true" },
      h(
        "div",
        { className: "modal-header" },
        h(
          "div",
          { className: "modal-title" },
          h(Icon, { name: "checkSquare", size: 21 }),
          h("span", null, "Asisten Produktivitas & Google Workspace")
        ),
        h(
          "button",
          { type: "button", className: "icon-btn", onClick: onClose, title: "Tutup" },
          h(Icon, { name: "close", size: 18 })
        )
      ),

      // Segmented Tabs
      h(
        "div",
        { className: "prod-tabs" },
        h(
          "button",
          {
            type: "button",
            className: `prod-tab-btn ${tab === "tasks" ? "active" : ""}`,
            onClick: () => setTab("tasks"),
          },
          `✅ Checklist (${tasks.filter((t) => !t.done).length})`
        ),
        h(
          "button",
          {
            type: "button",
            className: `prod-tab-btn ${tab === "reminders" ? "active" : ""}`,
            onClick: () => setTab("reminders"),
          },
          `⏰ Pengingat (${reminders.length})`
        ),
        h(
          "button",
          {
            type: "button",
            className: `prod-tab-btn ${tab === "notes" ? "active" : ""}`,
            onClick: () => setTab("notes"),
          },
          `📌 Catatan (${notes.length})`
        )
      ),

      // TAB 1: Checklist & Tasks
      tab === "tasks"
        ? h(
            "div",
            { className: "prod-panel" },
            h(
              "form",
              { className: "secret-input-row", onSubmit: submitTask },
              h("input", {
                type: "text",
                className: "secret-input",
                style: { fontFamily: "inherit" },
                placeholder: "Tambah tugas / checklist baru…",
                value: taskInput,
                onChange: (e) => setTaskInput(e.target.value),
              }),
              h("button", { type: "submit", className: "primary-btn" }, "+ Tambah")
            ),
            tasks.length === 0
              ? h(
                  "div",
                  { className: "conv-empty" },
                  "Belum ada tugas. Kamu juga bisa minta di chat: \"Buatkan checklist persiapan ujian\"!"
                )
              : h(
                  "div",
                  { className: "prod-item-list" },
                  tasks.map((t) =>
                    h(
                      "div",
                      { key: t.id, className: `prod-item ${t.done ? "done" : ""}` },
                      h(
                        "label",
                        { className: "prod-check-label" },
                        h("input", {
                          type: "checkbox",
                          checked: Boolean(t.done),
                          onChange: () => onToggleTask(t.id),
                        }),
                        h("span", null, t.text)
                      ),
                      h(
                        "button",
                        {
                          type: "button",
                          className: "conv-act-btn danger",
                          onClick: () => onDeleteTask(t.id),
                          title: "Hapus tugas",
                        },
                        h(Icon, { name: "trash", size: 14 })
                      )
                    )
                  )
                )
          )
        : null,

      // TAB 2: Scheduled & Recurring Reminders
      tab === "reminders"
        ? h(
            "div",
            { className: "prod-panel" },
            h(
              "form",
              { className: "prod-reminder-form", onSubmit: submitReminder },
              h("input", {
                type: "text",
                className: "secret-input",
                style: { fontFamily: "inherit" },
                placeholder: "Judul pengingat / jadwal acara…",
                value: remTitle,
                onChange: (e) => setRemTitle(e.target.value),
              }),
              h(
                "div",
                { className: "prod-reminder-row2" },
                h("input", {
                  type: "datetime-local",
                  className: "secret-input",
                  style: { fontFamily: "inherit", flex: 1 },
                  value: remTime,
                  onChange: (e) => setRemTime(e.target.value),
                }),
                h(
                  "select",
                  {
                    className: "model-select",
                    value: remRepeat,
                    onChange: (e) => setRemRepeat(e.target.value),
                  },
                  h("option", { value: "none" }, "Sekali"),
                  h("option", { value: "daily" }, "Setiap Hari"),
                  h("option", { value: "weekly" }, "Setiap Minggu")
                ),
                h("button", { type: "submit", className: "primary-btn" }, "+ Jadwalkan")
              )
            ),
            reminders.length === 0
              ? h(
                  "div",
                  { className: "conv-empty" },
                  "Belum ada jadwal pengingat. Bintang AI akan membunyikan notifikasi saat waktunya tiba!"
                )
              : h(
                  "div",
                  { className: "prod-item-list" },
                  reminders.map((r) =>
                    h(
                      "div",
                      { key: r.id, className: "prod-item" },
                      h(
                        "div",
                        { style: { flex: 1, minWidth: 0 } },
                        h("div", { className: "setting-label" }, r.title),
                        h(
                          "div",
                          { className: "setting-hint" },
                          `🕒 ${String(r.datetime || "").replace("T", " ")} • ${
                            r.repeat === "daily"
                              ? "Berulang Harian"
                              : r.repeat === "weekly"
                              ? "Berulang Mingguan"
                              : "Satu Kali"
                          }`
                        )
                      ),
                      h(
                        "div",
                        { style: { display: "flex", gap: "6px", alignItems: "center" } },
                        h(
                          "button",
                          {
                            type: "button",
                            className: "mini-mode-chip active",
                            onClick: () => openReminderInGCal(r),
                            title: "Simpan ke Google Calendar",
                          },
                          "📅 +GCal"
                        ),
                        h(
                          "button",
                          {
                            type: "button",
                            className: "conv-act-btn danger",
                            onClick: () => onDeleteReminder(r.id),
                          },
                          h(Icon, { name: "trash", size: 14 })
                        )
                      )
                    )
                  )
                )
          )
        : null,

      // TAB 3: Quick Notes (Keep)
      tab === "notes"
        ? h(
            "div",
            { className: "prod-panel" },
            h(
              "form",
              { className: "prod-reminder-form", onSubmit: submitNote },
              h("input", {
                type: "text",
                className: "secret-input",
                style: { fontFamily: "inherit", fontWeight: 700 },
                placeholder: "Judul catatan…",
                value: noteTitle,
                onChange: (e) => setNoteTitle(e.target.value),
              }),
              h("textarea", {
                rows: 3,
                className: "secret-input",
                style: { fontFamily: "inherit", resize: "vertical" },
                placeholder: "Tulis ide, ringkasan, atau draf cepat di sini…",
                value: noteBody,
                onChange: (e) => setNoteBody(e.target.value),
              }),
              h("button", { type: "submit", className: "primary-btn" }, "📌 Simpan Catatan")
            ),
            notes.length === 0
              ? h("div", { className: "conv-empty" }, "Belum ada catatan tersimpan.")
              : h(
                  "div",
                  { className: "prod-item-list" },
                  notes.map((n) =>
                    h(
                      "div",
                      { key: n.id, className: "prod-item" },
                      h(
                        "div",
                        { style: { flex: 1, minWidth: 0 } },
                        h("div", { className: "setting-label" }, n.title),
                        h(
                          "div",
                          { className: "setting-hint", style: { whiteSpace: "pre-wrap" } },
                          n.body
                        )
                      ),
                      h(
                        "div",
                        { style: { display: "flex", gap: "6px", alignItems: "center" } },
                        h(
                          "button",
                          {
                            type: "button",
                            className: "mini-mode-chip active",
                            onClick: () => {
                              onSendNoteToChat(`Tolong kembangkan catatan ini:\n**${n.title}**\n${n.body}`);
                              onClose();
                            },
                          },
                          "✨ Bahas di Chat"
                        ),
                        h(
                          "button",
                          {
                            type: "button",
                            className: "conv-act-btn danger",
                            onClick: () => onDeleteNote(n.id),
                          },
                          h(Icon, { name: "trash", size: 14 })
                        )
                      )
                    )
                  )
                )
          )
        : null,

      // Quick Google Workspace Launchers
      h(
        "div",
        { className: "settings-group" },
        h("div", { className: "settings-group-title" }, "Pintasan Cepat Google Workspace"),
        h(
          "div",
          { className: "workspace-shortcuts-grid" },
          WORKSPACE_SHORTCUTS.map((ws) =>
            h(
              "a",
              {
                key: ws.label,
                href: ws.url,
                target: "_blank",
                rel: "noopener noreferrer",
                className: "ws-shortcut-pill",
              },
              h("span", null, ws.icon),
              h("span", null, ws.label)
            )
          )
        )
      )
    )
  );
}
