import { motion } from "framer-motion";
import { memo } from "react";
import { getCardPhoto } from "../lib/cardPhotos";

interface FanCardDef {
  angle: number;
  cardId: string;
  label: string;
}

const FAN_CARDS: readonly FanCardDef[] = [
  { angle: 0, cardId: "pawan-kalyan", label: "Pawan Kalyan" },
  { angle: 36, cardId: "kajal-aggarwal", label: "Kajal" },
  { angle: 72, cardId: "prabhas", label: "Prabhas" },
  { angle: 108, cardId: "samantha-ruth-prabhu", label: "Samantha" },
  { angle: 144, cardId: "mahesh-babu", label: "Mahesh Babu" },
  { angle: 180, cardId: "allu-arjun", label: "Allu Arjun" },
  { angle: 216, cardId: "ram-charan", label: "Ram Charan" },
  { angle: 252, cardId: "jr-ntr", label: "Jr. NTR" },
  { angle: 288, cardId: "chiranjeevi", label: "Chiranjeevi" },
  { angle: 324, cardId: "brahmanandam", label: "Brahmanandam" },
];

const HORIZONTAL_BULBS = 7;
const VERTICAL_BULBS = 8;

function MarqueeBulb() {
  return (
    <span
      className="h-[7px] w-[7px] shrink-0 rounded-full sm:h-[8px] sm:w-[8px]"
      style={{
        background:
          "radial-gradient(circle at 38% 35%, #E85B63 0%, #B31B26 48%, #6E0D19 100%)",
        boxShadow:
          "0 0 4px rgba(139, 17, 30, 0.55), inset 0 1px 1px rgba(255, 240, 210, 0.65)",
      }}
    />
  );
}

function MarqueeFanCard({ angle, cardId, label }: FanCardDef) {
  const hBulbs = Array.from({ length: HORIZONTAL_BULBS }, (_, i) => i);
  const vBulbs = Array.from({ length: VERTICAL_BULBS }, (_, i) => i);
  const photo = getCardPhoto(cardId);

  return (
    <div
      className="absolute top-1/2 left-1/2 h-[178px] w-[122px] origin-center sm:h-[208px] sm:w-[140px]"
      style={{
        transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-124px)`,
      }}
    >
      {/* Clean borderless rounded card body (flipped light buttercream-yellow) */}
      <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[14px] bg-gradient-to-b from-[#FFFBEF] via-[#F9E89E] to-[#EED26E] p-2 shadow-[0_10px_24px_rgba(74,7,15,0.22)] ring-1 ring-[#7A0E1B]/12 sm:p-2.5">
        {/* Full 4-sided recessed marquee bulb frame */}
        <div className="relative flex flex-1 flex-col rounded-[11px] bg-gradient-to-b from-[#EDD16E] to-[#E2C054] p-[11px] shadow-[inset_0_1px_3px_rgba(110,13,25,0.2)] sm:p-[13px]">
          {/* Top bulb row */}
          <div className="pointer-events-none absolute inset-x-[7px] top-[2.5px] flex items-center justify-between sm:top-[3px]">
            {hBulbs.map((b) => (
              <MarqueeBulb key={`t-${b}`} />
            ))}
          </div>

          {/* Bottom bulb row */}
          <div className="pointer-events-none absolute inset-x-[7px] bottom-[2.5px] flex items-center justify-between sm:bottom-[3px]">
            {hBulbs.map((b) => (
              <MarqueeBulb key={`b-${b}`} />
            ))}
          </div>

          {/* Left bulb column */}
          <div className="pointer-events-none absolute inset-y-[12px] left-[2.5px] flex flex-col items-center justify-between sm:inset-y-[14px] sm:left-[3px]">
            {vBulbs.map((b) => (
              <MarqueeBulb key={`l-${b}`} />
            ))}
          </div>

          {/* Right bulb column */}
          <div className="pointer-events-none absolute inset-y-[12px] right-[2.5px] flex flex-col items-center justify-between sm:inset-y-[14px] sm:right-[3px]">
            {vBulbs.map((b) => (
              <MarqueeBulb key={`r-${b}`} />
            ))}
          </div>

          {/* Inner dark stage portrait window with real card photo */}
          <div className="relative flex flex-1 flex-col items-center justify-end overflow-hidden rounded-[7px] bg-gradient-to-b from-[#160508] via-[#0B0204] to-[#050102] shadow-inner">
            {photo && (
              <img
                src={photo.src}
                alt={label}
                loading="lazy"
                decoding="async"
                draggable={false}
                className={`h-full w-full ${photo.fit === "contain" ? "object-contain" : "object-cover"}`}
                style={{ objectPosition: photo.objectPosition }}
              />
            )}
          </div>
        </div>

        {/* Dedicated bottom nameplate strip (matching reference card layout) */}
        <div className="flex h-[28px] shrink-0 items-center justify-center pt-1 sm:h-[32px]">
          <span
            className="truncate text-[13px] leading-none tracking-tight text-[#6E0D19] sm:text-[15px]"
            style={{ fontFamily: "'Shrikhand', Georgia, serif" }}
          >
            {label}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Intricate multi-layered red lotus / mandala flower engraved on the yellow card back,
 * recreating the exact concentric petal, pearl-bead, lace-scallop, and clear medallion layout.
 */
function RedMandalaFlower() {
  const outer16 = Array.from({ length: 16 }, (_, i) => i * 22.5);
  const beads64 = Array.from({ length: 64 }, (_, i) => i * 5.625);
  const scallops32 = Array.from({ length: 32 }, (_, i) => i * 11.25);
  const beads48 = Array.from({ length: 48 }, (_, i) => i * 7.5);
  const beads36 = Array.from({ length: 36 }, (_, i) => i * 10);
  const innerScallops24 = Array.from({ length: 24 }, (_, i) => i * 15);
  const tinyInner16 = Array.from({ length: 16 }, (_, i) => i * 22.5);

  return (
    <svg
      viewBox="0 0 400 400"
      className="h-full w-full text-[#8B1A1E]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Layer 1: Secondary arched filler petals peeking between outer tips */}
      {outer16.map((deg) => (
        <g key={`fill-${deg}`} transform={`rotate(${deg + 11.25} 200 200)`} opacity="0.48">
          <path
            d="M200 44 C214 58, 222 72, 222 86 L178 86 C178 72, 186 58, 200 44 Z"
            strokeWidth="1.05"
            fill="currentColor"
            fillOpacity="0.03"
          />
          <path
            d="M200 54 C208 64, 212 74, 212 84 L188 84 C188 74, 192 64, 200 54 Z"
            strokeWidth="0.75"
          />
          <circle cx="200" cy="40" r="1.4" fill="currentColor" stroke="none" />
        </g>
      ))}

      {/* Layer 2: 16 Main broad pointed lotus/ogive crown petals with triple contour & fine veins */}
      {outer16.map((deg) => (
        <g key={`crown-${deg}`} transform={`rotate(${deg} 200 200)`} opacity="0.72">
          {/* Outer lotus petal */}
          <path
            d="M200 26 C206 38, 226 48, 225 68 C224 80, 215 86, 200 88 C185 86, 176 80, 175 68 C174 48, 194 38, 200 26 Z"
            strokeWidth="1.2"
            fill="#F9E89C"
            fillOpacity="0.45"
          />
          {/* Second inner echo contour */}
          <path
            d="M200 35 C205 45, 219 53, 218 68 C217 77, 210 82, 200 84 C190 82, 183 77, 182 68 C181 53, 195 45, 200 35 Z"
            strokeWidth="0.85"
          />
          {/* Third delicate inner contour */}
          <path
            d="M200 45 C204 53, 212 59, 211 69 C210 75, 206 79, 200 81 C194 79, 190 75, 189 69 C188 59, 196 53, 200 45 Z"
            strokeWidth="0.7"
            fill="currentColor"
            fillOpacity="0.06"
          />
          {/* Central vein & radiating ribs */}
          <path d="M200 50 L200 79" strokeWidth="0.7" opacity="0.75" />
          <path d="M200 76 L193 64" strokeWidth="0.55" opacity="0.6" />
          <path d="M200 76 L207 64" strokeWidth="0.55" opacity="0.6" />
          {/* Fine tip bead */}
          <circle cx="200" cy="21.5" r="1.5" fill="currentColor" stroke="none" opacity="0.7" />
        </g>
      ))}

      {/* Layer 3: Outer crisp lacy beaded rim */}
      <circle cx="200" cy="200" r="122" strokeWidth="1.35" opacity="0.7" />
      <circle cx="200" cy="200" r="113" strokeWidth="0.95" opacity="0.6" />
      {beads64.map((deg) => (
        <circle
          key={`b64-${deg}`}
          cx="200"
          cy="82.5"
          r="1.45"
          fill="currentColor"
          stroke="none"
          opacity="0.68"
          transform={`rotate(${deg} 200 200)`}
        />
      ))}

      {/* Layer 4: Tight scalloped eyelet band */}
      {scallops32.map((deg) => (
        <g key={`sc32-${deg}`} transform={`rotate(${deg} 200 200)`} opacity="0.68">
          <path
            d="M191 92 Q200 84 209 92"
            strokeWidth="0.95"
            fill="currentColor"
            fillOpacity="0.05"
          />
          <circle cx="200" cy="91.5" r="1.15" fill="currentColor" stroke="none" />
        </g>
      ))}

      <circle cx="200" cy="200" r="105" strokeWidth="1.15" opacity="0.65" />
      <circle cx="200" cy="200" r="100" strokeWidth="0.85" opacity="0.55" />

      {beads48.map((deg) => (
        <circle
          key={`b48-${deg}`}
          cx="200"
          cy="97.5"
          r="1.15"
          fill="currentColor"
          stroke="none"
          opacity="0.58"
          transform={`rotate(${deg} 200 200)`}
        />
      ))}

      {/* Layer 5: Mid ornate filigree arch ring (16 scalloped lotus arches) */}
      {outer16.map((deg) => (
        <g key={`mid-${deg}`} transform={`rotate(${deg + 11.25} 200 200)`} opacity="0.72">
          <path
            d="M200 100 C210 109, 217 118, 215 129 L185 129 C183 118, 190 109, 200 100 Z"
            strokeWidth="1.05"
            fill="currentColor"
            fillOpacity="0.045"
          />
          <path
            d="M200 108 C206 114, 210 120, 209 128 L191 128 C190 120, 194 114, 200 108 Z"
            strokeWidth="0.75"
          />
          <circle cx="200" cy="118" r="1.8" fill="currentColor" stroke="none" opacity="0.6" />
        </g>
      ))}

      {/* Layer 6: Inner lacy divider arcs */}
      {outer16.map((deg) => (
        <g key={`mid2-${deg}`} transform={`rotate(${deg} 200 200)`} opacity="0.55">
          <path d="M200 104 L200 128" strokeWidth="0.75" />
          <circle cx="200" cy="110" r="1.4" fill="currentColor" stroke="none" />
        </g>
      ))}

      {/* Layer 7: Inner halo pearl frame */}
      <circle cx="200" cy="200" r="76" strokeWidth="1.35" opacity="0.72" />
      <circle cx="200" cy="200" r="69" strokeWidth="0.9" opacity="0.6" />
      {beads36.map((deg) => (
        <circle
          key={`b36-${deg}`}
          cx="200"
          cy="127.5"
          r="1.3"
          fill="currentColor"
          stroke="none"
          opacity="0.65"
          transform={`rotate(${deg} 200 200)`}
        />
      ))}

      {/* Layer 8: Delicate inner rosette scallops hugging the clear center medallion */}
      {innerScallops24.map((deg) => (
        <path
          key={`is24-${deg}`}
          d="M193 135 Q200 129 207 135"
          strokeWidth="0.85"
          fill="currentColor"
          fillOpacity="0.06"
          opacity="0.65"
          transform={`rotate(${deg} 200 200)`}
        />
      ))}

      {tinyInner16.map((deg) => (
        <path
          key={`ti16-${deg}`}
          d="M200 132 C205 138, 205 144, 200 148 C195 144, 195 138, 200 132 Z"
          strokeWidth="0.75"
          fill="currentColor"
          fillOpacity="0.04"
          opacity="0.48"
          transform={`rotate(${deg} 200 200)`}
        />
      ))}

      {/* Crisp thin inner ring framing the clear center medallion */}
      <circle cx="200" cy="200" r="60" strokeWidth="0.9" opacity="0.45" />
    </svg>
  );
}

/**
 * Ultra-lightweight lotus halo for tiny opponent cards (`xs`/`sm`) — 14 SVG nodes
 * instead of 220+, keeping mobile rendering crisp and fast even with 35+ cards.
 */
function MiniMandalaFlower() {
  const petals = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
  return (
    <svg
      viewBox="0 0 100 100"
      className="h-full w-full text-[#8B1A1E]"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      {petals.map((deg) => (
        <path
          key={deg}
          d="M50 8 C56 20, 56 28, 50 32 C44 28, 44 20, 50 8 Z"
          strokeWidth="1.8"
          fill="currentColor"
          fillOpacity="0.16"
          opacity="0.72"
          transform={`rotate(${deg} 50 50)`}
        />
      ))}
      <circle cx="50" cy="50" r="24" strokeWidth="2" opacity="0.65" />
    </svg>
  );
}

/**
 * Clean matte yellow card back matching the exact reference card design:
 * no heavy outer border, no inner frame rectangle, no corner pills,
 * ornate multi-layer red lotus mandala, and bold slab-serif TFI Cards wordmark.
 */
export const MandalaCardBack = memo(function MandalaCardBack({
  size = "lg",
}: {
  size?: "xs" | "sm" | "pile" | "table" | "md" | "lg";
}) {
  const sizeStyles =
    size === "xs"
      ? {
          card: "h-[54px] w-[38px] rounded-[5px] shadow-[-2px_0_4px_rgba(74,7,15,0.12),0_4px_8px_rgba(74,7,15,0.20),0_1px_2px_rgba(74,7,15,0.18)]",
          flower: "h-[34px] w-[34px]",
          medallion: "h-[16px] w-[16px]",
          tfi: "text-[7px]",
          cards: "text-[5.5px]",
        }
      : size === "sm"
      ? {
          card: "h-[74px] w-[52px] rounded-[7px] shadow-[-2px_1px_6px_rgba(74,7,15,0.12),0_6px_14px_rgba(74,7,15,0.22),0_2px_4px_rgba(74,7,15,0.16)]",
          flower: "h-[46px] w-[46px]",
          medallion: "h-[20px] w-[20px]",
          tfi: "text-[9px]",
          cards: "text-[7px]",
        }
      : size === "pile"
        ? {
            card: "h-[164px] w-[112px] rounded-[12px] shadow-[0_12px_24px_rgba(74,7,15,0.20),0_4px_8px_rgba(74,7,15,0.14)]",
            flower: "h-[116px] w-[116px]",
            medallion: "h-[52px] w-[52px]",
            tfi: "text-[20px]",
            cards: "text-[15px]",
          }
      : size === "table"
        ? {
            card: "h-[186px] w-[126px] rounded-[13px] shadow-[0_12px_26px_rgba(74,7,15,0.20),0_4px_8px_rgba(74,7,15,0.14)] sm:h-[204px] sm:w-[138px] sm:rounded-[14px] lg:h-[214px] lg:w-[146px] lg:rounded-[14px] [@media(min-width:1024px)_and_(min-height:840px)]:h-[258px] [@media(min-width:1024px)_and_(min-height:840px)]:w-[176px] [@media(min-width:1024px)_and_(min-height:840px)]:rounded-[16px]",
            flower: "h-[128px] w-[128px] sm:h-[140px] sm:w-[140px] lg:h-[148px] lg:w-[148px] [@media(min-width:1024px)_and_(min-height:840px)]:h-[180px] [@media(min-width:1024px)_and_(min-height:840px)]:w-[180px]",
            medallion: "h-[56px] w-[56px] sm:h-[62px] sm:w-[62px] lg:h-[66px] lg:w-[66px] [@media(min-width:1024px)_and_(min-height:840px)]:h-[80px] [@media(min-width:1024px)_and_(min-height:840px)]:w-[80px]",
            tfi: "text-[22px] sm:text-[24px] lg:text-[25px] [@media(min-width:1024px)_and_(min-height:840px)]:text-[31px]",
            cards: "text-[16px] sm:text-[18px] lg:text-[19px] [@media(min-width:1024px)_and_(min-height:840px)]:text-[23px]",
          }
      : size === "md"
        ? {
            card: "h-[208px] w-[142px] rounded-[13px] shadow-[0_14px_28px_rgba(74,7,15,0.20),0_4px_8px_rgba(74,7,15,0.14)]",
            flower: "h-[146px] w-[146px]",
            medallion: "h-[64px] w-[64px]",
            tfi: "text-[24px]",
            cards: "text-[18px]",
          }
        : {
            card: "h-[312px] w-[212px] rounded-[15px] sm:h-[360px] sm:w-[246px] shadow-[0_22px_44px_rgba(74,7,15,0.24),0_6px_14px_rgba(74,7,15,0.14),0_1px_0_rgba(255,253,244,0.85)_inset]",
            flower: "h-[222px] w-[222px] sm:h-[258px] sm:w-[258px]",
            medallion: "h-[96px] w-[96px] sm:h-[112px] sm:w-[112px]",
            tfi: "text-[36px] sm:text-[42px]",
            cards: "text-[28px] sm:text-[33px]",
          };

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#FFFBEF] via-[#F9E89E] to-[#F0D472] ring-1 ring-[#7A0E1B]/12 ${sizeStyles.card}`}
    >
      {/* Subtle diagonal satin paper sheen */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(135deg, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 42%, rgba(122,14,27,0.06) 100%)",
        }}
      />

      {/* Centered ornate red mandala flower (lightweight SVG on tiny xs/sm cards) */}
      <div className={`pointer-events-none relative ${sizeStyles.flower}`}>
        {size === "xs" || size === "sm" ? <MiniMandalaFlower /> : <RedMandalaFlower />}
      </div>

      {/* Clear circular medallion behind wordmark for clean legibility */}
      <div
        className={`pointer-events-none absolute rounded-full bg-radial from-[#FBF0BA] via-[#F9E89E]/90 to-transparent ${sizeStyles.medallion}`}
      />

      {/* Exact chunky slab-serif stacked wordmark ("TFI" / "Cards") */}
      <div className="pointer-events-none absolute z-10 text-center">
        <p
          className={`leading-[0.88] font-normal tracking-tight text-[#6E0D19] ${sizeStyles.tfi}`}
          style={{
            fontFamily: "'Alfa Slab One', Impact, serif",
            textShadow: "0 1px 0 rgba(255,253,242,0.7)",
          }}
        >
          TFI
        </p>
        <p
          className={`mt-0.5 leading-[0.9] font-normal tracking-[-0.02em] text-[#5C0A14] ${sizeStyles.cards}`}
          style={{
            fontFamily: "'Alfa Slab One', Impact, serif",
            textShadow: "0 1px 0 rgba(255,253,242,0.7)",
          }}
        >
          Cards
        </p>
      </div>
    </div>
  );
});

function HeroDeckCard() {
  return <MandalaCardBack size="lg" />;
}

export function MandalaCardShowcase({ compact = false }: { compact?: boolean }) {
  const inner = (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className="relative flex h-[470px] w-[460px] shrink-0 items-center justify-center select-none"
    >
      {/* Slowly rotating fanned circular pinwheel of star photo cards */}
      <motion.div
        className="pointer-events-none absolute inset-0"
        animate={{ rotate: 360 }}
        transition={{ duration: 48, repeat: Infinity, ease: "linear" }}
      >
        {FAN_CARDS.map((card) => (
          <MarqueeFanCard key={card.angle} {...card} />
        ))}
      </motion.div>

      {/* Stacked card deck mirroring the reference close-up with gentle float */}
      <motion.div
        className="relative z-10 flex items-center justify-center"
        animate={{ y: [0, -5, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
      >
        {/* Back card 1 (offset left, upright with subtle sway on mobile) */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute h-[312px] w-[212px] -translate-x-5 translate-y-1 rounded-[15px] bg-gradient-to-br from-[#F7E598] to-[#EAD06C] shadow-[0_14px_30px_rgba(74,7,15,0.18)] ring-1 ring-[#7A0E1B]/12 sm:h-[360px] sm:w-[246px]"
          animate={compact ? { rotate: [0, -2.5, 1.5, -1, 0] } : undefined}
          transition={
            compact ? { duration: 4.8, repeat: Infinity, ease: "easeInOut" } : undefined
          }
        />
        {/* Back card 2 (slight counter-rotation underneath) */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute h-[312px] w-[212px] -rotate-6 translate-x-1 translate-y-2 rounded-[15px] bg-gradient-to-br from-[#F9EAA6] to-[#EED474] shadow-[0_16px_34px_rgba(74,7,15,0.2)] ring-1 ring-[#7A0E1B]/12 sm:h-[360px] sm:w-[246px]"
          animate={compact ? { rotate: [-6, -3, -8, -4.5, -6] } : undefined}
          transition={
            compact ? { duration: 4.2, repeat: Infinity, ease: "easeInOut" } : undefined
          }
        />
        {/* Top tilted hero card: auto-rocks smoothly on mobile (no cursor), hover-tilts on desktop */}
        {compact ? (
          <motion.div
            animate={{ rotate: [12, 6, 14.5, 8.5, 12], y: [0, -3, 1, -2, 0] }}
            transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
          >
            <HeroDeckCard />
          </motion.div>
        ) : (
          <div className="rotate-[12deg] transition-transform duration-300 hover:rotate-[8deg]">
            <HeroDeckCard />
          </div>
        )}
      </motion.div>

      {/* Tilted top-right red badge */}
      <div className="absolute top-6 right-6 z-20 flex h-[86px] w-[86px] rotate-12 flex-col items-center justify-center rounded-full border-[3px] border-[#FFF7D6] bg-[#7A0E1B] text-[#FFF7D6] shadow-[0_10px_24px_rgba(74,7,15,0.26)]">
        <span className="text-[9px] font-bold tracking-widest uppercase opacity-90">
          Classic
        </span>
        <span
          className="text-3xl font-black leading-none"
          style={{ fontFamily: "'Anton', Impact, sans-serif" }}
        >
          52
        </span>
        <span className="text-[8px] font-bold tracking-widest uppercase opacity-90">
          Free
        </span>
      </div>
    </motion.div>
  );

  if (compact) {
    return (
      <div className="relative flex h-[214px] w-[214px] shrink-0 items-center justify-center overflow-visible sm:h-[248px] sm:w-[248px]">
        <div className="origin-center scale-[0.47] sm:scale-[0.55]">{inner}</div>
      </div>
    );
  }

  return <div className="mx-auto flex items-center justify-center">{inner}</div>;
}
