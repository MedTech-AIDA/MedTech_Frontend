// src/services/api.ts
import axios, { AxiosError } from "axios";
import { API_BASE, WS_BASE } from "../config";
/**
 * API / WebSocket service for MedTech frontend
 * - Uses API_BASE and WS_BASE from src/config.ts
 * - Exports `api` helper object + standalone utilities (apiRequest, connectToWebSocket)
 */

/* ========== Types ========== */
export interface PatientData {
  name: string;
  age: number;
  gender: string;
  symptoms: string[] | string;
}

export interface SessionData {
  name: string;
  age: number;
  gender: string;
  symptoms: string[];
  chat_history: any[];
}

export interface FollowUpOption {
  key: string;
  value: string;
}

export interface FollowUpQuestion {
  question: string;
  options: FollowUpOption[];
  status: "waiting_for_answer" | "ready_for_diagnosis";
}

export interface ApiError {
  message: string;
  status?: number;
  isNetworkError?: boolean;
}

export interface SymptomResponse {
  message: string;
  status: "symptom_submitted";
  session_id: string;
}

/* ========== Configuration ========== */

const DEFAULT_TIMEOUT = 30_000; // 30s
const MAX_RETRIES = 3;

/* ========== Axios instance ========== */

const axiosInstance = axios.create({
  baseURL: API_BASE,
  timeout: DEFAULT_TIMEOUT,
  headers: {
    "Content-Type": "application/json",
  },
});

// Log used endpoints at startup (helpful for debugging)
console.info("API base URL:", API_BASE);
console.info("WS base URL:", WS_BASE);

/* ========== Helpers ========== */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const formatAxiosError = (err: unknown): ApiError => {
  if (axios.isAxiosError(err)) {
    const ae = err as AxiosError<{ message?: string }>;
    if (ae.response) {
      return {
        message: ae.response.data?.message || "Server error",
        status: ae.response.status,
      };
    }
    if (ae.request) {
      return {
        message: "No response from server. Please check your internet connection.",
        isNetworkError: true,
      };
    }
  }
  return { message: err instanceof Error ? err.message : String(err) };
};

/**
 * Generic apiRequest using fetch to support streaming blob progress (optional)
 * - path should start with '/'
 */
export async function apiRequest<T = any>(
  path: string,
  method: "GET" | "POST" | "PUT" | "DELETE" = "GET",
  data?: any,
  options?: {
    signal?: AbortSignal;
    onProgress?: (percent: number) => void; // only used for blob responses streaming
    isBlob?: boolean; // force blob
  }
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const controller = new AbortController();
  const mergedSignal = options?.signal ?? controller.signal;

  // Don't create conflicting timeouts here - axiosInstance has timeout for typical calls
  try {
    const resp = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
      },
      body: data ? JSON.stringify(data) : undefined,
      signal: mergedSignal,
    });

    if (!resp.ok) {
      // try parse error body
      const txt = await resp.text().catch(() => "");
      let body: any = null;
      try { body = txt ? JSON.parse(txt) : null; } catch { body = txt; }
      throw new Error(body?.message || `Request failed with status ${resp.status}`);
    }

    // handle streaming blob progress if requested
    const contentType = (resp.headers.get("content-type") || "").toLowerCase();

    if (options?.onProgress && resp.body) {
      // stream and report progress (only works when server provides content-length)
      const contentLength = Number(resp.headers.get("content-length")) || 0;
      const reader = resp.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.length;
          if (contentLength > 0) {
            const percent = Math.round((received / contentLength) * 100);
            options.onProgress(Math.min(percent, 100));
          }
        }
      }
      const blob = new Blob(chunks);
      if (options?.isBlob || contentType.includes("application/pdf")) {
        return (blob as unknown) as T;
      }
      // attempt to parse blob text as JSON
      const text = await blob.text();
      try {
        return JSON.parse(text) as T;
      } catch {
        return (text as unknown) as T;
      }
    }

    // non-streaming handling
    if (options?.isBlob || contentType.includes("application/pdf")) {
      return (await resp.blob()) as unknown as T;
    }

    if (contentType.includes("application/json")) {
      return (await resp.json()) as T;
    }

    // fallback to text
    return (await resp.text()) as unknown as T;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Request aborted or timed out.");
    }
    throw err;
  } finally {
    // nothing to cleanup here, caller can abort via provided signal
  }
}

/**
 * Retry wrapper for axios requests with exponential backoff
 */
async function retryRequest<T>(fn: () => Promise<T>, retries = MAX_RETRIES, delayMs = 500): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    // If axios error with 4xx, don't retry
    if (axios.isAxiosError(err) && err.response && err.response.status >= 400 && err.response.status < 500) {
      throw err;
    }
    if (retries <= 0) throw err;
    await sleep(delayMs);
    return retryRequest(fn, retries - 1, delayMs * 2);
  }
}

/* ========== WebSocket connector with backoff ========== */

export type WebSocketHandle = {
  close: (code?: number, reason?: string) => void;
};

/**
 * Connect to follow-up WebSocket for given sessionId.
 * - callbacks: onQuestion, onComplete, onError
 * - returns a handle with `close()` method to intentionally close
 */
export function connectToWebSocket(
  sessionId: string,
  onQuestion: (question: string, options: FollowUpOption[], sendAnswer: (answer: string) => void) => void,
  onComplete: (message?: string) => void,
  onError: (err: ApiError) => void
): WebSocketHandle {
  let socket: WebSocket | null = null;
  let reconnectAttempts = 0;
  let intentionalClose = false;
  let connTimeout: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  const MAX_RECONNECT = 5;
  const CONNECTION_TIMEOUT_MS = 10_000; // 10s

  const buildWsUrl = () => {
    // WS_BASE already includes protocol (ws/wss)
    const base = WS_BASE.replace(/\/+$/, "");
    return `${base}/followup/${encodeURIComponent(sessionId)}`;
  };

  const cleanupTimeouts = () => {
    if (connTimeout) { clearTimeout(connTimeout); connTimeout = null; }
    if (reconnectTimeout) { clearTimeout(reconnectTimeout); reconnectTimeout = null; }
  };

  const closeSocket = (code?: number, reason?: string) => {
    intentionalClose = true;
    cleanupTimeouts();
    if (socket) {
      try {
        socket.close(code ?? 1000, reason ?? "Client close");
      } catch (e) {
        console.warn("Error closing socket:", e);
      }
      socket = null;
    }
  };

  const connect = () => {
    cleanupTimeouts();
    try {
      const wsUrl = buildWsUrl();
      console.info("Connecting WebSocket:", { wsUrl, sessionId, attempt: reconnectAttempts });
      // close existing
      if (socket) {
        try { socket.close(); } catch { /* ignore */ }
        socket = null;
      }
      socket = new WebSocket(wsUrl);

      // connection timeout guard
      connTimeout = setTimeout(() => {
        if (socket && socket.readyState !== WebSocket.OPEN) {
          try { socket.close(); } catch { /* ignore */ }
          if (!intentionalClose && reconnectAttempts < MAX_RECONNECT) {
            reconnectAttempts++;
            const delay = Math.min(1000 * Math.pow(2, reconnectAttempts - 1), 30_000);
            reconnectTimeout = setTimeout(connect, delay);
          } else {
            onError({ message: "Connection timed out", isNetworkError: true });
          }
        }
      }, CONNECTION_TIMEOUT_MS);

      socket.onopen = () => {
        console.info("WebSocket open");
        cleanupTimeouts();
        reconnectAttempts = 0;
      };

      socket.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          // expected shapes: { question, options } | { message, status } | { error }
          if (data.question) {
            const options: FollowUpOption[] = Array.isArray(data.options) ? data.options : [];
            // supply a sendAnswer callback
            onQuestion(String(data.question), options, (answer: string) => {
              try {
                if (socket && socket.readyState === WebSocket.OPEN) {
                  socket.send(String(answer));
                }
              } catch (e) {
                console.error("Failed to send answer over WS:", e);
              }
            });
            return;
          }

          if (data.message) {
            if (data.status === "ready_for_diagnosis") {
              onComplete(String(data.message));
              try { socket?.close(); } catch { /* ignore */ }
              return;
            }
            // else just pass as a question-less message
            onQuestion(String(data.message), [], () => {});
            return;
          }

          if (data.status === "ready_for_diagnosis") {
            onComplete();
            try { socket?.close(); } catch { /* ignore */ }
            return;
          }

          if (data.error) {
            onError({ message: String(data.error) });
            return;
          }

          // fallback: pass raw as message
          onQuestion(typeof data === "string" ? data : JSON.stringify(data), [], () => {});
        } catch (err) {
          console.warn("Malformed WS message:", err, "raw:", evt.data);
          onError({ message: "Invalid message from server" });
        }
      };

      socket.onerror = (ev) => {
        console.error("WebSocket error", ev);
        onError({ message: "WebSocket error", isNetworkError: true });
      };

      socket.onclose = (ev) => {
        cleanupTimeouts();
        console.info("WebSocket closed", { code: ev.code, reason: ev.reason, wasClean: ev.wasClean });
        if (!intentionalClose && reconnectAttempts < MAX_RECONNECT) {
          reconnectAttempts++;
          const delay = Math.min(1000 * Math.pow(2, reconnectAttempts - 1), 30_000);
          reconnectTimeout = setTimeout(connect, delay);
        } else if (!intentionalClose) {
          onError({ message: "Unable to maintain connection", isNetworkError: true });
        }
      };
    } catch (err) {
      console.error("connectToWebSocket error:", err);
      onError({ message: String(err) });
    }
  };

  // start
  connect();

  return {
    close: () => closeSocket(1000, "Client closed"),
  };
}

/* ========== High level API methods (uses axios instance) ========== */

/**
 * submitPatientData: normalizes symptoms and posts to /symptom
 */
export async function submitPatientData(data: PatientData): Promise<SymptomResponse> {
  const normalized = {
    ...data,
    symptoms: Array.isArray(data.symptoms)
      ? data.symptoms.map((s) => String(s).trim()).filter(Boolean)
      : String(data.symptoms ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
  };

  try {
    const res = await retryRequest(() => axiosInstance.post<SymptomResponse>("/symptom", normalized));
    return res.data;
  } catch (err) {
    throw formatAxiosError(err);
  }
}

/**
 * generateReport: attempts to download a PDF blob from /generate_report/{sessionId}
 * - returns Blob (PDF) or throws formatted ApiError
 */
export async function generateReport(sessionId: string, onProgress?: (p: number) => void): Promise<Blob> {
  const url = `/generate_report/${encodeURIComponent(sessionId)}`;

  // Use apiRequest for streaming + progress support when available
  try {
    // Try axios first (easy blob)
    const res = await retryRequest(() =>
      axiosInstance.get<Blob>(url, {
        responseType: "blob",
        onDownloadProgress: (ev) => {
          if (onProgress && ev.total) {
            const percent = Math.round((ev.loaded * 100) / ev.total);
            onProgress(Math.min(percent, 100));
          }
        },
      })
    );
    return res.data;
  } catch (err) {
    // fallback to fetch-based apiRequest (handles streaming)
    try {
      const blob = await apiRequest<Blob>(url, "GET", undefined, { onProgress, isBlob: true });
      return blob;
    } catch (e) {
      throw formatAxiosError(e);
    }
  }
}

/* simple wrapper to ask general medical question */
export async function askMedicalQuestion(question: string): Promise<{ answer: string; explanation?: string }> {
  try {
    const res = await retryRequest(() => axiosInstance.post("/ask", { question }));
    return res.data;
  } catch (err) {
    throw formatAxiosError(err);
  }
}

/* Additional helpers to fetch session & saved reports */
export const api = {
  submitSymptoms: async (data: PatientData) => {
    return submitPatientData(data);
  },

  getSessionData: async (sessionId: string) => {
    try {
      const res = await retryRequest(() => axiosInstance.get<SessionData>(`/session/${encodeURIComponent(sessionId)}`));
      return res.data;
    } catch (err) {
      throw formatAxiosError(err);
    }
  },

  generateReport: async (sessionId: string) => {
    return generateReport(sessionId);
  },

  // returns a WebSocket object for components that want direct control
  createFollowUpWebSocket: (sessionId: string): WebSocket => {
    const wsUrl = `${WS_BASE.replace(/\/+$/, "")}/followup/${encodeURIComponent(sessionId)}`;
    console.info("Creating WebSocket:", wsUrl);
    return new WebSocket(wsUrl);
  },

  saveDiagnosisReport: async (reportData: any) => {
    try {
      const res = await retryRequest(() => axiosInstance.post("/save_report", reportData));
      return res.data;
    } catch (err) {
      throw formatAxiosError(err);
    }
  },

  getDiagnosisReport: async (sessionId: string) => {
    try {
      const res = await retryRequest(() => axiosInstance.get(`/get_report/${encodeURIComponent(sessionId)}`));
      return res.data;
    } catch (err) {
      throw formatAxiosError(err);
    }
  },
};

export default api;
