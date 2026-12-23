const MUTE_KEY = 'drinkz_sound_muted';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundMuted(): boolean {
  return localStorage.getItem(MUTE_KEY) === 'true';
}

export function setSoundMuted(muted: boolean): void {
  localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.06, delay = 0) {
  if (isSoundMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);

  gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
  gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + delay + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(ctx.currentTime + delay);
  osc.stop(ctx.currentTime + delay + duration + 0.02);
}

export function playConfirmSound() {
  playTone(520, 0.09, 'triangle', 0.05, 0);
  playTone(760, 0.12, 'triangle', 0.05, 0.07);
}

export function playRevealSound() {
  playTone(330, 0.14, 'sine', 0.06, 0);
  playTone(440, 0.14, 'sine', 0.06, 0.09);
  playTone(660, 0.22, 'sine', 0.07, 0.18);
}

export function playVoteSound() {
  playTone(600, 0.1, 'sine', 0.05, 0);
}

export function playVictorySound() {
  playTone(440, 0.14, 'triangle', 0.06, 0);
  playTone(554, 0.14, 'triangle', 0.06, 0.11);
  playTone(659, 0.16, 'triangle', 0.06, 0.22);
  playTone(880, 0.35, 'triangle', 0.07, 0.34);
}
