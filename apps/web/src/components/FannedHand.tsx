import type { Card } from "@tfi-cards/shared-types";
import { useEffect, useRef } from "react";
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
      className="relative mx-auto flex h-[74px] items-end justify-center sm:h-[66px]"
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
            className="absolute bottom-4 origin-bottom sm:bottom-2"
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
  modalOpen?: boolean;
  peekedCardId: string | null;
  onPeekCard: (cardId: string | null) => void;
  onPlayCardSelect: (cardId: string) => void;
}

/**
 * Curved overlapping card fan for the player's own hand.
 * - Tap once to lift and peek a card above the fan.
 * - Tap the same lifted card again to play it (opens movie picker).
 * - Tap a different card to switch selection.
 * - Tap anywhere outside the fan to put the lifted card back down.
 */
export function PlayerCardFan({
  cards,
  isMyTurn,
  modalOpen = false,
  peekedCardId,
  onPeekCard,
  onPlayCardSelect,
}: PlayerCardFanProps) {
  const fanRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!peekedCardId || modalOpen) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest("[data-fan-card]")) {
        onPeekCard(null);
      }
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, [peekedCardId, modalOpen, onPeekCard]);

  const count = cards.length;
  if (count === 0) {
    return (
      <div className="py-6 text-center text-xs font-semibold text-[#7A0E1B]">
        No cards in hand.
      </div>
    );
  }

  const mid = (count - 1) / 2;
  const maxAngleMobile = count === 1 ? 0 : Math.min(26, count * 3.8);
  const maxAngleDesktop = count === 1 ? 0 : Math.min(14, count * 2.1);
  // Keep tight overlap on mobile phones so ~7-11 cards fit gracefully; spread generously on tablet & PC
  const mobileSpread = count <= 3 ? 58 : count <= 6 ? 40 : count <= 9 ? 29 : 23;
  const tabletSpread = count <= 5 ? 92 : count <= 7 ? 74 : count <= 10 ? 54 : 42;
  const desktopSpread = count <= 5 ? 128 : count <= 7 ? 104 : count <= 10 ? 78 : 60;

  return (
    <div className="relative flex flex-col items-center">
      {/* Curved fan arena — no floating button obstructing nameplate; full card height visible on PC & tablet */}
      <div
        className="relative flex w-full justify-center overflow-x-clip overflow-y-visible pt-4 pb-1 sm:pt-2 sm:pb-0.5"
        data-testid="player-hand"
      >
        <div
          ref={fanRef}
          className="relative flex h-[170px] items-end justify-center sm:h-[208px]"
          style={{ width: "100%" }}
        >
          {cards.map((card, i) => {
            const offset = i - mid;
            const normalized = mid === 0 ? 0 : offset / mid;
            const isPeeked = peekedCardId === card.cardId;
            const angleMobile = isPeeked ? 0 : normalized * maxAngleMobile;
            const angleDesktop = isPeeked ? 0 : normalized * maxAngleDesktop;
            const archDropMobile = Math.abs(normalized) * Math.abs(normalized) * 18;
            const archDropDesktop = Math.abs(normalized) * Math.abs(normalized) * 10;
            const xMobile = offset * mobileSpread;
            const xTablet = offset * tabletSpread;
            const xDesktop = offset * desktopSpread;

            return (
              <div
                key={card.cardId}
                data-fan-card="true"
                className="player-fan-slot absolute bottom-0 origin-bottom transition-transform duration-150 ease-out"
                style={{
                  ["--fan-x-sm" as string]: `${xMobile}px`,
                  ["--fan-x-md" as string]: `${xTablet}px`,
                  ["--fan-x-lg" as string]: `${xDesktop}px`,
                  ["--fan-y-sm" as string]: isPeeked ? "-30px" : `${archDropMobile}px`,
                  ["--fan-y-md" as string]: isPeeked ? "-22px" : `${archDropDesktop}px`,
                  ["--fan-rot-sm" as string]: `${angleMobile}deg`,
                  ["--fan-rot-md" as string]: `${angleDesktop}deg`,
                  ["--fan-scale" as string]: isPeeked ? "1.08" : "1",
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
