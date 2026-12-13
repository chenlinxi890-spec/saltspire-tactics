// Saltspire Tactics — tiny WebAudio sound kit. No audio files: every cue is
// a short synthesized tone or noise burst, created on the first user gesture
// so the browser's autoplay rules are honoured. M toggles mute.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, gain = 0.1, delay = 0) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const amp = ac.createGain();
  amp.gain.value = gain;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.06); },
  step() { noise(0.05, 0.03); },
  move() { tone(330, 0.12, 'triangle', 0.05, 440); },
  swing() { noise(0.14, 0.09); tone(220, 0.12, 'sawtooth', 0.04, 90); },
  shot() { tone(980, 0.16, 'square', 0.045, 320); },
  hit() { noise(0.16, 0.13); tone(140, 0.18, 'sine', 0.14, 60); },
  crit() { tone(880, 0.1, 'square', 0.07); tone(1320, 0.16, 'square', 0.07, null, 0.08); },
  miss() { noise(0.12, 0.05); tone(520, 0.14, 'sine', 0.05, 260); },
  heal() { tone(523, 0.16, 'sine', 0.08); tone(784, 0.22, 'sine', 0.08, null, 0.1); },
  guard() { tone(196, 0.25, 'triangle', 0.11); tone(294, 0.25, 'triangle', 0.08, null, 0.05); },
  lightning() { noise(0.3, 0.14); tone(1600, 0.28, 'sawtooth', 0.05, 120); },
  death() { tone(320, 0.4, 'triangle', 0.11, 55); },
  turn() { tone(440, 0.09, 'triangle', 0.06); tone(587, 0.12, 'triangle', 0.06, null, 0.07); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.1, null, i * 0.13)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.1, null, i * 0.16)); },
};
