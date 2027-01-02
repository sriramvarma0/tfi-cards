import { MOVIES, type MovieSummary } from "@tfi-cards/movie-data/catalog";
import type { Card } from "@tfi-cards/shared-types";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ConnectionStatus } from "../store/useRoomStore";
import { CharacterCard } from "./CharacterCard";

interface MoviePickerModalProps {
  activeCard: Card | null;
  selectedCard: Card | null;
  connectionStatus: ConnectionStatus;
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
  compactTitle: string;
  words: string[];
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
    const lowerTitle = movie.title.toLowerCase();
    return {
      movie,
      lowerTitle,
      compactTitle: lowerTitle.replace(/[^a-z0-9]/g, ""),
      words: lowerTitle.split(/[^a-z0-9]+/).filter(Boolean),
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
  connectionStatus,
  onReconnect,
  onClose,
  onPlayMove,
  onDrawInstead,
}: MoviePickerModalProps) {
  const [query, setQuery] = useState("");
  const [pickedMovie, setPickedMovie] = useState<MovieSummary | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedCard) return;
    setQuery("");
    setPickedMovie(null);
    setDropdownOpen(false);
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

  // Never show suggestions until the user types at least 1 character.
  const suggestions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];

    const compactQuery = trimmed.replace(/[^a-z0-9]/g, "");
    const phoneticQuery = toPhoneticSearchKey(trimmed);

    const exactTitle: MovieSummary[] = [];
    const prefixTitle: MovieSummary[] = [];
    const wordPrefix: MovieSummary[] = [];
    const substringMatch: MovieSummary[] = [];
    const altOrYearMatch: MovieSummary[] = [];
    const phoneticMatch: MovieSummary[] = [];

    for (const entry of SORTED_MOVIES) {
      if (entry.lowerTitle === trimmed) {
        exactTitle.push(entry.movie);
      } else if (entry.lowerTitle.startsWith(trimmed)) {
        prefixTitle.push(entry.movie);
      } else if (entry.words.some((w) => w.startsWith(trimmed))) {
        wordPrefix.push(entry.movie);
      } else if (
        entry.lowerTitle.includes(trimmed) ||
        (compactQuery.length >= 2 && entry.compactTitle.includes(compactQuery))
      ) {
        substringMatch.push(entry.movie);
      } else if (
        entry.yearStr.includes(trimmed) ||
        entry.lowerAlts.some((alt) => alt.includes(trimmed))
      ) {
        altOrYearMatch.push(entry.movie);
      } else if (
        phoneticQuery.length >= 2 &&
        entry.phoneticKeys.some((key) => key.includes(phoneticQuery))
      ) {
        phoneticMatch.push(entry.movie);
      }
    }

    return [
      ...exactTitle,
      ...prefixTitle,
      ...wordPrefix,
      ...substringMatch,
      ...altOrYearMatch,
      ...phoneticMatch,
    ].slice(0, 60);
  }, [query]);

  const isDisconnected = connectionStatus !== "connected";

  const handleSelectSuggestion = (movie: MovieSummary) => {
    if (!selectedCard || isDisconnected) return;
    setPickedMovie(movie);
    setQuery(movie.title);
    setDropdownOpen(false);
    inputRef.current?.blur();
    onPlayMove(selectedCard.cardId, movie.movieId);
  };

  const handleSubmit = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!selectedCard || isDisconnected) return;
    const trimmed = query.trim();
    if (!trimmed) return;

    const targetMovieId = pickedMovie
      ? pickedMovie.movieId
      : (() => {
          const exact = suggestions.find(
            (m) => m.title.toLowerCase() === trimmed.toLowerCase()
          );
          return exact ? exact.movieId : `unlisted:${trimmed.slice(0, 80)}`;
        })();

    inputRef.current?.blur();
    setDropdownOpen(false);
    onPlayMove(selectedCard.cardId, targetMovieId);
  };

  const showDropdown = dropdownOpen && query.trim().length > 0;
  const canSubmit = query.trim().length > 0 && !isDisconnected;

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
                  Wrong guess draws 1 extra card and ends your turn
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

            {/* Google-search-style movie input + dropdown (hidden until user types) */}
            <form onSubmit={handleSubmit} className="flex flex-col px-5 pt-4 pb-3">
              <div className="relative">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <svg
                      viewBox="0 0 20 20"
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6E0D19]/55"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <circle cx="9" cy="9" r="6" />
                      <path d="M13.5 13.5L17 17" />
                    </svg>
                    <input
                      ref={inputRef}
                      type="text"
                      value={query}
                      autoComplete="off"
                      onChange={(event) => {
                        const val = event.target.value;
                        setQuery(val);
                        setPickedMovie(null);
                        setDropdownOpen(val.trim().length > 0);
                      }}
                      onFocus={() => {
                        if (query.trim().length > 0 && !pickedMovie) {
                          setDropdownOpen(true);
                        }
                      }}
                      placeholder="Type a Telugu movie name..."
                      className="w-full rounded-xl border-2 border-[#6E0D19]/30 bg-white py-2.5 pr-9 pl-9 text-sm font-medium text-[#4A070F] placeholder-[#6E0D19]/45 focus:border-[#6E0D19] focus:outline-none"
                      data-testid="movie-search-input"
                    />
                    {query && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => {
                          setQuery("");
                          setPickedMovie(null);
                          setDropdownOpen(false);
                          inputRef.current?.focus();
                        }}
                        className="absolute top-1/2 right-2.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-[#6E0D19]/10 text-xs font-bold text-[#6E0D19] hover:bg-[#6E0D19]/20"
                      >
                        ×
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="shrink-0 rounded-xl bg-gradient-to-b from-[#8B111E] to-[#5E0A14] px-5 py-2.5 text-sm font-extrabold tracking-widest text-[#FFF7D6] uppercase shadow-sm transition hover:from-[#9E1422] hover:to-[#6E0D19] disabled:opacity-45"
                    data-testid="play-movie-button"
                  >
                    Play
                  </button>
                </div>

                {/* Live suggestion dropdown — strictly hidden until user types */}
                {showDropdown && (
                  <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-[#6E0D19]/20 bg-white shadow-[0_12px_28px_rgba(74,7,15,0.16)]">
                    {suggestions.length === 0 ? (
                      <p className="px-4 py-3 text-xs font-medium text-[#7A0E1B]/80">
                        No movie suggestions for &ldquo;{query.trim()}&rdquo;. You can still tap{" "}
                        <strong>Play</strong> to submit it.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[#6E0D19]/8" data-testid="movie-options-list">
                        {suggestions.map((movie) => (
                          <li key={movie.movieId}>
                            <button
                              type="button"
                              onClick={() => handleSelectSuggestion(movie)}
                              className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-[#FFF5CC]"
                            >
                              <span className="truncate text-sm font-semibold text-[#4A070F]">
                                {movie.title}
                              </span>
                              <span className="shrink-0 text-[11px] font-semibold text-[#7A0E1B]/80">
                                {movie.releaseYear}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {isDisconnected && (
                <div
                  role="alert"
                  className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-amber-700/40 bg-amber-100/90 px-3 py-1.5 text-xs font-semibold text-amber-950"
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
              )}
            </form>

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
