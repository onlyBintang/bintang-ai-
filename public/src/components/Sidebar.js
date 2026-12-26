/**
 * Sidebar Navigation Component for Bintang AI.
 * Displays brand lockup, "+ Percakapan Baru" button, live search, conversation history
 * with rename & delete actions, and owner profile card for Alif.
 */

import { h, useState, Fragment } from "../lib/react-htm.js";
import { BintangStarIcon, Icon } from "./StarLogo.js";

export function Sidebar({
  userName = "Teman",
  isVerifiedOwner = false,
  isOpen,
  onCloseMobile,
  conversations,
  activeConvId,
  searchQuery,
  onSearchChange,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onOpenSettings,
  onOpenOwnerModal,
  onOpenFeaturesGuide,
  onOpenProductivity,
  activeTasksCount = 0,
}) {
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");
  const cleanName = isVerifiedOwner ? "Alif" : (userName || "Teman").trim() || "Teman";
  const initial = isVerifiedOwner ? "👑" : cleanName.charAt(0).toUpperCase();

  const startEditing = (e, conv) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitEditing = async (convId) => {
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (trimmed) {
      await onRenameConversation(convId, trimmed);
    }
  };

  return h(
    Fragment,
    null,
    h("div", {
      className: `sidebar-backdrop ${isOpen ? "open" : ""}`,
      onClick: onCloseMobile,
    }),
    h(
      "aside",
      { className: `sidebar ${isOpen ? "open" : ""}` },
      // Brand Header
      h(
        "div",
        { className: "sidebar-header" },
        h(
          "div",
          {
            className: "brand-lockup",
            onClick: () => {
              onNewChat();
              onCloseMobile();
            },
            title: "Kembali ke Halaman Utama Bintang AI",
          },
          h("div", { className: "brand-logo-wrap" }, h(BintangStarIcon, { size: 23 })),
          h(
            "div",
            { className: "brand-text-col" },
            h("span", { className: "brand-title" }, "BINTANG AI"),
            h("span", { className: "brand-sub" }, "Your Smartest Personal Assistant")
          )
        ),
        h(
          "button",
          {
            type: "button",
            className: "icon-btn sidebar-close-btn",
            onClick: onCloseMobile,
            title: "Tutup Navigasi",
          },
          h(Icon, { name: "close", size: 17 })
        )
      ),

      // New Chat Button
      h(
        "div",
        { className: "new-chat-wrap" },
        h(
          "button",
          {
            type: "button",
            className: "new-chat-btn",
            onClick: () => {
              onNewChat();
              onCloseMobile();
            },
          },
          h(Icon, { name: "plus", size: 17 }),
          h("span", null, "Percakapan Baru")
        ),
        h(
          "div",
          { className: "sidebar-hub-row" },
          h(
            "button",
            {
              type: "button",
              className: "sidebar-hub-btn",
              onClick: () => {
                onCloseMobile();
                if (onOpenFeaturesGuide) onOpenFeaturesGuide();
              },
            },
            h(Icon, { name: "grid", size: 14 }),
            h("span", null, "Daftar Fitur")
          ),
          h(
            "button",
            {
              type: "button",
              className: "sidebar-hub-btn",
              onClick: () => {
                onCloseMobile();
                if (onOpenProductivity) onOpenProductivity();
              },
            },
            h(Icon, { name: "checkSquare", size: 14 }),
            h(
              "span",
              null,
              activeTasksCount > 0 ? `Tugas (${activeTasksCount})` : "Tugas & GCal"
            )
          )
        )
      ),

      // Search History Input
      h(
        "div",
        { className: "sidebar-search-wrap" },
        h(
          "div",
          { className: "sidebar-search" },
          h(Icon, { name: "search", size: 15 }),
          h("input", {
            type: "text",
            placeholder: "Cari riwayat percakapan…",
            value: searchQuery,
            onChange: (e) => onSearchChange(e.target.value),
          })
        )
      ),

      h(
        "div",
        { className: "sidebar-section-label" },
        h("span", null, "Riwayat Percakapan"),
        h("span", null, conversations.length)
      ),

      // Conversation History List
      h(
        "div",
        { className: "conv-list" },
        conversations.length === 0
          ? h(
              "div",
              { className: "conv-empty" },
              searchQuery
                ? "Tidak ada percakapan yang cocok dengan pencarian."
                : "Belum ada riwayat percakapan. Mulai tanya apa saja ke Bintang AI!"
            )
          : conversations.map((conv) => {
              const isActive = conv.id === activeConvId;
              const isEditing = editingId === conv.id;

              return h(
                "div",
                {
                  key: conv.id,
                  className: `conv-item ${isActive ? "active" : ""}`,
                  onClick: () => {
                    if (!isEditing) {
                      onSelectConversation(conv.id);
                      onCloseMobile();
                    }
                  },
                },
                h("div", { className: "conv-icon" }, h(Icon, { name: "chat", size: 14 })),
                h(
                  "div",
                  { className: "conv-meta" },
                  isEditing
                    ? h("input", {
                        className: "conv-rename-input",
                        autoFocus: true,
                        value: editingTitle,
                        onClick: (e) => e.stopPropagation(),
                        onChange: (e) => setEditingTitle(e.target.value),
                        onBlur: () => commitEditing(conv.id),
                        onKeyDown: (e) => {
                          if (e.key === "Enter") commitEditing(conv.id);
                          if (e.key === "Escape") setEditingId(null);
                        },
                      })
                    : h(
                        Fragment,
                        null,
                        h("div", { className: "conv-title", title: conv.title }, conv.title),
                        conv.preview
                          ? h("div", { className: "conv-preview" }, conv.preview)
                          : null
                      )
                ),
                !isEditing
                  ? h(
                      "div",
                      { className: "conv-actions" },
                      h(
                        "button",
                        {
                          type: "button",
                          className: "conv-act-btn",
                          title: "Ubah judul percakapan",
                          onClick: (e) => startEditing(e, conv),
                        },
                        h(Icon, { name: "edit", size: 13 })
                      ),
                      h(
                        "button",
                        {
                          type: "button",
                          className: "conv-act-btn danger",
                          title: "Hapus percakapan",
                          onClick: (e) => {
                            e.stopPropagation();
                            onDeleteConversation(conv.id);
                          },
                        },
                        h(Icon, { name: "trash", size: 13 })
                      )
                    )
                  : null
              );
            })
      ),

      // Footer User Profile, Owner Login & Creator Credit
      h(
        "div",
        { className: "sidebar-footer" },
        h(
          "button",
          {
            type: "button",
            className: `sidebar-owner-login-btn ${isVerifiedOwner ? "verified" : ""}`,
            onClick: () => {
              onCloseMobile();
              if (onOpenOwnerModal) onOpenOwnerModal();
            },
          },
          h("span", null, "👑"),
          h(
            "span",
            null,
            isVerifiedOwner ? "Panel Kontrol Owner (Alif)" : "Login Owner (Khusus Alif)"
          )
        ),
        h(
          "div",
          {
            className: `owner-card ${isVerifiedOwner ? "verified-owner" : ""}`,
            onClick: () => {
              onCloseMobile();
              onOpenSettings();
            },
            title: "Ubah Nama, Tema & Pengaturan Bintang AI",
          },
          h(
            "div",
            { className: "owner-left" },
            h("div", { className: `owner-avatar ${isVerifiedOwner ? "gold" : ""}` }, initial),
            h(
              "div",
              { className: "owner-info" },
              h(
                "div",
                { className: "owner-name" },
                h("span", null, cleanName),
                isVerifiedOwner
                  ? h("span", { className: "owner-gold-badge" }, "👑 OWNER")
                  : h("span", { className: "owner-badge" }, "USER")
              ),
              h(
                "div",
                { className: "owner-role" },
                isVerifiedOwner
                  ? "Creator Terverifikasi • Pengaturan"
                  : "Created by Alif • Pengaturan"
              )
            )
          ),
          h(Icon, { name: "settings", size: 17 })
        )
      )
    )
  );
}
