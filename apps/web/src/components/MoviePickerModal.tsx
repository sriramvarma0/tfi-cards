import { MOVIES, type MovieSummary } from "@tfi-cards/movie-data/catalog";
import type { Card } from "@tfi-cards/shared-types";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ConnectionStatus,
  MoveFeedback,
  PendingMove,
} from "../store/useRoomStore";
import { CharacterCard } from "./CharacterCard";

interface MoviePickerModalProps {
  activeCard: Card | null;
  selectedCard: Card | null;
  feedback: MoveFeedback | null;
  pendingMove: PendingMove | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
  onReconnect: () => void;
  onClose: () => void;
  onPlayMove: (cardId: string, movieId: string) => void;
  onDrawInstead: () => void;
}

function toPhoneticSearchKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/uu/g, "u")
    .replace(/chh/g, "c")
    .replace(/ph/g, "f")
    .replace(/bh/g, "b")
    .replace(/dh/g, "d")
    .replace(/th/g, "t")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/jh/g, "j")
    .replace(/w/g, "v")
    .replace(/y/g, "i")
    .replace(/z/g, "s")
    .replace(/(.)\1+/g, "$1");
}

interface SearchableMovie {
  movie: MovieSummary;
  lowerTitle: string;
  yearStr: string;
  lowerAlts: string[];
  phoneticKeys: string[];
}

const SORTED_MOVIES: readonly SearchableMovie[] = [...MOVIES]
  .sort((a, b) => {
    if (b.releaseYear !== a.releaseYear) return b.releaseYear - a.releaseYear;
    return a.title.localeCompare(b.title);
  })
  .map((movie) => {
    const alts = movie.alternateTitles ?? [];
    return {
      movie,
      lowerTitle: movie.title.toLowerCase(),
      yearStr: String(movie.releaseYear),
      lowerAlts: alts.map((alt) => alt.toLowerCase()),
      phoneticKeys: [movie.title, ...alts]
        .map(toPhoneticSearchKey)
        .filter((k) => k.length > 0),
    };
  });

export function MoviePickerModal({
  activeCard,
  selectedCard,
  feedback,
  pendingMove,
  connectionStatus,
  error,
  onReconnect,
  onClose,
  onPlayMove,
  onDrawInstead,
}: MoviePickerModalProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedCard) return;
    setQuery("");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [selectedCard?.cardId]);

  useEffect(() => {
    if (!selectedCard) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedCard, onClose]);

  const filteredMovies = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return SORTED_MOVIES.slice(0, 30).map((entry) => entry.movie);

    const phoneticQuery = toPhoneticSearchKey(trimmed);
    const exactPrefix: MovieSummary[] = [];
    const exactMatch: MovieSummary[] = [];
    const phoneticMatch: MovieSummary[] = [];

    for (const entry of SORTED_MOVIES) {
      if (entry.lowerTitle.startsWith(trimmed)) {
        exactPrefix.push(entry.movie);
      } else if (
        entry.lowerTitle.includes(trimmed) ||
        entry.yearStr.includes(trimmed) ||
        entry.lowerAlts.some((alt) => alt.includes(trimmed))
      ) {
        exactMatch.push(entry.movie);
      } else if (
        phoneticQuery.length >= 3 &&
        entry.phoneticKeys.some((key) => key.includes(phoneticQuery))
      ) {
        phoneticMatch.push(entry.movie);
      }
    }

    return [...exactPrefix, ...exactMatch, ...phoneticMatch].slice(0, 40);
  }, [query]);

  const submitMovie = (cardId: string, movieId: string) => {
    inputRef.current?.blur();
    onPlayMove(cardId, movieId);
  };

  const activeFeedback =
    selectedCard && feedback && feedback.cardId === selectedCard.cardId
      ? feedback
      : null;
  const activePending =
    selectedCard && pendingMove && pendingMove.cardId === selectedCard.cardId
      ? pendingMove
      : null;
  const isDisconnected = connectionStatus !== "connected";

  return (
    <AnimatePresence>
      {activeCard && selectedCard && (
        <motion.div
          key="movie-picker-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: "none" }}
          transition={{ duration: 0.14 }}
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#2E050A]/65 p-4"
          onClick={onClose}
        >
          <motion.div
            key="movie-picker-dialog"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12, pointerEvents: "none" }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border-2 border-[#6E0D19]/30 bg-gradient-to-b from-[#FFFDF4] to-[#FAF0C2] text-[#4A070F] shadow-[0_28px_70px_rgba(46,5,10,0.45)]"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#6E0D19]/15 px-5 py-3">
              <div>
                <h2
                  className="text-2xl font-extrabold tracking-tight text-[#4A070F] uppercase"
                  style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
                >
                  Name the Connecting Movie
                </h2>
                <p className="text-xs font-medium text-[#7A0E1B]">
                  Pick a Telugu film that links these two cards
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#6E0D19]/25 px-2.5 py-1 text-xs font-bold text-[#6E0D19] hover:bg-[#6E0D19]/10"
              >
                Close
              </button>
            </div>

            {/* Side-by-side comparison */}
            <div className="flex items-center justify-center gap-4 border-b border-[#6E0D19]/12 bg-[#FFF8DC]/60 px-5 py-3">
              <div className="flex flex-col items-center gap-1">
                <span className="text-[10px] font-bold tracking-widest text-[#7A0E1B] uppercase">
                  Active Card
                </span>
                <CharacterCard card={activeCard} size="sm" />
              </div>

              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-[#6E0D19] bg-[#6E0D19] text-sm font-black text-[#FFF7D6] shadow">
                ⇄
              </div>

              <div className="flex flex-col items-center gap-1">
                <span className="text-[10px] font-bold tracking-widest text-[#7A0E1B] uppercase">
                  Your Card
                </span>
                <CharacterCard card={selectedCard} size="sm" selected />
              </div>
            </div>

            {/* Search bar */}
            <div className="px-5 pt-3">
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && filteredMovies.length === 1) {
                    event.preventDefault();
                    submitMovie(selectedCard.cardId, filteredMovies[0]!.movieId);
                  }
                }}
                placeholder={`Search ${MOVIES.length} Telugu movies by title or year (e.g. RRR, 2022)...`}
                className="w-full rounded-lg border-2 border-[#6E0D19]/30 bg-white px-3.5 py-2.5 text-sm font-medium text-[#4A070F] placeholder-[#6E0D19]/45 focus:border-[#6E0D19] focus:outline-none"
                data-testid="movie-search-input"
              />
            </div>

            {/* Movie list */}
            <div className="mt-2.5 flex-1 overflow-y-auto px-5 pb-2">
              {filteredMovies.length === 0 ? (
                <p className="py-8 text-center text-sm font-medium text-[#7A0E1B]/80">
                  No verified movie matched &ldquo;{query}&rdquo;.
                </p>
              ) : (
                <ul className="space-y-1.5" data-testid="movie-options-list">
                  {filteredMovies.map((movie) => {
                    const isChecking = activePending?.movieId === movie.movieId;
                    return (
                      <li key={movie.movieId}>
                        <button
                          type="button"
                          onClick={() => submitMovie(selectedCard.cardId, movie.movieId)}
                          className={`group flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
                            isChecking
                              ? "border-[#6E0D19] bg-[#6E0D19] text-[#FFF7D6]"
                              : "border-[#6E0D19]/15 bg-[#FFFDF8] hover:border-[#6E0D19] hover:bg-[#6E0D19] hover:text-[#FFF7D6]"
                          }`}
                        >
                          <div className="min-w-0">
                            <p
                              className={`truncate text-sm font-bold ${
                                isChecking
                                  ? "text-[#FFF7D6]"
                                  : "text-[#4A070F] group-hover:text-[#FFF7D6]"
                              }`}
                            >
                              {movie.title}
                            </p>
                            <p
                              className={`text-[11px] font-semibold ${
                                isChecking
                                  ? "text-[#FFF7D6]/85"
                                  : "text-[#7A0E1B] group-hover:text-[#FFF7D6]/85"
                              }`}
                            >
                              {movie.releaseYear} · {movie.language}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-extrabold tracking-wide uppercase ${
                              isChecking
                                ? "bg-[#FFF7D6] text-[#6E0D19]"
                                : "bg-[#6E0D19]/10 text-[#6E0D19] group-hover:bg-[#FFF7D6] group-hover:text-[#6E0D19]"
                            }`}
                          >
                            {isChecking ? "Checking..." : "Play"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Pinned feedback area below the list so rows never shift under your finger */}
            <div className="border-t border-[#6E0D19]/12 bg-[#FAF0C2]/80 px-5 py-2">
              {isDisconnected ? (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded-lg border border-amber-700/40 bg-amber-100/90 px-3 py-1.5 text-xs font-semibold text-amber-950"
                >
                  <span>Connection lost. Reconnecting...</span>
                  <button
                    type="button"
                    onClick={onReconnect}
                    className="shrink-0 rounded bg-[#6E0D19] px-2 py-0.5 text-[11px] font-extrabold text-[#FFF7D6] uppercase"
                  >
                    Reconnect
                  </button>
                </div>
              ) : activePending ? (
                <p className="py-1 text-center text-xs font-bold text-[#6E0D19]">
                  Checking move with server...
                </p>
              ) : activeFeedback ? (
                <div
                  role="alert"
                  className="rounded-lg border border-[#8B111E] bg-[#8B111E]/10 px-3 py-1.5 text-xs font-semibold text-[#6E0D19]"
                >
                  {activeFeedback.message}
                </div>
              ) : error ? (
                <div
                  role="alert"
                  className="rounded-lg border border-[#8B111E] bg-[#8B111E]/10 px-3 py-1.5 text-xs font-semibold text-[#6E0D19]"
                >
                  {error}
                </div>
              ) : (
                <p className="py-1 text-center text-[11px] font-medium text-[#7A0E1B]/80">
                  Tap any movie above to play your card.
                </p>
              )}
            </div>

            {/* Footer fallback */}
            <div className="flex items-center justify-between border-t border-[#6E0D19]/12 bg-[#F8ECC0]/60 px-5 py-2.5">
              <span className="text-xs font-medium text-[#7A0E1B]">
                Don&apos;t know the link?
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDrawInstead();
                }}
                className="rounded-lg border border-[#6E0D19]/40 bg-[#FFFDF4] px-3.5 py-1.5 text-xs font-extrabold tracking-wide text-[#6E0D19] uppercase transition hover:bg-[#6E0D19]/10"
              >
                Draw 1 Card Instead
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
