import React, { useState, useRef, useEffect } from "react";
import { API_BASE } from "../config";

interface Message {
  sender: "user" | "bot";
  text: string;
}

const Chatbot: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  useEffect(() => {
    // cleanup any pending request when component unmounts
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;

    setLoading(true);
    setError("");
    setMessages((prev) => [...prev, { sender: "user", text: trimmed }]);
    setQuestion("");

    // Abort any previous request
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(`${API_BASE.replace(/\/$/, "")}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ question: trimmed }),
        signal: controller.signal,
      });

      if (!response.ok) {
        // try to parse server error message
        let msg = `Server responded with ${response.status}`;
        try {
          const errJson = await response.json();
          if (errJson?.error) msg = String(errJson.error);
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const data = await response.json();
      const answer = data?.answer ?? "Sorry, no answer returned.";

      setMessages((prev) => [...prev, { sender: "bot", text: answer }]);
    } catch (err: any) {
      if (err?.name === "AbortError") {
        // aborted — ignore or show small notice
        setMessages((prev) => [...prev, { sender: "bot", text: "Request cancelled." }]);
      } else {
        const msg = err?.message || "Something went wrong";
        setError(msg);
        setMessages((prev) => [...prev, { sender: "bot", text: "Sorry, something went wrong. Please try again." }]);
        console.error("Chatbot fetch error:", err);
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  return (
    <>
      {/* Floating Bot Icon */}
      <button
        className="fixed bottom-6 right-6 z-50 bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-lg w-16 h-16 flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-blue-400"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open chatbot"
        style={{ boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}
      >
        <span className="material-icons text-3xl">smart_toy</span>
      </button>

      {/* Chatbot Window */}
      {open && (
        <div
          className="fixed bottom-24 right-6 z-50 w-80 max-w-full bg-white rounded-xl shadow-2xl border border-gray-200 flex flex-col"
          style={{ minHeight: "400px", maxHeight: "70vh" }}
          role="dialog"
          aria-label="MedTech chatbot"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b bg-blue-600 rounded-t-xl">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <span className="material-icons">smart_toy</span> MedTech Chatbot
            </h2>
            <button onClick={() => setOpen(false)} className="text-white hover:text-gray-200 text-2xl font-bold focus:outline-none" aria-label="Close chatbot">
              ×
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3" style={{ minHeight: "200px" }}>
            {messages.length === 0 && <div className="text-gray-400 text-center">Ask your medical question below!</div>}

            {messages.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`rounded-lg px-4 py-2 max-w-[75%] text-sm shadow ${
                    msg.sender === "user" ? "bg-blue-500 text-white rounded-br-none" : "bg-gray-100 text-gray-900 rounded-bl-none border"
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-lg px-4 py-2 max-w-[75%] text-sm shadow bg-gray-100 text-gray-900 rounded-bl-none border flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" strokeOpacity="0.2" />
                    <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                  </svg>
                  Bot is typing...
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSubmit} className="flex gap-2 p-3 border-t bg-white" aria-label="Send question">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Type your question..."
              className="flex-1 border rounded px-3 py-2 focus:outline-none focus:ring focus:border-blue-300"
              required
              disabled={loading}
              aria-label="Question input"
            />
            <button type="submit" className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600 transition-colors" disabled={loading || !question.trim()}>
              <span className="material-icons">send</span>
            </button>
          </form>

          {error && <div className="p-2 text-red-600 text-xs text-center bg-red-50 border-t border-red-200">{error}</div>}
        </div>
      )}
    </>
  );
};

export default Chatbot;
