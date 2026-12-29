import { parseRoomCode } from "@tfi-cards/game-engine";
import { NicknameSchema } from "@tfi-cards/shared-types";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useRoomStore } from "../store/useRoomStore";

export function RoomPage() {
  const navigate = useNavigate();
  const { code: rawCode } = useParams();
  const validCode = rawCode ? parseRoomCode(rawCode) : null;

  const storedNickname = useRoomStore((s) => s.nickname);
  const playerId = useRoomStore((s) => s.playerId);
  const room = useRoomStore((s) => s.room);
  const connectionStatus = useRoomStore((s) => s.connectionStatus);
  const error = useRoomStore((s) => s.error);
  const lastRttMs = useRoomStore((s) => s.lastRttMs);
  const events = useRoomStore((s) => s.events);
  const connectToRoom = useRoomStore((s) => s.connectToRoom);
  const sendPing = useRoomStore((s) => s.sendPing);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const [nicknameInput, setNicknameInput] = useState(storedNickname);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!validCode || !storedNickname) return;
    connectToRoom(validCode, storedNickname);
    return () => {
      leaveRoom();
    };
  }, [validCode, storedNickname, connectToRoom, leaveRoom]);

  const handleJoinWithNickname = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validCode) return;
    const parsed = NicknameSchema.safeParse(nicknameInput);
    if (!parsed.success) {
      setNicknameError(parsed.error.issues[0]?.message ?? "Invalid nickname.");
      return;
    }
    setNicknameError(null);
    connectToRoom(validCode, parsed.data);
  };

  const handleLeave = () => {
    leaveRoom();
    navigate("/");
  };

  const handleCopyCode = async () => {
    if (!validCode) return;
    try {
      await navigator.clipboard.writeText(validCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in some contexts.
    }
  };

  if (!validCode) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-start justify-center gap-4 px-4">
        <h1 className="text-2xl font-bold text-stone-100">Invalid Room Code</h1>
        <p className="text-sm text-stone-400">
          Room codes must be 6 characters long (excluding 0, O, 1, and I).
        </p>
        <Link
          to="/"
          className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-stone-950 hover:bg-amber-400"
        >
          Back to Home
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-800 bg-stone-900/80 p-6">
        <div>
          <p className="text-xs font-medium tracking-wide text-amber-300 uppercase">
            Room Proof of Concept
          </p>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="font-mono text-3xl font-bold tracking-widest text-stone-50" data-testid="room-code">
              {validCode}
            </h1>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="rounded-md border border-stone-700 px-2.5 py-1 text-xs text-stone-200 hover:bg-stone-800"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-1 text-xs text-stone-400" data-testid="room-connection-status">
            Status: <span className="capitalize text-stone-200">{connectionStatus}</span>
            {lastRttMs !== null ? ` · Ping ${lastRttMs} ms` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={sendPing}
            disabled={connectionStatus !== "connected"}
            className="rounded-lg border border-stone-700 px-3.5 py-2 text-sm font-medium text-stone-200 hover:bg-stone-800 disabled:opacity-40"
          >
            Ping Room
          </button>
          <button
            type="button"
            onClick={handleLeave}
            className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-sm font-medium text-rose-200 hover:bg-rose-900/40"
          >
            Leave
          </button>
        </div>
      </header>

      {!storedNickname && (
        <form
          onSubmit={handleJoinWithNickname}
          className="rounded-xl border border-amber-500/20 bg-stone-900/60 p-5 space-y-3"
        >
          <p className="text-sm text-stone-200">
            Enter a temporary nickname to join room <span className="font-mono">{validCode}</span>.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              maxLength={20}
              value={nicknameInput}
              onChange={(event) => setNicknameInput(event.target.value)}
              placeholder="Temporary nickname"
              className="flex-1 rounded-lg border border-stone-700 bg-stone-950 px-3.5 py-2 text-sm text-stone-100 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-stone-950 hover:bg-amber-400"
            >
              Join
            </button>
          </div>
          {nicknameError && <p className="text-xs text-rose-300">{nicknameError}</p>}
        </form>
      )}

      {error && (
        <div
          className="rounded-xl border border-rose-500/30 bg-rose-950/50 px-4 py-3 text-sm text-rose-200"
          role="alert"
        >
          {error}
        </div>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-stone-800 bg-stone-900/60 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-stone-200">Connected Players</h2>
            <span className="text-xs text-stone-400">
              {room ? `${room.players.length}/${room.maxPlayers}` : "0/6"}
            </span>
          </div>
          <ul className="mt-4 space-y-2" data-testid="player-list">
            {room && room.players.length > 0 ? (
              room.players.map((player) => (
                <li
                  key={player.id}
                  className="flex items-center justify-between rounded-lg border border-stone-800 bg-stone-950/60 px-3.5 py-2.5 text-sm"
                >
                  <span className="font-medium text-stone-100">
                    {player.nickname}
                    {player.id === playerId && (
                      <span className="ml-2 text-xs text-amber-300">(You)</span>
                    )}
                  </span>
                  {player.isHost && (
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">
                      Host
                    </span>
                  )}
                </li>
              ))
            ) : (
              <li className="text-sm text-stone-500">Waiting for room state...</li>
            )}
          </ul>
        </div>

        <div className="rounded-xl border border-stone-800 bg-stone-900/60 p-5">
          <h2 className="text-sm font-semibold text-stone-200">Room Events</h2>
          <ul className="mt-4 space-y-2 text-xs text-stone-300">
            {events.length > 0 ? (
              events.map((item) => (
                <li key={item.id} className="rounded-md bg-stone-950/50 px-3 py-2">
                  {item.text}
                </li>
              ))
            ) : (
              <li className="text-stone-500">No events yet.</li>
            )}
          </ul>
        </div>
      </section>
    </main>
  );
}
