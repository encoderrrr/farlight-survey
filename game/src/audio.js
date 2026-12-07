// audio.js — every sound is synthesized with WebAudio: thrust rumble,
// scan pings, discovery chimes, landing thuds and a quiet star-pad.
// No audio files, nothing loaded from anywhere.

let ctx = null;
let master = null;
let muted = false;
let thrustNodes = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  startStarPad();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function tone(freq, dur, type = 'sine', gain = 0.18, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, gain = 0.2, filterFreq = 800, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

// A slow two-oscillator pad that sits under everything, very quiet.
function startStarPad() {
  const g = ctx.createGain();
  g.gain.value = 0.028;
  g.connect(master);
  for (const f of [110, 164.8, 220.5]) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = f;
    osc.connect(g);
    osc.start();
  }
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.012;
  lfo.connect(lfoGain).connect(g.gain);
  lfo.start();
}

// Continuous filtered noise while the engine burns; level follows thrust.
export function setThrustLevel(level) {
  if (!ctx) return;
  if (level > 0.02 && !thrustNodes) {
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(filter).connect(g).connect(master);
    src.start();
    thrustNodes = { src, g, filter };
  }
  if (thrustNodes) {
    const target = muted ? 0 : Math.min(0.16, level * 0.16);
    thrustNodes.g.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
    thrustNodes.filter.frequency.setTargetAtTime(360 + level * 700, ctx.currentTime, 0.1);
  }
}

export const sfx = {
  scanPing() { tone(880, 0.5, 'sine', 0.14, 1320); tone(1760, 0.35, 'sine', 0.05, null, 0.12); },
  scanAnswer() { tone(660, 0.18, 'triangle', 0.16); tone(990, 0.28, 'triangle', 0.16, null, 0.14); },
  discovery() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, null, i * 0.11)); },
  pickup() { tone(1175, 0.16, 'sine', 0.14, 1568); },
  clank() { noiseBurst(0.14, 0.22, 1400); tone(180, 0.2, 'square', 0.05, 90); },
  thud() { noiseBurst(0.3, 0.3, 300); tone(64, 0.4, 'sine', 0.25, 38); },
  alarm() { tone(740, 0.16, 'square', 0.07); tone(740, 0.16, 'square', 0.07, null, 0.22); },
  dock() { tone(392, 0.3, 'triangle', 0.16); tone(587, 0.45, 'triangle', 0.16, null, 0.16); },
  coin() { tone(1319, 0.12, 'square', 0.06); tone(1760, 0.3, 'square', 0.06, null, 0.09); },
  denied() { tone(220, 0.22, 'sawtooth', 0.07, 160); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.7, 'triangle', 0.17, null, i * 0.14)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.7, 'triangle', 0.15, null, i * 0.2)); },
};
