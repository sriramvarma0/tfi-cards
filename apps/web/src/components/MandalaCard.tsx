import { motion } from "framer-motion";

interface FanCardDef {
  angle: number;
  label: string;
  sublabel: string;
}

const FAN_CARDS: readonly FanCardDef[] = [
  { angle: 0, label: "HERO", sublabel: "14 CARDS" },
  { angle: 36, label: "HEROINE", sublabel: "10 CARDS" },
  { angle: 72, label: "COMEDIAN", sublabel: "8 CARDS" },
  { angle: 108, label: "VILLAIN", sublabel: "4 CARDS" },
  { angle: 144, label: "DIRECTOR", sublabel: "6 CARDS" },
  { angle: 180, label: "PRODUCER", sublabel: "5 CARDS" },
  { angle: 216, label: "MUSIC", sublabel: "5 CARDS" },
  { angle: 252, label: "CLASSIC", sublabel: "52 DECK" },
  { angle: 288, label: "TELUGU", sublabel: "CINEMA" },
  { angle: 324, label: "TFI", sublabel: "CARDS" },
];

const BULB_COUNT = 8;

function MarqueeFanCard({ angle, label, sublabel }: FanCardDef) {
  const bulbs = Array.from({ length: BULB_COUNT }, (_, i) => i);

  return (
    <div
      className="absolute top-1/2 left-1/2 h-[176px] w-[116px] origin-center sm:h-[205px] sm:w-[134px]"
      style={{
        transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-112px)`,
      }}
    >
      <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border-2 border-[#7A0E1B]/80 bg-gradient-to-b from-[#FDE047] via-[#F5B815] to-[#D99100] p-1.5 shadow-[0_8px_22px_rgba(74,7,15,0.35)]">
        {/* Left & right red marquee bulbs */}
        <div className="pointer-events-none absolute inset-y-2 left-[5px] flex flex-col justify-between">
          {bulbs.map((b) => (
            <span
              key={`l-${b}`}
              className="h-2 w-2 rounded-full bg-[#7A0E1B] shadow-[0_0_5px_rgba(122,14,27,0.75)] ring-1 ring-[#FFE88A]/70"
            />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-y-2 right-[5px] flex flex-col justify-between">
          {bulbs.map((b) => (
            <span
              key={`r-${b}`}
              className="h-2 w-2 rounded-full bg-[#7A0E1B] shadow-[0_0_5px_rgba(122,14,27,0.75)] ring-1 ring-[#FFE88A]/70"
            />
          ))}
        </div>

        {/* Inner dark-red portrait window */}
        <div className="mx-3 flex flex-1 flex-col items-center justify-center rounded-lg border border-[#7A0E1B]/50 bg-gradient-to-b from-[#5E0A14] via-[#3E050C] to-[#260307] px-1 text-center shadow-inner">
          <svg
            viewBox="0 0 64 64"
            className="mb-1.5 h-10 w-10 text-[#F5B815]/30"
            fill="currentColor"
            aria-hidden="true"
          >
            <circle cx="32" cy="22" r="11" />
            <path d="M12 54c0-11 9-18 20-18s20 7 20 18v2H12v-2z" />
          </svg>
          <span
            className="text-[11px] font-extrabold tracking-widest text-[#FFE066]"
            style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
          >
            {label}
          </span>
          <span className="mt-0.5 text-[8px] font-semibold tracking-wider text-[#F5B815]/75">
            {sublabel}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Ornate red lotus / mandala flower SVG rendered inside the yellow deck card.
 */
function RedMandalaFlower() {
  const outerPetals = Array.from({ length: 16 }, (_, i) => i * 22.5);
  const midPetals = Array.from({ length: 12 }, (_, i) => i * 30);
  const innerPetals = Array.from({ length: 8 }, (_, i) => i * 45);
  const outerDots = Array.from({ length: 32 }, (_, i) => i * 11.25);

  return (
    <svg
      viewBox="0 0 300 300"
      className="h-full w-full text-[#8B111E]"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      {/* Subtle outer rings */}
      <circle cx="150" cy="150" r="136" strokeWidth="1" opacity="0.35" />
      <circle cx="150" cy="150" r="126" strokeWidth="1.5" opacity="0.55" />

      {/* Outer ring of delicate dots */}
      {outerDots.map((deg) => (
        <circle
          key={`dot-${deg}`}
          cx="150"
          cy="19"
          r="2.2"
          fill="currentColor"
          stroke="none"
          opacity="0.55"
          transform={`rotate(${deg} 150 150)`}
        />
      ))}

      {/* 16 Outer scalloped lotus petals */}
      {outerPetals.map((deg) => (
        <g key={`op-${deg}`} transform={`rotate(${deg} 150 150)`} opacity="0.72">
          <path
            d="M150 28 C162 48, 168 68, 150 88 C132 68, 138 48, 150 28 Z"
            strokeWidth="1.4"
            fill="currentColor"
            fillOpacity="0.06"
          />
          <path d="M150 38 L150 76" strokeWidth="0.9" opacity="0.6" />
          <circle cx="150" cy="24" r="2" fill="currentColor" stroke="none" />
        </g>
      ))}

      {/* Middle decorative circles */}
      <circle cx="150" cy="150" r="94" strokeWidth="1.6" opacity="0.65" />
      <circle cx="150" cy="150" r="88" strokeWidth="1" strokeDasharray="3 4" opacity="0.6" />

      {/* 12 Mid pointed floral petals */}
      {midPetals.map((deg) => (
        <g key={`mp-${deg}`} transform={`rotate(${deg} 150 150)`} opacity="0.82">
          <path
            d="M150 64 C164 82, 164 102, 150 118 C136 102, 136 82, 150 64 Z"
            strokeWidth="1.5"
            fill="currentColor"
            fillOpacity="0.09"
          />
          <circle cx="150" cy="86" r="2.6" fill="currentColor" stroke="none" opacity="0.65" />
        </g>
      ))}

      {/* Inner halo rings */}
      <circle cx="150" cy="150" r="64" strokeWidth="1.8" opacity="0.75" />
      <circle cx="150" cy="150" r="56" strokeWidth="1.2" opacity="0.6" />

      {/* 8 Inner lotus heart petals */}
      {innerPetals.map((deg) => (
        <g key={`ip-${deg}`} transform={`rotate(${deg} 150 150)`} opacity="0.78">
          <path
            d="M150 94 C160 110, 160 128, 150 142 C140 128, 140 110, 150 94 Z"
            strokeWidth="1.4"
            fill="currentColor"
            fillOpacity="0.08"
          />
        </g>
      ))}

      <circle cx="150" cy="150" r="30" strokeWidth="1.4" opacity="0.45" />
    </svg>
  );
}

interface MandalaCardShowcaseProps {
  movieCount: number;
  maxPlayers: number;
}

export function MandalaCardShowcase({
  movieCount,
  maxPlayers,
}: MandalaCardShowcaseProps) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className="relative mx-auto flex h-[390px] w-[360px] items-center justify-center select-none sm:h-[470px] sm:w-[460px]"
    >
      {/* Fanned circular pinwheel of yellow cards with red marquee bulbs */}
      <div className="pointer-events-none absolute inset-0 scale-[0.82] sm:scale-100">
        {FAN_CARDS.map((card) => (
          <MarqueeFanCard key={card.angle} {...card} />
        ))}
      </div>

      {/* Center upright yellow deck card with red lotus mandala */}
      <div className="relative z-10 flex h-[300px] w-[202px] flex-col items-center justify-between overflow-hidden rounded-2xl border-[3px] border-[#6E0D19] bg-gradient-to-br from-[#FFE46B] via-[#F5B815] to-[#DA9300] px-4 py-5 shadow-[0_24px_60px_rgba(74,7,15,0.45)] sm:h-[346px] sm:w-[234px]">
        {/* Inner thin red frame line */}
        <div className="pointer-events-none absolute inset-2 rounded-xl border border-[#8B111E]/35" />

        {/* Subtle ornate mandala flower in the center */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-1">
          <div className="h-[230px] w-[230px] sm:h-[268px] sm:w-[268px]">
            <RedMandalaFlower />
          </div>
        </div>

        {/* Top spacer for balanced vertical framing */}
        <div className="h-4" />

        {/* Center stacked wordmark over the red flower */}
        <div className="relative z-10 text-center">
          <p
            className="text-4xl font-black tracking-wide text-[#6E0D19] uppercase sm:text-5xl"
            style={{
              fontFamily: "'Anton', Impact, sans-serif",
              textShadow: "0 2px 0 rgba(255, 232, 138, 0.9), 0 4px 14px rgba(255, 224, 102, 0.8)",
            }}
          >
            TFI
          </p>
          <p
            className="-mt-1.5 text-3xl font-extrabold italic tracking-tight text-[#4A070F] sm:text-4xl"
            style={{
              fontFamily: "'Barlow Condensed', Impact, sans-serif",
              textShadow: "0 2px 0 rgba(255, 232, 138, 0.95), 0 4px 14px rgba(255, 224, 102, 0.85)",
            }}
          >
            Cards
          </p>
        </div>

        {/* Bottom pair of circular badges (mirroring screenshot's 7+ / 2-8 badges) */}
        <div className="relative z-10 flex items-center justify-center gap-2.5">
          <div className="flex h-11 w-11 flex-col items-center justify-center rounded-full border-2 border-[#FFE066] bg-[#6E0D19] text-[#FFE066] shadow">
            <span className="text-xs font-extrabold leading-none">{movieCount}+</span>
            <span className="mt-0.5 text-[7px] font-bold tracking-wider uppercase">
              Movies
            </span>
          </div>
          <div className="flex h-11 w-11 flex-col items-center justify-center rounded-full border-2 border-[#FFE066] bg-[#6E0D19] text-[#FFE066] shadow">
            <span className="text-xs font-extrabold leading-none">2–{maxPlayers}</span>
            <span className="mt-0.5 text-[7px] font-bold tracking-wider uppercase">
              Players
            </span>
          </div>
        </div>
      </div>

      {/* Tilted top-right red badge (flipped equivalent of the screenshot's yellow price sticker) */}
      <div className="absolute top-5 right-4 z-20 flex h-[78px] w-[78px] rotate-12 flex-col items-center justify-center rounded-full border-[3px] border-[#FFE46B] bg-[#7A0E1B] text-[#FFE46B] shadow-[0_10px_28px_rgba(74,7,15,0.45)] sm:top-7 sm:right-10 sm:h-[88px] sm:w-[88px]">
        <span className="text-[9px] font-bold tracking-widest uppercase opacity-90">
          Classic
        </span>
        <span
          className="text-2xl font-black leading-none sm:text-3xl"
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
}
