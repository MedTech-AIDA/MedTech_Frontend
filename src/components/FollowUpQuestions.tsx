// src/components/FollowUpQuestions.tsx
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { WS_BASE } from "../config";

interface FollowUpQuestionsProps {
  sessionId: string;
  onComplete: () => void;
  onError: (error: any) => void;
  onConnectionStatus: (status: boolean) => void;
}

interface Option {
  key: string;
  value: string;
}

interface Message {
  type: "bot" | "user";
  content: string;
  options?: Option[];
}

const DEFAULT_MAX_RECONNECT = 5;
const DEFAULT_HEARTBEAT_MS = 15000;
const DEFAULT_MESSAGE_TIMEOUT_MS = 30000;
const LOADING_MESSAGES = [
  "Analyzing your symptoms...",
  "Processing medical data...",
  "Consulting medical knowledge base...",
  "Preparing follow-up questions..."
];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const FollowUpQuestions: React.FC<FollowUpQuestionsProps> = ({
  sessionId,
  onComplete,
  onError,
  onConnectionStatus
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isComplete, setIsComplete] = useState<boolean>(false);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [reconnectAttempts, setReconnectAttempts] = useState<number>(0);
  const [loadingMessage, setLoadingMessage] = useState<string>(LOADING_MESSAGES[0]);

  const wsRef = useRef<WebSocket | null>(null);
  const mountedRef = useRef<boolean>(true);
  const heartbeatRef = useRef<number | null>(null);
  const msgTimeoutRef = useRef<number | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const loadingIntervalRef = useRef<number | null>(null);
  const lastMessageAtRef = useRef<number>(Date.now());
  const chatBoxRef = useRef<HTMLDivElement | null>(null);

  // helper to safely append messages and auto-scroll
  const pushMessage = useCallback((m: Message) => {
    setMessages(prev => {
      const next = [...prev, m];
      return next;
    });
    lastMessageAtRef.current = Date.now();
    // scroll after DOM update
    setTimeout(() => {
      if (chatBoxRef.current) {
        chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
      }
    }, 0);
  }, []);

  const setLoadingMessageRandom = useCallback(() => {
    const idx = Math.floor(Math.random() * LOADING_MESSAGES.length);
    setLoadingMessage(LOADING_MESSAGES[idx]);
  }, []);

  // clear timers & ws
  const cleanup = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch { /* ignore */ }
      wsRef.current = null;
    }
    if (heartbeatRef.current) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
    if (msgTimeoutRef.current) {
      window.clearTimeout(msgTimeoutRef.current);
      msgTimeoutRef.current = null;
    }
    if (reconnectTimeoutRef.current) {
      window.clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (loadingIntervalRef.current) {
      window.clearInterval(loadingIntervalRef.current);
      loadingIntervalRef.current = null;
    }
  }, []);

  // central error handler
  const handleError = useCallback((err: any) => {
    if (!mountedRef.current) return;
    const msg = err?.message ?? String(err) ?? "Unknown error";
    console.error("FollowUpQuestions error:", err);
    setError(msg);
    setIsLoading(false);
    onError?.(err);
    cleanup();
  }, [cleanup, onError]);

  // safe text extractor for various payload types (string | Blob | ArrayBuffer)
  const extractText = async (data: any): Promise<string> => {
    try {
      if (typeof data === "string") return data;
      // Blob-like
      if (data instanceof Blob && typeof data.text === "function") {
        return await data.text();
      }
      // ArrayBuffer
      if (data instanceof ArrayBuffer) {
        const dec = new TextDecoder();
        return dec.decode(new Uint8Array(data));
      }
      // fallback stringify
      return JSON.stringify(data);
    } catch (e) {
      return String(data);
    }
  };

  // parse incoming WS messages and push to UI
  const handleIncoming = useCallback(async (raw: any) => {
    if (!mountedRef.current) return;
    try {
      const text = await extractText(raw);
      // attempt parse JSON; fallback to raw text
      let data: any = text;
      try { data = JSON.parse(text); } catch { /* not JSON */ }

      // Reset message timeout watcher on any incoming message
      lastMessageAtRef.current = Date.now();
      if (msgTimeoutRef.current) {
        window.clearTimeout(msgTimeoutRef.current);
        msgTimeoutRef.current = window.setTimeout(() => {
          if (Date.now() - lastMessageAtRef.current > DEFAULT_MESSAGE_TIMEOUT_MS) {
            console.warn("FollowUpQuestions: message timeout, closing WS");
            try { wsRef.current?.close(); } catch { /* ignore */ }
          }
        }, DEFAULT_MESSAGE_TIMEOUT_MS);
      }

      // Normalized handling
      if (data && typeof data === "object" && (data.question || data.message || data.error || data.status)) {
        if (data.question) {
          pushMessage({ type: "bot", content: String(data.question), options: Array.isArray(data.options) ? data.options : undefined });
          setIsLoading(false);
          setError(null);
          if (loadingIntervalRef.current) {
            window.clearInterval(loadingIntervalRef.current);
            loadingIntervalRef.current = null;
          }
        } else if (data.message) {
          pushMessage({ type: "bot", content: String(data.message) });
          if (data.status === "ready_for_diagnosis" || /diagnosis complete/i.test(String(data.message))) {
            setIsComplete(true);
            setIsLoading(false);
            cleanup();
            onComplete();
          }
        } else if (data.error) {
          const emsg = String(data.error);
          pushMessage({ type: "bot", content: `Error: ${emsg}` });
          handleError(new Error(emsg));
        } else {
          // generic object
          pushMessage({ type: "bot", content: JSON.stringify(data) });
        }
      } else {
        // string fallback
        pushMessage({ type: "bot", content: String(data) });
      }
    } catch (e) {
      console.error("Failed to parse WS message:", e);
      handleError(e);
    }
  }, [cleanup, handleError, onComplete, pushMessage]);

  // send answer safely over ws
  const sendAnswer = useCallback(async (text: string) => {
    if (!text || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setIsSubmitting(true);
    try {
      wsRef.current.send(text);
      pushMessage({ type: "user", content: text });
      setAnswer("");
      setIsLoading(true);
      setLoadingMessageRandom();
    } catch (err) {
      handleError(err);
    } finally {
      // small delay to avoid UI flicker if send is synchronous
      setTimeout(() => setIsSubmitting(false), 250);
    }
  }, [handleError, pushMessage, setLoadingMessageRandom]);

  // connect + reconnection/backoff logic
  const connect = useCallback(async (attempt = 0) => {
    if (!mountedRef.current) return;
    setError(null);
    setIsLoading(true);
    setLoadingMessageRandom();

    let ws: WebSocket;
    try {
      ws = api?.createFollowUpWebSocket ? api.createFollowUpWebSocket(sessionId) : new WebSocket(`${WS_BASE}/followup/${encodeURIComponent(sessionId)}`);
    } catch (err) {
      handleError(err);
      return;
    }

    // attach early to ref
    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current) return;
      console.info("FollowUpQuestions: ws open");
      setIsConnected(true);
      onConnectionStatus(true);
      setReconnectAttempts(0);
      setIsLoading(false);

      // heartbeat
      if (heartbeatRef.current) {
        window.clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
      heartbeatRef.current = window.setInterval(() => {
        try {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: "ping" }));
          }
        } catch { /* ignore */ }
      }, DEFAULT_HEARTBEAT_MS) as unknown as number;

      // loading message cycle for UX clarity
      if (loadingIntervalRef.current) {
        window.clearInterval(loadingIntervalRef.current);
      }
      loadingIntervalRef.current = window.setInterval(() => {
        setLoadingMessageRandom();
      }, 3000) as unknown as number;

      // reset message timeout watch
      lastMessageAtRef.current = Date.now();
      if (msgTimeoutRef.current) {
        window.clearTimeout(msgTimeoutRef.current);
        msgTimeoutRef.current = null;
      }
      msgTimeoutRef.current = window.setTimeout(() => {
        if (Date.now() - lastMessageAtRef.current > DEFAULT_MESSAGE_TIMEOUT_MS) {
          console.warn("FollowUpQuestions: message timeout, closing WS");
          try { wsRef.current?.close(); } catch { /* ignore */ }
        }
      }, DEFAULT_MESSAGE_TIMEOUT_MS) as unknown as number;
    };

    ws.onmessage = (evt) => {
      lastMessageAtRef.current = Date.now();
      // evt.data may be string | Blob | ArrayBuffer
      handleIncoming(evt.data);
    };

    ws.onclose = (ev) => {
      if (!mountedRef.current) return;
      console.warn("FollowUpQuestions: ws closed", ev.code, ev.reason);
      setIsConnected(false);
      onConnectionStatus(false);

      if (heartbeatRef.current) { window.clearInterval(heartbeatRef.current); heartbeatRef.current = null; }
      if (loadingIntervalRef.current) { window.clearInterval(loadingIntervalRef.current); loadingIntervalRef.current = null; }
      if (msgTimeoutRef.current) { window.clearTimeout(msgTimeoutRef.current); msgTimeoutRef.current = null; }

      // If completed, do not reconnect
      if (isComplete) return;

      // exponential backoff (capped)
      const nextAttempt = attempt + 1;
      if (nextAttempt <= DEFAULT_MAX_RECONNECT) {
        setReconnectAttempts(nextAttempt);
        const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
        reconnectTimeoutRef.current = window.setTimeout(() => {
          if (mountedRef.current) connect(nextAttempt);
        }, delay) as unknown as number;
      } else {
        handleError(new Error("Connection lost. Please try again later."));
      }
    };

    ws.onerror = (ev) => {
      console.error("FollowUpQuestions ws error:", ev);
      // Let onclose fire; but also surface a friendly error
      setError("WebSocket connection error");
      onError?.(new Error("WebSocket connection error"));
    };
  }, [handleError, handleIncoming, onConnectionStatus, setLoadingMessageRandom, sessionId, isComplete, onError]);

  // lifecycle: mount/unmount
  useEffect(() => {
    mountedRef.current = true;
    setMessages([]);
    setIsComplete(false);
    setIsConnected(false);
    setError(null);
    setReconnectAttempts(0);

    connect(0);

    return () => {
      mountedRef.current = false;
      cleanup();
    };
    // reconnect when sessionId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // form submit
  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim()) return;
    sendAnswer(answer.trim());
  }, [answer, sendAnswer]);

  // manual retry without full reload
  const retryConnect = useCallback(() => {
    cleanup();
    setError(null);
    setIsLoading(true);
    connect(0);
  }, [cleanup, connect]);

  if (isComplete) return null;

  return (
    <div className="max-w-2xl mx-auto">
      {error && (
        <div className="bg-red-50 p-4 rounded-md text-red-800 mb-6" role="alert">
          <p className="font-medium">Error</p>
          <p>{error}</p>
          <div className="mt-2 flex gap-2">
            <button onClick={retryConnect} className="px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700">Retry</button>
            <button onClick={() => window.location.reload()} className="px-3 py-1 border border-red-600 text-red-600 rounded-md hover:bg-red-50">Reload Page</button>
          </div>
        </div>
      )}

      {!isConnected && isLoading && (
        <div className="text-center py-4">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto" aria-hidden />
          <p className="mt-2 text-gray-600">{loadingMessage}</p>
        </div>
      )}

      {(!isConnected && !isLoading) && (
        <div className="text-center py-4">
          <p className="text-red-600">Connection lost. Attempting to reconnect...</p>
          <p className="text-sm text-gray-600">Attempt {reconnectAttempts} of {DEFAULT_MAX_RECONNECT}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button onClick={retryConnect} className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">Retry Now</button>
            <button onClick={() => window.location.reload()} className="px-4 py-2 border border-gray-300 rounded-md">Reload</button>
          </div>
        </div>
      )}

      <div
        ref={chatBoxRef}
        className="border border-gray-300 rounded-md p-4 mb-4 h-[400px] overflow-y-auto bg-white flex flex-col gap-2"
        role="log"
        aria-live="polite"
      >
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.type === "user" ? "justify-end" : "justify-start"} items-end`}>
            {m.type === "bot" ? (
              <div className="flex items-end gap-2 max-w-full">
                <span className="material-icons bg-blue-100 text-blue-600 rounded-full p-1">smart_toy</span>
                <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-4 py-2 max-w-xs shadow text-sm break-words">
                  {m.content}
                  {m.options && (
                    <div className="mt-2 space-y-1">
                      {m.options.map((opt, idx) => (<div key={idx} className="text-gray-600">{opt.key}: {opt.value}</div>))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-end gap-2">
                <div className="bg-blue-500 text-white rounded-lg px-4 py-2 max-w-xs shadow text-sm break-words">{m.content}</div>
                <span className="material-icons bg-blue-500 text-white rounded-full p-1">person</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {isConnected && (
        <form onSubmit={handleSubmit} className="flex gap-2 mt-2" aria-label="Follow up answer form">
          <input
            type="text"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Type your answer..."
            className="flex-1 px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            disabled={isSubmitting}
            aria-disabled={isSubmitting}
          />
          <button
            type="submit"
            disabled={!answer.trim() || isSubmitting}
            className={`px-4 py-2 rounded-md text-white font-medium ${(!answer.trim() || isSubmitting) ? "bg-gray-400 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-700"}`}
            aria-busy={isSubmitting}
          >
            {isSubmitting ? "Submitting..." : <span className="material-icons">send</span>}
          </button>
        </form>
      )}
    </div>
  );
};

export default FollowUpQuestions;
