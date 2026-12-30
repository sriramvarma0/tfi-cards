import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone =
    "standalone" in window.navigator &&
    Boolean((window.navigator as { standalone?: boolean }).standalone);
  return (
    iosStandalone ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

function detectIos(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isClassicIos = /iPhone|iPad|iPod/i.test(ua);
  // iPadOS 13+ identifies as Macintosh with touch points
  const isIpadOs =
    window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1;
  return isClassicIos || isIpadOs;
}

function detectIosSafari(): boolean {
  if (!detectIos()) return false;
  const ua = window.navigator.userAgent;
  // Exclude iOS third-party browsers (Chrome/Firefox/Edge/Opera) which put Share in the top bar
  return /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
}

/**
 * Manages mobile PWA installation state:
 * - Captures `beforeinstallprompt` on Android Chrome/Edge/Samsung Internet.
 * - Detects iOS / iPadOS Safari & other iOS browsers so users get exact Add to Home Screen guidance.
 * - Automatically hides once launched from the Home Screen (standalone mode).
 */
export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(detectStandalone);
  const [isIos] = useState(detectIos);
  const [isIosSafari] = useState(detectIosSafari);
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)");
    const onDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) setIsInstalled(true);
    };
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowInstructions(false);
    };

    media.addEventListener("change", onDisplayModeChange);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      media.removeEventListener("change", onDisplayModeChange);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    // iOS Safari & browsers without `beforeinstallprompt` open the visual Add to Home Screen sheet.
    setShowInstructions(true);
  }, [deferredPrompt]);

  return {
    isInstalled,
    isIos,
    isIosSafari,
    canPromptNative: deferredPrompt !== null,
    showInstructions,
    closeInstructions: () => setShowInstructions(false),
    triggerInstall,
  };
}
