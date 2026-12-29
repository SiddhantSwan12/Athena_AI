import axios from "axios";

export const BASE = (process.env.REACT_APP_BACKEND_URL || "").replace(/\/+$/, "");

export const TOKEN_KEY = "athena_token";
export const USER_KEY = "athena_user";
// Sent on window, so that this file needs to know nothing about React or routing.
export const SESSION_EXPIRED = "athena:session-expired";
export const CONNECTION_TROUBLE = "athena:connection-trouble";

const announce = (name) => window.dispatchEvent(new Event(name));

const api = axios.create({ baseURL: BASE, timeout: 30_000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => {
    // A wrong API address on a single-page host answers 200 with the app's own HTML.
    if (typeof response.data === "string" && /^\s*<!doctype html/i.test(response.data)) {
      announce(CONNECTION_TROUBLE);
      return Promise.reject(new Error("Network Error"));
    }
    return response;
  },
  (error) => {
    const status = error?.response?.status;
    if (status === 401 && localStorage.getItem(TOKEN_KEY)) announce(SESSION_EXPIRED);
    if (!error?.response || status >= 500) announce(CONNECTION_TROUBLE);
    return Promise.reject(error);
  }
);

const data = (request) => request.then((response) => response.data);

export const authApi = {
  signup: (body) => data(api.post("/api/auth/signup", body)),
  login: (body) => data(api.post("/api/auth/login", body)),
  guest: () => data(api.post("/api/auth/guest")),
  me: () => data(api.get("/api/auth/me")),
};

export const healthApi = {
  // 503 is a normal answer here: the body says what is wrong.
  check: () => data(api.get("/api/health", { timeout: 20_000, validateStatus: (s) => s === 200 || s === 503 })),
};

export const demoApi = {
  search: (question) => data(api.post("/api/demo/search", { question }, { timeout: 15_000 })),
};

export const speechApi = {
  realtimeToken: () => data(api.post("/api/speech/realtime-token")),
};

const STREAM_ROUTES = { youtube: "stream-youtube", audio: "stream-audio", image: "stream-image" };

function streamRequest(payload, attachment) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (attachment && attachment.kind !== "youtube") {
    const body = new FormData();
    body.append("query", payload.query || "");
    if (payload.vertical) body.append("vertical", payload.vertical);
    if (payload.conversation_id) body.append("conversation_id", payload.conversation_id);
    body.append(attachment.kind, attachment.file);
    return { headers, body };
  }
  return {
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(attachment ? { ...payload, youtube_url: attachment.url } : payload),
  };
}

function parseEvent(block) {
  const lines = block.split(/\r?\n/);
  const name = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
  const body = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("\n");
  return name && body ? { name, data: JSON.parse(body) } : null;
}

export const chatApi = {
  stream: async (payload, handlers = {}, attachment = null, signal = undefined) => {
    let response;
    try {
      response = await fetch(`${BASE}/api/chat/${STREAM_ROUTES[attachment?.kind] || "stream"}`, {
        method: "POST",
        signal,
        ...streamRequest(payload, attachment),
      });
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      announce(CONNECTION_TROUBLE);
      throw new Error("Network Error");
    }

    if (response.status === 401) {
      announce(SESSION_EXPIRED);
      throw new Error("Your session has ended. Sign in again to continue.");
    }
    if (!response.ok) {
      if (response.status >= 500) announce(CONNECTION_TROUBLE);
      const body = await response.json().catch(() => null);
      const error = new Error("Athena couldn't answer that. Please try again.");
      error.response = { status: response.status, data: body };
      throw error;
    }
    if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
      announce(CONNECTION_TROUBLE);
      throw new Error("Network Error");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let final = null;

    const dispatch = (block) => {
      const event = parseEvent(block);
      if (!event) return;
      if (event.name === "error") throw new Error(event.data.detail);
      if (event.name === "progress") handlers.onProgress?.(event.data);
      if (event.name === "meta") handlers.onMeta?.(event.data);
      if (event.name === "token") handlers.onToken?.(event.data);
      if (event.name === "done") final = event.data;
    };

    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() || "";
      blocks.forEach(dispatch);
      if (done) break;
    }
    if (buffer.trim()) dispatch(buffer);
    if (!final) throw new Error("The connection closed before the answer was finished.");
    return final;
  },
};

export const ingestApi = {
  uploadFile: (file, vertical, title, onProgress) => {
    const body = new FormData();
    body.append("file", file);
    body.append("vertical", vertical);
    body.append("title", title);
    return data(
      api.post("/api/ingest/file", body, {
        timeout: 120_000,
        onUploadProgress: (event) => event.total && onProgress?.(event.loaded / event.total),
      })
    );
  },
  uploadText: (body) => data(api.post("/api/ingest/text", body, { timeout: 120_000 })),
  listDocuments: () => data(api.get("/api/ingest/documents")),
  listShared: () => data(api.get("/api/ingest/documents/shared")),
  deleteDocument: (id) => data(api.delete(`/api/ingest/documents/${id}`)),
};

export const convosApi = {
  list: () => data(api.get("/api/conversations")),
  get: (id) => data(api.get(`/api/conversations/${encodeURIComponent(id)}`)),
  remove: (id) => data(api.delete(`/api/conversations/${encodeURIComponent(id)}`)),
  listInvestigations: () => data(api.get("/api/conversations/investigations")),
  getInvestigation: (id) => data(api.get(`/api/conversations/investigations/${encodeURIComponent(id)}`)),
};

export default api;
