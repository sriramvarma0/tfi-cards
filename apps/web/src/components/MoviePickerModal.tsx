import { MOVIES, type MovieSummary } from "@tfi-cards/movie-data/catalog";
import type { Card } from "@tfi-cards/shared-types";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MoveFeedback } from "../store/useRoomStore";
import { CharacterCard } from "./CharacterCard";

interface MoviePickerModalProps {
  activeCard: Card | null;
  selectedCard: Card | null;
  feedback: MoveFeedback | null;
  onClose: () => void;
  onPlayMove: (cardId: string, movieId: string) => void;
  onDrawInstead: () => void;
}

const SORTED_MOVIES: readonly MovieSummary[] = [...MOVIES].sort((a, b) => {
  if (b.releaseYear !== a.releaseYear) return b.releaseYear - a.releaseYear;
  return a.title.localeCompare(b.title);
});

export function MoviePickerModal({
  activeCard,
  selectedCard,
  feedback,
  onClose,
  onPlayMove,
  onDrawInstead,
}: MoviePickerModalProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedCard) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 60);
    }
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
    if (!trimmed) return SORTED_MOVIES.slice(0, 30);

    return SORTED_MOVIES.filter((movie) => {
      if (movie.title.toLowerCase().includes(trimmed)) return true;
      if (String(movie.releaseYear).includes(trimmed)) return true;
      return (movie.alternateTitles ?? []).some((alt) =>
        alt.toLowerCase().includes(trimmed)
      );
    }).slice(0, 40);
  }, [query]);

  return (
    <AnimatePresence>
      {activeCard && selectedCard && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2E050A]/65 p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border-2 border-[#6E0D19]/30 bg-gradient-to-b from-[#FFFDF4] to-[#FAF0C2] text-[#4A070F] shadow-[0_28px_70px_rgba(46,5,10,0.45)]"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#6E0D19]/15 px-5 py-3.5">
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
            <div className="flex items-center justify-center gap-4 border-b border-[#6E0D19]/12 bg-[#FFF8DC]/60 px-5 py-4">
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
            <div className="px-5 pt-4">
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={`Search ${MOVIES.length} Telugu movies by title or year (e.g. RRR, 2022)...`}
                className="w-full rounded-lg border-2 border-[#6E0D19]/30 bg-white px-3.5 py-2.5 text-sm font-medium text-[#4A070F] placeholder-[#6E0D19]/45 focus:border-[#6E0D19] focus:outline-none"
                data-testid="movie-search-input"
              />

              {feedback && feedback.cardId === selectedCard.cardId && (
                <div
                  role="alert"
                  className="mt-3 rounded-lg border border-[#8B111E] bg-[#8B111E]/10 px-3.5 py-2 text-xs font-semibold text-[#6E0D19]"
                >
                  {feedback.message}
                </div>
              )}
            </div>

            {/* Movie list */}
            <div className="mt-3 flex-1 overflow-y-auto px-5 pb-3">
              {filteredMovies.length === 0 ? (
                <p className="py-8 text-center text-sm font-medium text-[#7A0E1B]/80">
                  No verified movie matched &ldquo;{query}&rdquo;.
                </p>
              ) : (
                <ul className="space-y-1.5" data-testid="movie-options-list">
                  {filteredMovies.map((movie) => (
                    <li key={movie.movieId}>
                      <button
                        type="button"
                        onClick={() => onPlayMove(selectedCard.cardId, movie.movieId)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#6E0D19]/15 bg-[#FFFDF8] px-3.5 py-2.5 text-left transition hover:border-[#6E0D19] hover:bg-[#6E0D19] hover:text-[#FFF7D6] group"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#4A070F] group-hover:text-[#FFF7D6]">
                            {movie.title}
                          </p>
                          <p className="text-[11px] font-semibold text-[#7A0E1B] group-hover:text-[#FFF7D6]/85">
                            {movie.releaseYear} · {movie.language}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md bg-[#6E0D19]/10 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-[#6E0D19] uppercase group-hover:bg-[#FFF7D6] group-hover:text-[#6E0D19]">
                          Play
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Footer fallback */}
            <div className="flex items-center justify-between border-t border-[#6E0D19]/12 bg-[#F8ECC0]/60 px-5 py-3">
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
