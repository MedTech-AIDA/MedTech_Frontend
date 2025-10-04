import React, { useEffect, useRef, useState, useCallback } from "react";
import { getSessionId } from "../utils/sessionStorage";
import { WS_BASE } from "../config";

interface Message {
  type: "bot" | "user";
  content: string;
  options?: Array<{ key: string; value: string }>;
}

interface DiagnosisTestProps {
  onComplete: () => void;
  onError?: (error: any) => void;
  onConnectionStatus?: (status: boolean) => void;
}

const DiagnosisTest: React.FC<DiagnosisTestProps> = ({ onComplete, onError, onConnectionStatus }) => {
  const [sessionId, setSessionId] = useState<string>("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [userAnswer, setUserAnswer] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const mountedRef = useRef<boolean>(true);
  const chatBoxRef = useRef<HTMLDivElement | null>(null);

  // Keep a stable push function
  const pushMessage = useCallback((m: Message) => {
    setMessages((prev) => {
      const next = [...prev, m];
      // scroll after render
      setTimeout(() => {
        if (chatBoxRef.current) {
          chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
        }
      }, 50);
      return next;
    });
  }, []);

  const connectWebSocket = useCallback(
    (sid: string) => {
      if (!sid) {
        setError("No sessionId provided");
        return;
      }

      // Clear previous error and messages
      setError(null);
      setMessages([]);
      pushMessage({ type: "bot", content: "Connecting..." });

      // Close existing socket if any
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          /* ignore */
        }
        wsRef.current = null;
      }

      const wsUrl = `${WS_BASE}/followup/${encodeURIComponent(sid)}`;
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!mountedRef.current) return;
          setIsConnected(true);
          onConnectionStatus?.(true);
          pushMessage({ type: "bot", content: "🟢 Connected" });
        };

        ws.onmessage = (evt) => {
          if (!mountedRef.current) return;
          try {
            const data = JSON.parse(evt.data);

            // If model sends question + options
            if (data.question) {
              pushMessage({
                type: "bot",
                content: String(data.question),
                options: Array.isArray(data.options) ? data.options : undefined,
              });
              return;
            }

            // If model sends message or status
            if (data.message) {
              pushMessage({ type: "bot", content: String(data.message) });

              // Check for completion signals (status OR message text)
              const status = data.status ?? null;
              if (status === "ready_for_diagnosis" || /diagnosis complete/i.test(String(data.message))) {
                // close gracefully
                try {
                  ws.close();
                } catch {
                  /* ignore */
                }
                onComplete();
                return;
              }
            }

            // If server sends an explicit status-only message
            if (data.status && data.status === "ready_for_diagnosis") {
              pushMessage({ type: "bot", content: "Ready for diagnosis." });
              try {
                ws.close();
              } catch {}
              onComplete();
              return;
            }

            // If server reports an error
            if (data.error) {
              const errMsg = String(data.error);
              pushMessage({ type: "bot", content: `Error: ${errMsg}` });
              setError(errMsg);
              onError?.(new Error(errMsg));
              return;
            }

            // fallback: server sent something unexpected
            pushMessage({ type: "bot", content: typeof data === "string" ? data : JSON.stringify(data) });
          } catch (err) {
            console.error("Failed to parse ws message", err);
            pushMessage({ type: "bot", content: "Error parsing message from server." });
            onError?.(err);
          }
        };

        ws.onclose = (ev) => {
          if (!mountedRef.current) return;
          setIsConnected(false);
          onConnectionStatus?.(false);
          pushMessage({ type: "bot", content: "🔴 Connection closed" });

          // If we did not yet reach completion, show an error
          const completed = messages.some((m) => /diagnosis complete/i.test(m.content) || /ready_for_diagnosis/i.test(m.content));
          if (!completed) {
            setError((prev) => prev || "Connection closed unexpectedly");
          }
        };

        ws.onerror = (err) => {
          console.error("WebSocket error", err);
          pushMessage({ type: "bot", content: "❌ Connection error" });
          setError("Connection error occurred");
          onError?.(err);
        };
      } catch (err) {
        console.error("WebSocket creation error:", err);
        setError("Failed to create WebSocket connection");
        pushMessage({ type: "bot", content: "❌ Failed to connect" });
        onError?.(err);
      }
    },
    [onComplete, onError, onConnectionStatus, pushMessage, messages]
  );

  // Auto-load stored session id and connect
  useEffect(() => {
    mountedRef.current = true;
    const sid = getSessionId();
    if (sid) {
      setSessionId(sid);
      // small delay to let UI mount
      setTimeout(() => connectWebSocket(sid), 150);
    }
    return () => {
      mountedRef.current = false;
      // cleanup ws on unmount
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          /* ignore */
        }
        wsRef.current = null;
      }
    };
  }, [connectWebSocket]);

  const sendAnswer = useCallback(() => {
    if (!userAnswer.trim() || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    try {
      wsRef.current.send(userAnswer.trim());
      pushMessage({ type: "user", content: userAnswer.trim() });
      setUserAnswer("");
    } catch (err) {
      console.error("Error sending answer:", err);
      pushMessage({ type: "bot", content: "⚠️ Failed to send answer" });
      onError?.(err);
    }
  }, [userAnswer, pushMessage, onError]);

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendAnswer();
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="bg-gradient-to-br from-blue-50 to-white border-2 border-blue-200 rounded-2xl shadow-2xl">
        <div className="flex items-center gap-2 px-6 py-4 border-b border-blue-100 rounded-t-2xl bg-blue-600">
          <span className="material-icons text-white text-3xl">chat</span>
          <h2 className="text-2xl font-bold text-white tracking-wide">Diagnosis Chat</h2>
        </div>

        {error && (
          <div className="m-6 p-3 bg-red-50 text-red-800 rounded-md" role="alert">
            {error}
          </div>
        )}

        <div ref={chatBoxRef} className="p-6 h-[550px] overflow-y-auto flex flex-col gap-3 bg-transparent">
          {messages.map((message, index) => (
            <div key={index} className={`flex ${message.type === "user" ? "justify-end" : "justify-start"} items-end`}>
              {message.type === "bot" ? (
                <div className="flex items-end gap-2">
                  <span className="material-icons bg-blue-100 text-blue-600 rounded-full p-1">smart_toy</span>
                  <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-4 py-2 max-w-md shadow text-base">
                    {message.content}
                    {message.options && (
                      <div className="mt-2 space-y-1">
                        {message.options.map((option, optIndex) => (
                          <div key={optIndex} className="text-gray-600">
                            {option.key}: {option.value}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <div className="bg-blue-500 text-white rounded-lg px-4 py-2 max-w-md shadow text-base">{message.content}</div>
                  <span className="material-icons bg-blue-500 text-white rounded-full p-1">person</span>
                </div>
              )}
            </div>
          ))}
        </div>

        {isConnected && (
          <div className="flex gap-2 px-6 pb-6 pt-2">
            <input
              type="text"
              value={userAnswer}
              onChange={(e) => setUserAnswer(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder="Type your answer..."
              className="flex-1 px-4 py-3 border border-blue-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400 text-base bg-white"
            />
            <button
              onClick={sendAnswer}
              disabled={!userAnswer.trim()}
              className={`px-6 py-3 rounded-lg text-white font-semibold text-lg transition-all duration-200 shadow-md flex items-center gap-1 ${
                !userAnswer.trim() ? "bg-gray-400 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              <span className="material-icons">send</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default DiagnosisTest;
