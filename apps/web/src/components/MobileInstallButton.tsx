import { AnimatePresence, motion } from "framer-motion";
import { usePwaInstall } from "../hooks/usePwaInstall";

/**
 * Compact PWA Install button shown strictly on mobile viewports (`sm:hidden`)
 * inside the top navigation bar. Automatically hides once installed.
 */
export function MobileInstallButton() {
  const { isInstalled, isIos, showInstructions, closeInstructions, triggerInstall } =
    usePwaInstall();

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void triggerInstall()}
        className="inline-flex items-center gap-1 rounded-md border border-[#6E0D19]/35 bg-[#FFFDF4] px-2.5 py-1.5 text-[11px] font-extrabold tracking-wide text-[#6E0D19] uppercase shadow-xs transition hover:bg-[#6E0D19]/10 active:scale-95 sm:hidden"
        aria-label="Install TFI Cards app"
        data-testid="mobile-install-button"
      >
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
        <span>Install</span>
      </button>

      <AnimatePresence>
        {showInstructions && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#2E050A]/55 p-4 backdrop-blur-xs sm:hidden"
            onClick={closeInstructions}
          >
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="w-full max-w-sm rounded-2xl border-2 border-[#6E0D19]/25 bg-gradient-to-b from-[#FFFDF4] to-[#FAF0C2] p-5 text-[#4A070F] shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <h3
                className="text-xl font-extrabold uppercase text-[#4A070F]"
                style={{ fontFamily: "'Barlow Condensed', Impact, sans-serif" }}
              >
                Install TFI Cards
              </h3>
              {isIos ? (
                <ol className="mt-2.5 space-y-1.5 text-sm font-medium text-[#5C0A14]">
                  <li>
                    1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                  </li>
                  <li>
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </li>
                  <li>
                    3. Tap <strong>Add</strong> to launch TFI Cards full-screen.
                  </li>
                </ol>
              ) : (
                <ol className="mt-2.5 space-y-1.5 text-sm font-medium text-[#5C0A14]">
                  <li>
                    1. Open your browser menu (<strong>⋮</strong> or <strong>≡</strong>).
                  </li>
                  <li>
                    2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={closeInstructions}
                className="mt-4 w-full rounded-lg bg-[#6E0D19] px-4 py-2 text-xs font-extrabold tracking-widest text-[#FFF7D6] uppercase hover:bg-[#8B111E]"
              >
                Got it
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
