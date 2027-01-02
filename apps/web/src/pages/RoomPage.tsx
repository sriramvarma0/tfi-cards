import {
  MIN_PLAYERS_TO_START,
  TURN_DURATION_MS,
  parseRoomCode,
} from "@tfi-cards/game-engine";
import { CLASSIC_52_CARDS, indexByCardId } from "@tfi-cards/movie-data/catalog";
import { NicknameSchema, type GameMove } from "@tfi-cards/shared-types";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CharacterCard } from "../components/CharacterCard";
import { OpponentCardFan, PlayerCardFan } from "../components/FannedHand";
import { MandalaCardBack } from "../components/MandalaCard";
import { MoviePickerModal } from "../components/MoviePickerModal";
import {
  loadSoundMuted,
  playCardDrawSound,
  playCardSlapSound,
  playCountdownTickSound,
  playErrorSound,
  playWinSound,
  playYourTurnSound,
  saveSoundMuted,
  unlockAudio,
} from "../lib/sound";
import { loadSavedHandView, saveHandView, type HandViewMode } from "../lib/storage";
import { useRoomStore } from "../store/useRoomStore";

const CARDS_BY_ID = indexByCardId(CLASSIC_52_CARDS);

function MoveDescription({ move }: { move: GameMove }) {
  if (move.wrongGuess) {
    return (
      <span>
        <strong className="text-[#4A070F]">{move.playerNickname}</strong> guessed{" "}
        <strong className="text-[#8B111E]">
          {move.movieTitle ?? "an invalid movie"}
          {move.movieYear ? ` (${move.movieYear})` : ""}
        </strong>{" "}
        — wrong match, drew 1 extra card.
      </span>
    );
  }
  if (move.action === "play" && move.fromCardId && move.toCardId) {
    const fromCard = CARDS_BY_ID.get(move.fromCardId);
    const toCard = CARDS_BY_ID.get(move.toCardId);
    return (
      <span>
        <strong className="text-[#4A070F]">{move.playerNickname}</strong> linked{" "}
        <strong className="text-[#6E0D19]">{fromCard?.displayName ?? move.fromCardId}</strong>{" "}
        → <strong className="text-[#6E0D19]">{toCard?.displayName ?? move.toCardId}</strong>{" "}
        via{" "}
        <strong className="text-[#4A070F]">
          {move.movieTitle} ({move.movieYear})
        </strong>
      </span>
    );
  }
  if (move.action === "draw") {
    return (
      <span>
        <strong className="text-[#4A070F]">{move.playerNickname}</strong> drew a card.
      </span>
    );
  }
  return (
    <span>
      <strong className="text-[#4A070F]">{move.playerNickname}</strong> passed (deck empty).
    </span>
  );
}

export function RoomPage() {
  const navigate = useNavigate();
  const { code: rawCode } = useParams();
  const validCode = rawCode ? parseRoomCode(rawCode) : null;

  const storedNickname = useRoomStore((s) => s.nickname);
  const playerId = useRoomStore((s) => s.playerId);
  const room = useRoomStore((s) => s.room);
  const game = useRoomStore((s) => s.game);
  const hand = useRoomStore((s) => s.hand);
  const moveFeedback = useRoomStore((s) => s.moveFeedback);
  const connectionStatus = useRoomStore((s) => s.connectionStatus);
  const reconnecting = useRoomStore((s) => s.reconnecting);
  const error = useRoomStore((s) => s.error);
  const errorCode = useRoomStore((s) => s.errorCode);
  const lastRttMs = useRoomStore((s) => s.lastRttMs);
  const events = useRoomStore((s) => s.events);
  const connectToRoom = useRoomStore((s) => s.connectToRoom);
  const reconnectNow = useRoomStore((s) => s.reconnectNow);
  const sendPing = useRoomStore((s) => s.sendPing);
  const addBot = useRoomStore((s) => s.addBot);
  const removeBot = useRoomStore((s) => s.removeBot);
  const startGame = useRoomStore((s) => s.startGame);
  const playCard = useRoomStore((s) => s.playCard);
  const drawCard = useRoomStore((s) => s.drawCard);
  const clearMoveFeedback = useRoomStore((s) => s.clearMoveFeedback);
  const clearError = useRoomStore((s) => s.clearError);
  const disconnectSocket = useRoomStore((s) => s.disconnectSocket);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const [nicknameInput, setNicknameInput] = useState(storedNickname);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chainOpen, setChainOpen] = useState(false);
  const [handView, setHandView] = useState<HandViewMode>(loadSavedHandView);
  const [peekedCardId, setPeekedCardId] = useState<string | null>(null);
  const [modalCardId, setModalCardId] = useState<string | null>(null);
  const [soundMuted, setSoundMuted] = useState(loadSoundMuted);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevTurnKeyRef = useRef<string | null>(null);
  const prevMoveNumberRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const lastFeedbackTsRef = useRef<number | null>(null);
  const lastTickSecRef = useRef<string | null>(null);

  // Unlock Web Audio on the first interaction inside the room (for iOS Safari / Chrome autoplay rules).
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true, passive: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (!game || game.phase !== "playing" || !game.turnExpiresAt) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [game?.phase, game?.turnExpiresAt, game?.totalMoves]);

  useEffect(() => {
    if (!validCode || !storedNickname) return;
    connectToRoom(validCode, storedNickname);
    return () => {
      // Close socket without sending `leave` so refreshing holds the player's seat.
      disconnectSocket();
    };
  }, [validCode, storedNickname, connectToRoom, disconnectSocket]);

  // Reset lifted/modal card automatically once a played card leaves hand, turn expires, or round ends.
  useEffect(() => {
    if (
      modalCardId &&
      (!game || game.phase !== "playing" || game.turnPlayerId !== playerId || !hand.includes(modalCardId))
    ) {
      setModalCardId(null);
      clearMoveFeedback();
    }
    if (peekedCardId && (!game || game.phase !== "playing" || !hand.includes(peekedCardId))) {
      setPeekedCardId(null);
    }
  }, [game, hand, playerId, modalCardId, peekedCardId, clearMoveFeedback]);

  const me = useMemo(
    () => room?.players.find((p) => p.id === playerId) ?? null,
    [room, playerId]
  );
  const isHost = Boolean(me?.isHost);
  const isMyTurn = Boolean(game && game.phase === "playing" && game.turnPlayerId === playerId);
  const activeCard = game ? (CARDS_BY_ID.get(game.activeCardId) ?? null) : null;
  const modalCard = modalCardId ? (CARDS_BY_ID.get(modalCardId) ?? null) : null;
  const handCards = useMemo(
    () =>
      hand
        .map((id) => CARDS_BY_ID.get(id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [hand]
  );
  const currentTurnPlayer = useMemo(
    () => room?.players.find((p) => p.id === game?.turnPlayerId) ?? null,
    [room, game]
  );
  const opponents = useMemo(
    () => (room?.players ?? []).filter((p) => p.id !== playerId),
    [room, playerId]
  );
  const canStart = Boolean(
    isHost && room && room.players.length >= MIN_PLAYERS_TO_START && game?.phase !== "playing"
  );

  const turnRemainingMs =
    game && game.phase === "playing" && game.turnExpiresAt
      ? Math.max(0, Math.min(TURN_DURATION_MS, game.turnExpiresAt - nowMs))
      : null;
  const turnRemainingSec =
    turnRemainingMs !== null ? Math.ceil(turnRemainingMs / 1000) : null;
  const turnProgress =
    turnRemainingMs !== null ? turnRemainingMs / TURN_DURATION_MS : 1;
  const isTurnUrgent = turnRemainingSec !== null && turnRemainingSec <= 10;
  const isTurnWarning =
    turnRemainingSec !== null && turnRemainingSec > 10 && turnRemainingSec <= 20;

  // Turn-start chime, card slap/draw sounds, and win fanfare.
  useEffect(() => {
    if (!game) {
      prevTurnKeyRef.current = null;
      prevMoveNumberRef.current = null;
      prevPhaseRef.current = null;
      lastTickSecRef.current = null;
      return;
    }

    const moveNum = game.totalMoves;
    if (
      prevMoveNumberRef.current !== null &&
      moveNum > prevMoveNumberRef.current &&
      game.lastMove?.playerId === playerId
    ) {
      if (game.lastMove.action === "play") {
        playCardSlapSound(soundMuted);
      } else if (game.lastMove.wrongGuess) {
        playErrorSound(soundMuted);
      } else if (game.lastMove.action === "draw") {
        playCardDrawSound(soundMuted);
      }
    }
    prevMoveNumberRef.current = moveNum;

    if (game.phase === "playing") {
      const turnKey = `${game.roundNumber}:${game.turnPlayerId ?? ""}:${game.totalMoves}`;
      if (isMyTurn && prevTurnKeyRef.current !== turnKey) {
        playYourTurnSound(soundMuted);
      }
      prevTurnKeyRef.current = turnKey;
    } else if (
      game.phase === "completed" &&
      prevPhaseRef.current === "playing" &&
      game.winnerId === playerId
    ) {
      playWinSound(soundMuted);
    }
    prevPhaseRef.current = game.phase;
  }, [game, isMyTurn, playerId, soundMuted]);

  // Final 5-second countdown ticks (once per second, only on your turn).
  useEffect(() => {
    if (
      !game ||
      game.phase !== "playing" ||
      !isMyTurn ||
      turnRemainingSec === null ||
      turnRemainingSec > 5 ||
      turnRemainingSec < 1
    ) {
      return;
    }
    const tickKey = `${game.totalMoves}:${turnRemainingSec}`;
    if (lastTickSecRef.current === tickKey) return;
    lastTickSecRef.current = tickKey;
    playCountdownTickSound(turnRemainingSec, soundMuted);
  }, [game, isMyTurn, turnRemainingSec, soundMuted]);

  // Gentle error sound on rejected movie guess.
  useEffect(() => {
    if (!moveFeedback) return;
    if (lastFeedbackTsRef.current === moveFeedback.timestamp) return;
    lastFeedbackTsRef.current = moveFeedback.timestamp;
    playErrorSound(soundMuted);
  }, [moveFeedback, soundMuted]);

  const lastWrongGuess = game?.lastMove?.wrongGuess ? game.lastMove : null;
  const lastPlayMove = game?.lastMove?.action === "play" ? game.lastMove : null;
  const lastFromCard = lastPlayMove?.fromCardId
    ? (CARDS_BY_ID.get(lastPlayMove.fromCardId) ?? null)
    : null;
  const lastToCard = lastPlayMove?.toCardId
    ? (CARDS_BY_ID.get(lastPlayMove.toCardId) ?? null)
    : null;
  const showLastPlayCallout = Boolean(
    game && game.phase === "playing" && !isMyTurn && lastPlayMove && lastFromCard && lastToCard
  );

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
    setMenuOpen(false);
    leaveRoom();
    navigate("/");
  };

  const inviteUrl = validCode
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/room/${validCode}`
    : "";

  const inviterName = (me?.nickname ?? storedNickname ?? "").trim();

  const plainInviteMessage = validCode
    ? [
        inviterName
          ? `🎬 Play TFI Cards with ${inviterName}! 🃏`
          : "🎬 Come play TFI Cards! 🃏",
        "Match Telugu cinema stars through real movies — free, no sign-up.",
        "",
        `🔑 Room Code: ${validCode}`,
        `👉 Tap to join: ${inviteUrl}`,
      ].join("\n")
    : "";

  const whatsappInviteMessage = validCode
    ? [
        inviterName
          ? `🎬 Play *TFI Cards* with ${inviterName}! 🃏`
          : "🎬 Come play *TFI Cards*! 🃏",
        "Match Telugu cinema stars through real movies — free, no sign-up.",
        "",
        `🔑 Room Code: *${validCode}*`,
        `👉 Tap to join: ${inviteUrl}`,
      ].join("\n")
    : "";

  const whatsappInviteUrl = validCode
    ? `https://wa.me/?text=${encodeURIComponent(whatsappInviteMessage)}`
    : "#";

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

  const handleCopyInviteLink = async () => {
    if (!plainInviteMessage) return;
    try {
      await navigator.clipboard.writeText(plainInviteMessage);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1500);
    } catch {
      // Clipboard API may be unavailable in some contexts.
    }
  };

  if (!validCode) {
    return (
      <div
        className="flex min-h-screen items-center justify-center px-5 text-[#4A070F]"
        style={{
          background:
            "radial-gradient(circle at 75% 42%, #FFFDF4 0%, #FFF7D4 48%, #F8E9AE 100%)",
        }}
      >
        <main className="w-full max-w-md rounded-2xl border border-[#6E0D19]/20 bg-[#FFFDF4]/90 p-8 text-center shadow-lg">
          <h1
            className="text-3xl font-extrabold text-[#4A070F] uppercase"
            style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
          >
            Invalid Room Code
          </h1>
          <p className="mt-2 text-sm font-medium text-[#5C0A14]">
            Room codes must be 6 characters long (excluding 0, O, 1, and I).
          </p>
          <Link
            to="/"
            className="mt-5 inline-block rounded-lg bg-[#6E0D19] px-5 py-2.5 text-sm font-extrabold tracking-widest text-[#FFF7D6] uppercase transition hover:bg-[#8B111E]"
          >
            Back to Home
          </Link>
        </main>
      </div>
    );
  }

  const isPlaying = Boolean(game && game.phase === "playing");

  return (
    <div
      className={`flex flex-col overflow-x-clip text-[#4A070F] ${isPlaying ? "h-dvh overflow-hidden sm:min-h-dvh [@media(min-width:640px)_and_(max-height:619px)]:h-auto [@media(min-width:640px)_and_(max-height:619px)]:overflow-y-auto" : "min-h-dvh"
        }`}
    >
      {/* Ultra-slim Sticky Top Header with bold TFI Cards wordmark (+ inline Room & Round on tablet/PC) */}
      <header className="sticky top-0 z-40 border-b border-[#6E0D19]/12 bg-[#FFFBEF]/98">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-1 sm:px-6 sm:py-1.5">
          <Link
            to="/"
            className="text-2xl leading-none font-black italic tracking-tight text-[#6E0D19] uppercase sm:text-3xl"
            style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
          >
            TFI Cards
          </Link>

          {/* Compact inline Room Code & Round pill on tablet/PC to save vertical space */}
          <div className="hidden items-center gap-3 md:flex">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="flex items-baseline gap-2 rounded-full border border-[#6E0D19]/18 bg-[#FFF8DC]/80 px-3.5 py-0.5 text-left transition hover:bg-[#6E0D19]/8"
              title="Click to copy room code"
            >
              <span className="text-[10px] font-bold tracking-[0.18em] text-[#7A0E1B] uppercase">
                Room
              </span>
              <span
                className="text-lg leading-tight font-black tracking-wider text-[#6E0D19]"
                style={{ fontFamily: "'Anton', Impact, sans-serif" }}
              >
                {validCode}
              </span>
              {copied && (
                <span className="text-[10px] font-bold text-emerald-700 uppercase">
                  Copied
                </span>
              )}
            </button>
            <span className="rounded-full bg-[#6E0D19]/8 px-3 py-1 text-[11px] font-bold tracking-[0.16em] text-[#7A0E1B] uppercase">
              {game ? `Round ${game.roundNumber}` : "Lobby"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className="hidden items-center gap-1.5 rounded-full bg-[#6E0D19]/8 px-2.5 py-0.5 text-[11px] font-bold text-[#5C0A14] sm:inline-flex"
              data-testid="room-connection-status"
            >
              <span
                className={`h-2 w-2 rounded-full ${connectionStatus === "connected"
                  ? "bg-emerald-600"
                  : connectionStatus === "connecting"
                    ? "bg-amber-500"
                    : "bg-rose-600"
                  }`}
              />
              <span className="capitalize">{connectionStatus}</span>
              {lastRttMs !== null ? ` · ${lastRttMs}ms` : ""}
            </span>

            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Toggle room menu"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[#6E0D19]/30 bg-[#FFFDF4] text-[#6E0D19] shadow-xs transition hover:bg-[#6E0D19]/8 sm:h-8 sm:w-8"
              data-testid="room-menu-button"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                {menuOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Slide-down compact menu */}
        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden border-t border-[#6E0D19]/12 bg-[#FFFBEF]"
            >
              <div className="mx-auto grid max-w-5xl grid-cols-2 gap-2 px-4 py-3 text-xs font-bold sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:px-6">
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    setSoundMuted((prev) => {
                      const next = !prev;
                      saveSoundMuted(next);
                      if (!next) playYourTurnSound(false);
                      return next;
                    });
                  }}
                  className="rounded-lg border border-[#6E0D19]/25 bg-white px-3 py-2 text-[#6E0D19] hover:bg-[#6E0D19]/8"
                  data-testid="toggle-sound-button"
                >
                  {soundMuted ? "Sound: Off" : "Sound: On"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="rounded-lg border border-[#6E0D19]/25 bg-white px-3 py-2 text-[#6E0D19] hover:bg-[#6E0D19]/8"
                >
                  {copied ? "Copied Code!" : `Copy ${validCode}`}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  className="rounded-lg border border-[#6E0D19]/25 bg-white px-3 py-2 text-[#6E0D19] hover:bg-[#6E0D19]/8"
                >
                  {copiedLink ? "Invite Copied!" : "Copy Invite"}
                </button>
                <a
                  href={whatsappInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-[#1F9D55] px-3 py-2 text-center text-white hover:bg-[#198246]"
                >
                  WhatsApp Invite
                </a>
                <button
                  type="button"
                  onClick={() => {
                    sendPing();
                    setMenuOpen(false);
                  }}
                  disabled={connectionStatus !== "connected"}
                  className="rounded-lg border border-[#6E0D19]/25 bg-white px-3 py-2 text-[#6E0D19] hover:bg-[#6E0D19]/8 disabled:opacity-40"
                >
                  Ping{lastRttMs !== null ? ` (${lastRttMs}ms)` : ""}
                </button>
                {game && (
                  <button
                    type="button"
                    onClick={() => {
                      setChainOpen((open) => !open);
                      setMenuOpen(false);
                    }}
                    className="rounded-lg border border-[#6E0D19]/25 bg-white px-3 py-2 text-[#6E0D19] hover:bg-[#6E0D19]/8"
                  >
                    Cinema Chain ({game.totalMoves})
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLeave}
                  className="rounded-lg bg-[#6E0D19] px-3 py-2 tracking-wider text-[#FFF7D6] uppercase hover:bg-[#8B111E]"
                >
                  Leave Room
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main
        className={`mx-auto flex w-full max-w-6xl flex-1 flex-col px-3 pt-1 sm:px-6 sm:pt-1.5 ${isPlaying
          ? "min-h-0 overflow-hidden pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-2"
          : "pb-6 sm:pb-8"
          }`}
      >
        {/* Compact Room Code & Round Strip (mobile only; shown inline in header on tablet/PC) */}
        <div className="mb-1 flex items-center justify-between gap-2 px-0.5 md:hidden">
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="flex items-baseline gap-1.5 text-left sm:gap-2"
            title="Tap to copy room code"
          >
            <span className="text-[9px] font-bold tracking-[0.18em] text-[#7A0E1B] uppercase sm:text-[11px]">
              Room
            </span>
            <span
              className="text-sm font-black tracking-wider text-[#6E0D19] sm:text-3xl"
              style={{ fontFamily: "'Anton', Impact, sans-serif" }}
              data-testid="room-code"
            >
              {validCode}
            </span>
            {copied && (
              <span className="text-[9px] font-bold text-emerald-700 uppercase sm:text-[10px]">
                Copied
              </span>
            )}
          </button>

          <span className="text-[9px] font-bold tracking-[0.18em] text-[#7A0E1B] uppercase sm:text-[11px]">
            {game ? `Round ${game.roundNumber}` : "Lobby"}
          </span>
        </div>

        {/* Direct deep-link nickname prompt (Room ID auto-filled from URL, also shown on NICKNAME_TAKEN) */}
        {(!storedNickname || errorCode === "NICKNAME_TAKEN") && (
          <form
            onSubmit={handleJoinWithNickname}
            className="mx-auto my-6 w-full max-w-lg space-y-3 rounded-2xl border border-[#6E0D19]/20 bg-[#FFFDF4]/90 p-6 shadow-md"
          >
            <p className="text-[11px] font-bold tracking-[0.18em] text-[#9E1422] uppercase">
              {errorCode === "NICKNAME_TAKEN" ? "Name Already In Room" : "You're Invited"}
            </p>
            <h2
              className="text-2xl font-extrabold text-[#4A070F] uppercase"
              style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
            >
              Join Room{" "}
              <span className="font-mono tracking-wider text-[#6E0D19]">{validCode}</span>
            </h2>
            <p className="text-sm font-medium text-[#5C0A14]">
              {errorCode === "NICKNAME_TAKEN" ? (
                <>
                  Someone in room <strong className="font-mono">{validCode}</strong> is already
                  using that name. Enter a different nickname to join.
                </>
              ) : (
                <>
                  Room code <strong className="font-mono">{validCode}</strong> is already filled
                  in. Pick a temporary nickname to take your seat.
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                maxLength={20}
                autoFocus
                value={nicknameInput}
                onChange={(event) => setNicknameInput(event.target.value)}
                placeholder="e.g. MegaFan"
                className="flex-1 rounded-lg border-2 border-[#6E0D19]/30 bg-white px-3.5 py-2.5 text-sm font-medium text-[#4A070F] focus:border-[#6E0D19] focus:outline-none"
                data-testid="invite-nickname-input"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#6E0D19] px-5 py-2.5 text-sm font-extrabold tracking-widest text-[#FFF7D6] uppercase transition hover:bg-[#8B111E]"
              >
                Join
              </button>
            </div>
            {nicknameError && (
              <p className="text-xs font-semibold text-[#8B111E]">{nicknameError}</p>
            )}
          </form>
        )}

        {(error || (storedNickname && (connectionStatus === "closed" || reconnecting))) && (
          <div
            className={`mb-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold sm:mb-3 sm:px-3.5 sm:py-2.5 sm:text-sm ${
              connectionStatus === "closed" || reconnecting
                ? "border-amber-700/40 bg-amber-100/90 text-amber-950"
                : "border-[#8B111E] bg-[#8B111E]/10 text-[#6E0D19]"
            }`}
            role="alert"
          >
            <span className="min-w-0">
              {error ?? (reconnecting ? "Reconnecting to game server..." : "Connection lost.")}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {connectionStatus !== "connected" && (
                <button
                  type="button"
                  onClick={reconnectNow}
                  className="rounded-md bg-[#6E0D19] px-2.5 py-1 text-[11px] font-extrabold text-[#FFF7D6] uppercase"
                >
                  Reconnect
                </button>
              )}
              {error && (
                <button
                  type="button"
                  onClick={clearError}
                  className="font-extrabold underline"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}

        {/* STATE 1: WAITING LOBBY */}
        {!game && storedNickname && errorCode !== "NICKNAME_TAKEN" && (
          <div className="mt-2 grid gap-5 lg:grid-cols-12">
            <section className="space-y-4 rounded-2xl border border-[#6E0D19]/20 bg-[#FFFDF4]/88 p-5 shadow-[0_14px_34px_rgba(74,7,15,0.08)] sm:p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold tracking-widest text-[#9E1422] uppercase">
                    Multiplayer Lobby
                  </p>
                  <h1
                    className="text-3xl font-extrabold tracking-tight text-[#4A070F] uppercase"
                    style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
                  >
                    Waiting for Players
                  </h1>
                </div>
                <span className="rounded-full border border-[#6E0D19]/25 bg-[#FFF8DC] px-3 py-1 text-xs font-extrabold text-[#6E0D19]">
                  {room ? `${room.players.length} / ${room.maxPlayers}` : "0 / 6"} Seated
                </span>
              </div>

              <ul className="space-y-2.5" data-testid="player-list">
                {room && room.players.length > 0 ? (
                  room.players.map((player) => (
                    <li
                      key={player.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#6E0D19]/15 bg-[#FFF8DC]/60 px-4 py-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#6E0D19] text-xs font-black text-[#FFF7D6]">
                          {player.nickname.slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <p className="text-sm font-bold text-[#4A070F]">
                            {player.nickname}
                            {player.id === playerId && (
                              <span className="ml-2 text-xs font-semibold text-[#9E1422]">
                                (You)
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] font-medium text-[#7A0E1B]">
                            {player.isBot ? "Server-controlled cinema bot" : "Live player"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {player.isHost && (
                          <span className="rounded-full bg-[#6E0D19] px-2.5 py-0.5 text-[11px] font-bold text-[#FFF7D6]">
                            Host
                          </span>
                        )}
                        {player.isBot && (
                          <>
                            <span className="rounded-full border border-[#6E0D19]/30 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#6E0D19]">
                              BOT
                            </span>
                            {isHost && (
                              <button
                                type="button"
                                onClick={() => removeBot(player.id)}
                                className="text-xs font-bold text-[#8B111E] hover:underline"
                              >
                                Remove
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </li>
                  ))
                ) : (
                  <li className="py-4 text-sm font-medium text-[#7A0E1B]">
                    Connecting to room...
                  </li>
                )}
              </ul>

              {/* Invite Friends Bar — WhatsApp Share + Copy Direct Link */}
              <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#6E0D19]/15 bg-[#FFF8DC]/70 p-3">
                <a
                  href={whatsappInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#1F9D55] px-4 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase shadow-sm transition hover:bg-[#198246] sm:flex-none sm:text-sm"
                  data-testid="whatsapp-invite-button"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4 shrink-0"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35zM12.05 21.8h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88zm8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.33.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.33 11.89-11.89 0-3.18-1.24-6.16-3.48-8.41z" />
                  </svg>
                  <span>Invite on WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  className="inline-flex items-center justify-center rounded-lg border-2 border-[#6E0D19]/30 bg-white px-3.5 py-2 text-xs font-extrabold tracking-wider text-[#6E0D19] uppercase transition hover:bg-[#6E0D19]/8 sm:text-sm"
                  data-testid="copy-invite-link-button"
                >
                  {copiedLink ? "Invite Copied!" : "Copy Invite"}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-[#6E0D19]/15 pt-4">
                {isHost ? (
                  <>
                    <button
                      type="button"
                      onClick={startGame}
                      disabled={!canStart}
                      className="rounded-lg bg-gradient-to-b from-[#8B111E] to-[#5E0A14] px-7 py-3 text-sm font-extrabold tracking-widest text-[#FFF7D6] uppercase shadow-[0_8px_20px_rgba(74,7,15,0.22)] transition hover:from-[#9E1422] hover:to-[#6E0D19] disabled:opacity-45"
                      data-testid="start-game-button"
                    >
                      ▶ Start Game
                    </button>
                    <button
                      type="button"
                      onClick={addBot}
                      disabled={!room || room.players.length >= room.maxPlayers}
                      className="rounded-lg border-2 border-[#6E0D19] bg-[#FFFDF4] px-4 py-2.5 text-sm font-extrabold tracking-wider text-[#4A070F] uppercase transition hover:bg-[#6E0D19]/8 disabled:opacity-45"
                      data-testid="add-bot-button"
                    >
                      + Add Cinema Bot
                    </button>
                  </>
                ) : (
                  <p className="text-sm font-semibold text-[#6E0D19]">
                    Waiting for the room host to start the round...
                  </p>
                )}
              </div>
              {isHost && room && room.players.length < MIN_PLAYERS_TO_START && (
                <p className="text-xs font-medium text-[#7A0E1B]">
                  Share code <strong className="font-mono">{validCode}</strong> with a friend or click{" "}
                  <strong>+ Add Cinema Bot</strong> to play solo immediately.
                </p>
              )}
            </section>

            <aside className="space-y-4 lg:col-span-5">
              <div className="flex items-center gap-4 rounded-2xl border border-[#6E0D19]/18 bg-[#FFFDF4]/80 p-5">
                <div className="shrink-0">
                  <MandalaCardBack size="sm" />
                </div>
                <div>
                  <h2
                    className="text-xl font-extrabold text-[#4A070F] uppercase"
                    style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
                  >
                    Classic 52 Rules
                  </h2>
                  <ul className="mt-1.5 space-y-1 text-xs font-medium text-[#5C0A14]">
                    <li>• Everyone starts with 7 Telugu cinema cards.</li>
                    <li>• Play a card sharing a verified movie with the face-up card.</li>
                    <li>• No match? Draw 1 card from the pile.</li>
                    <li>• First player to empty their hand wins!</li>
                  </ul>
                </div>
              </div>

              <div className="rounded-2xl border border-[#6E0D19]/15 bg-[#FFFDF4]/75 p-5">
                <h2 className="text-xs font-extrabold tracking-widest text-[#7A0E1B] uppercase">
                  Room Activity
                </h2>
                <ul className="mt-3 space-y-1.5 text-xs font-medium text-[#5C0A14]">
                  {events.length > 0 ? (
                    events.slice(0, 6).map((item) => (
                      <li
                        key={item.id}
                        className="rounded-md bg-[#FFF8DC]/70 px-3 py-1.5"
                      >
                        {item.text}
                      </li>
                    ))
                  ) : (
                    <li className="text-[#7A0E1B]/70">No events yet.</li>
                  )}
                </ul>
              </div>
            </aside>
          </div>
        )}

        {/* STATE 2: ACTIVE GAME TABLE — Fits cleanly inside mobile, tablet & PC viewports */}
        {game && game.phase === "playing" && (
          <div className="game-table-fit flex min-h-0 flex-1 flex-col justify-between gap-2">
            {/* Opponents Row — compact grid on mobile, balanced single centered row on tablet/PC */}
            <section
              className="relative z-0 mb-1 grid gap-1.5 sm:mb-0 sm:flex sm:flex-wrap sm:items-start sm:justify-center sm:gap-5 lg:gap-7"
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, Math.min(opponents.length, 3))}, minmax(0, 1fr))`,
              }}
            >
              {opponents.map((opp) => {
                const count = game.handCounts[opp.id] ?? 0;
                const isTheirTurn = game.turnPlayerId === opp.id;
                return (
                  <div
                    key={opp.id}
                    className={`flex flex-col items-center rounded-xl px-1 pt-0.5 text-center transition-colors duration-150 sm:px-2.5 ${isTheirTurn
                      ? "bg-[#6E0D19]/8 ring-2 ring-[#8B111E]/65 shadow-[0_0_14px_rgba(139,17,30,0.18)]"
                      : "opacity-85"
                      }`}
                  >
                    <div className="mb-0.5 flex flex-wrap items-center justify-center gap-x-1 leading-tight sm:gap-x-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-[1px] text-[10px] font-extrabold transition-colors sm:px-2 sm:text-xs ${isTheirTurn
                          ? "bg-[#6E0D19] text-[#FFF7D6] shadow-xs"
                          : "text-[#4A070F]"
                          }`}
                      >
                        {isTheirTurn && (
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FFE46B]" />
                        )}
                        {opp.nickname}
                      </span>
                      <span className="text-[10px] font-semibold text-[#7A0E1B]/85 sm:text-[11px]">
                        {count}
                      </span>
                    </div>
                    <OpponentCardFan count={count} />
                  </div>
                );
              })}
            </section>

            {/* Center Rounded Table Arena (compact balanced card table width on tablet/PC) */}
            <section className="relative z-10 rounded-2xl border border-[#6E0D19]/18 bg-[#FFFDF4]/82 px-3 py-2 shadow-[inset_0_1px_12px_rgba(74,7,15,0.04)] sm:mx-auto sm:w-full sm:max-w-xl sm:px-6 sm:py-3 lg:max-w-2xl lg:py-3.5">
              {/* Thin 50-second turn timer bar along the top edge of the table */}
              {turnRemainingMs !== null && (
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] overflow-hidden rounded-t-2xl bg-[#6E0D19]/10">
                  <div
                    className={`h-full origin-left transition-transform duration-200 ease-linear ${
                      isTurnUrgent
                        ? "bg-rose-600"
                        : isTurnWarning
                          ? "bg-amber-500"
                          : "bg-[#6E0D19]"
                    }`}
                    style={{ transform: `scaleX(${turnProgress})` }}
                  />
                </div>
              )}

              {/* Highlighted Turn User Name + 50s Countdown Timer inside top of table */}
              <div className="mb-1.5 flex flex-col items-center gap-0.5 px-1 text-center sm:mb-2 sm:gap-1" data-testid="turn-banner">
                <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide shadow-xs sm:px-3 sm:text-xs ${
                      isMyTurn
                        ? "bg-[#6E0D19] text-[#FFF7D6] ring-2 ring-[#FFE46B]/70"
                        : "bg-[#8B111E]/14 text-[#4A070F] ring-1 ring-[#6E0D19]/35"
                    }`}
                    data-testid="table-turn-player"
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 animate-pulse rounded-full ${
                        isMyTurn ? "bg-[#FFE46B]" : "bg-[#8B111E]"
                      }`}
                    />
                    {isMyTurn
                      ? `YOUR TURN · ${me?.nickname ?? storedNickname}`
                      : `${currentTurnPlayer?.nickname ?? "Opponent"}'s Turn`}
                  </span>

                  {turnRemainingSec !== null && (
                    <span
                      className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-xs sm:h-9 sm:w-9 ${
                        isTurnUrgent
                          ? "animate-pulse bg-rose-50"
                          : isTurnWarning
                            ? "bg-amber-50"
                            : "bg-[#FFF8DC]"
                      }`}
                      data-testid="turn-timer"
                      aria-label={`${turnRemainingSec} seconds remaining`}
                    >
                      <svg
                        viewBox="0 0 36 36"
                        className="absolute inset-0 h-full w-full -rotate-90"
                        aria-hidden="true"
                      >
                        <circle
                          cx="18"
                          cy="18"
                          r="15"
                          fill="none"
                          stroke="#6E0D19"
                          strokeOpacity="0.16"
                          strokeWidth="3.2"
                        />
                        <circle
                          cx="18"
                          cy="18"
                          r="15"
                          fill="none"
                          stroke={
                            isTurnUrgent
                              ? "#E11D48"
                              : isTurnWarning
                                ? "#D97706"
                                : "#6E0D19"
                          }
                          strokeWidth="3.2"
                          strokeLinecap="round"
                          strokeDasharray={94.25}
                          strokeDashoffset={94.25 * (1 - turnProgress)}
                          className="transition-[stroke-dashoffset,stroke] duration-200 ease-linear"
                        />
                      </svg>
                      <span
                        className={`relative font-mono text-[11px] leading-none font-black tabular-nums sm:text-xs ${
                          isTurnUrgent
                            ? "text-rose-600"
                            : isTurnWarning
                              ? "text-amber-700"
                              : "text-[#6E0D19]"
                        }`}
                      >
                        {turnRemainingSec}
                      </span>
                    </span>
                  )}
                </div>

                {isMyTurn ? (
                  <p className="mx-auto max-w-md text-[11px] leading-snug font-medium text-[#5C0A14] sm:text-xs">
                    Match{" "}
                    <strong className="font-extrabold text-[#4A070F]">
                      {activeCard?.displayName}
                    </strong>{" "}
                    or draw from the pile.
                  </p>
                ) : lastWrongGuess ? (
                  <p className="mx-auto max-w-md text-[11px] leading-snug font-semibold text-[#8B111E] sm:text-xs">
                    <strong className="text-[#4A070F]">{lastWrongGuess.playerNickname}</strong>{" "}
                    guessed{" "}
                    <strong>
                      &ldquo;{lastWrongGuess.movieTitle ?? "unknown movie"}&rdquo;
                    </strong>{" "}
                    — wrong match! Drew 1 extra card.
                  </p>
                ) : showLastPlayCallout && lastPlayMove && lastFromCard && lastToCard ? (
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-medium text-[#5C0A14] sm:text-xs">
                      <strong className="text-[#4A070F]">{lastPlayMove.playerNickname}</strong>{" "}
                      played{" "}
                      <strong className="text-[#6E0D19]">{lastToCard.displayName}</strong> on{" "}
                      <strong className="text-[#6E0D19]">{lastFromCard.displayName}</strong>
                    </p>
                    <p
                      className="text-base font-black tracking-wide text-[#6E0D19] uppercase sm:text-xl"
                      style={{ fontFamily: "'Anton', Impact, sans-serif" }}
                    >
                      &ldquo;{lastPlayMove.movieTitle}&rdquo;{" "}
                      <span className="font-sans text-[11px] font-bold tracking-normal text-[#7A0E1B]">
                        ({lastPlayMove.movieYear})
                      </span>
                    </p>
                  </div>
                ) : null}
              </div>

              {/* Strictly two piles on the table: Draw Pile & Face-Up Pile */}
              <div className="flex items-start justify-center gap-5 sm:gap-10 lg:gap-12">
                {/* Draw Pile — exact same responsive size as Face Up card */}
                <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={drawCard}
                    disabled={!isMyTurn}
                    className={`group relative rounded-[13px] transition-transform active:scale-95 disabled:cursor-default sm:rounded-[14px] ${
                      isMyTurn ? "ring-2 ring-[#8B111E]/70" : ""
                    }`}
                    data-testid="draw-pile-button"
                    title={isMyTurn ? "Tap to draw 1 card" : "Wait for your turn"}
                  >
                    <div className="pointer-events-none absolute inset-0 translate-x-1 translate-y-1 rounded-[13px] bg-[#E8CC68] ring-1 ring-[#6E0D19]/15 sm:rounded-[14px]" />
                    <div className="relative">
                      <MandalaCardBack size="table" />
                    </div>

                    {isMyTurn && (
                      <div className="pointer-events-none absolute inset-x-2 bottom-[6px] z-20 rounded border border-[#6E0D19]/65 bg-transparent px-1 py-[2px] text-center text-[7px] leading-[1.1] font-extrabold tracking-[0.06em] text-[#6E0D19] uppercase sm:inset-x-3 sm:bottom-[8px] sm:py-[3px] sm:text-[8.5px] lg:bottom-[9px]">
                        No match?
                        <br />
                        Draw a card
                      </div>
                    )}
                  </button>

                  <span className="text-[10px] font-bold tracking-[0.2em] text-[#7A0E1B] uppercase sm:text-[11px]">
                    Pile · {game.drawPileCount}
                  </span>
                </div>

                {/* Active Face-Up Pile — new cards slap directly onto the top */}
                {activeCard && (
                  <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                    <div className="relative">
                      {game.discardPileCount > 0 && (
                        <>
                          {game.discardPileCount > 1 && (
                            <div className="pointer-events-none absolute inset-0 translate-x-1.5 translate-y-1.5 rotate-2 rounded-[13px] bg-[#DEC05A] ring-1 ring-[#6E0D19]/15 sm:rounded-[14px]" />
                          )}
                          <div className="pointer-events-none absolute inset-0 -translate-x-0.5 translate-y-1 -rotate-1 rounded-[13px] bg-[#E8CC68] ring-1 ring-[#6E0D19]/18 sm:rounded-[14px]" />
                        </>
                      )}
                      <motion.div
                        key={`${activeCard.cardId}-${game.totalMoves}`}
                        initial={{ scale: 1.12, y: -14, rotate: -6, opacity: 0.72 }}
                        animate={{ scale: 1, y: 0, rotate: 0, opacity: 1 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="relative"
                      >
                        <CharacterCard card={activeCard} size="table" testId="active-card" />
                      </motion.div>
                    </div>
                    <span className="text-[10px] font-bold tracking-[0.2em] text-[#7A0E1B] uppercase sm:text-[11px]">
                      Face Up
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Player Hand (Fan OR Inline Grid) with Nameplate + View Toggle in one slim row above */}
            <section
              className={`relative mt-1.5 shrink-0 rounded-2xl pt-1 pb-1 transition-colors duration-200 sm:mx-0 ${
                isMyTurn
                  ? "bg-gradient-to-t from-[#6E0D19]/10 via-[#6E0D19]/5 to-transparent ring-2 ring-[#8B111E]/55 shadow-[0_0_20px_rgba(139,17,30,0.18)]"
                  : ""
              }`}
              data-testid="player-hand-section"
            >
              <div className="relative mb-0.5 flex items-center justify-center px-16 sm:px-20">
                <div className="flex min-w-0 items-center justify-center gap-1.5 text-center">
                  <span
                    className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2 py-[2px] text-[11px] font-extrabold tracking-wide uppercase transition-colors duration-150 sm:px-2.5 sm:text-xs ${isMyTurn
                      ? "bg-[#6E0D19] text-[#FFF7D6] shadow-[0_2px_10px_rgba(110,13,25,0.28)]"
                      : "text-[#4A070F]"
                      }`}
                  >
                    {isMyTurn && (
                      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#FFE46B]" />
                    )}
                    <span className="truncate">{me?.nickname ?? storedNickname} (you)</span>
                    {isMyTurn && (
                      <span className="shrink-0 text-[10px] font-bold text-[#FFE46B]">
                        · your turn
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold text-[#7A0E1B]/85 sm:text-xs">
                    {handCards.length} {handCards.length === 1 ? "card" : "cards"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPeekedCardId(null);
                    setHandView((v) => {
                      const next: HandViewMode = v === "fan" ? "grid" : "fan";
                      saveHandView(next);
                      return next;
                    });
                  }}
                  className={`absolute right-1.5 inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-extrabold tracking-wider uppercase shadow-xs transition active:scale-95 sm:right-2 ${
                    isMyTurn
                      ? "border-[#6E0D19]/60 bg-[#6E0D19] text-[#FFF7D6] ring-1 ring-[#FFE46B]/60 hover:bg-[#8B111E]"
                      : "border-[#6E0D19]/30 bg-[#FFFDF4]/90 text-[#6E0D19] hover:bg-[#6E0D19] hover:text-[#FFF7D6]"
                  }`}
                  aria-label={handView === "fan" ? "Switch to grid view" : "Switch to fan view"}
                  title={handView === "fan" ? "Grid view" : "Fan view"}
                  data-testid="toggle-hand-view"
                >
                  {handView === "fan" ? (
                    <>
                      <svg
                        viewBox="0 0 16 16"
                        className="h-3 w-3"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" />
                        <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" />
                        <rect x="1.5" y="9" width="5.5" height="5.5" rx="1" />
                        <rect x="9" y="9" width="5.5" height="5.5" rx="1" />
                      </svg>
                      <span>Grid</span>
                    </>
                  ) : (
                    <>
                      <svg
                        viewBox="0 0 16 16"
                        className="h-3 w-3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        aria-hidden="true"
                      >
                        <rect x="5" y="2" width="6" height="10" rx="1" />
                        <path d="M2 5l2.5-1M14 5l-2.5-1" strokeLinecap="round" />
                      </svg>
                      <span>Fan</span>
                    </>
                  )}
                </button>
              </div>

              {handView === "fan" ? (
                <PlayerCardFan
                  cards={handCards}
                  isMyTurn={isMyTurn}
                  modalOpen={Boolean(modalCardId)}
                  peekedCardId={peekedCardId}
                  onPeekCard={(cardId) => setPeekedCardId(cardId)}
                  onPlayCardSelect={(cardId) => {
                    clearMoveFeedback();
                    setPeekedCardId(null);
                    setModalCardId(cardId);
                  }}
                />
              ) : (
                <div
                  className="h-[190px] overflow-y-auto px-1.5 pt-2 pb-2 sm:h-[222px] sm:px-0 sm:pt-2 sm:pb-2"
                  data-testid="hand-grid-view"
                >
                  <div className="flex flex-wrap content-start justify-center gap-1.5 sm:gap-2.5 lg:gap-3">
                    {handCards.map((card) => (
                      <div key={card.cardId} className="shrink-0">
                        <div className="lg:hidden">
                          <CharacterCard
                            card={card}
                            size="xs"
                            interactive={isMyTurn}
                            disabled={!isMyTurn}
                            onClick={() => {
                              if (!isMyTurn) return;
                              clearMoveFeedback();
                              setModalCardId(card.cardId);
                            }}
                            testId={`hand-card-${card.cardId}`}
                          />
                        </div>
                        <div className="hidden lg:block">
                          <CharacterCard
                            card={card}
                            size="sm"
                            interactive={isMyTurn}
                            disabled={!isMyTurn}
                            onClick={() => {
                              if (!isMyTurn) return;
                              clearMoveFeedback();
                              setModalCardId(card.cardId);
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Optional Cinema Chain bottom-sheet overlay (never stretches page height) */}
            <AnimatePresence>
              {chainOpen && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, pointerEvents: "none" }}
                  className="fixed inset-0 z-50 flex items-end justify-center bg-[#2E050A]/55 p-3"
                  onClick={() => setChainOpen(false)}
                >
                  <motion.section
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 24 }}
                    className="w-full max-w-lg rounded-2xl border-2 border-[#6E0D19]/25 bg-[#FFFDF4] p-4 shadow-2xl"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold tracking-widest text-[#7A0E1B] uppercase">
                        Cinema Chain ({game.totalMoves} moves)
                      </h3>
                      <button
                        type="button"
                        onClick={() => setChainOpen(false)}
                        className="text-xs font-bold text-[#6E0D19] underline"
                      >
                        Close
                      </button>
                    </div>
                    <ul className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto text-xs font-medium text-[#5C0A14]">
                      {game.recentMoves.map((move) => (
                        <li
                          key={move.moveNumber}
                          className="flex items-center gap-2 rounded-lg bg-[#FFF8DC]/75 px-3 py-1.5"
                        >
                          <span className="font-mono text-[10px] font-bold text-[#9E1422]">
                            #{move.moveNumber}
                          </span>
                          <MoveDescription move={move} />
                        </li>
                      ))}
                    </ul>
                  </motion.section>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* STATE 3: ROUND COMPLETED / WINNER */}
        {game && game.phase === "completed" && (
          <motion.section
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="mx-auto my-4 w-full max-w-2xl space-y-6 rounded-3xl border-2 border-[#6E0D19]/25 bg-[#FFFDF4]/92 p-7 text-center shadow-[0_24px_60px_rgba(74,7,15,0.16)] sm:p-10"
          >
            <div>
              <p className="text-xs font-extrabold tracking-[0.22em] text-[#9E1422] uppercase">
                Round {game.roundNumber} Complete
              </p>
              <h1
                className="mt-1 text-5xl font-black tracking-tight text-[#4A070F] uppercase sm:text-6xl"
                style={{ fontFamily: "'Anton', Impact, sans-serif" }}
                data-testid="winner-heading"
              >
                {game.winnerId === playerId
                  ? "You Won!"
                  : `${game.winnerNickname ?? "Player"} Won!`}
              </h1>
              <p className="mt-2 text-sm font-semibold text-[#6E0D19]">
                Cleared their hand in {game.totalMoves} total moves.
              </p>
            </div>

            {activeCard && (
              <div className="flex justify-center">
                <CharacterCard card={activeCard} size="md" />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              {isHost ? (
                <button
                  type="button"
                  onClick={startGame}
                  className="rounded-lg bg-gradient-to-b from-[#8B111E] to-[#5E0A14] px-8 py-3 text-sm font-extrabold tracking-widest text-[#FFF7D6] uppercase shadow-md transition hover:from-[#9E1422] hover:to-[#6E0D19]"
                  data-testid="play-again-button"
                >
                  ▶ Play Again
                </button>
              ) : (
                <span className="rounded-full bg-[#6E0D19]/10 px-4 py-2 text-xs font-bold text-[#6E0D19]">
                  Waiting for host to start next round...
                </span>
              )}
              <button
                type="button"
                onClick={handleLeave}
                className="rounded-lg border-2 border-[#6E0D19] px-5 py-2.5 text-sm font-extrabold tracking-wider text-[#4A070F] uppercase transition hover:bg-[#6E0D19]/8"
              >
                Back to Home
              </button>
            </div>

            {game.recentMoves.length > 0 && (
              <div className="rounded-2xl border border-[#6E0D19]/15 bg-[#FFF8DC]/60 p-4 text-left">
                <h2 className="text-xs font-extrabold tracking-widest text-[#7A0E1B] uppercase">
                  Final Movie Chain
                </h2>
                <ul className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto text-xs font-medium text-[#5C0A14]">
                  {game.recentMoves.map((move) => (
                    <li
                      key={move.moveNumber}
                      className="flex items-center gap-2 rounded-md bg-white/75 px-3 py-1.5"
                    >
                      <span className="font-mono text-[10px] font-bold text-[#9E1422]">
                        #{move.moveNumber}
                      </span>
                      <MoveDescription move={move} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </motion.section>
        )}
      </main>

      {/* Movie Picker Overlay */}
      <MoviePickerModal
        activeCard={activeCard}
        selectedCard={modalCard}
        connectionStatus={connectionStatus}
        onReconnect={reconnectNow}
        onClose={() => {
          setModalCardId(null);
          clearMoveFeedback();
        }}
        onPlayMove={(cardId, movieId) => {
          setModalCardId(null);
          clearMoveFeedback();
          playCard(cardId, movieId);
        }}
        onDrawInstead={drawCard}
      />
    </div>
  );
}
