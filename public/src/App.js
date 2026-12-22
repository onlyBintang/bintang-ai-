/**
 * Root React Application Component for BINTANG AI.
 * Coordinates conversations, real-time Gemini SSE streaming, multimodal uploads,
 * Voice Input & Text-to-Speech, Dark/Light theme persistence, and server status.
 */

import { h, useState, useEffect, useRef, useCallback } from "./lib/react-htm.js";
import {
  fetchServerStatus,
  saveServerSecretKey,
  fetchConversations,
  fetchConversationById,
  renameConversation,
  deleteConversationById,
  clearAllConversations,
  streamChatRequest,
  encodeFileAttachment,
} from "./services/api.js";
import { useVoice } from "./hooks/useVoice.js";
import { StarfieldBg } from "./components/StarfieldBg.js";
import { Sidebar } from "./components/Sidebar.js";
import { HeaderBar } from "./components/HeaderBar.js";
import { WelcomeView } from "./components/WelcomeView.js";
import { MessageBubble } from "./components/MessageBubble.js";
import { ChatComposer } from "./components/ChatComposer.js";
import { SettingsModal } from "./components/SettingsModal.js";
import { BintangStarIcon } from "./components/StarLogo.js";

const PREFS_STORAGE_KEY = "bintang_ai_ui_prefs_v1";

function isLocalhostEnv() {
  return (
    window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost"
  );
}

function loadUiPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {};
}

export function App() {
  const initialPrefs = loadUiPrefs();
  const defaultName = initialPrefs.userName || (isLocalhostEnv() ? "Alif" : "");

  // UI & Preferences State (Strictly UI prefs only — NEVER stores secrets)
  const [userName, setUserName] = useState(defaultName || "Teman");
  const [showNameModal, setShowNameModal] = useState(!defaultName && !isLocalhostEnv());
  const [draftVisitorName, setDraftVisitorName] = useState("");
  const [theme, setTheme] = useState(initialPrefs.theme || "dark");
  const [selectedModel, setSelectedModel] = useState(initialPrefs.model || "gemini-4-hydrogen");
  const [activeMode, setActiveMode] = useState(initialPrefs.mode || "general");
  const [language, setLanguage] = useState(initialPrefs.language || "id");
  const [speechLang, setSpeechLang] = useState(initialPrefs.speechLang || "id-ID");
  const [ttsEngine, setTtsEngine] = useState(initialPrefs.ttsEngine || "browser");
  const [speechRate, setSpeechRate] = useState(initialPrefs.speechRate || 1.0);
  const [autoSpeak, setAutoSpeak] = useState(Boolean(initialPrefs.autoSpeak));

  // Server & Conversation State
  const [apiConfigured, setApiConfigured] = useState(true);
  const [engineName, setEngineName] = useState("Interactions API");
  const [models, setModels] = useState([
    { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", badge: "Default" },
    { id: "gemini-4-neon", name: "Gemini 4 Neon", badge: "High Intelligence" },
    { id: "gemini-4-carbon", name: "Gemini 4 Carbon", badge: "Frontier Coding" },
    { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite", badge: "Ultra Cepat" },
  ]);

  const [conversations, setConversations] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeConvId, setActiveConvId] = useState(null);
  const [activeTitle, setActiveTitle] = useState("");
  const [messages, setMessages] = useState([]);

  // Composer & Streaming State
  const [inputText, setInputText] = useState("");
  const [interimSpeech, setInterimSpeech] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [isStreaming, setIsStreaming] = useState(false);

  // Modals, Drawers & Toasts
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState([]);

  const abortRef = useRef(null);
  const scrollEndRef = useRef(null);

  const notify = useCallback((text) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  // Voice Input & TTS Hook
  const {
    isListening,
    speakingMessageId,
    toggleListening,
    speakText,
    stopSpeaking,
  } = useVoice({
    speechLang,
    ttsEngine,
    speechRate,
    onNotify: notify,
    onTranscript: ({ finalChunk, interimChunk }) => {
      if (finalChunk) {
        setInputText((prev) => {
          const prefix = prev && !prev.endsWith(" ") ? `${prev} ` : prev;
          return `${prefix}${finalChunk.trim()}`;
        });
        setInterimSpeech("");
      } else {
        setInterimSpeech(interimChunk);
      }
    },
  });

  // Apply Dark/Light theme to <html> and persist UI preferences
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          userName,
          theme,
          model: selectedModel,
          mode: activeMode,
          language,
          speechLang,
          ttsEngine,
          speechRate,
          autoSpeak,
        })
      );
    } catch (_) {}
  }, [userName, theme, selectedModel, activeMode, language, speechLang, ttsEngine, speechRate, autoSpeak]);

  // Auto-scroll to latest message during conversation & streaming
  useEffect(() => {
    if (scrollEndRef.current) {
      scrollEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, isStreaming]);

  const refreshConversations = useCallback(async (q = searchQuery) => {
    try {
      const list = await fetchConversations(q);
      setConversations(list);
    } catch (_) {}
  }, [searchQuery]);

  // Initial boot: fetch server status & conversation history
  useEffect(() => {
    (async () => {
      try {
        const st = await fetchServerStatus();
        setApiConfigured(Boolean(st.api_configured));
        if (st.engine) setEngineName(st.engine);
        if (Array.isArray(st.models) && st.models.length > 0) {
          setModels(st.models);
        }
      } catch (_) {
        notify("Gagal menghubungi server backend Bintang AI.");
      }
      await refreshConversations("");
    })();
  }, []);

  // Re-fetch conversations when search query changes
  useEffect(() => {
    const timer = setTimeout(() => {
      refreshConversations(searchQuery);
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, refreshConversations]);

  // Handlers
  const handleNewChat = () => {
    if (isStreaming && abortRef.current) {
      abortRef.current.abort();
      setIsStreaming(false);
    }
    stopSpeaking();
    setActiveConvId(null);
    setActiveTitle("");
    setMessages([]);
    setAttachments([]);
    setInputText("");
  };

  const handleSelectConversation = async (convId) => {
    if (isStreaming && abortRef.current) {
      abortRef.current.abort();
      setIsStreaming(false);
    }
    stopSpeaking();
    try {
      const conv = await fetchConversationById(convId);
      setActiveConvId(conv.id);
      setActiveTitle(conv.title);
      setMessages(conv.messages || []);
      if (conv.mode) setActiveMode(conv.mode);
      if (conv.model) setSelectedModel(conv.model);
    } catch (err) {
      notify(err.message);
    }
  };

  const handleRenameConversation = async (convId, newTitle) => {
    try {
      const updated = await renameConversation(convId, newTitle);
      if (activeConvId === convId) setActiveTitle(updated.title);
      await refreshConversations();
      notify("Judul percakapan diperbarui.");
    } catch (err) {
      notify(err.message);
    }
  };

  const handleDeleteConversation = async (convId) => {
    try {
      await deleteConversationById(convId);
      if (activeConvId === convId) {
        handleNewChat();
      }
      await refreshConversations();
      notify("Percakapan telah dihapus.");
    } catch (err) {
      notify(err.message);
    }
  };

  const handleClearAllHistory = async () => {
    try {
      await clearAllConversations();
      handleNewChat();
      await refreshConversations();
      notify("Seluruh riwayat percakapan berhasil dibersihkan.");
    } catch (err) {
      notify(err.message);
    }
  };

  const handleSaveApiKey = async (rawKey) => {
    try {
      const res = await saveServerSecretKey(rawKey);
      setApiConfigured(Boolean(res.api_configured));
      notify("API Key berhasil disimpan dengan aman di server (.env)!");
    } catch (err) {
      notify(err.message);
      throw err;
    }
  };

  const handleAddFiles = async (fileList) => {
    const encodedItems = [];
    for (const file of fileList) {
      try {
        const att = await encodeFileAttachment(file);
        encodedItems.push(att);
      } catch (err) {
        notify(err.message);
      }
    }
    if (encodedItems.length > 0) {
      setAttachments((prev) => [...prev, ...encodedItems].slice(0, 8));
    }
  };

  const handleRemoveAttachment = (attId) => {
    setAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  const handleStopStreaming = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsStreaming(false);
  };

  const executeSendPrompt = async (overrideText = null) => {
    const textToSend = (overrideText !== null ? overrideText : inputText).trim();
    const currentAttachments = overrideText !== null ? [] : attachments;

    if (!textToSend && currentAttachments.length === 0) return;
    if (isStreaming) return;

    stopSpeaking();
    setInterimSpeech("");
    if (overrideText === null) {
      setInputText("");
      setAttachments([]);
    }

    const tempUserId = `temp_u_${Date.now()}`;
    const tempAiId = `temp_ai_${Date.now()}`;

    const optimisticUserMsg = {
      id: tempUserId,
      role: "user",
      content: textToSend || "(Melampirkan file)",
      attachments: currentAttachments.map((a) => ({
        name: a.name,
        mime_type: a.mime_type,
        size: a.size,
        kind: a.kind,
        preview_url: a.preview_url,
      })),
    };

    const placeholderAiMsg = {
      id: tempAiId,
      role: "assistant",
      content: "",
      model: selectedModel,
    };

    setMessages((prev) => [...prev, optimisticUserMsg, placeholderAiMsg]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    let streamedText = "";

    try {
      await streamChatRequest({
        endpoint: "/api/chat/stream",
        signal: controller.signal,
        payload: {
          conversation_id: activeConvId,
          message: textToSend,
          attachments: currentAttachments.map((a) => ({
            name: a.name,
            mime_type: a.mime_type,
            size: a.size,
            kind: a.kind,
            data: a.data,
            preview_url: a.preview_url,
          })),
          model: selectedModel,
          mode: activeMode,
          language,
          user_name: (userName || "Teman").trim() || "Teman",
        },
        onMeta: (meta) => {
          if (meta.conversation_id) setActiveConvId(meta.conversation_id);
          if (meta.title) setActiveTitle(meta.title);
          if (meta.user_message) {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempUserId ? meta.user_message : m))
            );
          }
          refreshConversations();
        },
        onDelta: (chunk) => {
          streamedText += chunk;
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAiId ? { ...m, content: streamedText } : m))
          );
        },
        onDone: (doneEvent) => {
          const finalMsg = doneEvent.assistant_message || {
            id: tempAiId,
            role: "assistant",
            content: streamedText,
            model: selectedModel,
          };
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAiId ? finalMsg : m))
          );
          refreshConversations();
          if (autoSpeak && finalMsg.content) {
            speakText(finalMsg.id, finalMsg.content);
          }
        },
        onError: (errEvent) => {
          const errMsg = errEvent.message || "Terjadi kendala saat memproses permintaan.";
          if (errEvent.code === "MISSING_API_KEY") {
            setApiConfigured(false);
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId
                ? {
                    ...m,
                    content: `⚠️ **Perhatian:** ${errMsg}`,
                  }
                : m
            )
          );
          notify(errMsg);
        },
      });
    } catch (err) {
      if (err.name !== "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAiId
              ? {
                  ...m,
                  content: streamedText || `⚠️ **Gagal terhubung:** ${err.message}`,
                }
              : m
          )
        );
        notify(err.message);
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleRegenerateLast = async () => {
    if (!activeConvId || isStreaming) return;
    stopSpeaking();

    const tempAiId = `regen_ai_${Date.now()}`;
    setMessages((prev) => {
      const copy = [...prev];
      if (copy.length > 0 && copy[copy.length - 1].role === "assistant") {
        copy.pop();
      }
      copy.push({
        id: tempAiId,
        role: "assistant",
        content: "",
        model: selectedModel,
      });
      return copy;
    });

    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    let streamedText = "";

    try {
      await streamChatRequest({
        endpoint: "/api/chat/regenerate",
        signal: controller.signal,
        payload: {
          conversation_id: activeConvId,
          model: selectedModel,
          mode: activeMode,
          language,
          user_name: (userName || "Teman").trim() || "Teman",
        },
        onDelta: (chunk) => {
          streamedText += chunk;
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAiId ? { ...m, content: streamedText } : m))
          );
        },
        onDone: (doneEvent) => {
          if (doneEvent.assistant_message) {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAiId ? doneEvent.assistant_message : m))
            );
            if (autoSpeak && doneEvent.assistant_message.content) {
              speakText(doneEvent.assistant_message.id, doneEvent.assistant_message.content);
            }
          }
          refreshConversations();
        },
        onError: (errEvent) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId ? { ...m, content: `⚠️ **Perhatian:** ${errEvent.message}` } : m
            )
          );
          notify(errEvent.message);
        },
      });
    } catch (err) {
      if (err.name !== "AbortError") {
        notify(err.message);
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  // Locate last assistant message ID for Regenerate button
  let lastAssistantId = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "assistant") {
      lastAssistantId = messages[i].id;
      break;
    }
  }

  return h(
    "div",
    { className: "app-shell" },
    h(StarfieldBg, null),

    // Left Navigation Sidebar
    h(Sidebar, {
      userName,
      isOpen: mobileSidebarOpen,
      onCloseMobile: () => setMobileSidebarOpen(false),
      conversations,
      activeConvId,
      searchQuery,
      onSearchChange: setSearchQuery,
      onNewChat: handleNewChat,
      onSelectConversation: handleSelectConversation,
      onRenameConversation: handleRenameConversation,
      onDeleteConversation: handleDeleteConversation,
      onOpenSettings: () => setSettingsOpen(true),
    }),

    // Main Workspace
    h(
      "main",
      { className: "workspace" },
      h(HeaderBar, {
        title: activeTitle || "Bintang AI — Your Smartest Personal Assistant",
        apiConfigured,
        models,
        selectedModel,
        onSelectModel: setSelectedModel,
        theme,
        onToggleTheme: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
        autoSpeak,
        onToggleAutoSpeak: () => setAutoSpeak((v) => !v),
        onOpenMobileSidebar: () => setMobileSidebarOpen(true),
        onOpenSettings: () => setSettingsOpen(true),
      }),

      // Helpful non-intrusive setup banner if GEMINI_API_KEY is not configured yet
      !apiConfigured
        ? h(
            "div",
            { className: "setup-banner" },
            h(
              "span",
              null,
              "🔑 GEMINI_API_KEY belum diatur di server (`.env`). Atur server-side secret agar Bintang AI dapat menjawab secara real-time."
            ),
            h(
              "button",
              {
                type: "button",
                className: "setup-banner-btn",
                onClick: () => setSettingsOpen(true),
              },
              "Atur Server Key"
            )
          )
        : null,

      // Scrollable Welcome Screen or Active Message Thread
      h(
        "div",
        { className: "chat-scroll-area" },
        messages.length === 0
          ? h(WelcomeView, {
              userName,
              activeMode,
              onSelectMode: setActiveMode,
              onTriggerPrompt: (promptText) => executeSendPrompt(promptText),
            })
          : h(
              "div",
              { className: "messages-thread" },
              messages.map((msg) =>
                h(MessageBubble, {
                  key: msg.id,
                  message: msg,
                  userName,
                  isLastAssistant: msg.id === lastAssistantId,
                  isStreaming,
                  isSpeaking: speakingMessageId === msg.id,
                  onSpeak: speakText,
                  onRegenerate: handleRegenerateLast,
                  onNotify: notify,
                })
              ),
              h("div", { ref: scrollEndRef })
            )
      ),

      // Floating Chat Composer
      h(ChatComposer, {
        inputText,
        onInputChange: setInputText,
        interimSpeech,
        attachments,
        onAddFiles: handleAddFiles,
        onRemoveAttachment: handleRemoveAttachment,
        activeMode,
        onSelectMode: setActiveMode,
        isListening,
        onToggleListening: toggleListening,
        isStreaming,
        onSend: () => executeSendPrompt(null),
        onStopStreaming: handleStopStreaming,
      })
    ),

    // First-time Public Visitor Name Welcome Popup
    showNameModal
      ? h(
          "div",
          { className: "modal-backdrop" },
          h(
            "form",
            {
              className: "settings-modal",
              style: { maxWidth: "430px", textAlign: "center", alignItems: "center" },
              onSubmit: (e) => {
                e.preventDefault();
                const chosen = draftVisitorName.trim() || "Teman";
                setUserName(chosen);
                setShowNameModal(false);
              },
            },
            h("div", { className: "hero-emblem", style: { marginBottom: "4px" } }, h(BintangStarIcon, { size: 38 })),
            h("div", { className: "modal-title" }, "Selamat Datang di BINTANG AI"),
            h(
              "div",
              { className: "setting-hint", style: { maxWidth: "340px", lineHeight: "1.5" } },
              "Your Smartest Personal Assistant (Created by Alif). Siapa nama panggilanmu agar Bintang AI bisa menyapamu?"
            ),
            h("input", {
              type: "text",
              autoFocus: true,
              maxLength: 32,
              className: "secret-input",
              style: {
                width: "100%",
                textAlign: "center",
                fontFamily: "inherit",
                fontSize: "0.95rem",
                fontWeight: 600,
                padding: "11px 14px",
              },
              placeholder: "Ketik nama panggilanmu…",
              value: draftVisitorName,
              onChange: (e) => setDraftVisitorName(e.target.value),
            }),
            h(
              "div",
              { style: { display: "flex", gap: "8px", width: "100%", justifyContent: "center" } },
              h(
                "button",
                {
                  type: "button",
                  className: "pill-toggle-btn",
                  onClick: () => {
                    setUserName("Teman");
                    setShowNameModal(false);
                  },
                },
                "Lewati"
              ),
              h(
                "button",
                { type: "submit", className: "primary-btn", style: { flex: 1 } },
                "Mulai Chat ✨"
              )
            )
          )
        )
      : null,

    // Settings Modal
    h(SettingsModal, {
      isOpen: settingsOpen,
      onClose: () => setSettingsOpen(false),
      userName,
      onChangeUserName: (val) => setUserName(val),
      theme,
      onSetTheme: setTheme,
      models,
      selectedModel,
      onSelectModel: setSelectedModel,
      language,
      onSelectLanguage: setLanguage,
      speechLang,
      onSelectSpeechLang: setSpeechLang,
      ttsEngine,
      onSelectTtsEngine: setTtsEngine,
      speechRate,
      onChangeSpeechRate: setSpeechRate,
      apiConfigured,
      engineName,
      onSaveApiKey: handleSaveApiKey,
      onClearAllHistory: handleClearAllHistory,
    }),

    // Toast Notifications
    toasts.length > 0
      ? h(
          "div",
          { className: "toast-container" },
          toasts.map((t) => h("div", { key: t.id, className: "toast-item" }, t.text))
        )
      : null
  );
}
