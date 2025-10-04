/**
 * Global configuration for API and WebSocket base URLs.
 * 
 * This ensures:
 * - Works locally (http://127.0.0.1:8000 or :5000)
 * - Works in production (Render, Vercel, etc.)
 * - Automatically builds correct ws:// or wss:// URLs
 * - Avoids trailing slashes and accidental double slashes
 */

const DEFAULT_API_BASE = "http://127.0.0.1:8000"; // <-- adjust backend port if needed

// Base API URL (used for REST endpoints)
export const API_BASE = (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE).replace(/\/+$/, "");

// WebSocket Base URL (auto-converts http -> ws and https -> wss)
export const WS_BASE = API_BASE.replace(/^http/, "ws");
