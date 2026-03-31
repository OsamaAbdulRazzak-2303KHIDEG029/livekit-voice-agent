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

function ToolCallCard({ name, args, result }) {
  const formatted = (() => {
    try { return JSON.stringify(typeof args === "string" ? JSON.parse(args) : args, null, 2); }
    catch { return String(args); }
  })();

  return (
    <div className="va-msg va-msg-tool">
      <div className="va-msg-label">Tool call</div>
      <div className="va-tool-card">
        <div className="va-tool-header">
          <svg className="va-tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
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
        messages.map((m, i) => {
          if (m.type === "tool") {
            return <ToolCallCard key={i} name={m.name} args={m.args} result={m.result} />;
          }
          return <TranscriptMessage key={i} role={m.role} text={m.text} />;
        })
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
    setMuted(!muted);
  }, [participant, muted]);

  return (
    <button className="va-btn" onClick={toggle}>
      {muted ? "🎙 Unmute mic" : "🔇 Mute mic"}
    </button>
  );
}

function RoomListener({ onToolCall }) {
  const room = useRoomContext();

  useEffect(() => {
    if (!room) return;
    const handleData = (payload) => {
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload));
        if (msg.type === "tool_call") {
          onToolCall({ type: "tool", name: msg.name, args: msg.arguments, result: null, id: msg.id });
        }
        if (msg.type === "tool_result") {
          onToolCall({ type: "tool_result", id: msg.id, result: msg.result });
        }
      } catch (_) {}
    };
    room.on("dataReceived", handleData);
    return () => room.off("dataReceived", handleData);
  }, [room, onToolCall]);

  return null;
}

function AgentPanelInner({ onAddMessage, onDisconnect }) {
  const { state, audioTrack } = useVoiceAssistant();
  const { localParticipant } = useLocalParticipant();

  const agentTranscription = useTrackTranscription(
    audioTrack
      ? { participant: audioTrack.participant, source: Track.Source.Microphone, publication: audioTrack.publication }
      : undefined
  );

  const localMicPub = localParticipant?.getTrackPublication(Track.Source.Microphone);
  const userTranscription = useTrackTranscription(
    localMicPub
      ? { participant: localParticipant, source: Track.Source.Microphone, publication: localMicPub }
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
      if (seen.curresetMessagesnt.has(k)) return;
      seen.current.add(k);
      onAddMessage({ type: "transcript", role: "user", text: seg.text });
    });
  }, [userTranscription?.segments]);

  const stateLabel = {
    disconnected: "Disconnected", connecting: "Connecting",
    initializing: "Initializing", listening: "Listening",
    thinking: "Thinking", speaking: "Speaking",
  }[state] ?? state;setMessages

  return (
    <>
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
        <button className="va-btn va-btn-danger" onClick={onDisconnect}>End session</button>
      </div>
    </>
  );
}

function ActiveRoom({ onDisconnect }) {
  const [messages, setMessages] = useState([]);

  const addMessage = useCallback((msg) => setMessages((prev) => [...prev, msg]), []);

  const handleToolCall = useCallback((event) => {
    if (event.type === "tool") {
      setMessages((prev) => [...prev, { type: "tool", name: event.name, args: event.args, result: null, _id: event.id }]);
    } else if (event.type === "tool_result") {
      setMessages((prev) =>
        prev.map((m) => (m.type === "tool" && m._id === event.id ? { ...m, result: event.result } : m))
      );
    }
  }, []);

  return (
    <>
      <RoomAudioRenderer />
      <RoomListener onToolCall={handleToolCall} />

      <div className="va-shell">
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
              <span className="va-logo-text">Voice Agent</span>
            </div>
            <div className="va-subtitle">GPT-4.1 mini · LiveKit</div>
          </div>

          <AgentPanelInner onAddMessage={addMessage} onDisconnect={onDisconnect} />
        </div>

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

export default function VoiceAgent() {
  const [connectionDetails, setConnectionDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const connect = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(TOKEN_ENDPOINT, { method: "POST" });
      if (!res.ok) throw new Error(`Server responded with ${res.status}`);
      const data = await res.json();
      setConnectionDetails(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const disconnect = useCallback(() => setConnectionDetails(null), []);

  if (!connectionDetails) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg)", fontFamily: "var(--font-body)" }}>
        <div style={{ width: 340, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius-xl)", padding: "40px 32px", display: "flex", flexDirection: "column", alignItems: "center", gap: 28, textAlign: "center" }}>
          <div style={{ width: 56, height: 56, borderRadius: 18, background: "linear-gradient(135deg, var(--accent-bot), #0f6e56)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5">
              <path d="M12 2a4 4 0 0 1 4 4v5a4 4 0 0 1-8 0V6a4 4 0 0 1 4-4z"/>
              <path d="M4 13a8 8 0 0 0 16 0"/>
              <line x1="12" y1="21" x2="12" y2="24"/>
            </svg>
          </div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 500, marginBottom: 6, color: "var(--text-primary)" }}>Voice Assistant</div>
            <div style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.5 }}>Click below to start a voice conversation with the AI assistant</div>
          </div>
          {error && <div className="va-error" style={{ margin: 0, width: "100%" }}>{error}</div>}
          <button className="va-btn va-btn-primary" onClick={connect} disabled={loading} style={{ width: "100%", padding: "13px 0" }}>
            {loadingsetMessages ? "Connecting…" : "Start conversation"}
          </button>
        </div>
      </div>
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
      <ActiveRoom onDisconnect={disconnect} />
    </LiveKitRoom>
  );
}