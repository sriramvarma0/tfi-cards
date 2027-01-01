import type { Card, CardCategory } from "@tfi-cards/shared-types";
import { memo, useEffect, useState } from "react";
import { getCardPhoto } from "../lib/cardPhotos";

const CATEGORY_SHORT_LABELS: Readonly<Record<CardCategory, string>> = {
  hero: "Hero",
  heroine: "Heroine",
  character_comedian: "Character",
  villain: "Villain",
  director: "Director",
  producer: "Producer",
  music_director: "Music",
};

const CATEGORY_ACCENTS: Readonly<Record<CardCategory, string>> = {
  hero: "#F9E89E",
  heroine: "#FFD1DC",
  character_comedian: "#FDE2A8",
  villain: "#E88B8E",
  director: "#DCE9C6",
  producer: "#D6E6F2",
  music_director: "#E6D7F8",
};

export type CharacterCardSize = "xs" | "sm" | "md" | "table" | "lg";

interface SizeConfig {
  card: string;
  frame: string;
  hBulbs: number;
  vBulbs: number;
  bulb: string;
  nameplate: string;
  nameWrap: string;
  badge: string;
  insetH: string;
  insetV: string;
  initials: string;
}

const SIZE_MAP: Readonly<Record<CharacterCardSize, SizeConfig>> = {
  xs: {
    card: "h-[112px] w-[76px] p-[4px] rounded-[9px]",
    frame: "rounded-[7px] p-[6px]",
    hBulbs: 5,
    vBulbs: 6,
    bulb: "h-[3.5px] w-[3.5px]",
    nameplate: "text-[9px]",
    nameWrap: "h-[22px] pt-[2px]",
    badge: "text-[5.5px] px-1 py-[1px]",
    insetH: "inset-x-[4px]",
    insetV: "inset-y-[7px]",
    initials: "text-sm",
  },
  sm: {
    card: "h-[164px] w-[112px] p-[6px] rounded-[12px]",
    frame: "rounded-[9px] p-[8px]",
    hBulbs: 6,
    vBulbs: 7,
    bulb: "h-[5px] w-[5px]",
    nameplate: "text-[11px]",
    nameWrap: "h-[28px] pt-0.5",
    badge: "text-[7px] px-1.5 py-[1px]",
    insetH: "inset-x-[5px]",
    insetV: "inset-y-[10px]",
    initials: "text-xl",
  },
  md: {
    card: "h-[208px] w-[142px] p-[8px] rounded-[14px]",
    frame: "rounded-[11px] p-[11px]",
    hBulbs: 7,
    vBulbs: 8,
    bulb: "h-[7px] w-[7px]",
    nameplate: "text-[13px]",
    nameWrap: "h-[34px] pt-1",
    badge: "text-[8px] px-2 py-[2px]",
    insetH: "inset-x-[7px]",
    insetV: "inset-y-[12px]",
    initials: "text-2xl",
  },
  table: {
    card: "h-[186px] w-[126px] p-[7px] rounded-[13px] sm:h-[204px] sm:w-[138px] sm:p-[8px] sm:rounded-[14px] lg:h-[214px] lg:w-[146px] lg:p-[8px] lg:rounded-[14px] [@media(min-width:1024px)_and_(min-height:840px)]:h-[258px] [@media(min-width:1024px)_and_(min-height:840px)]:w-[176px] [@media(min-width:1024px)_and_(min-height:840px)]:p-[10px] [@media(min-width:1024px)_and_(min-height:840px)]:rounded-[16px]",
    frame: "rounded-[10px] p-[9px] sm:rounded-[11px] sm:p-[10px] lg:rounded-[11px] lg:p-[11px] [@media(min-width:1024px)_and_(min-height:840px)]:rounded-[12px] [@media(min-width:1024px)_and_(min-height:840px)]:p-[14px]",
    hBulbs: 7,
    vBulbs: 8,
    bulb: "h-[6px] w-[6px] sm:h-[6.5px] sm:w-[6.5px] lg:h-[7px] lg:w-[7px] [@media(min-width:1024px)_and_(min-height:840px)]:h-[9px] [@media(min-width:1024px)_and_(min-height:840px)]:w-[9px]",
    nameplate: "text-[12px] sm:text-[13px] lg:text-[13.5px] [@media(min-width:1024px)_and_(min-height:840px)]:text-[16px]",
    nameWrap: "h-[30px] pt-0.5 sm:h-[32px] sm:pt-0.5 lg:h-[34px] [@media(min-width:1024px)_and_(min-height:840px)]:h-[42px]",
    badge: "text-[7px] px-1.5 py-[1px] sm:text-[7.5px] sm:px-1.5 sm:py-[1.5px] lg:text-[8px] lg:px-2 [@media(min-width:1024px)_and_(min-height:840px)]:text-[9px] [@media(min-width:1024px)_and_(min-height:840px)]:px-2.5",
    insetH: "inset-x-[6px] sm:inset-x-[6px] lg:inset-x-[7px] [@media(min-width:1024px)_and_(min-height:840px)]:inset-x-[8px]",
    insetV: "inset-y-[11px] sm:inset-y-[12px] lg:inset-y-[12px] [@media(min-width:1024px)_and_(min-height:840px)]:inset-y-[15px]",
    initials: "text-xl sm:text-2xl [@media(min-width:1024px)_and_(min-height:840px)]:text-3xl",
  },
  lg: {
    card: "h-[268px] w-[184px] p-[10px] rounded-[16px]",
    frame: "rounded-[12px] p-[14px]",
    hBulbs: 7,
    vBulbs: 9,
    bulb: "h-[9px] w-[9px]",
    nameplate: "text-[16px]",
    nameWrap: "h-[44px] pt-1",
    badge: "text-[9px] px-2.5 py-[2px]",
    insetH: "inset-x-[8px]",
    insetV: "inset-y-[15px]",
    initials: "text-3xl",
  },
};

function getInitials(displayName: string): string {
  const words = displayName
    .replace(/[^A-Za-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "TF";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0]!}${words[words.length - 1]![0]!}`.toUpperCase();
}

function Bulb({ sizeClass }: { sizeClass: string }) {
  return (
    <span
      className={`${sizeClass} shrink-0 rounded-full`}
      style={{
        background:
          "radial-gradient(circle at 38% 35%, #E85B63 0%, #B31B26 48%, #6E0D19 100%)",
        boxShadow:
          "0 0 4px rgba(139, 17, 30, 0.55), inset 0 1px 1px rgba(255, 240, 210, 0.65)",
      }}
    />
  );
}

interface CharacterCardProps {
  card: Card;
  size?: CharacterCardSize;
  selected?: boolean;
  interactive?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  testId?: string;
}

/**
 * Front playing card recreating the approved matte buttercream-yellow design
 * with 4-sided glowing crimson marquee bulbs, dark stage window, and bold italic
 * Shrikhand nameplate at the bottom.
 */
export const CharacterCard = memo(function CharacterCard({
  card,
  size = "md",
  selected = false,
  interactive = false,
  disabled = false,
  onClick,
  testId,
}: CharacterCardProps) {
  const cfg = SIZE_MAP[size];
  const hBulbs = Array.from({ length: cfg.hBulbs }, (_, i) => i);
  const vBulbs = Array.from({ length: cfg.vBulbs }, (_, i) => i);
  const accent = CATEGORY_ACCENTS[card.category];
  const categoryLabel = CATEGORY_SHORT_LABELS[card.category];
  const initials = getInitials(card.displayName);
  const photo = getCardPhoto(card.cardId);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photo?.src]);

  const classes = [
    "relative flex shrink-0 flex-col overflow-hidden bg-gradient-to-b from-[#FFFBEF] via-[#F9E89E] to-[#EED26E] text-left transition-transform duration-150 ease-out select-none",
    cfg.card,
    selected
      ? "ring-[3px] ring-[#8B111E] -translate-y-3 shadow-[0_18px_36px_rgba(74,7,15,0.34)]"
      : "ring-1 ring-[#7A0E1B]/15 shadow-[0_10px_22px_rgba(74,7,15,0.2)]",
    interactive && !disabled
      ? "cursor-pointer hover:-translate-y-2.5 hover:shadow-[0_16px_30px_rgba(74,7,15,0.28)] active:translate-y-0"
      : "",
    disabled ? "cursor-default" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      {/* 4-sided recessed marquee bulb frame */}
      <div
        className={`relative flex flex-1 flex-col bg-gradient-to-b from-[#EDD16E] to-[#E2C054] shadow-[inset_0_1px_3px_rgba(110,13,25,0.22)] ${cfg.frame}`}
      >
        <div
          className={`pointer-events-none absolute top-[2px] flex items-center justify-between ${cfg.insetH}`}
        >
          {hBulbs.map((b) => (
            <Bulb key={`t-${b}`} sizeClass={cfg.bulb} />
          ))}
        </div>
        <div
          className={`pointer-events-none absolute bottom-[2px] flex items-center justify-between ${cfg.insetH}`}
        >
          {hBulbs.map((b) => (
            <Bulb key={`b-${b}`} sizeClass={cfg.bulb} />
          ))}
        </div>
        <div
          className={`pointer-events-none absolute left-[2px] flex flex-col items-center justify-between ${cfg.insetV}`}
        >
          {vBulbs.map((b) => (
            <Bulb key={`l-${b}`} sizeClass={cfg.bulb} />
          ))}
        </div>
        <div
          className={`pointer-events-none absolute right-[2px] flex flex-col items-center justify-between ${cfg.insetV}`}
        >
          {vBulbs.map((b) => (
            <Bulb key={`r-${b}`} sizeClass={cfg.bulb} />
          ))}
        </div>

        {/* Inner dark stage portrait window */}
        <div
          className={`relative flex flex-1 flex-col items-center justify-end overflow-hidden rounded-[7px] bg-gradient-to-b from-[#1A0508] via-[#0B0204] to-[#050102] shadow-inner ${photo && !imgFailed ? photo.bgClass : ""}`}
        >
          {photo && !imgFailed ? (
            <>
              <img
                src={photo.src}
                alt={card.displayName}
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={() => setImgFailed(true)}
                className={`h-full w-full ${photo.fit === "contain" ? "object-contain" : "object-cover"}`}
                style={{ objectPosition: photo.objectPosition }}
              />
              {photo.fit === "cover" && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(to top, rgba(10,2,4,0.38) 0%, rgba(10,2,4,0) 32%, rgba(10,2,4,0.12) 100%)",
                  }}
                />
              )}
            </>
          ) : (
            /* Fallback silhouette with personality monogram if image is unavailable */
            <div className="relative flex h-[86%] w-full items-end justify-center">
              <svg
                viewBox="0 0 80 96"
                className="h-full w-[88%]"
                style={{ color: accent, opacity: 0.22 }}
                fill="currentColor"
                aria-hidden="true"
              >
                {card.category === "producer" ? (
                  <path d="M12 24h56v60H12V24zm10 12v10h12V36H22zm24 0v10h12V36H46zM22 54v10h12V54H22zm24 0v10h12V54H46z" />
                ) : (
                  <>
                    <circle cx="40" cy="27" r="14" />
                    <path d="M10 96c0-23 13-39 30-39s30 16 30 39H10z" />
                  </>
                )}
              </svg>
              <span
                className={`absolute inset-x-0 top-[26%] text-center font-normal tracking-tight opacity-85 ${cfg.initials}`}
                style={{
                  fontFamily: "'Alfa Slab One', Impact, serif",
                  color: accent,
                  textShadow: "0 2px 10px rgba(0,0,0,0.8)",
                }}
              >
                {initials}
              </span>
            </div>
          )}

          <span
            className={`absolute top-1.5 right-1.5 z-10 rounded-full bg-[#6E0D19]/92 font-bold tracking-wider uppercase shadow-sm ${cfg.badge}`}
            style={{ color: accent }}
          >
            {categoryLabel}
          </span>
        </div>
      </div>

      {/* Bottom retro bold italic nameplate */}
      <div
        className={`flex shrink-0 items-center justify-center px-0.5 text-center ${cfg.nameWrap}`}
      >
        <span
          className={`line-clamp-2 leading-[1.08] tracking-tight text-[#6E0D19] ${cfg.nameplate}`}
          style={{ fontFamily: "'Shrikhand', Georgia, serif" }}
        >
          {card.displayName}
        </span>
      </div>
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={classes}
        data-testid={testId}
        title={`${card.displayName} (${categoryLabel})`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={classes}
      data-testid={testId}
      title={`${card.displayName} (${categoryLabel})`}
    >
      {content}
    </div>
  );
});
