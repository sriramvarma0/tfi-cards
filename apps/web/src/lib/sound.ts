const SOUND_MUTED_KEY = "tfi-cards:sound-muted";

let audioCtx: AudioContext | null = null;
let unlocked = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtx) return audioCtx;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioCtx = new Ctx();
    return audioCtx;
  } catch {
    return null;
  }
}

export function loadSoundMuted(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(SOUND_MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveSoundMuted(muted: boolean): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SOUND_MUTED_KEY, muted ? "1" : "0");
    }
  } catch {
    // Ignore restricted storage errors.
  }
}

/**
 * Unlocks the Web Audio API context on the first user gesture (required by iOS Safari & Chrome).
 */
export function unlockAudio(): void {
  if (unlocked) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    unlocked = true;
  } catch {
    // Ignore autoplay errors.
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = "sine"
): void {
  const start = ctx.currentTime + startOffsetSec;
  const end = start + durationSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

function withActiveAudio(muted: boolean, fn: (ctx: AudioContext) => void): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().then(() => fn(ctx)).catch(() => {});
      return;
    }
    fn(ctx);
  } catch {
    // Ignore Web Audio failures on unsupported devices.
  }
}

/** Warm ascending two-note chime when your turn starts. */
export function playYourTurnSound(muted: boolean): void {
  withActiveAudio(muted, (ctx) => {
    playTone(ctx, 587.33, 0, 0.16, 0.13, "triangle"); // D5
    playTone(ctx, 880.0, 0.11, 0.24, 0.15, "triangle"); // A5
  });
}

/** Crisp clock tick for the final 5 seconds of your turn (sharper pitch on 1s). */
export function playCountdownTickSound(secondsLeft: number, muted: boolean): void {
  withActiveAudio(muted, (ctx) => {
    const isFinal = secondsLeft === 1;
    const freq = isFinal ? 1046.5 : secondsLeft <= 3 ? 880 : 698.46; // C6 / A5 / F5
    playTone(ctx, freq, 0, isFinal ? 0.18 : 0.09, isFinal ? 0.16 : 0.11, "sine");
    if (isFinal) {
      playTone(ctx, 1318.5, 0.1, 0.16, 0.12, "sine"); // quick urgent double ping
    }
  });
}

/** Subtle crisp card-slap snap when a card lands on the Face-Up pile. */
export function playCardSlapSound(muted: boolean): void {
  withActiveAudio(muted, (ctx) => {
    const bufferSize = Math.floor(ctx.sampleRate * 0.055);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2.4);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.Q.setValueAtTime(0.9, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.055);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  });
}

/** Soft quick muted tap when drawing a card. */
export function playCardDrawSound(muted: boolean): void {
  withActiveAudio(muted, (ctx) => {
    playTone(ctx, 320, 0, 0.07, 0.07, "sine");
  });
}

/** Gentle low thud when a movie guess is rejected. */
export function playErrorSound(muted: boolean): void {
  withActiveAudio(muted, (ctx) => {
    playTone(ctx, 196.0, 0, 0.14, 0.11, "triangle");
    playTone(ctx, 164.81, 0.08, 0.16, 0.1, "triangle");
  });
}

/** Cheerful ascending triad fanfare when you win the round. */
export function playWinSound(muted: boolean): void {
  withActiveAudio(muted, (ctx) => {
    playTone(ctx, 523.25, 0, 0.16, 0.12, "triangle"); // C5
    playTone(ctx, 659.25, 0.11, 0.18, 0.13, "triangle"); // E5
    playTone(ctx, 783.99, 0.22, 0.34, 0.15, "triangle"); // G5
  });
}
