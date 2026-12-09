// Web Audio synth sounds and speech for the student screen. No audio files.
const KEY = 'chatarras.muted';
let ctx = null;
let master = null;
let muted = false;
try {
  muted = localStorage.getItem(KEY) === '1';
} catch {}

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function isMuted() {
  return muted;
}
export function setMuted(m) {
  muted = !!m;
  try {
    localStorage.setItem(KEY, muted ? '1' : '0');
  } catch {}
  if (muted && 'speechSynthesis' in window) speechSynthesis.cancel();
}
/** Call from any first user gesture so the browser lets audio start. */
export function unlock() {
  ac();
}

function tone({ f = 440, to = null, t = 0.15, type = 'sine', vol = 0.25, at = 0 }) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + t);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + t + 0.03);
}

function noise({ t = 0.15, vol = 0.25, at = 0, hp = 600, lp = 9000 }) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + at;
  const len = Math.max(1, Math.floor(c.sampleRate * t));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = buf;
  const h = c.createBiquadFilter();
  h.type = 'highpass';
  h.frequency.value = hp;
  const l = c.createBiquadFilter();
  l.type = 'lowpass';
  l.frequency.value = lp;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  s.connect(h).connect(l).connect(g).connect(master);
  s.start(t0);
}

const gate = {};
function once(name, ms, fn) {
  const n = performance.now();
  if (gate[name] && n - gate[name] < ms) return;
  gate[name] = n;
  fn();
}

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export const sfx = {
  click: () => tone({ f: 620, to: 880, t: 0.07, type: 'triangle', vol: 0.2 }),
  tab: () => tone({ f: 400, to: 520, t: 0.06, type: 'triangle', vol: 0.16 }),
  pick() {
    tone({ f: 520, to: 780, t: 0.09, type: 'square', vol: 0.12 });
    tone({ f: 780, to: 1040, t: 0.1, type: 'triangle', vol: 0.14, at: 0.07 });
  },
  nope: () => tone({ f: 200, to: 140, t: 0.18, type: 'sawtooth', vol: 0.15 }),
  press() {
    tone({ f: 300, to: 520, t: 0.08, type: 'square', vol: 0.14 });
  },
  ready() {
    [60, 64, 67].forEach((n, i) => tone({ f: NOTE(n), t: 0.14, type: 'triangle', vol: 0.2, at: i * 0.07 }));
  },
  tick: () => tone({ f: 520, t: 0.12, type: 'square', vol: 0.18 }),
  go() {
    tone({ f: 880, t: 0.35, type: 'square', vol: 0.2 });
    tone({ f: 1320, t: 0.35, type: 'triangle', vol: 0.15 });
  },
  hit: () => once('hit', 60, () => {
    noise({ t: 0.09, vol: 0.28, hp: 300, lp: 3000 });
    tone({ f: 180, to: 80, t: 0.1, type: 'square', vol: 0.18 });
  }),
  bighit: () => once('bighit', 120, () => {
    noise({ t: 0.25, vol: 0.4, hp: 100, lp: 1800 });
    tone({ f: 120, to: 40, t: 0.3, type: 'sawtooth', vol: 0.3 });
  }),
  saw: () => once('saw', 90, () => {
    noise({ t: 0.12, vol: 0.18, hp: 2500, lp: 9000 });
    tone({ f: 900, to: 1500, t: 0.1, type: 'sawtooth', vol: 0.07 });
  }),
  wall: () => once('wall', 150, () => tone({ f: 260, to: 120, t: 0.2, type: 'square', vol: 0.2 })),
  off() {
    noise({ t: 0.3, vol: 0.35, hp: 400, lp: 4000 });
    tone({ f: 700, to: 90, t: 0.5, type: 'triangle', vol: 0.22 });
  },
  flip() {
    tone({ f: 300, to: 900, t: 0.3, type: 'triangle', vol: 0.22 });
    tone({ f: 900, to: 200, t: 0.3, type: 'triangle', vol: 0.18, at: 0.3 });
  },
  boom() {
    noise({ t: 0.5, vol: 0.45, hp: 60, lp: 1200 });
    tone({ f: 90, to: 30, t: 0.5, type: 'sine', vol: 0.4 });
  },
  super() {
    noise({ t: 0.7, vol: 0.22, hp: 400, lp: 7000 });
    tone({ f: 200, to: 1600, t: 0.6, type: 'sawtooth', vol: 0.18 });
    tone({ f: 400, to: 2400, t: 0.6, type: 'triangle', vol: 0.14, at: 0.05 });
  },
  boxShake() {
    for (let i = 0; i < 6; i++) {
      tone({ f: 140 + (i % 2) * 40, t: 0.07, type: 'square', vol: 0.18, at: i * 0.1 });
      noise({ t: 0.05, vol: 0.12, at: i * 0.1, hp: 800 });
    }
  },
  reveal() {
    noise({ t: 0.5, vol: 0.2, hp: 1500, lp: 9000 });
    [67, 72, 76, 79, 84].forEach((n, i) => tone({ f: NOTE(n), t: 0.3, type: 'triangle', vol: 0.2, at: 0.05 + i * 0.09 }));
  },
  part() {
    tone({ f: 500, to: 1200, t: 0.25, type: 'triangle', vol: 0.2 });
    tone({ f: 1200, t: 0.2, type: 'sine', vol: 0.15, at: 0.2 });
  },
  unlock() {
    [60, 64, 67, 72, 76, 79].forEach((n, i) => tone({ f: NOTE(n), t: 0.25, type: 'square', vol: 0.12, at: i * 0.08 }));
  },
  win() {
    [60, 60, 60, 64, 67, 64, 67, 72].forEach((n, i) => tone({ f: NOTE(n), t: i === 7 ? 0.6 : 0.16, type: 'square', vol: 0.15, at: i * 0.13 }));
    [48, 55, 60].forEach((n, i) => tone({ f: NOTE(n), t: 0.9, type: 'triangle', vol: 0.15, at: 0.9 + i * 0.02 }));
  },
  lose() {
    [67, 64, 60, 55].forEach((n, i) => tone({ f: NOTE(n), t: 0.3, type: 'triangle', vol: 0.2, at: i * 0.22 }));
  },
  challenge() {
    for (let i = 0; i < 4; i++) {
      tone({ f: 880, t: 0.14, type: 'square', vol: 0.18, at: i * 0.3 });
      tone({ f: 660, t: 0.14, type: 'square', vol: 0.18, at: i * 0.3 + 0.15 });
    }
  },
  cheer() {
    noise({ t: 0.3, vol: 0.12, hp: 1200 });
    tone({ f: 700, to: 1000, t: 0.12, type: 'triangle', vol: 0.15 });
  },
  event(ev) {
    switch (ev.type) {
      case 'hit':
        if (ev.dmg >= 5) this.bighit();
        else if (ev.partId === 'sierra' || ev.partId === 'helice') this.saw();
        else this.hit();
        break;
      case 'off': this.off(); break;
      case 'super': this.super(); break;
      case 'wall': this.wall(); break;
      case 'flip': this.flip(); break;
      case 'ram': this.boom(); break;
      case 'ko': this.boom(); break;
      case 'grab': case 'pull': case 'blow': case 'bounce': this.press(); break;
      default:
    }
  },
};

// ---------------------------------------------------------------- speech

let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const vs = speechSynthesis.getVoices();
  return vs.find((v) => /es[-_]AR/i.test(v.lang)) || vs.find((v) => /^es[-_](MX|US|419)/i.test(v.lang)) || vs.find((v) => /^es/i.test(v.lang)) || null;
}
if ('speechSynthesis' in window) {
  speechSynthesis.addEventListener?.('voiceschanged', () => (voice = pickVoice()));
}

/** Reads a short instruction aloud (es-AR when the device has the voice). */
export function say(text) {
  if (!text || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    voice = voice || pickVoice();
    u.lang = voice ? voice.lang : 'es-AR';
    if (voice) u.voice = voice;
    u.rate = 0.92;
    u.pitch = 1.1;
    speechSynthesis.speak(u);
  } catch {}
}
