/**
 * Root React Application Component for BINTANG AI.
 * Coordinates conversations, real-time Gemini SSE streaming (with Web Search, Google Maps,
 * URL Context, Python Execution & Nano Banana Image Generation), Editable PDF/DOCX/XLSX/ZIP Studio,
 * Productivity Hub (Tasks, Reminders & Notes), and Full Feature Guide.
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
  setOwnerToken,
} from "./services/api.js";
import { useVoice } from "./hooks/useVoice.js";
import { StarfieldBg } from "./components/StarfieldBg.js";
import { Sidebar } from "./components/Sidebar.js";
import { HeaderBar } from "./components/HeaderBar.js";
import { WelcomeView } from "./components/WelcomeView.js";
import { MessageBubble } from "./components/MessageBubble.js";
import { ChatComposer } from "./components/ChatComposer.js";
import { SettingsModal } from "./components/SettingsModal.js";
import { OwnerModal } from "./components/OwnerModal.js";
import { EditablePdfModal } from "./components/EditablePdfModal.js";
import { ProductivityModal } from "./components/ProductivityModal.js";
import {
  FeaturesGuideModal,
  buildGuideMarkdownForPdf,
} from "./components/FeaturesGuideModal.js";
import { BintangStarIcon } from "./components/StarLogo.js";

const PREFS_STORAGE_KEY = "bintang_ai_ui_prefs_v1";
const PROD_STORAGE_KEY = "bintang_ai_productivity_v1";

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

function loadProductivityState() {
  try {
    const raw = localStorage.getItem(PROD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      };
    }
  } catch (_) {}
  return { tasks: [], reminders: [], notes: [] };
}

function playReminderChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.36);
    });
  } catch (_) {}
}

export function App() {
  const initialPrefs = loadUiPrefs();
  const initialProd = loadProductivityState();
  const defaultName = initialPrefs.userName || (isLocalhostEnv() ? "Alif" : "");

  // UI & Preferences State (Strictly UI prefs only — NEVER stores secrets)
  const [userName, setUserName] = useState(defaultName || "Teman");
  const [showNameModal, setShowNameModal] = useState(!defaultName && !isLocalhostEnv());
  const [draftVisitorName, setDraftVisitorName] = useState("");
  const [theme, setTheme] = useState(initialPrefs.theme || "dark");
  const [selectedModel, setSelectedModel] = useState(initialPrefs.model || "gemini-4-hydrogen");
  const [activeMode, setActiveMode] = useState(initialPrefs.mode || "general");
  const [webSearch, setWebSearch] = useState(initialPrefs.webSearch !== false);
  const [userLocation, setUserLocation] = useState(null);
  const [language, setLanguage] = useState(initialPrefs.language || "id");
  const [speechLang, setSpeechLang] = useState(initialPrefs.speechLang || "id-ID");
  const [ttsEngine, setTtsEngine] = useState(initialPrefs.ttsEngine || "browser");
  const [speechRate, setSpeechRate] = useState(initialPrefs.speechRate || 1.0);
  const [autoSpeak, setAutoSpeak] = useState(Boolean(initialPrefs.autoSpeak));

  // Productivity State (Tasks, Reminders, Notes)
  const [tasks, setTasks] = useState(initialProd.tasks);
  const [reminders, setReminders] = useState(initialProd.reminders);
  const [notes, setNotes] = useState(initialProd.notes);

  // Server, Owner Verification & Conversation State
  const [isVerifiedOwner, setIsVerifiedOwner] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [apiConfigured, setApiConfigured] = useState(true);
  const [engineName, setEngineName] = useState("Interactions API");
  const [models, setModels] = useState([
    { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", badge: "Default" },
    { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite", badge: "Kuota Besar" },
    { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite", badge: "Hemat Kuota" },
    { id: "gemma-4-31b-it", name: "Gemma 4 (31B)", badge: "Free-Tier Ekstra" },
    { id: "gemma-4-26b-a4b-it", name: "Gemma 4 MoE (26B)", badge: "Kilat" },
    { id: "gemini-4-neon", name: "Gemini 4 Neon", badge: "High Intelligence" },
    { id: "gemini-4-carbon", name: "Gemini 4 Carbon", badge: "Frontier Coding" },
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
  const [toolStatus, setToolStatus] = useState("");

  // Modals, Drawers & Toasts
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [featuresGuideOpen, setFeaturesGuideOpen] = useState(false);
  const [productivityOpen, setProductivityOpen] = useState(false);
  const [pdfStudio, setPdfStudio] = useState({ open: false, title: "", markdown: "" });
  const [toasts, setToasts] = useState([]);

  const abortRef = useRef(null);
  const scrollEndRef = useRef(null);

  const notify = useCallback((text) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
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

  // Apply Dark/Light theme & persist UI preferences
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
          webSearch,
          language,
          speechLang,
          ttsEngine,
          speechRate,
          autoSpeak,
        })
      );
    } catch (_) {}
  }, [
    userName,
    theme,
    selectedModel,
    activeMode,
    webSearch,
    language,
    speechLang,
    ttsEngine,
    speechRate,
    autoSpeak,
  ]);

  // Persist Tasks, Reminders & Notes
  useEffect(() => {
    try {
      localStorage.setItem(PROD_STORAGE_KEY, JSON.stringify({ tasks, reminders, notes }));
    } catch (_) {}
  }, [tasks, reminders, notes]);

  // Background Reminder Scheduler (checks every 20 seconds)
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setReminders((prev) => {
        let changed = false;
        const updated = [];
        for (const r of prev) {
          const dueMs = Date.parse(r.datetime);
          if (!Number.isNaN(dueMs) && dueMs <= now && !r.fired) {
            changed = true;
            playReminderChime();
            notify(`⏰ PENGINGAT: ${r.title}`);
            if ("Notification" in window && Notification.permission === "granted") {
              try {
                new Notification("Bintang AI — Pengingat", { body: r.title });
              } catch (_) {}
            }
            if (r.repeat === "daily" || r.repeat === "weekly") {
              const nextDate = new Date(dueMs);
              nextDate.setDate(nextDate.getDate() + (r.repeat === "daily" ? 1 : 7));
              const pad = (n) => String(n).padStart(2, "0");
              const nextIso = `${nextDate.getFullYear()}-${pad(nextDate.getMonth() + 1)}-${pad(
                nextDate.getDate()
              )}T${pad(nextDate.getHours())}:${pad(nextDate.getMinutes())}`;
              updated.push({ ...r, datetime: nextIso, fired: false });
            } else {
              // One-shot reminder completed
              continue;
            }
          } else {
            updated.push(r);
          }
        }
        return changed ? updated : prev;
      });
    }, 20000);
    return () => clearInterval(timer);
  }, [notify]);

  // Auto-scroll to latest message during conversation & streaming
  useEffect(() => {
    if (scrollEndRef.current) {
      scrollEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, isStreaming, toolStatus]);

  const refreshConversations = useCallback(
    async (q = searchQuery) => {
      try {
        const list = await fetchConversations(q);
        setConversations(list);
      } catch (_) {}
    },
    [searchQuery]
  );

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
        if (st.is_owner) {
          setIsVerifiedOwner(true);
          setUserName("Alif");
          setShowNameModal(false);
        } else {
          setIsVerifiedOwner(false);
          setOwnerToken("");
        }
        if (typeof st.announcement === "string") {
          setAnnouncement(st.announcement);
        }
        if (!initialPrefs.model && st.default_model) {
          setSelectedModel(st.default_model);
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

  // Productivity Handlers
  const handleAddTask = (text) => {
    setTasks((prev) => [
      { id: `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text, done: false },
      ...prev,
    ]);
  };

  const handleToggleTask = (id) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  const handleDeleteTask = (id) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleAddReminder = ({ title, datetime, repeat = "none" }) => {
    if ("Notification" in window && Notification.permission === "default") {
      try {
        Notification.requestPermission();
      } catch (_) {}
    }
    setReminders((prev) => [
      {
        id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        datetime,
        repeat,
        fired: false,
      },
      ...prev,
    ]);
    notify(`⏰ Pengingat "${title}" berhasil dijadwalkan!`);
  };

  const handleDeleteReminder = (id) => {
    setReminders((prev) => prev.filter((r) => r.id !== id));
  };

  const handleAddNote = ({ title, body }) => {
    setNotes((prev) => [
      { id: `nte_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title, body },
      ...prev,
    ]);
    notify("📌 Catatan tersimpan!");
  };

  const handleDeleteNote = (id) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const handleSaveTasksFromAction = (act) => {
    const items = Array.isArray(act.items) && act.items.length > 0 ? act.items : [act.title || "Tugas Baru"];
    const created = items.map((txt, idx) => ({
      id: `tsk_${Date.now()}_${idx}`,
      text: String(txt),
      done: false,
    }));
    setTasks((prev) => [...created, ...prev]);
    notify(`✅ ${created.length} item ditambahkan ke Checklist Tugas!`);
    setProductivityOpen(true);
  };

  const handleSaveReminderFromAction = (act) => {
    const fallbackDt = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 16);
    handleAddReminder({
      title: act.title || act.label || "Pengingat Bintang AI",
      datetime: act.datetime || fallbackDt,
      repeat: act.repeat || "none",
    });
    setProductivityOpen(true);
  };

  const handleToggleLocation = () => {
    if (userLocation) {
      setUserLocation(null);
      notify("📍 Lokasi Google Maps dinonaktifkan.");
      return;
    }
    if (!navigator.geolocation) {
      notify("Browser ini tidak mendukung fitur lokasi GPS.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        notify("📍 Lokasi aktif! Pencarian Google Maps kini akurat sesuai sekitarmu.");
      },
      () => {
        notify("Izin lokasi ditolak atau tidak tersedia.");
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  // Chat Handlers
  const handleNewChat = () => {
    if (isStreaming && abortRef.current) {
      abortRef.current.abort();
      setIsStreaming(false);
    }
    stopSpeaking();
    setToolStatus("");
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
    setToolStatus("");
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
    setToolStatus("");
  };

  const executeSendPrompt = async (overrideText = null, overrideMode = null) => {
    const textToSend = (overrideText !== null ? overrideText : inputText).trim();
    const currentAttachments = overrideText !== null ? [] : attachments;
    const modeToUse = overrideMode || activeMode;

    if (!textToSend && currentAttachments.length === 0) return;
    if (isStreaming) return;

    stopSpeaking();
    setInterimSpeech("");
    setToolStatus("");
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
      attachments: [],
      model: selectedModel,
    };

    setMessages((prev) => [...prev, optimisticUserMsg, placeholderAiMsg]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    let streamedText = "";
    const streamedAttachments = [];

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
          mode: modeToUse,
          web_search: webSearch,
          location: userLocation,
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
        onToolStatus: (lbl) => {
          setToolStatus(lbl);
        },
        onModelSwitched: (switchedModel) => {
          if (!switchedModel) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAiId ? { ...m, model: switchedModel } : m))
          );
        },
        onImage: (imgAtt) => {
          if (!imgAtt) return;
          streamedAttachments.push(imgAtt);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId ? { ...m, attachments: [...streamedAttachments] } : m
            )
          );
        },
        onCitations: (cits) => {
          if (!Array.isArray(cits) || !cits.length) return;
          for (const c of cits) {
            if (c && c.url) {
              streamedAttachments.push({ kind: "citation", title: c.title, url: c.url });
            }
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId ? { ...m, attachments: [...streamedAttachments] } : m
            )
          );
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
            attachments: streamedAttachments,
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
      setToolStatus("");
      abortRef.current = null;
    }
  };

  const handleRegenerateLast = async () => {
    if (!activeConvId || isStreaming) return;
    stopSpeaking();
    setToolStatus("");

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
        attachments: [],
        model: selectedModel,
      });
      return copy;
    });

    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    let streamedText = "";
    const streamedAttachments = [];

    try {
      await streamChatRequest({
        endpoint: "/api/chat/regenerate",
        signal: controller.signal,
        payload: {
          conversation_id: activeConvId,
          model: selectedModel,
          mode: activeMode,
          web_search: webSearch,
          location: userLocation,
          language,
          user_name: (userName || "Teman").trim() || "Teman",
        },
        onToolStatus: (lbl) => setToolStatus(lbl),
        onModelSwitched: (switchedModel) => {
          if (!switchedModel) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAiId ? { ...m, model: switchedModel } : m))
          );
        },
        onImage: (imgAtt) => {
          if (!imgAtt) return;
          streamedAttachments.push(imgAtt);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId ? { ...m, attachments: [...streamedAttachments] } : m
            )
          );
        },
        onCitations: (cits) => {
          if (!Array.isArray(cits) || !cits.length) return;
          for (const c of cits) {
            if (c && c.url) {
              streamedAttachments.push({ kind: "citation", title: c.title, url: c.url });
            }
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAiId ? { ...m, attachments: [...streamedAttachments] } : m
            )
          );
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
      setToolStatus("");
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

  const activeTasksCount = tasks.filter((t) => !t.done).length + reminders.length;

  return h(
    "div",
    { className: "app-shell" },
    h(StarfieldBg, null),

    // Left Navigation Sidebar
    h(Sidebar, {
      userName,
      isVerifiedOwner,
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
      onOpenOwnerModal: () => setOwnerModalOpen(true),
      onOpenFeaturesGuide: () => setFeaturesGuideOpen(true),
      onOpenProductivity: () => setProductivityOpen(true),
      activeTasksCount,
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

      announcement
        ? h(
            "div",
            { className: "owner-announce-banner" },
            h("span", null, "👑 "),
            h("span", null, announcement)
          )
        : null,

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
              isVerifiedOwner,
              activeMode,
              onSelectMode: setActiveMode,
              onTriggerPrompt: (promptText) => executeSendPrompt(promptText),
              onOpenFeaturesGuide: () => setFeaturesGuideOpen(true),
              onOpenProductivity: () => setProductivityOpen(true),
              onOpenOwnerModal: () => setOwnerModalOpen(true),
              activeTasksCount,
            })
          : h(
              "div",
              { className: "messages-thread" },
              messages.map((msg) =>
                h(MessageBubble, {
                  key: msg.id,
                  message: msg,
                  conversationTitle: activeTitle || "Dokumen Bintang AI",
                  userName,
                  isVerifiedOwner,
                  isLastAssistant: msg.id === lastAssistantId,
                  isStreaming,
                  toolStatus: msg.id === lastAssistantId ? toolStatus : "",
                  isSpeaking: speakingMessageId === msg.id,
                  onSpeak: speakText,
                  onRegenerate: handleRegenerateLast,
                  onOpenPdfStudio: (title, markdown) =>
                    setPdfStudio({ open: true, title, markdown }),
                  onSaveTasksFromAction: handleSaveTasksFromAction,
                  onSaveReminderFromAction: handleSaveReminderFromAction,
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
        webSearch,
        onToggleWebSearch: () => {
          setWebSearch((v) => {
            const next = !v;
            notify(
              next
                ? "🌐 Pencarian Web & Google Real-Time Diaktifkan."
                : "🌐 Pencarian Web Real-Time Dinonaktifkan."
            );
            return next;
          });
        },
        hasLocation: Boolean(userLocation),
        onRequestLocation: handleToggleLocation,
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
            h(
              "div",
              { className: "hero-emblem", style: { marginBottom: "4px" } },
              h(BintangStarIcon, { size: 38 })
            ),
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
                fontSize: "16px",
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
            ),
            h(
              "button",
              {
                type: "button",
                className: "owner-inline-link-btn",
                onClick: () => {
                  setShowNameModal(false);
                  setOwnerModalOpen(true);
                },
              },
              "👑 Saya Alif — Login sebagai Owner"
            )
          )
        )
      : null,

    // Owner Authentication & Control Dashboard Modal
    h(OwnerModal, {
      isOpen: ownerModalOpen,
      onClose: () => setOwnerModalOpen(false),
      isVerifiedOwner,
      onOwnerAuthChanged: (verified, ownerName) => {
        setIsVerifiedOwner(verified);
        if (verified) {
          setUserName(ownerName || "Alif");
          setShowNameModal(false);
        } else if ((userName || "").toLowerCase() === "alif") {
          setUserName("Teman");
        }
      },
      models,
      announcement,
      onAnnouncementUpdated: setAnnouncement,
      onNotify: notify,
    }),

    // Features Catalog & Guide Modal
    h(FeaturesGuideModal, {
      isOpen: featuresGuideOpen,
      onClose: () => setFeaturesGuideOpen(false),
      onTryFeature: (modeId, promptStr) => {
        setActiveMode(modeId);
        handleNewChat();
        setTimeout(() => {
          executeSendPrompt(promptStr, modeId);
        }, 30);
      },
      onOpenGuideAsPdf: () =>
        setPdfStudio({
          open: true,
          title: "Daftar Fitur & Kemampuan",
          markdown: buildGuideMarkdownForPdf(),
        }),
    }),

    // Productivity & Google Workspace Modal (Tasks, Reminders, Notes)
    h(ProductivityModal, {
      isOpen: productivityOpen,
      onClose: () => setProductivityOpen(false),
      tasks,
      onAddTask: handleAddTask,
      onToggleTask: handleToggleTask,
      onDeleteTask: handleDeleteTask,
      reminders,
      onAddReminder: handleAddReminder,
      onDeleteReminder: handleDeleteReminder,
      notes,
      onAddNote: handleAddNote,
      onDeleteNote: handleDeleteNote,
      onSendNoteToChat: (promptStr) => executeSendPrompt(promptStr),
    }),

    // Editable Document & PDF Studio Modal
    h(EditablePdfModal, {
      isOpen: pdfStudio.open,
      onClose: () => setPdfStudio((p) => ({ ...p, open: false })),
      initialTitle: pdfStudio.title,
      initialMarkdown: pdfStudio.markdown,
      onNotify: notify,
    }),

    // Settings Modal
    h(SettingsModal, {
      isOpen: settingsOpen,
      onClose: () => setSettingsOpen(false),
      userName,
      onChangeUserName: (val) => setUserName(val),
      isVerifiedOwner,
      onOpenOwnerModal: () => {
        setSettingsOpen(false);
        setOwnerModalOpen(true);
      },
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
