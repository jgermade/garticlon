export type SoundCue = 'turn_start' | 'correct' | 'close' | 'reveal' | 'podium' | 'hint' | 'tick';

let audioCtx: AudioContext | null = null;
let muted = false;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) {
      audioCtx = new Ctor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function setSoundMuted(next: boolean): void {
  muted = next;
}

export function isSoundMuted(): boolean {
  return muted;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.09
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSound(cue: SoundCue): void {
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;

  switch (cue) {
    case 'turn_start':
      playTone(ctx, 440, 0, 0.14, 'triangle', 0.08);
      playTone(ctx, 554.37, 0.1, 0.18, 'triangle', 0.08);
      break;
    case 'correct':
      playTone(ctx, 523.25, 0, 0.12, 'triangle', 0.1);
      playTone(ctx, 659.25, 0.09, 0.14, 'triangle', 0.1);
      playTone(ctx, 783.99, 0.18, 0.24, 'triangle', 0.1);
      break;
    case 'close':
      playTone(ctx, 466.16, 0, 0.09, 'sine', 0.07);
      playTone(ctx, 523.25, 0.09, 0.11, 'sine', 0.07);
      break;
    case 'hint':
      playTone(ctx, 698.46, 0, 0.12, 'sine', 0.05);
      break;
    case 'reveal':
      playTone(ctx, 392, 0, 0.16, 'triangle', 0.08);
      playTone(ctx, 493.88, 0.12, 0.16, 'triangle', 0.08);
      playTone(ctx, 587.33, 0.24, 0.28, 'triangle', 0.08);
      break;
    case 'podium':
      playTone(ctx, 523.25, 0, 0.14, 'triangle', 0.1);
      playTone(ctx, 659.25, 0.12, 0.14, 'triangle', 0.1);
      playTone(ctx, 783.99, 0.24, 0.16, 'triangle', 0.1);
      playTone(ctx, 1046.5, 0.38, 0.4, 'triangle', 0.11);
      break;
    case 'tick':
      playTone(ctx, 880, 0, 0.05, 'sine', 0.035);
      break;
  }
}
