import { useState, useEffect, useRef, useCallback } from "react";
import {
  LiveKitRoom,
  useVoiceAssistant,
  BarVisualizer,
  RoomAudioRenderer,
  useTrackTranscription,
  useLocalParticipant,
  useRoomContext,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import "@livekit/components-styles";
import "./VoiceAgent.css";

const TOKEN_ENDPOINT = "http://localhost:8000/token";

// ─── Login / Session Form ────────────────────────────────────────────────────
// Shown before connecting. The waiter/manager fills in the three fields.

function SessionForm({ onConnect, loading, error }) {
  const [form, setForm] = useState({
    session_token: "",
    user_id:       "",
    table_id:      "",
  });
  const [validationError, setValidationError] = useState("");

  const set = (key) => (e) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value.trim() }));

  const handleSubmit = () => {
    if (!form.session_token) {
      setValidationError("Session token is required.");
      return;
    }
    if (!form.user_id) {
      setValidationError("User ID is required.");
      return;
    }
    if (!form.table_id) {
      setValidationError("Table ID is required.");
      return;
    }
    setValidationError("");
    onConnect(form);
  };

  return (
    <div className="va-login-wrap">
      <div className="va-login-card">
        {/* Logo */}
        <div className="va-login-logo">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none"
               stroke="white" strokeWidth="1.5">
            <path d="M12 2a4 4 0 0 1 4 4v5a4 4 0 0 1-8 0V6a4 4 0 0 1 4-4z"/>
            <path d="M4 13a8 8 0 0 0 16 0"/>
            <line x1="12" y1="21" x2="12" y2="24"/>
          </svg>
        </div>

        <h1 className="va-login-title">Xender's Voice Ordering</h1>
        <p className="va-login-subtitle">
          Enter session details to start the AI ordering assistant
        </p>

        <div className="va-form">
          <label className="va-label">
            Session Token
            <input
              className="va-input"
              type="text"
              placeholder="e.g. sess_abc123"
              value={form.session_token}
              onChange={set("session_token")}
              onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            />
          </label>

          <label className="va-label">
            User ID
            <input
              className="va-input"
              type="text"
              placeholder="e.g. usr_42 or waiter name"
              value={form.user_id}
              onChange={set("user_id")}
              onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            />
          </label>

          <label className="va-label">
            Table ID
            <input
              className="va-input"
              type="text"
              placeholder="e.g. table_3"
              value={form.table_id}
              onChange={set("table_id")}
              onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            />
          </label>
        </div>

        {(validationError || error) && (
          <div className="va-error">{validationError || error}</div>
        )}

        <button
          className="va-btn va-btn-primary"
          onClick={handleSubmit}
          disabled={loading}
        >
          {loading ? "Connecting…" : "Start Ordering Session"}
        </button>
      </div>
    </div>
  );
}

// ─── Small UI pieces ─────────────────────────────────────────────────────────

function ToolCallCard({ name, args, result }) {
  const formatted = (() => {
    try {
      return JSON.stringify(
        typeof args === "string" ? JSON.parse(args) : args, null, 2
      );
    } catch { return String(args); }
  })();

  return (
    <div className="va-msg va-msg-tool">
      <div className="va-msg-label">Tool call</div>
      <div className="va-tool-card">
        <div className="va-tool-header">
          <svg className="va-tool-icon" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" strokeWidth="1.8">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77
                     a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3
                     l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
          </svg>
          <span className="va-tool-name">{name}()</span>
        </div>
        <pre className="va-tool-args">{formatted}</pre>
        {result && (
          <div className="va-tool-result">
            <span className="va-tool-result-label">→</span>
            <span className="va-tool-result-value">{result}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function TranscriptMessage({ role, text }) {
  return (
    <div className={`va-msg va-msg-${role}`}>
      <div className="va-msg-label">{role === "user" ? "You" : "Assistant"}</div>
      <div className="va-bubble">{text}</div>
    </div>
  );
}

function TranscriptPanel({ messages }) {
  const bottomRef = useRef(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="va-transcript-scroll">
      {messages.length === 0 ? (
        <div className="va-empty">
          <div className="va-empty-icon">◎</div>
          <div className="va-empty-text">Conversation will appear here</div>
        </div>
      ) : (
        messages.map((m, i) =>
          m.type === "tool"
            ? <ToolCallCard key={i} name={m.name} args={m.args} result={m.result} />
            : <TranscriptMessage key={i} role={m.role} text={m.text} />
        )
      )}
      <div ref={bottomRef} />
    </div>
  );
}

function MicToggle({ participant }) {
  const [muted, setMuted] = useState(false);
  const toggle = useCallback(async () => {
    if (!participant) return;
    await participant.setMicrophoneEnabled(muted);
    setMuted((p) => !p);
  }, [participant, muted]);

  return (
    <button className="va-btn" onClick={toggle}>
      {muted ? "🎙 Unmute mic" : "🔇 Mute mic"}
    </button>
  );
}

// ─── RoomListener ─────────────────────────────────────────────────────────────

function RoomListener({ onToolCall, onCartUpdate }) {
  const room = useRoomContext();

  useEffect(() => {
    if (!room) return;

    const handleData = (payload) => {
      let msg;
      try { msg = JSON.parse(new TextDecoder().decode(payload)); }
      catch { return; }
      // 🔍 Log every raw event
      console.log(`📡 [LiveKit] ${msg.type}`, msg);

      switch (msg.type) {
        case "tool_call":
          console.group(`🔧 tool_call → ${msg.name}()`);
          console.log('args:', msg.arguments);
          console.groupEnd();
          onToolCall({ type: "tool", name: msg.name,
                       args: msg.arguments, result: null, id: msg.id });
          break;
        case "tool_result":
          console.group(`✅ tool_result → ${msg.name}`);
          console.log('result:', msg.result);
          console.groupEnd();
          onToolCall({ type: "tool_result", id: msg.id, result: msg.result });
          break;
        case "menuCommand":
          console.group(`🍽️ menuCommand`);
          console.log('items:', msg.items);
          console.groupEnd();
          window.dispatchEvent(new CustomEvent("menuCommand", { detail: msg }));
          break;
        case "cartUpdated":
          console.group(`🛒 cartUpdated`);
          console.log('cart:', msg.cart);
          console.log('summary:', msg.summary);
          console.groupEnd();
          onCartUpdate(msg.cart ?? [], msg.summary ?? {});
          break;
        case "cartCommand":
          console.log(`📋 ${msg.type}`, msg);
          window.dispatchEvent(new CustomEvent("cartCommand", { detail: msg }));
          break;
        case "orderPlaced":
          console.group(`🎉 orderPlaced`);
          console.log('order_id:', msg.order_id);
          console.log('items:', msg.items);
          console.log('total:', msg.total_amount);
          console.groupEnd();
          window.dispatchEvent(new CustomEvent("orderPlaced", { detail: msg }));
          break;
        case "showReceipt":
          console.log(`📋 ${msg.type}`, msg);
          window.dispatchEvent(new CustomEvent("showReceipt", { detail: msg }));
          break;
        default:
          break;
      }
    };

    room.on("dataReceived", handleData);
    return () => room.off("dataReceived", handleData);
  }, [room, onToolCall, onCartUpdate]);

  return null;
}

// ─── AgentPanelInner ─────────────────────────────────────────────────────────

function AgentPanelInner({ onAddMessage, onDisconnect, sessionInfo }) {
  const { state, audioTrack } = useVoiceAssistant();
  const { localParticipant } = useLocalParticipant();

  const agentMicPub = audioTrack
    ? { participant: audioTrack.participant, source: Track.Source.Microphone,
        publication: audioTrack.publication }
    : undefined;
  const localMicPub = localParticipant?.getTrackPublication(Track.Source.Microphone);

  const agentTranscription = useTrackTranscription(agentMicPub);
  const userTranscription  = useTrackTranscription(
    localMicPub
      ? { participant: localParticipant, source: Track.Source.Microphone,
          publication: localMicPub }
      : undefined
  );

  const seen = useRef(new Set());

  useEffect(() => {
    agentTranscription?.segments?.forEach((seg) => {
      if (!seg.final) return;
      const k = `bot-${seg.id}`;
      if (seen.current.has(k)) return;
      seen.current.add(k);
      onAddMessage({ type: "transcript", role: "bot", text: seg.text });
    });
  }, [agentTranscription?.segments]);

  useEffect(() => {
    userTranscription?.segments?.forEach((seg) => {
      if (!seg.final) return;
      const k = `user-${seg.id}`;
      if (seen.current.has(k)) return;
      seen.current.add(k);
      onAddMessage({ type: "transcript", role: "user", text: seg.text });
    });
  }, [userTranscription?.segments]);

  const stateLabel = {
    disconnected: "Disconnected", connecting: "Connecting",
    initializing: "Initializing", listening: "Listening",
    thinking: "Thinking",         speaking: "Speaking",
  }[state] ?? state;

  return (
    <>
      {/* Session info badge */}
      <div className="va-session-info">
        <span>🪑 {sessionInfo.table_id}</span>
        <span>👤 {sessionInfo.user_id}</span>
      </div>

      <div className="va-orb-wrap">
        <div className="va-orb" data-state={state}>
          <div className="va-orb-core" />
          <div className="va-orb-ring" />
        </div>
        <div className="va-state-label" data-state={state}>{stateLabel}</div>
      </div>

      <div className="va-visualizer">
        <BarVisualizer state={state} trackRef={audioTrack} barCount={18} />
      </div>

      <div className="va-controls">
        <MicToggle participant={localParticipant} />
        <button className="va-btn va-btn-danger" onClick={onDisconnect}>
          End session
        </button>
      </div>
    </>
  );
}

// ─── Cart sidebar ─────────────────────────────────────────────────────────────

function CartSidebar({ cart, summary }) {
  if (!cart || cart.length === 0) return (
    <div className="va-cart-empty">Cart is empty</div>
  );

  return (
    <div className="va-cart-sidebar">
      <div className="va-cart-header">🛒 Current Order</div>
      <div className="va-cart-items">
        {cart.map((item, i) => (
          <div key={i} className="va-cart-item">
            <span className="va-cart-item-name">
              {item.quantity}× {item.name}
            </span>
            <span className="va-cart-item-price">
              {(item.price * item.quantity).toFixed(2)} SAR
            </span>
          </div>
        ))}
      </div>
      <div className="va-cart-total">
        Total: <strong>{(summary?.total_price ?? 0).toFixed(2)} SAR</strong>
      </div>
    </div>
  );
}

// ─── ActiveRoom ───────────────────────────────────────────────────────────────

function ActiveRoom({ onDisconnect, sessionInfo }) {
  const [messages, setMessages]     = useState([]);
  const [cart, setCart]             = useState([]);
  const [cartSummary, setCartSummary] = useState({});

  const addMessage = useCallback(
    (msg) => setMessages((prev) => [...prev, msg]), []);

  const handleToolCall = useCallback((event) => {
    if (event.type === "tool") {
      setMessages((prev) => [...prev, {
        type: "tool", name: event.name, args: event.args,
        result: null, _id: event.id,
      }]);
    } else if (event.type === "tool_result") {
      setMessages((prev) =>
        prev.map((m) =>
          m.type === "tool" && m._id === event.id
            ? { ...m, result: event.result } : m
        )
      );
    }
  }, []);

  const handleCartUpdate = useCallback((newCart, newSummary) => {
    setCart(newCart);
    setCartSummary(newSummary);
  }, []);

  return (
    <>
      <RoomAudioRenderer />
      <RoomListener onToolCall={handleToolCall} onCartUpdate={handleCartUpdate} />

      <div className="va-shell">
        {/* ── Sidebar ── */}
        <div className="va-sidebar">
          <div className="va-sidebar-header">
            <div className="va-logo">
              <div className="va-logo-mark">
                <svg viewBox="0 0 16 16" fill="none" stroke="white" strokeWidth="1.5">
                  <path d="M8 2a3 3 0 0 1 3 3v2a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3z"/>
                  <path d="M3 9a5 5 0 0 0 10 0"/>
                  <line x1="8" y1="14" x2="8" y2="16"/>
                </svg>
              </div>
              <span className="va-logo-text">Xender's</span>
            </div>
            <div className="va-subtitle">Voice Ordering</div>
          </div>

          <AgentPanelInner
            onAddMessage={addMessage}
            onDisconnect={onDisconnect}
            sessionInfo={sessionInfo}
          />

          <CartSidebar cart={cart} summary={cartSummary} />
        </div>

        {/* ── Transcript ── */}
        <div className="va-transcript-panel">
          <div className="va-transcript-header">
            <span className="va-transcript-title">Transcript</span>
            {messages.length > 0 && (
              <button
                className="va-btn"
                style={{ width: "auto", padding: "4px 12px", fontSize: 12 }}
                onClick={() => setMessages([])}
              >
                Clear
              </button>
            )}
          </div>
          <TranscriptPanel messages={messages} />
        </div>
      </div>
    </>
  );
}

// ─── Root ─────────────────────────────────────────────────────────────────────

export default function VoiceAgent() {
  const [connectionDetails, setConnectionDetails] = useState(null);
  const [sessionInfo, setSessionInfo]             = useState(null);
  const [loading, setLoading]                     = useState(false);
  const [error, setError]                         = useState(null);

  const connect = useCallback(async ({ session_token, user_id, table_id }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(TOKEN_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_token, user_id, table_id }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Server error ${res.status}`);
      }

      const data = await res.json();
      // data = { participantToken, serverUrl, roomName }
      setSessionInfo({ session_token, user_id, table_id });
      setConnectionDetails(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const disconnect = useCallback(() => {
    setConnectionDetails(null);
    setSessionInfo(null);
  }, []);

  if (!connectionDetails) {
    return (
      <SessionForm onConnect={connect} loading={loading} error={error} />
    );
  }

  return (
    <LiveKitRoom
      token={connectionDetails.participantToken}
      serverUrl={connectionDetails.serverUrl}
      connect
      audio
      video={false}
      onDisconnected={disconnect}
    >
      <ActiveRoom onDisconnect={disconnect} sessionInfo={sessionInfo} />
    </LiveKitRoom>
  );
}