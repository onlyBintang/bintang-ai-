/**
 * Frontend API Service for Bintang AI.
 * Communicates exclusively with our secure Python backend (`/api/*`).
 * Never stores, reads, or exposes any API key on the client.
 */

const VISITOR_KEY = "bintang_ai_visitor_id_v1";
const OWNER_TOKEN_KEY = "bintang_ai_owner_token_v1";

export function getOwnerToken() {
  try {
    return localStorage.getItem(OWNER_TOKEN_KEY) || "";
  } catch (_) {
    return "";
  }
}

export function setOwnerToken(token) {
  try {
    if (token) localStorage.setItem(OWNER_TOKEN_KEY, token);
    else localStorage.removeItem(OWNER_TOKEN_KEY);
  } catch (_) {}
}

export function getVisitorId() {
  try {
    const isLocal =
      window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";
    let vid = localStorage.getItem(VISITOR_KEY);
    if (!vid) {
      vid = isLocal
        ? "default"
        : `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(VISITOR_KEY, vid);
    }
    return vid;
  } catch (_) {
    return "default";
  }
}

function buildHeaders(withJson = false) {
  const headers = { "X-Visitor-Id": getVisitorId() };
  const ownerTok = getOwnerToken();
  if (ownerTok) headers["X-Owner-Token"] = ownerTok;
  if (withJson) headers["Content-Type"] = "application/json";
  return headers;
}

export async function loginOwnerRequest(password) {
  const res = await fetch("/api/owner/login", {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify({ password }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Password Owner salah.");
  }
  if (data.owner_token) {
    setOwnerToken(data.owner_token);
  }
  return data;
}

export async function fetchOwnerStats() {
  const res = await fetch("/api/owner/stats", { headers: buildHeaders(false) });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Gagal memuat statistik Owner.");
  }
  return data;
}

export async function saveOwnerGlobalSettings(payload) {
  const res = await fetch("/api/owner/settings", {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Gagal menyimpan pengaturan Owner.");
  }
  return data;
}

export async function fetchServerStatus() {
  const res = await fetch("/api/status", { headers: buildHeaders(false) });
  if (!res.ok) throw new Error("Gagal memeriksa status server Bintang AI.");
  return res.json();
}

export async function saveServerSecretKey(apiKey) {
  const res = await fetch("/api/config/secret", {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify({ api_key: apiKey }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Gagal menyimpan API Key ke server.");
  }
  return data;
}

export async function fetchConversations(searchQuery = "") {
  const qs = searchQuery ? `?q=${encodeURIComponent(searchQuery)}` : "";
  const res = await fetch(`/api/conversations${qs}`, { headers: buildHeaders(false) });
  if (!res.ok) throw new Error("Gagal memuat riwayat percakapan.");
  const data = await res.json();
  return data.conversations || [];
}

export async function fetchConversationById(convId) {
  const res = await fetch(`/api/conversations/${encodeURIComponent(convId)}`, {
    headers: buildHeaders(false),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Percakapan tidak ditemukan.");
  }
  return data.conversation;
}

export async function renameConversation(convId, title) {
  const res = await fetch(`/api/conversations/${encodeURIComponent(convId)}`, {
    method: "PATCH",
    headers: buildHeaders(true),
    body: JSON.stringify({ title }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || "Gagal mengubah judul.");
  return data.conversation;
}

export async function deleteConversationById(convId) {
  const res = await fetch(`/api/conversations/${encodeURIComponent(convId)}`, {
    method: "DELETE",
    headers: buildHeaders(false),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || "Gagal menghapus percakapan.");
  return true;
}

export async function clearAllConversations() {
  const res = await fetch("/api/conversations", {
    method: "DELETE",
    headers: buildHeaders(false),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || "Gagal membersihkan riwayat.");
  return data.deleted_count;
}

/**
 * Stream a chat turn or regenerate request via Server-Sent Events over POST.
 */
export async function streamChatRequest({
  endpoint = "/api/chat/stream",
  payload,
  signal,
  onMeta,
  onDelta,
  onToolStatus,
  onImage,
  onCitations,
  onModelSwitched,
  onDone,
  onError,
}) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    let errMsg = `Kesalahan server (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson.error) errMsg = errJson.error;
    } catch (_) {
      // ignore
    }
    throw new Error(errMsg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex;
    while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
      const rawEvent = buffer.slice(0, sepIndex).trim();
      buffer = buffer.slice(sepIndex + 2);

      if (!rawEvent) continue;
      const dataLines = rawEvent
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim());

      if (!dataLines.length) continue;
      let parsed;
      try {
        parsed = JSON.parse(dataLines.join("\n"));
      } catch (_) {
        continue;
      }

      if (parsed.type === "meta" && onMeta) onMeta(parsed);
      else if (parsed.type === "delta" && onDelta) onDelta(parsed.text || "");
      else if (parsed.type === "tool_status" && onToolStatus) onToolStatus(parsed.label || "");
      else if (parsed.type === "image" && onImage) onImage(parsed.attachment);
      else if (parsed.type === "citations" && onCitations) onCitations(parsed.citations || []);
      else if (parsed.type === "model_switched" && onModelSwitched) onModelSwitched(parsed.model);
      else if (parsed.type === "done" && onDone) onDone(parsed);
      else if (parsed.type === "error" && onError) onError(parsed);
    }
  }
}

export async function fetchNeuralTtsAudio(text, voice = "Kore") {
  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice }),
  });
  if (!res.ok) {
    let msg = "Gagal membuat audio TTS.";
    try {
      const j = await res.json();
      if (j.error) msg = j.error;
    } catch (_) {}
    throw new Error(msg);
  }
  return res.blob();
}

/**
 * Encode a browser File object into Base64 attachment metadata ready for upload.
 */
export function encodeFileAttachment(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 25 * 1024 * 1024) {
      reject(new Error(`Ukuran file "${file.name}" melebihi batas 25 MB.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const base64Data = dataUrl.includes(",") ? dataUrl.split(",", 2)[1] : dataUrl;
      const isImage = (file.type || "").startsWith("image/");
      resolve({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        mime_type: file.type || "application/octet-stream",
        size: file.size,
        kind: isImage ? "image" : "document",
        data: base64Data,
        preview_url: isImage ? dataUrl : null,
      });
    };
    reader.onerror = () => reject(new Error(`Gagal membaca file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}
