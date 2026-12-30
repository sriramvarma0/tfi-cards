import { normalizeRoomCode, parseRoomCode } from "@tfi-cards/game-engine";
import { CLASSIC_52_CARDS, MOVIES } from "@tfi-cards/movie-data/catalog";
import { EchoPongSchema, NicknameSchema, type HealthResponse } from "@tfi-cards/shared-types";
import { motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { buildWebSocketUrl, createRoom, fetchHealth, fetchRoomInfo, getGameServerUrl } from "../lib/api";
import { useRoomStore } from "../store/useRoomStore";

type EchoStatus = "idle" | "connecting" | "connected" | "error";

export function HomePage() {
  const navigate = useNavigate();
  const storedNickname = useRoomStore((s) => s.nickname);
  const setStoredNickname = useRoomStore((s) => s.setNickname);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLatency, setHealthLatency] = useState<number | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const [echoStatus, setEchoStatus] = useState<EchoStatus>("idle");
  const [echoRtt, setEchoRtt] = useState<number | null>(null);
  const [echoDetail, setEchoDetail] = useState<string | null>(null);
  const echoSocketRef = useRef<WebSocket | null>(null);

  const [nickname, setNickname] = useState(storedNickname);
  const [joinCode, setJoinCode] = useState("");
  const [roomError, setRoomError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"create" | "join" | null>(null);

  const checkHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const result = await fetchHealth();
      setHealth(result.health);
      setHealthLatency(result.latencyMs);
    } catch (error) {
      setHealth(null);
      setHealthLatency(null);
      setHealthError(error instanceof Error ? error.message : "Health check failed.");
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    return () => {
      echoSocketRef.current?.close();
    };
  }, [checkHealth]);

  const runWebSocketTest = () => {
    echoSocketRef.current?.close();
    setEchoStatus("connecting");
    setEchoRtt(null);
    setEchoDetail(null);

    const ws = new WebSocket(buildWebSocketUrl("/ws/echo"));
    echoSocketRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "ping", clientTime: Date.now() }));
    };

    ws.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      try {
        const raw: unknown = JSON.parse(event.data);
        const pong = EchoPongSchema.safeParse(raw);
        if (pong.success) {
          const rtt = Math.max(0, Math.round(Date.now() - pong.data.clientTime));
          setEchoRtt(rtt);
          setEchoStatus("connected");
          setEchoDetail(`Pong received in ${rtt} ms`);
          ws.close(1000, "Test complete");
        }
      } catch {
        setEchoStatus("error");
        setEchoDetail("Unexpected response from echo socket.");
      }
    };

    ws.onerror = () => {
      setEchoStatus("error");
      setEchoDetail("Could not connect to /ws/echo.");
    };
  };

  const validateNickname = (): string | null => {
    const result = NicknameSchema.safeParse(nickname);
    if (!result.success) {
      setRoomError(result.error.issues[0]?.message ?? "Enter a valid nickname.");
      return null;
    }
    return result.data;
  };

  const handleCreateRoom = async () => {
    setRoomError(null);
    const validNickname = validateNickname();
    if (!validNickname) return;

    setBusyAction("create");
    try {
      const created = await createRoom();
      setStoredNickname(validNickname);
      navigate(`/room/${created.code}`);
    } catch (error) {
      setRoomError(error instanceof Error ? error.message : "Could not create room.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinRoom = async (event: React.FormEvent) => {
    event.preventDefault();
    setRoomError(null);
    const validNickname = validateNickname();
    if (!validNickname) return;

    const code = parseRoomCode(joinCode);
    if (!code) {
      setRoomError("Enter a valid 6-character room code.");
      return;
    }

    setBusyAction("join");
    try {
      await fetchRoomInfo(code);
      setStoredNickname(validNickname);
      navigate(`/room/${code}`);
    } catch (error) {
      setRoomError(error instanceof Error ? error.message : "Room not found.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="rounded-2xl border border-amber-500/20 bg-stone-900/80 p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-medium tracking-wide text-amber-300 uppercase">
              Foundation Milestone
            </span>
            <Link
              to="/"
              className="rounded-lg border border-stone-700 bg-stone-950/60 px-3 py-1 text-xs font-medium text-stone-200 transition hover:bg-stone-800"
            >
              Back to Game
            </Link>
          </div>
          <span className="text-xs text-stone-400">
            Classic {CLASSIC_52_CARDS.length} deck · {MOVIES.length} verified movies
          </span>
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-stone-50 sm:text-4xl">
          TFI Cards
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-300 sm:text-base">
          Telugu cinema personality-based multiplayer card game. This initialization build
          verifies the Cloudflare Worker health endpoint, WebSocket connectivity, and
          Durable Object room proof of concept.
        </p>
        <p className="mt-3 text-xs text-stone-500">
          Game server: <code className="text-stone-300">{getGameServerUrl()}</code>
        </p>
      </motion.header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-stone-800 bg-stone-900/60 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-stone-200">Server Health Check</h2>
            <button
              type="button"
              onClick={() => void checkHealth()}
              disabled={healthLoading}
              className="rounded-md border border-stone-700 px-2.5 py-1 text-xs font-medium text-stone-200 transition hover:bg-stone-800 disabled:opacity-50"
            >
              {healthLoading ? "Checking..." : "Recheck"}
            </button>
          </div>
          <div className="mt-3 text-sm" data-testid="health-status">
            {health ? (
              <div className="space-y-1 text-emerald-300">
                <p>Online · {health.service} ({health.environment})</p>
                <p className="text-xs text-stone-400">
                  v{health.version} · {healthLatency !== null ? `${healthLatency} ms` : "—"}
                </p>
              </div>
            ) : healthError ? (
              <p className="text-rose-300">{healthError}</p>
            ) : (
              <p className="text-stone-400">Checking server status...</p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-stone-800 bg-stone-900/60 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-stone-200">WebSocket Connection Test</h2>
            <button
              type="button"
              onClick={runWebSocketTest}
              disabled={echoStatus === "connecting"}
              className="rounded-md border border-stone-700 px-2.5 py-1 text-xs font-medium text-stone-200 transition hover:bg-stone-800 disabled:opacity-50"
            >
              {echoStatus === "connecting" ? "Testing..." : "Test WS"}
            </button>
          </div>
          <div className="mt-3 text-sm" data-testid="ws-test-status">
            {echoStatus === "connected" && (
              <p className="text-emerald-300">
                Connected · {echoDetail ?? `${echoRtt} ms`}
              </p>
            )}
            {echoStatus === "connecting" && (
              <p className="text-amber-300">Connecting to /ws/echo...</p>
            )}
            {echoStatus === "error" && (
              <p className="text-rose-300">{echoDetail ?? "Connection failed."}</p>
            )}
            {echoStatus === "idle" && (
              <p className="text-stone-400">Click Test WS to verify real-time echo ping.</p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-stone-800 bg-stone-900/70 p-6">
        <h2 className="text-lg font-semibold text-stone-100">Room Proof of Concept</h2>
        <p className="mt-1 text-sm text-stone-400">
          Rooms use unique 6-character codes and temporary nicknames. No accounts or profiles are stored.
        </p>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <div className="space-y-3">
            <label htmlFor="nickname-input" className="block text-xs font-medium text-stone-300 uppercase tracking-wide">
              Temporary Nickname
            </label>
            <input
              id="nickname-input"
              type="text"
              maxLength={20}
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              placeholder="e.g. MegaFan"
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCreateRoom()}
              disabled={busyAction !== null}
              className="w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-stone-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              {busyAction === "create" ? "Creating room..." : "Create New Room"}
            </button>
          </div>

          <form onSubmit={(event) => void handleJoinRoom(event)} className="space-y-3">
            <label htmlFor="room-code-input" className="block text-xs font-medium text-stone-300 uppercase tracking-wide">
              Join Existing Room
            </label>
            <input
              id="room-code-input"
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(event) => setJoinCode(normalizeRoomCode(event.target.value))}
              placeholder="6-char code (e.g. AB23CD)"
              className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3.5 py-2.5 font-mono text-sm tracking-widest text-stone-100 uppercase placeholder-stone-500 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction !== null}
              className="w-full rounded-lg border border-stone-700 bg-stone-800 px-4 py-2.5 text-sm font-semibold text-stone-100 transition hover:bg-stone-700 disabled:opacity-50"
            >
              {busyAction === "join" ? "Checking room..." : "Join Room"}
            </button>
          </form>
        </div>

        {roomError && (
          <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-950/50 px-3.5 py-2 text-sm text-rose-200" role="alert">
            {roomError}
          </p>
        )}
      </section>
    </main>
  );
}
