// Web Audio synth effects for the projector. Everything is generated; no files.
let ctx = null;
let master = null;
let muted = localStorage.getItem('chatarras.muted') === '1';
const listeners = new Set();

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(ctx.destination);
  return ctx;
}

export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
  listeners.forEach((f) => f());
}
export const isRunning = () => !!ctx && ctx.state === 'running';
export const isMuted = () => muted;
export function onChange(f) { listeners.add(f); }
export function setMuted(m) {
  muted = !!m;
  localStorage.setItem('chatarras.muted', muted ? '1' : '0');
  if (master) master.gain.value = muted ? 0 : 0.9;
  listeners.forEach((f) => f());
}

function tone(freq, t0, dur, { type = 'square', vol = 0.18, slideTo = null, attack = 0.005 } = {}) {
  const c = ctx;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(t0, dur, { vol = 0.25, freq = 1200, q = 0.8, type = 'bandpass' } = {}) {
  const c = ctx;
  const n = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t0);
}

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

function play(fn) {
  const c = ensure();
  if (!c || muted || c.state !== 'running') return;
  try { fn(c.currentTime + 0.01); } catch { /* audio never breaks the screen */ }
}

export const sfx = {
  pop() { play((t) => { tone(420, t, 0.12, { type: 'sine', vol: 0.3, slideTo: 900 }); tone(1200, t + 0.08, 0.1, { type: 'triangle', vol: 0.15 }); }); },
  blip() { play((t) => tone(760, t, 0.08, { type: 'triangle', vol: 0.14, slideTo: 1000 })); },
  whoosh() { play((t) => noise(t, 0.45, { vol: 0.3, freq: 600, q: 0.6 })); },
  hit() { play((t) => { noise(t, 0.12, { vol: 0.45, freq: 900 }); tone(120, t, 0.14, { type: 'sawtooth', vol: 0.3, slideTo: 50 }); }); },
  tick() { play((t) => tone(1000, t, 0.06, { type: 'square', vol: 0.12 })); },
  go() { play((t) => { tone(NOTE(72), t, 0.25, { vol: 0.2 }); tone(NOTE(79), t + 0.12, 0.35, { vol: 0.2 }); }); },
  cheer(side = 0) { play((t) => { const b = side ? 74 : 71; [0, 4, 7].forEach((s, i) => tone(NOTE(b + s), t + i * 0.05, 0.16, { type: 'triangle', vol: 0.13 })); }); },
  drum(seconds = 1.4) {
    play((t) => {
      const n = Math.floor(seconds / 0.06);
      for (let i = 0; i < n; i++) noise(t + i * 0.06, 0.07, { vol: 0.1 + 0.2 * (i / n), freq: 300, q: 0.5, type: 'lowpass' });
    });
  },
  reveal() { play((t) => { noise(t, 0.3, { vol: 0.35, freq: 5000, q: 0.4, type: 'highpass' }); [0, 4, 7, 12].forEach((s, i) => tone(NOTE(72 + s), t + i * 0.07, 0.3, { type: 'triangle', vol: 0.18 })); }); },
  win() { play((t) => { [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => tone(NOTE(67 + s), t + i * 0.11, 0.22, { vol: 0.18 })); }); },
  fanfare() {
    play((t) => {
      const seq = [[0, 0.16], [0, 0.16], [0, 0.16], [5, 0.5], [3, 0.16], [3, 0.16], [3, 0.16], [7, 0.7]];
      let at = 0;
      seq.forEach(([s, d]) => { tone(NOTE(67 + s), t + at, d + 0.1, { vol: 0.2 }); tone(NOTE(55 + s), t + at, d + 0.1, { type: 'sawtooth', vol: 0.1 }); at += d + 0.04; });
      noise(t + at, 0.6, { vol: 0.25, freq: 6000, q: 0.4, type: 'highpass' });
    });
  },
  boxes() { play((t) => { [0, 7, 0, 7].forEach((s, i) => tone(NOTE(60 + s), t + i * 0.13, 0.18, { type: 'sawtooth', vol: 0.14 })); }); },
  crash() { play((t) => { noise(t, 0.5, { vol: 0.5, freq: 400, q: 0.4, type: 'lowpass' }); tone(90, t, 0.4, { type: 'sawtooth', vol: 0.3, slideTo: 40 }); }); },
};
