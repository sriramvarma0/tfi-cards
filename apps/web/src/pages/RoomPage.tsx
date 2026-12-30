import {
  MIN_PLAYERS_TO_START,
  parseRoomCode,
} from "@tfi-cards/game-engine";
import { CLASSIC_52_CARDS, indexByCardId } from "@tfi-cards/movie-data";
import { NicknameSchema, type GameMove } from "@tfi-cards/shared-types";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CharacterCard } from "../components/CharacterCard";
import { OpponentCardFan, PlayerCardFan } from "../components/FannedHand";
import { MandalaCardBack } from "../components/MandalaCard";
import { MobileInstallButton } from "../components/MobileInstallButton";
import { MoviePickerModal } from "../components/MoviePickerModal";
import { useRoomStore } from "../store/useRoomStore";

const CARDS_BY_ID = indexByCardId(CLASSIC_52_CARDS);

function MoveDescription({ move }: { move: GameMove }) {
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
  const error = useRoomStore((s) => s.error);
  const lastRttMs = useRoomStore((s) => s.lastRttMs);
  const events = useRoomStore((s) => s.events);
  const connectToRoom = useRoomStore((s) => s.connectToRoom);
  const sendPing = useRoomStore((s) => s.sendPing);
  const addBot = useRoomStore((s) => s.addBot);
  const removeBot = useRoomStore((s) => s.removeBot);
  const startGame = useRoomStore((s) => s.startGame);
  const playCard = useRoomStore((s) => s.playCard);
  const drawCard = useRoomStore((s) => s.drawCard);
  const clearMoveFeedback = useRoomStore((s) => s.clearMoveFeedback);
  const clearError = useRoomStore((s) => s.clearError);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  const [nicknameInput, setNicknameInput] = useState(storedNickname);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chainOpen, setChainOpen] = useState(false);
  const [peekedCardId, setPeekedCardId] = useState<string | null>(null);
  const [modalCardId, setModalCardId] = useState<string | null>(null);

  useEffect(() => {
    if (!validCode || !storedNickname) return;
    connectToRoom(validCode, storedNickname);
    return () => {
      leaveRoom();
    };
  }, [validCode, storedNickname, connectToRoom, leaveRoom]);

  // Reset lifted/modal card automatically once a played card leaves hand or round ends.
  useEffect(() => {
    if (modalCardId && (!game || game.phase !== "playing" || !hand.includes(modalCardId))) {
      setModalCardId(null);
      clearMoveFeedback();
    }
    if (peekedCardId && (!game || game.phase !== "playing" || !hand.includes(peekedCardId))) {
      setPeekedCardId(null);
    }
  }, [game, hand, modalCardId, peekedCardId, clearMoveFeedback]);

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

  // Show the 3-card play spotlight briefly when last move was a play during another player's turn
  const lastPlayMove = game?.lastMove?.action === "play" ? game.lastMove : null;
  const lastFromCard = lastPlayMove?.fromCardId
    ? (CARDS_BY_ID.get(lastPlayMove.fromCardId) ?? null)
    : null;
  const lastToCard = lastPlayMove?.toCardId
    ? (CARDS_BY_ID.get(lastPlayMove.toCardId) ?? null)
    : null;
  const showThreeCardSpotlight = Boolean(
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

  return (
    <div
      className="flex min-h-screen flex-col overflow-x-clip text-[#4A070F]"
      style={{
        background:
          "radial-gradient(circle at 50% 28%, #FFFDF4 0%, #FFF7D4 54%, #F5E2A0 100%)",
      }}
    >
      {/* Compact Sticky Top Header (matches mobile screenshots: wordmark left, menu button right) */}
      <header className="sticky top-0 z-40 border-b border-[#6E0D19]/12 bg-[#FFFBEF]/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2.5 sm:px-6">
          <Link
            to="/"
            className="text-2xl font-black italic tracking-tight text-[#6E0D19] uppercase"
            style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
          >
            TFI Cards
          </Link>

          <div className="flex items-center gap-2.5">
            <span
              className="hidden items-center gap-1.5 rounded-full bg-[#6E0D19]/8 px-2.5 py-1 text-[11px] font-bold text-[#5C0A14] sm:inline-flex"
              data-testid="room-connection-status"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  connectionStatus === "connected"
                    ? "bg-emerald-600"
                    : connectionStatus === "connecting"
                      ? "bg-amber-500"
                      : "bg-rose-600"
                }`}
              />
              <span className="capitalize">{connectionStatus}</span>
              {lastRttMs !== null ? ` · ${lastRttMs}ms` : ""}
            </span>

            <MobileInstallButton />

            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Toggle room menu"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#6E0D19]/30 bg-[#FFFDF4] text-[#6E0D19] shadow-xs transition hover:bg-[#6E0D19]/8"
              data-testid="room-menu-button"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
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
                  onClick={() => void handleCopyCode()}
                  className="rounded-lg border border-[#6E0D19]/25 bg-white px-3 py-2 text-[#6E0D19] hover:bg-[#6E0D19]/8"
                >
                  {copied ? "Copied Code!" : `Copy ${validCode}`}
                </button>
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

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3.5 pt-2.5 pb-4 sm:px-6 sm:pt-4">
        {/* Room Code & Round Strip (matches Screenshots 2 & 3 exactly) */}
        <div className="mb-2.5 flex items-baseline justify-between gap-2 px-0.5">
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="flex items-baseline gap-2 text-left"
            title="Tap to copy room code"
          >
            <span className="text-[11px] font-bold tracking-[0.2em] text-[#7A0E1B] uppercase">
              Room
            </span>
            <span
              className="text-2xl font-black tracking-wider text-[#6E0D19] sm:text-3xl"
              style={{ fontFamily: "'Anton', Impact, sans-serif" }}
              data-testid="room-code"
            >
              {validCode}
            </span>
            {copied && (
              <span className="text-[10px] font-bold text-emerald-700 uppercase">
                Copied
              </span>
            )}
          </button>

          <span className="text-[11px] font-bold tracking-[0.2em] text-[#7A0E1B] uppercase">
            {game ? `Round ${game.roundNumber}` : "Lobby"}
          </span>
        </div>

        {/* Direct deep-link nickname prompt */}
        {!storedNickname && (
          <form
            onSubmit={handleJoinWithNickname}
            className="mx-auto my-6 w-full max-w-lg space-y-3 rounded-2xl border border-[#6E0D19]/20 bg-[#FFFDF4]/90 p-6 shadow-md"
          >
            <h2
              className="text-2xl font-extrabold text-[#4A070F] uppercase"
              style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
            >
              Join Room {validCode}
            </h2>
            <p className="text-sm font-medium text-[#5C0A14]">
              Pick a temporary nickname to take a seat at the table.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                maxLength={20}
                value={nicknameInput}
                onChange={(event) => setNicknameInput(event.target.value)}
                placeholder="e.g. MegaFan"
                className="flex-1 rounded-lg border-2 border-[#6E0D19]/30 bg-white px-3.5 py-2.5 text-sm font-medium text-[#4A070F] focus:border-[#6E0D19] focus:outline-none"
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

        {error && (
          <div
            className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[#8B111E] bg-[#8B111E]/10 px-3.5 py-2.5 text-xs font-semibold text-[#6E0D19] sm:text-sm"
            role="alert"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={clearError}
              className="shrink-0 font-extrabold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* STATE 1: WAITING LOBBY */}
        {!game && storedNickname && (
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

        {/* STATE 2: ACTIVE GAME TABLE — Matches the 3 mobile screenshots closely */}
        {game && game.phase === "playing" && (
          <div className="flex flex-1 flex-col justify-between gap-3">
            {/* Opponents Row with Fanned Mini Card-Back Stacks */}
            <section
              className="grid gap-3 pt-1"
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, Math.min(opponents.length, 3))}, minmax(0, 1fr))`,
              }}
            >
              {opponents.map((opp) => {
                const count = game.handCounts[opp.id] ?? 0;
                const isTheirTurn = game.turnPlayerId === opp.id;
                return (
                  <div key={opp.id} className="flex flex-col items-center text-center">
                    <div className="mb-1.5 flex flex-wrap items-baseline justify-center gap-x-1.5 leading-tight">
                      <span
                        className={`text-sm font-extrabold sm:text-base ${
                          isTheirTurn ? "text-[#9E1422]" : "text-[#4A070F]"
                        }`}
                      >
                        {opp.nickname}
                        {isTheirTurn && (
                          <span className="ml-1 text-[11px] font-bold text-[#9E1422]">
                            · their turn
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-semibold text-[#7A0E1B]/80">
                        {count} {count === 1 ? "card" : "cards"}
                      </span>
                    </div>
                    <OpponentCardFan count={count} />
                  </div>
                );
              })}
            </section>

            {/* Center Rounded Table Arena (Pile + Face Up, OR 3-card spotlight after opponent play) */}
            <section className="rounded-2xl border border-[#6E0D19]/18 bg-[#FFFDF4]/52 px-3 py-5 shadow-[inset_0_1px_12px_rgba(74,7,15,0.04)] sm:px-6 sm:py-6">
              {showThreeCardSpotlight && lastFromCard && lastToCard && lastPlayMove ? (
                <div className="flex items-start justify-center gap-3 sm:gap-7">
                  {/* Compact Pile */}
                  <div className="flex flex-col items-center gap-2 pt-3">
                    <MandalaCardBack size="sm" />
                    <span className="text-center text-[10px] font-bold tracking-[0.2em] text-[#7A0E1B] uppercase">
                      Pile · {game.drawPileCount}
                    </span>
                  </div>

                  {/* Previous Face-Up Card */}
                  <div className="flex flex-col items-center gap-2">
                    <div className="sm:hidden">
                      <CharacterCard card={lastFromCard} size="sm" />
                    </div>
                    <div className="hidden sm:block">
                      <CharacterCard card={lastFromCard} size="md" />
                    </div>
                    <span className="text-[10px] font-bold tracking-[0.2em] text-[#7A0E1B] uppercase">
                      Face Up
                    </span>
                  </div>

                  {/* Newly Played Card (tilted gently like Screenshot 3) */}
                  <motion.div
                    initial={{ scale: 0.88, rotate: 14, opacity: 0.6 }}
                    animate={{ scale: 1, rotate: 7, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 20 }}
                    className="flex flex-col items-center gap-2"
                  >
                    <div className="sm:hidden">
                      <CharacterCard card={lastToCard} size="sm" testId="active-card" />
                    </div>
                    <div className="hidden sm:block">
                      <CharacterCard card={lastToCard} size="md" />
                    </div>
                    <span className="max-w-[116px] truncate text-center text-[10px] font-extrabold tracking-[0.16em] text-[#6E0D19] uppercase">
                      {lastPlayMove.playerNickname} played
                    </span>
                  </motion.div>
                </div>
              ) : (
                <div className="flex items-start justify-center gap-5 sm:gap-12">
                  {/* Draw Pile + "NO MATCH? DRAW A CARD" button right beneath */}
                  <div className="flex flex-col items-center gap-2.5">
                    <button
                      type="button"
                      onClick={drawCard}
                      disabled={!isMyTurn}
                      className="group relative transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-80"
                      data-testid="draw-pile-button"
                      title={isMyTurn ? "Tap to draw 1 card" : "Wait for your turn"}
                    >
                      <div className="pointer-events-none absolute inset-0 translate-x-1 translate-y-1 rounded-[12px] bg-[#E8CC68] ring-1 ring-[#6E0D19]/15" />
                      <div className="relative sm:hidden">
                        <MandalaCardBack size="pile" />
                      </div>
                      <div className="relative hidden sm:block">
                        <MandalaCardBack size="md" />
                      </div>
                    </button>

                    <span className="text-[11px] font-bold tracking-[0.2em] text-[#7A0E1B] uppercase">
                      Pile · {game.drawPileCount}
                    </span>

                    {isMyTurn && (
                      <button
                        type="button"
                        onClick={drawCard}
                        className="rounded-md border-[1.5px] border-[#6E0D19]/65 bg-[#FFFDF4]/80 px-3 py-2 text-center text-[10px] leading-tight font-extrabold tracking-[0.14em] text-[#6E0D19] uppercase transition hover:bg-[#6E0D19] hover:text-[#FFF7D6] active:scale-95"
                      >
                        No match?
                        <br />
                        Draw a card
                      </button>
                    )}
                  </div>

                  {/* Active Face-Up Card */}
                  {activeCard && (
                    <motion.div
                      key={activeCard.cardId}
                      initial={{ scale: 0.9, rotate: -4, opacity: 0.7 }}
                      animate={{ scale: 1, rotate: 0, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 280, damping: 22 }}
                      className="flex flex-col items-center gap-2.5"
                    >
                      <div className="sm:hidden">
                        <CharacterCard card={activeCard} size="sm" testId="active-card" />
                      </div>
                      <div className="hidden sm:block">
                        <CharacterCard card={activeCard} size="lg" />
                      </div>
                      <span className="text-[11px] font-bold tracking-[0.2em] text-[#7A0E1B] uppercase">
                        Face Up
                      </span>
                    </motion.div>
                  )}
                </div>
              )}
            </section>

            {/* Centered Turn Prompt / Movie Callout (matches Screenshots 1, 2 & 3!) */}
            <div className="px-2 text-center" data-testid="turn-banner">
              {isMyTurn ? (
                <p className="mx-auto max-w-md text-sm leading-snug font-medium text-[#5C0A14] sm:text-base">
                  <strong className="font-extrabold text-[#6E0D19]">Your turn.</strong> Pick a card
                  that shares a film with{" "}
                  <strong className="font-extrabold text-[#4A070F]">
                    {activeCard?.displayName}
                  </strong>
                  , or draw from the pile.
                </p>
              ) : showThreeCardSpotlight && lastPlayMove && lastFromCard && lastToCard ? (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#5C0A14] sm:text-sm">
                    <strong className="text-[#4A070F]">{lastPlayMove.playerNickname}</strong>{" "}
                    linked{" "}
                    <strong className="text-[#6E0D19]">{lastToCard.displayName}</strong> and{" "}
                    <strong className="text-[#6E0D19]">{lastFromCard.displayName}</strong> in
                  </p>
                  <p
                    className="text-2xl font-black tracking-wide text-[#6E0D19] uppercase sm:text-3xl"
                    style={{ fontFamily: "'Anton', Impact, sans-serif" }}
                  >
                    &ldquo;{lastPlayMove.movieTitle}&rdquo;
                  </p>
                  <p className="text-[11px] font-bold text-[#7A0E1B]">
                    {lastPlayMove.movieYear} · Verified match
                  </p>
                </div>
              ) : (
                <p className="text-sm font-semibold text-[#7A0E1B]">
                  {currentTurnPlayer?.nickname ?? "Opponent"}&apos;s turn...
                </p>
              )}
            </div>

            {/* Your Nameplate + Curved Hand Fan */}
            <section className="-mx-3.5 mt-auto sm:mx-0">
              <div className="flex items-baseline justify-center gap-2 text-center">
                <span
                  className={`text-sm font-extrabold tracking-wide uppercase sm:text-base ${
                    isMyTurn ? "text-[#9E1422]" : "text-[#4A070F]"
                  }`}
                >
                  {me?.nickname ?? storedNickname} (you)
                  {isMyTurn && (
                    <span className="ml-1.5 text-xs font-bold lowercase text-[#9E1422]">
                      · your turn
                    </span>
                  )}
                </span>
                <span className="text-xs font-semibold text-[#7A0E1B]/80">
                  {handCards.length} {handCards.length === 1 ? "card" : "cards"}
                </span>
              </div>

              <PlayerCardFan
                cards={handCards}
                isMyTurn={isMyTurn}
                peekedCardId={peekedCardId}
                onPeekCard={(cardId) => setPeekedCardId(cardId)}
                onPlayCardSelect={(cardId) => {
                  clearMoveFeedback();
                  setModalCardId(cardId);
                }}
              />
            </section>

            {/* Optional Cinema Chain drawer toggled from menu */}
            <AnimatePresence>
              {chainOpen && (
                <motion.section
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  className="rounded-2xl border border-[#6E0D19]/18 bg-[#FFFDF4]/90 p-4 shadow-md"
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
                      Hide
                    </button>
                  </div>
                  <ul className="mt-2.5 max-h-48 space-y-1.5 overflow-y-auto text-xs font-medium text-[#5C0A14]">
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
        feedback={moveFeedback}
        onClose={() => {
          setModalCardId(null);
          clearMoveFeedback();
        }}
        onPlayMove={(cardId, movieId) => playCard(cardId, movieId)}
        onDrawInstead={drawCard}
      />
    </div>
  );
}
