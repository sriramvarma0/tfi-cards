import { DEFAULT_MAX_PLAYERS, normalizeRoomCode, parseRoomCode } from "@tfi-cards/game-engine";
import { CLASSIC_52_CARDS, MOVIES } from "@tfi-cards/movie-data/catalog";
import { CLASSIC_52_CATEGORY_QUOTAS, NicknameSchema } from "@tfi-cards/shared-types";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MandalaCardShowcase } from "../components/MandalaCard";
import { MobileInstallButton } from "../components/MobileInstallButton";
import { createRoom, fetchRoomInfo } from "../lib/api";
import { clearLastRoom, loadLastRoom, type SavedRoomSession } from "../lib/storage";
import { useRoomStore } from "../store/useRoomStore";

const CATEGORY_LABELS = [
  { key: "hero", label: "Heroes" },
  { key: "heroine", label: "Heroines" },
  { key: "character_comedian", label: "Comedians & Character" },
  { key: "villain", label: "Villains" },
  { key: "director", label: "Directors" },
  { key: "producer", label: "Producers" },
  { key: "music_director", label: "Music Directors" },
] as const;

export function GameHomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const storedNickname = useRoomStore((s) => s.nickname);
  const setStoredNickname = useRoomStore((s) => s.setNickname);

  const playSectionRef = useRef<HTMLElement | null>(null);
  const nicknameInputRef = useRef<HTMLInputElement | null>(null);
  const joinInputRef = useRef<HTMLInputElement | null>(null);

  const invitedCode = parseRoomCode(
    searchParams.get("room") ?? searchParams.get("code") ?? ""
  );

  const [nickname, setNickname] = useState(storedNickname);
  const [joinCode, setJoinCode] = useState(invitedCode ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"create" | "join" | null>(null);
  const [activeSavedRoom, setActiveSavedRoom] = useState<SavedRoomSession | null>(null);

  // Auto-fill and scroll to Play Online when opened with ?room=CODE or ?code=CODE.
  useEffect(() => {
    if (!invitedCode) return;
    setJoinCode(invitedCode);
    const timer = window.setTimeout(() => {
      playSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      nicknameInputRef.current?.focus();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [invitedCode]);

  // Check if this browser has a remembered active room to offer one-tap Rejoin.
  useEffect(() => {
    const saved = loadLastRoom();
    if (!saved) return;
    let cancelled = false;
    fetchRoomInfo(saved.code)
      .then(() => {
        if (!cancelled) setActiveSavedRoom(saved);
      })
      .catch(() => {
        clearLastRoom();
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const scrollToPlay = (focusJoin = false) => {
    playSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (focusJoin) {
      setTimeout(() => joinInputRef.current?.focus(), 350);
    }
  };

  const validateNickname = (): string | null => {
    const result = NicknameSchema.safeParse(nickname);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Enter a valid nickname.");
      return null;
    }
    return result.data;
  };

  const handleCreateRoom = async () => {
    setError(null);
    const validNickname = validateNickname();
    if (!validNickname) return;

    setBusyAction("create");
    try {
      const created = await createRoom();
      setStoredNickname(validNickname);
      navigate(`/room/${created.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinRoom = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const validNickname = validateNickname();
    if (!validNickname) return;

    const code = parseRoomCode(joinCode);
    if (!code) {
      setError("Enter a valid 6-character room code.");
      return;
    }

    setBusyAction("join");
    try {
      await fetchRoomInfo(code);
      setStoredNickname(validNickname);
      navigate(`/room/${code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Room not found.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="min-h-screen text-[#4A070F]"
      style={{
        background:
          "radial-gradient(circle at 75% 42%, #FFFDF4 0%, #FFF7D4 48%, #F8E9AE 100%)",
      }}
    >
      {/* Top navigation bar — clean light yellow with crisp deep-red text */}
      <header className="sticky top-0 z-30 border-b border-[#6E0D19]/12 bg-[#FFFBEF]/88 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <Link
            to="/"
            className="text-xl font-black italic tracking-tight text-[#6E0D19] uppercase sm:text-2xl"
            style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
          >
            TFI Cards
          </Link>

          <nav className="flex items-center gap-2.5 text-xs font-bold tracking-wide text-[#5C0A14] sm:gap-6 sm:text-sm">
            <a href="#how-to-play" className="hidden transition hover:text-[#9E1422] sm:inline">
              How to Play
            </a>
            <a href="#cards" className="hidden transition hover:text-[#9E1422] sm:inline">
              Cards
            </a>
            <MobileInstallButton />
            <button
              type="button"
              onClick={() => scrollToPlay(false)}
              className="rounded-md bg-[#6E0D19] px-3.5 py-1.5 text-xs font-extrabold tracking-wider text-[#FFF7D6] uppercase shadow-sm transition hover:bg-[#8B111E]"
            >
              Play Free
            </button>
          </nav>
        </div>
      </header>

      {/* Main Hero — mirrors reference layout with inverted yellow background & red fonts */}
      <main className="mx-auto max-w-6xl overflow-x-clip px-5 sm:px-8">
        <section className="grid items-center gap-8 py-7 lg:min-h-[calc(100vh-64px)] lg:grid-cols-12 lg:gap-6 lg:py-12">
          {/* Left column: bold title (+ compact animated card stack on mobile right side), copy, CTAs, stats */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-6"
          >
            <div className="flex items-center justify-start gap-3 sm:gap-6">
              <h1 className="shrink-0 leading-[0.86] uppercase">
                <span
                  className="block text-6xl font-black tracking-wide text-[#9E1422] sm:text-7xl lg:text-8xl"
                  style={{ fontFamily: "'Anton', Impact, sans-serif" }}
                >
                  TFI
                </span>{" "}
                <span
                  className="block text-7xl font-extrabold italic tracking-tight text-[#4A070F] sm:text-8xl lg:text-[106px]"
                  style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
                >
                  Cards
                </span>
              </h1>

              {/* Compact animated mandala card stack centered beside TFI CARDS on mobile */}
              <div className="flex flex-1 items-center justify-center lg:hidden">
                <MandalaCardShowcase compact />
              </div>
            </div>

            <p className="mt-5 max-w-lg text-base font-medium leading-relaxed text-[#520911] sm:text-lg">
              {CLASSIC_52_CARDS.length} cards of Telugu cinema. Heroes, heroines,
              comedians, villains, directors, producers, music directors. Match the
              face-up card through a shared movie. Name it. Win the round.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="mt-7 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => scrollToPlay(false)}
                className="rounded-lg bg-gradient-to-b from-[#8B111E] to-[#5E0A14] px-7 py-3.5 text-sm font-extrabold tracking-widest text-[#FFF7D6] uppercase shadow-[0_8px_22px_rgba(74,7,15,0.25)] transition hover:from-[#9E1422] hover:to-[#6E0D19]"
              >
                ▶ Play Free Online
              </button>
              <button
                type="button"
                onClick={() => scrollToPlay(true)}
                className="rounded-lg border-2 border-[#6E0D19] bg-[#FFFDF4]/80 px-6 py-3.5 text-sm font-extrabold tracking-widest text-[#4A070F] uppercase transition hover:bg-[#6E0D19]/8"
              >
                Join With Code
              </button>
            </div>

            {/* Subtle checkmark assurances */}
            <ul className="mt-5 space-y-1 text-xs font-semibold text-[#5C0A14] sm:text-sm">
              <li>✓ Free multiplayer rooms — no accounts or sign-up</li>
              <li>✓ {MOVIES.length} verified Telugu movies powering connections</li>
            </ul>

            {activeSavedRoom && (
              <div className="mt-5 flex max-w-md items-center justify-between gap-3 rounded-xl border border-[#6E0D19]/30 bg-[#FFFDF4]/90 px-4 py-2.5 shadow-sm">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold tracking-widest text-[#9E1422] uppercase">
                    Welcome back, {activeSavedRoom.nickname}
                  </p>
                  <p className="truncate text-xs font-semibold text-[#4A070F]">
                    Room <span className="font-mono font-extrabold">{activeSavedRoom.code}</span> is still open
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStoredNickname(activeSavedRoom.nickname);
                    navigate(`/room/${activeSavedRoom.code}`);
                  }}
                  className="shrink-0 rounded-lg bg-[#6E0D19] px-3.5 py-1.5 text-xs font-extrabold tracking-wider text-[#FFF7D6] uppercase transition hover:bg-[#8B111E]"
                  data-testid="rejoin-room-button"
                >
                  Rejoin →
                </button>
              </div>
            )}

            {/* Stats row matching screenshot divider layout */}
            <div className="mt-8 grid max-w-md grid-cols-3 border-t border-[#6E0D19]/25 pt-5 text-center sm:text-left">
              <div>
                <p
                  className="text-3xl font-extrabold text-[#4A070F] sm:text-4xl"
                  style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
                >
                  {CLASSIC_52_CARDS.length}
                </p>
                <p className="text-[11px] font-bold tracking-[0.18em] text-[#7A0E1B] uppercase">
                  Cards
                </p>
              </div>
              <div>
                <p
                  className="text-3xl font-extrabold text-[#4A070F] sm:text-4xl"
                  style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
                >
                  2–{DEFAULT_MAX_PLAYERS}
                </p>
                <p className="text-[11px] font-bold tracking-[0.18em] text-[#7A0E1B] uppercase">
                  Players
                </p>
              </div>
              <div>
                <p
                  className="text-3xl font-extrabold text-[#4A070F] sm:text-4xl"
                  style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
                >
                  {MOVIES.length}
                </p>
                <p className="text-[11px] font-bold tracking-[0.18em] text-[#7A0E1B] uppercase">
                  Movies
                </p>
              </div>
            </div>
          </motion.div>

          {/* Right column (desktop): full-size animated fanned star cards + mandala deck */}
          <div className="hidden lg:col-span-6 lg:block">
            <MandalaCardShowcase />
          </div>
        </section>

        {/* Play Online — real room creation / joining section */}
        <section
          id="play-online"
          ref={playSectionRef}
          className="my-8 rounded-2xl border border-[#6E0D19]/20 bg-[#FFFDF4]/88 p-6 shadow-[0_12px_32px_rgba(74,7,15,0.08)] sm:p-8"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              className="text-3xl font-extrabold tracking-tight text-[#4A070F] uppercase"
              style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
            >
              Play Online
            </h2>
            <p className="text-xs font-semibold text-[#7A0E1B]">
              Share your 6-character code with friends — or add a Cinema Bot to play solo!
            </p>
          </div>

          <div className="mt-5 grid gap-6 md:grid-cols-2">
            <div className="space-y-3">
              <label
                htmlFor="game-nickname-input"
                className="block text-xs font-bold tracking-widest text-[#6E0D19] uppercase"
              >
                Temporary Nickname
              </label>
              <input
                ref={nicknameInputRef}
                id="game-nickname-input"
                type="text"
                maxLength={20}
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                placeholder="e.g. MegaFan"
                className="w-full rounded-lg border-2 border-[#6E0D19]/35 bg-[#FFFDF2] px-3.5 py-2.5 text-sm font-medium text-[#4A070F] placeholder-[#6E0D19]/45 focus:border-[#6E0D19] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCreateRoom()}
                disabled={busyAction !== null}
                className="w-full rounded-lg bg-[#6E0D19] px-4 py-2.5 text-sm font-extrabold tracking-widest text-[#FFF7D6] uppercase transition hover:bg-[#8B111E] disabled:opacity-50"
              >
                {busyAction === "create" ? "Creating room..." : "Create Room"}
              </button>
            </div>

            <form onSubmit={(event) => void handleJoinRoom(event)} className="space-y-3">
              <label
                htmlFor="game-room-code-input"
                className="block text-xs font-bold tracking-widest text-[#6E0D19] uppercase"
              >
                Join With Room Code
              </label>
              <input
                ref={joinInputRef}
                id="game-room-code-input"
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(event) => setJoinCode(normalizeRoomCode(event.target.value))}
                placeholder="6-char code (e.g. AB23CD)"
                className="w-full rounded-lg border-2 border-[#6E0D19]/35 bg-[#FFFDF2] px-3.5 py-2.5 font-mono text-sm font-bold tracking-widest text-[#4A070F] uppercase placeholder-[#6E0D19]/45 focus:border-[#6E0D19] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="w-full rounded-lg border-2 border-[#6E0D19] bg-transparent px-4 py-2.5 text-sm font-extrabold tracking-widest text-[#4A070F] uppercase transition hover:bg-[#6E0D19]/10 disabled:opacity-50"
              >
                {busyAction === "join" ? "Checking room..." : "Join Room"}
              </button>
            </form>
          </div>

          {error && (
            <p
              className="mt-4 rounded-lg border border-[#6E0D19] bg-[#6E0D19]/10 px-3.5 py-2 text-sm font-semibold text-[#6E0D19]"
              role="alert"
            >
              {error}
            </p>
          )}
        </section>

        {/* How to Play */}
        <section id="how-to-play" className="py-10">
          <h2
            className="text-3xl font-extrabold tracking-tight text-[#4A070F] uppercase"
            style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
          >
            How to Play
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {[
              {
                step: "01",
                title: "Match the Card",
                text: "Pick a personality or production house from your hand that shares a Telugu movie with the face-up card.",
              },
              {
                step: "02",
                title: "Name the Movie",
                text: "Verified acting, director, producer, and music credits establish legal links across Classic 52.",
              },
              {
                step: "03",
                title: "Win the Round",
                text: "Play smart connections, challenge risky calls, and clear your hand before your friends do.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-[#6E0D19]/15 bg-[#FFFDF4]/80 p-5 shadow-[0_4px_14px_rgba(74,7,15,0.04)]"
              >
                <span className="text-xs font-extrabold tracking-widest text-[#9E1422]">
                  STEP {item.step}
                </span>
                <h3 className="mt-1 text-lg font-bold text-[#4A070F]">{item.title}</h3>
                <p className="mt-1 text-sm text-[#5C0A14]">{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Classic 52 deck breakdown */}
        <section id="cards" className="pb-12">
          <h2
            className="text-3xl font-extrabold tracking-tight text-[#4A070F] uppercase"
            style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
          >
            Classic {CLASSIC_52_CARDS.length} Deck
          </h2>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {CATEGORY_LABELS.map(({ key, label }) => (
              <span
                key={key}
                className="rounded-full border border-[#6E0D19]/25 bg-[#6E0D19] px-3.5 py-1.5 text-xs font-bold tracking-wide text-[#FFF7D6]"
              >
                {CLASSIC_52_CATEGORY_QUOTAS[key]} {label}
              </span>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#6E0D19]/12 bg-[#F6E8AE]/50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-3 px-5 py-5 text-xs font-semibold text-[#5C0A14] sm:px-8">
          <span>TFI Cards — Telugu cinema multiplayer card game</span>
        </div>
      </footer>
    </div>
  );
}
