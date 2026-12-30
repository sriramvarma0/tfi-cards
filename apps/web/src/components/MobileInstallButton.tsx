import { AnimatePresence, motion } from "framer-motion";
import { usePwaInstall } from "../hooks/usePwaInstall";

function IosShareIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 15V3m0 0l-4 4m4-4l4 4" />
      <path d="M5 10H4a1 1 0 00-1 1v9a1 1 0 001 1h16a1 1 0 001-1v-9a1 1 0 00-1-1h-1" />
    </svg>
  );
}

function AddSquareIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

/**
 * Compact PWA Install button shown strictly on mobile viewports (`sm:hidden`)
 * inside the top navigation bar. Automatically hides once installed.
 * - Android Chrome/Edge: triggers native `beforeinstallprompt` install dialog.
 * - iOS / iPadOS Safari: opens a visual Add to Home Screen guide pointing toward the Share button.
 */
export function MobileInstallButton() {
  const {
    isInstalled,
    isIos,
    isIosSafari,
    showInstructions,
    closeInstructions,
    triggerInstall,
  } = usePwaInstall();

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void triggerInstall()}
        className="inline-flex items-center gap-1 rounded-md border border-[#6E0D19]/35 bg-[#FFFDF4] px-2.5 py-1.5 text-[11px] font-extrabold tracking-wide text-[#6E0D19] uppercase shadow-xs transition hover:bg-[#6E0D19]/10 active:scale-95 sm:hidden"
        aria-label={isIos ? "Add TFI Cards to Home Screen" : "Install TFI Cards app"}
        data-testid="mobile-install-button"
      >
        {isIos ? (
          <IosShareIcon className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3v12m0 0l-4-4m4 4l4-4" />
            <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
          </svg>
        )}
        <span>{isIos ? "Add App" : "Install"}</span>
      </button>

      <AnimatePresence>
        {showInstructions && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#2E050A]/55 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-xs sm:hidden"
            onClick={closeInstructions}
          >
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="relative w-full max-w-sm rounded-2xl border-2 border-[#6E0D19]/25 bg-gradient-to-b from-[#FFFDF4] to-[#FAF0C2] p-5 text-[#4A070F] shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center gap-3 border-b border-[#6E0D19]/15 pb-3">
                <img
                  src="/icon-192.png"
                  alt="TFI Cards icon"
                  className="h-11 w-11 rounded-xl ring-1 ring-[#6E0D19]/15"
                />
                <div>
                  <h3
                    className="text-xl leading-none font-extrabold text-[#4A070F] uppercase"
                    style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
                  >
                    Add TFI Cards
                  </h3>
                  <p className="mt-0.5 text-[11px] font-semibold text-[#7A0E1B]">
                    {isIos ? "Add to Home Screen for full-screen play" : "Install as an app"}
                  </p>
                </div>
              </div>

              {isIos ? (
                <ol className="mt-3.5 space-y-2.5 text-sm font-medium text-[#5C0A14]">
                  <li className="flex items-center gap-3 rounded-xl bg-white/75 px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6E0D19] text-[#FFF7D6]">
                      <IosShareIcon className="h-4 w-4" />
                    </span>
                    <span>
                      1. Tap the <strong>Share</strong> icon in{" "}
                      {isIosSafari
                        ? "Safari's bottom toolbar."
                        : "your browser's top-right bar."}
                    </span>
                  </li>
                  <li className="flex items-center gap-3 rounded-xl bg-white/75 px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6E0D19] text-[#FFF7D6]">
                      <AddSquareIcon className="h-4 w-4" />
                    </span>
                    <span>
                      2. Scroll down and tap <strong>Add to Home Screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 rounded-xl bg-white/75 px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6E0D19] text-xs font-black text-[#FFF7D6]">
                      Add
                    </span>
                    <span>
                      3. Tap <strong>Add</strong> at the top right to finish!
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="mt-3.5 space-y-2 text-sm font-medium text-[#5C0A14]">
                  <li className="rounded-xl bg-white/75 px-3 py-2.5">
                    1. Open your browser menu (<strong>⋮</strong> or <strong>≡</strong>).
                  </li>
                  <li className="rounded-xl bg-white/75 px-3 py-2.5">
                    2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={closeInstructions}
                className="mt-4 w-full rounded-lg bg-[#6E0D19] px-4 py-2.5 text-xs font-extrabold tracking-widest text-[#FFF7D6] uppercase transition hover:bg-[#8B111E]"
              >
                Got it
              </button>

              {/* Subtle bouncing pointer down toward Safari's bottom Share toolbar */}
              {isIosSafari && (
                <motion.div
                  aria-hidden="true"
                  animate={{ y: [0, 5, 0] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                  className="pointer-events-none absolute -bottom-3.5 left-1/2 -translate-x-1/2"
                >
                  <div className="h-0 w-0 border-x-[10px] border-t-[10px] border-x-transparent border-t-[#FAF0C2] drop-shadow" />
                </motion.div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
