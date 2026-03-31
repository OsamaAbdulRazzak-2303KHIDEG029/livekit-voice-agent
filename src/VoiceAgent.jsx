import { useState, useEffect, useCallback } from "react";
import {
  LiveKitRoom,
  useVoiceAssistant,
  BarVisualizer,
  VoiceAssistantControlBar,
  RoomAudioRenderer,
  DisconnectButton,
  useRoomContext,
} from "@livekit/components-react";
import "@livekit/components-styles";

// const TOKEN_ENDPOINT = "http://localhost:8000/token";
const USE_TUNNEL = true;

const TOKEN_ENDPOINT = USE_TUNNEL
  ? "https://1tfnl7xz-8000.inc1.devtunnels.ms/token"
  : "http://localhost:8000/token";

function AgentVisualizer() {
  const { state, audioTrack } = useVoiceAssistant();

  const stateLabel = {
    disconnected: "Disconnected",
    connecting: "Connecting…",
    initializing: "Initializing…",
    listening: "Listening",
    thinking: "Thinking…",
    speaking: "Speaking",
  }[state] ?? state;

  const stateColor = {
    listening: "#1D9E75",
    thinking: "#7F77DD",
    speaking: "#378ADD",
    speaking: "#378ADD",
  }[state] ?? "#888780";

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 24 }}>
      <div
        style={{
          width: 120,
          height: 120,
          borderRadius: "50%",
          background: "var(--color-background-secondary)",
          border: "0.5px solid var(--color-border-secondary)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
          <circle cx="24" cy="24" r="20" fill={stateColor} opacity="0.15" />
          <circle cx="24" cy="24" r="12" fill={stateColor} opacity="0.3" />
          <circle cx="24" cy="24" r="6" fill={stateColor} />
        </svg>
      </div>

      <div
        style={{
          display: "inline-block",
          padding: "4px 16px",
          borderRadius: 20,
          background: "var(--color-background-secondary)",
          border: "0.5px solid var(--color-border-tertiary)",
          fontSize: 13,
          color: "var(--color-text-secondary)",
          fontWeight: 500,
        }}
      >
        {stateLabel}
      </div>

      <div style={{ width: "100%", height: 60 }}>
        <BarVisualizer
          state={state}
          trackRef={audioTrack}
          barCount={20}
          style={{ width: "100%", height: "100%" }}
        />
      </div>
    </div>
  );
}

function RoomControls({ onDisconnect }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 16,
        width: "100%",
      }}
    >
      <VoiceAssistantControlBar controls={{ leave: false }} />
      <DisconnectButton
        onClick={onDisconnect}
        style={{
          background: "none",
          border: "0.5px solid var(--color-border-secondary)",
          borderRadius: "var(--border-radius-md)",
          padding: "8px 24px",
          fontSize: 14,
          color: "var(--color-text-secondary)",
          cursor: "pointer",
        }}
      >
        End session
      </DisconnectButton>
    </div>
  );
}

function ActiveRoom({ onDisconnect }) {
  return (
    <>
      <RoomAudioRenderer />
      <AgentVisualizer />
      <RoomControls onDisconnect={onDisconnect} />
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
      if (!res.ok) throw new Error(`Server error: ${res.status}`);
      const data = await res.json();
      setConnectionDetails(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const disconnect = useCallback(() => {
    setConnectionDetails(null);
  }, []);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--color-background-tertiary)",
        fontFamily: "var(--font-sans)",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          background: "var(--color-background-primary)",
          border: "0.5px solid var(--color-border-tertiary)",
          borderRadius: "var(--border-radius-lg)",
          padding: "2rem 1.5rem",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 32,
        }}
      >
        <div style={{ textAlign: "center" }}>
          <h1
            style={{
              fontSize: 22,
              fontWeight: 500,
              margin: "0 0 6px",
              color: "var(--color-text-primary)",
            }}
          >
            Voice Assistant
          </h1>
          <p
            style={{
              fontSize: 14,
              color: "var(--color-text-secondary)",
              margin: 0,
            }}
          >
            Powered by LiveKit · GPT-4.1 mini
          </p>
        </div>

        {!connectionDetails ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%" }}>
            {error && (
              <p
                style={{
                  fontSize: 13,
                  color: "var(--color-text-danger)",
                  background: "var(--color-background-danger)",
                  border: "0.5px solid var(--color-border-danger)",
                  borderRadius: "var(--border-radius-md)",
                  padding: "8px 12px",
                  margin: 0,
                  width: "100%",
                  boxSizing: "border-box",
                  textAlign: "center",
                }}
              >
                {error}
              </p>
            )}
            <button
              onClick={connect}
              disabled={loading}
              style={{
                width: "100%",
                padding: "12px 0",
                borderRadius: "var(--border-radius-md)",
                border: "0.5px solid var(--color-border-secondary)",
                background: "none",
                fontSize: 15,
                fontWeight: 500,
                color: loading ? "var(--color-text-tertiary)" : "var(--color-text-primary)",
                cursor: loading ? "not-allowed" : "pointer",
              }}
            >
              {loading ? "Connecting…" : "Start conversation"}
            </button>
          </div>
        ) : (
          <LiveKitRoom
            token={connectionDetails.participantToken}
            serverUrl={connectionDetails.serverUrl}
            connect={true}
            audio={true}
            video={false}
            onDisconnected={disconnect}
            style={{ width: "100%", display: "flex", flexDirection: "column", gap: 24 }}
          >
            <ActiveRoom onDisconnect={disconnect} />
          </LiveKitRoom>
        )}
      </div>
    </div>
  );
}