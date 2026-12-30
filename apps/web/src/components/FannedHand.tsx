import type { Card } from "@tfi-cards/shared-types";
import { CharacterCard } from "./CharacterCard";
import { MandalaCardBack } from "./MandalaCard";

interface OpponentCardFanProps {
  count: number;
}

/**
 * Displays an opponent's hand count as a curved mini arc of MandalaCardBack cards
 * matching the mobile reference layout (up to 7 visible fanned cards).
 */
export function OpponentCardFan({ count }: OpponentCardFanProps) {
  const visible = Math.min(Math.max(count, 0), 7);
  if (visible === 0) {
    return (
      <div className="flex h-[56px] items-center justify-center text-[10px] font-bold text-[#7A0E1B]/60 uppercase">
        Empty
      </div>
    );
  }

  const mid = (visible - 1) / 2;
  const maxAngle = visible === 1 ? 0 : Math.min(20, visible * 4.5);
  const spreadX = visible <= 2 ? 18 : visible <= 4 ? 15 : 12;
  const containerWidth = Math.max(46, 38 + (visible - 1) * spreadX + 18);

  return (
    <div
      className="relative mx-auto flex h-[74px] items-end justify-center sm:h-[82px]"
      style={{ width: `${containerWidth}px` }}
      aria-label={`${count} cards`}
    >
      {Array.from({ length: visible }, (_, i) => {
        const offset = i - mid;
        const normalized = mid === 0 ? 0 : offset / mid;
        const angle = normalized * maxAngle;
        const translateX = offset * spreadX;
        const translateY = Math.abs(normalized) * Math.abs(normalized) * 4;

        return (
          <div
            key={i}
            className="absolute bottom-4 origin-bottom sm:bottom-5"
            style={{
              transform: `translateX(${translateX}px) translateY(${translateY}px) rotate(${angle}deg)`,
              zIndex: i + 1,
            }}
          >
            <MandalaCardBack size="xs" />
          </div>
        );
      })}
    </div>
  );
}

interface PlayerCardFanProps {
  cards: readonly Card[];
  isMyTurn: boolean;
  peekedCardId: string | null;
  onPeekCard: (cardId: string) => void;
  onPlayCardSelect: (cardId: string) => void;
}

/**
 * Curved overlapping card fan for the player's own hand.
 * Tap once on mobile to lift and inspect a card cleanly above the fan;
 * tap again (or tap the floating "Play" pill) to name the connecting movie.
 */
export function PlayerCardFan({
  cards,
  isMyTurn,
  peekedCardId,
  onPeekCard,
  onPlayCardSelect,
}: PlayerCardFanProps) {
  const count = cards.length;
  if (count === 0) {
    return (
      <div className="py-6 text-center text-xs font-semibold text-[#7A0E1B]">
        No cards in hand.
      </div>
    );
  }

  const mid = (count - 1) / 2;
  const maxAngle = count === 1 ? 0 : Math.min(26, count * 3.8);
  // Keep tight overlap on mobile phones so ~7-11 cards fit gracefully in one curved fan
  const mobileSpread = count <= 3 ? 58 : count <= 6 ? 40 : count <= 9 ? 29 : 23;
  const desktopSpread = count <= 4 ? 86 : count <= 7 ? 62 : 48;

  const peekedCard = peekedCardId
    ? cards.find((c) => c.cardId === peekedCardId) ?? null
    : null;

  return (
    <div className="relative flex flex-col items-center">
      {/* Curved fan arena — tight top spacing, sits flush against viewport bottom */}
      <div
        className="relative flex w-full justify-center overflow-x-clip overflow-y-visible pt-2 pb-1 sm:pt-5 sm:pb-3"
        data-testid="player-hand"
      >
        {/* Floating action pill appears cleanly above the fan only when a card is lifted */}
        {isMyTurn && peekedCard && (
          <button
            type="button"
            onClick={() => onPlayCardSelect(peekedCard.cardId)}
            className="absolute top-0 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#6E0D19] px-5 py-1.5 text-xs font-extrabold tracking-widest whitespace-nowrap text-[#FFF7D6] uppercase shadow-[0_6px_18px_rgba(74,7,15,0.28)] transition hover:bg-[#8B111E] active:scale-95"
            data-testid="confirm-selected-card"
          >
            Play {peekedCard.displayName} →
          </button>
        )}

        <div
          className={`relative flex h-[170px] items-end justify-center sm:h-[218px] ${
            isMyTurn && peekedCard ? "mt-7 sm:mt-8" : "mt-0.5 sm:mt-1"
          }`}
          style={{ width: "100%" }}
        >
          {cards.map((card, i) => {
            const offset = i - mid;
            const normalized = mid === 0 ? 0 : offset / mid;
            const isPeeked = peekedCardId === card.cardId;
            const angle = isPeeked ? 0 : normalized * maxAngle;
            const archDrop = Math.abs(normalized) * Math.abs(normalized) * 18;
            const xMobile = offset * mobileSpread;
            const xDesktop = offset * desktopSpread;

            return (
              <div
                key={card.cardId}
                className="player-fan-slot absolute bottom-0 origin-bottom transition-transform duration-200 ease-out"
                style={{
                  // Responsive horizontal spread via CSS custom properties
                  ["--fan-x-sm" as string]: `${xMobile}px`,
                  ["--fan-x-md" as string]: `${xDesktop}px`,
                  ["--fan-y" as string]: isPeeked ? "-30px" : `${archDrop}px`,
                  ["--fan-rot" as string]: `${angle}deg`,
                  ["--fan-scale" as string]: isPeeked ? "1.1" : "1",
                  zIndex: isPeeked ? 40 : i + 1,
                }}
              >
                <div className="sm:hidden">
                  <CharacterCard
                    card={card}
                    size="sm"
                    selected={isPeeked}
                    interactive={isMyTurn}
                    disabled={!isMyTurn}
                    onClick={() => {
                      if (!isMyTurn) return;
                      if (isPeeked) {
                        onPlayCardSelect(card.cardId);
                      } else {
                        onPeekCard(card.cardId);
                      }
                    }}
                    testId={`hand-card-${card.cardId}`}
                  />
                </div>
                <div className="hidden sm:block">
                  <CharacterCard
                    card={card}
                    size="md"
                    selected={isPeeked}
                    interactive={isMyTurn}
                    disabled={!isMyTurn}
                    onClick={() => {
                      if (!isMyTurn) return;
                      if (isPeeked) {
                        onPlayCardSelect(card.cardId);
                      } else {
                        onPeekCard(card.cardId);
                      }
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
