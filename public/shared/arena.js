// Shared fight renderer for "Choque de Chatarras": a cardboard stadium with spike walls,
// two marker-drawn machines, HP bars, interpolation between 10 Hz frames and every event FX.
// Used by the student screen (/) and the projector (/proyector).
//
// API (stable):
//   import { createArena, tokenSVG } from '/shared/arena.js?v=__V__';
//   const arena = createArena(el, {
//     a: { name, names, kids, cfg, look, len, hpMax, big },   // the server's fightStart side objects fit as they are
//     b: { ... },                                              // `kids` = [{name, hex, shape}] (optional, for tokens)
//     big: false,        // true on the projector: bigger numbers and pops
//     view: 'a' | 'b',   // which side is drawn on the LEFT (default 'a'). The student who is side 'b' passes 'b'.
//     onEvent(ev, ctx),  // optional: called for every sim event (used for sound). ctx = {leftSide, x}
//   });
//   arena.frame(frame)       // the server's `frame` message: {t, a:{x,hp,broken,flipped,superOn,...}, b:{...}, events}
//   arena.countdown(ms)      // draws 3-2-1-¡YA! over the next `ms` milliseconds (0 clears it)
//   arena.pop(text, kind)    // a big word; kind: 'good' | 'bad' | 'super' (default 'good')
//   arena.cheer(side)        // a drawn heart flies up on that side ('a' | 'b'); cosmetic, for spectators
//   arena.end({winner, reason})  // knocks the loser out and makes the winner jump
//   arena.destroy()          // stops the loop and clears `el`
// `el` should have a size (width at least); the arena fills it. It adds the class `arena` to `el` and loads
// arena.css and the machine CSS by itself. Sizes follow the width of `el` (via the --u CSS variable).
import { machineSVG, MACHINE_CSS } from '../game/draw.js?v=__V__';
import { wallAt, WALL_ZONE } from '../game/sim.js?v=__V__';

const INK = '#2A2833';
const FRAME_MS = 105; // interpolation window: a bit over one 100 ms tick
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let injected = false;
function injectStyles() {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  if (!document.getElementById('ch-machine-css')) {
    const st = document.createElement('style');
    st.id = 'ch-machine-css';
    st.textContent = MACHINE_CSS;
    document.head.appendChild(st);
  }
  if (!document.getElementById('ch-arena-css')) {
    const u = new URL('arena.css', import.meta.url);
    u.search = new URL(import.meta.url).search;
    const l = document.createElement('link');
    l.id = 'ch-arena-css';
    l.rel = 'stylesheet';
    l.href = u.href;
    document.head.appendChild(l);
  }
}

/**
 * ViewBox that crops the empty margins of machineSVG (which is drawn on a 300x244 canvas).
 * Tall machines (roof weapon, Torre, big boss) keep room above; mirrored ones shift in x.
 * Returns {vb, w, h}.
 */
export function machineCrop(cfg, { flip = false, big = false } = {}) {
  const tall = big || (cfg && ((cfg.techo && cfg.techo !== 'nada') || cfg.cuerpo === 'torre'));
  if (big) return { vb: '-40 -92 300 250', w: 300, h: 250 };
  const x0 = flip ? -46 : -14;
  const y0 = tall ? -62 : 4;
  return { vb: `${x0} ${y0} 280 ${158 - y0}`, w: 280, h: 158 - y0 };
}

/** The kid token: a circle, triangle or square in the kid's colour, as a small SVG string. */
export function tokenSVG(shape, color, size = 22) {
  const s = `fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"`;
  const inner =
    shape === 'triangulo' || shape === 'triangle'
      ? `<path d="M12 3 L22 21 L2 21 Z" ${s}/>`
      : shape === 'cuadrado' || shape === 'square'
        ? `<rect x="3.5" y="3.5" width="17" height="17" rx="2.5" ${s}/>`
        : `<circle cx="12" cy="12" r="9" ${s}/>`;
  return `<svg class="tk" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${inner}</svg>`;
}

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function crowdSVG() {
  const cols = ['#E5484D', '#3E7BFA', '#30A46C', '#FFC53D', '#8E4EC6', '#F76B15', '#E93D82', '#12A594'];
  let s = '';
  for (let i = 0; i < 34; i++) {
    const x = 14 + i * 29 + (i % 2) * 9;
    const y = 112 + (i % 2) * 14 + ((i * 7) % 5);
    const c = cols[(i * 5) % cols.length];
    s += `<g transform="translate(${x} ${y})"><path d="M-15 40 Q-15 10 0 10 Q15 10 15 40 Z" fill="${c}" stroke="${INK}" stroke-width="3"/>` +
      `<circle cx="0" cy="-2" r="13" fill="#FFE2B8" stroke="${INK}" stroke-width="3"/>` +
      `<circle cx="-4.5" cy="-4" r="1.8" fill="${INK}"/><circle cx="4.5" cy="-4" r="1.8" fill="${INK}"/>` +
      `<path d="M-5 3 Q0 8 5 3" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/></g>`;
  }
  let flags = `<path d="M0 22 Q500 70 1000 22" fill="none" stroke="${INK}" stroke-width="3"/>`;
  for (let i = 0; i < 17; i++) {
    const x = 28 + i * 58;
    const y = 22 + Math.sin((x / 1000) * Math.PI) * 33;
    flags += `<path d="M${x - 14} ${y} L${x + 14} ${y} L${x} ${y + 28} Z" fill="${cols[(i * 3) % cols.length]}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
  }
  return `<svg viewBox="0 0 1000 170" preserveAspectRatio="xMidYMin slice" aria-hidden="true">${s}${flags}</svg>`;
}

function wallSVG() {
  let t = '';
  for (let i = 0; i < 9; i++) t += `<path d="M0 ${i * 11 + 1} L20 ${i * 11 + 6} L0 ${i * 11 + 10.5} Z" fill="#cfcad6" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`;
  return `<svg viewBox="0 0 20 100" preserveAspectRatio="none" aria-hidden="true"><rect x="-4" y="0" width="5" height="100" fill="#8d8a99"/>${t}</svg>`;
}

const heartSVG = (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 21 C3 14 2 8 6 5.5 C9 4 11 5.5 12 7.5 C13 5.5 15 4 18 5.5 C22 8 21 14 12 21 Z" fill="${c}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/></svg>`;

export function createArena(el, opts = {}) {
  injectStyles();
  const view = opts.view === 'b' ? 'b' : 'a';
  const leftSide = view;
  const rightSide = view === 'a' ? 'b' : 'a';
  el.classList.add('arena');
  if (opts.big) el.classList.add('big');
  el.innerHTML =
    `<div class="ar-back"><div class="ar-crowd">${crowdSVG()}</div><div class="ar-floor"></div></div>` +
    `<div class="ar-wall l">${wallSVG()}</div><div class="ar-wall r">${wallSVG()}</div>` +
    `<div class="ar-hud"></div><div class="ar-world"></div><div class="ar-fx"></div><div class="ar-count"></div>`;
  const hud = el.querySelector('.ar-hud');
  const world = el.querySelector('.ar-world');
  const fx = el.querySelector('.ar-fx');
  const countEl = el.querySelector('.ar-count');
  const wallEls = { l: el.querySelector('.ar-wall.l'), r: el.querySelector('.ar-wall.r') };

  const sides = {};
  for (const s of [leftSide, rightSide]) {
    const info = opts[s] || {};
    const isLeft = s === leftSide;
    const flip = (s === 'b') !== (view === 'b');
    const wrap = document.createElement('div');
    wrap.className = `ar-m ${isLeft ? 'left' : 'right'}`;
    wrap.innerHTML = '<div class="ar-mi"></div>';
    world.appendChild(wrap);
    const tokens = (info.kids || []).map((k) => tokenSVG(k.shape, k.hex || k.color, 26)).join('');
    const box = document.createElement('div');
    box.className = `ar-hp ${isLeft ? 'left' : 'right'}`;
    box.innerHTML = `<div class="ar-name">${tokens}<b>${esc(info.name || (info.names || []).join(', ') || '')}</b></div><div class="ar-bar"><i></i></div>`;
    hud.appendChild(box);
    sides[s] = {
      s, info, isLeft, flip, wrap, inner: wrap.firstChild, bar: box.querySelector('.ar-bar i'), box,
      len: info.len || 22, hpMax: info.hpMax || 1, hpSeen: 1,
      x: s === 'a' ? 20 : 80, from: s === 'a' ? 20 : 80, to: s === 'a' ? 20 : 80,
      key: '', last: null,
    };
  }
  const dx = (s, x) => (view === 'b' ? 100 - x : x); // display x from sim x (same for both sides)
  let t0 = performance.now();
  let raf = 0;
  let dead = false;
  let lastPop = 0;
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };

  const tallArena = ['a', 'b'].some((q) => machineCrop(opts[q] && opts[q].cfg, { big: !!(opts[q] && opts[q].big) }).h > 160);
  function layout() {
    const r = el.getBoundingClientRect();
    const W = r.width || 800;
    const H = r.height || W / 2.5;
    el.style.setProperty('--u', `${W / 100}px`);
    const maxLen = Math.max(sides.a.len, sides.b.len, 18);
    const byW = (1.95 * W) / 100; // px per length unit: a body is a bit narrower than its physical length
    const ch = tallArena ? 220 : 154;
    const byH = (H * 0.64 * 280) / ch / maxLen;
    el.style.setProperty('--pxlen', `${Math.min(byW, byH).toFixed(2)}px`);
    for (const S of Object.values(sides)) S.wrap.style.setProperty('--len', S.len);
  }
  layout();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
  if (ro) ro.observe(el);

  function drawSide(S, f) {
    const key = [(f.broken || []).join('.'), f.flipped ? 1 : 0, f.superOn ? 1 : 0].join('|');
    if (key === S.key) return;
    S.key = key;
    const big = !!S.info.big;
    const svg = machineSVG(S.info.cfg, S.info.look || {}, {
      flip: S.flip, broken: f.broken || [], flipped: !!f.flipped, superOn: !!f.superOn, big,
    });
    const crop = machineCrop(S.info.cfg, { flip: S.flip, big });
    S.inner.innerHTML = svg.replace(/viewBox="[^"]+"/, `viewBox="${crop.vb}"`);
    S.inner.classList.toggle('flipped', !!f.flipped);
  }
  drawSide(sides.a, { broken: [] });
  drawSide(sides.b, { broken: [] });
  place();

  function place() {
    for (const S of Object.values(sides)) {
      S.wrap.style.left = `${dx(S.s, S.x)}%`;
    }
  }

  function loop() {
    if (dead) return;
    const a = Math.min(1, (performance.now() - t0) / FRAME_MS);
    for (const S of Object.values(sides)) S.x = S.from + (S.to - S.from) * a;
    place();
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  // ---------------------------------------------------------------- fx helpers
  function addFx(node, ms) {
    fx.appendChild(node);
    later(() => node.remove(), ms);
    return node;
  }
  function popAt(text, kind = 'good', force = false) {
    const nowT = performance.now();
    if (!force && nowT - lastPop < 520) return;
    lastPop = nowT;
    const p = document.createElement('div');
    p.className = `ar-pop ${kind}`;
    p.textContent = text;
    addFx(p, 1150);
  }
  function shake() {
    if (REDUCED) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    later(() => el.classList.remove('shake'), 380);
  }
  function sparks(xPct, yPct, n = 8, kind = '') {
    if (REDUCED) n = 3;
    for (let i = 0; i < n; i++) {
      const sp = document.createElement('i');
      sp.className = `ar-spark ${kind}`;
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.6;
      const d = 3 + Math.random() * 4;
      sp.style.cssText = `left:${xPct}%;top:${yPct}%;--dx:${(Math.cos(ang) * d).toFixed(2)};--dy:${(Math.sin(ang) * d * 0.8).toFixed(2)}`;
      addFx(sp, 600);
    }
  }
  function dmgNumber(S, dmg, big, thorn) {
    const n = document.createElement('b');
    n.className = `ar-dmg${big ? ' big' : ''}${thorn ? ' thorn' : ''}`;
    n.textContent = `-${Math.max(1, Math.round(dmg))}`;
    n.style.left = `${dx(S.s, S.x) + (Math.random() * 6 - 3)}%`;
    addFx(n, 900);
  }
  function hurt(S) {
    const cls = S.isLeft ? 'hit-l' : 'hit-r';
    S.inner.classList.remove('hit-l', 'hit-r');
    void S.inner.offsetWidth;
    S.inner.classList.add(cls);
    later(() => S.inner.classList.remove(cls), 330);
  }
  function hop(S) {
    S.inner.classList.remove('hop');
    void S.inner.offsetWidth;
    S.inner.classList.add('hop');
    later(() => S.inner.classList.remove('hop'), 520);
  }
  function flyPart(S, slot) {
    const g = S.inner.querySelector(`.p-${slot}`);
    const svg = S.inner.querySelector('svg');
    if (!g || !svg || !g.innerHTML.trim()) return;
    const wrap = document.createElement('div');
    wrap.className = 'ar-fly';
    const r = S.wrap.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    wrap.style.left = `${r.left - er.left}px`;
    wrap.style.top = `${r.top - er.top}px`;
    wrap.style.width = `${r.width}px`;
    wrap.style.height = `${r.height}px`;
    const dir = S.isLeft ? -1 : 1;
    wrap.style.setProperty('--fx', `${dir * (80 + Math.random() * 90)}px`);
    wrap.style.setProperty('--rot', `${dir * (360 + Math.random() * 360)}deg`);
    const ns = 'http://www.w3.org/2000/svg';
    const out = document.createElementNS(ns, 'svg');
    out.setAttribute('viewBox', svg.getAttribute('viewBox'));
    out.setAttribute('class', 'mach');
    out.setAttribute('aria-hidden', 'true');
    const flipG = svg.querySelector('g.mirror');
    const holder = document.createElementNS(ns, 'g');
    if (flipG) holder.setAttribute('transform', flipG.getAttribute('transform'));
    holder.appendChild(g.cloneNode(true));
    out.appendChild(holder);
    wrap.appendChild(out);
    addFx(wrap, 1300);
  }

  function handleEvent(ev, f) {
    const tgt = sides[ev.target];
    const who = sides[ev.who];
    const mid = (sides.a.x + sides.b.x) / 2;
    const midD = dx('a', mid);
    if (opts.onEvent) {
      try {
        opts.onEvent(ev, { leftSide, x: midD });
      } catch {}
    }
    switch (ev.type) {
      case 'hit': {
        if (!tgt) break;
        const big = ev.dmg >= 5;
        sparks(midD, 56, big ? 12 : 7, big ? 'big' : '');
        dmgNumber(tgt, ev.dmg, big, ev.thorn);
        hurt(tgt);
        if (big) shake();
        if (ev.thorn) popAt('¡Pinchos!', 'bad');
        break;
      }
      case 'off':
        if (tgt) {
          flyPart(tgt, ev.slot);
          popAt('¡Se cayó una pieza!', 'bad', true);
          sparks(dx(tgt.s, tgt.x), 52, 10, 'big');
          shake();
        }
        break;
      case 'super':
        if (who) {
          popAt('¡SÚPER!', 'super', true);
          shake();
          sparks(dx(who.s, who.x), 50, 14, 'gold');
        }
        break;
      case 'wall':
        if (tgt) {
          const wl = dx(tgt.s, tgt.x) < 50 ? wallEls.l : wallEls.r;
          wl.classList.remove('flash');
          void wl.offsetWidth;
          wl.classList.add('flash');
          sparks(dx(tgt.s, tgt.x) < 50 ? 4 : 96, 60, 6);
          dmgNumber(tgt, ev.dmg, false, true);
          hurt(tgt);
          popAt('¡Contra los pinchos!', 'bad');
        }
        break;
      case 'flip':
        if (tgt) {
          popAt('¡Lo dio vuelta!', 'good', true);
          hop(tgt);
          shake();
          sparks(midD, 56, 9, 'big');
        }
        break;
      case 'grab':
        popAt('¡Lo agarró!', 'good');
        sparks(midD, 56, 6);
        break;
      case 'ram':
        popAt('¡Embestida!', 'good', true);
        shake();
        sparks(midD, 56, 12, 'big');
        if (tgt) {
          dmgNumber(tgt, ev.dmg, true);
          hurt(tgt);
        }
        break;
      case 'bounce':
        popAt('¡Boing!', 'good');
        break;
      case 'pull':
        popAt('¡Lo atrae!', 'good');
        break;
      case 'blow':
        popAt('¡Soplido!', 'good');
        break;
      case 'hop':
        if (who) hop(who);
        popAt('¡Saltó!', 'good');
        break;
      case 'miss':
        popAt('¡Falló!', 'good');
        break;
      case 'ko':
        shake();
        break;
      default:
    }
    void f;
  }

  const api = {
    frame(f) {
      if (dead || !f) return;
      t0 = performance.now();
      if (typeof f.t === 'number') {
        const shift = `${(wallAt(f.t) - WALL_ZONE).toFixed(2)}%`;
        wallEls.l.style.left = shift;
        wallEls.r.style.right = shift;
      }
      // Events first: a part that just broke is still in the DOM and flies away from it.
      for (const ev of f.events || []) handleEvent(ev, f);
      for (const s of ['a', 'b']) {
        const S = sides[s];
        const fs = f[s];
        if (!fs) continue;
        S.from = S.x;
        S.to = fs.x;
        if (fs.len) S.len = fs.len;
        if (fs.hpMax) S.hpMax = fs.hpMax;
        S.hpSeen = Math.max(S.hpSeen, fs.hp);
        const max = S.hpMax > 1 ? S.hpMax : S.hpSeen;
        const ratio = Math.max(0, Math.min(1, fs.hp / (max || 1)));
        S.bar.style.width = `${(ratio * 100).toFixed(1)}%`;
        S.bar.className = ratio > 0.5 ? '' : ratio > 0.25 ? 'mid' : 'low';
        drawSide(S, fs);
        S.wrap.classList.toggle('grabbed', !!fs.grabbed);
        S.wrap.classList.toggle('boost', !!fs.boost);
        S.last = fs;
      }
      layout();
    },
    countdown(ms) {
      countEl.textContent = '';
      countEl.className = 'ar-count';
      if (!ms || ms <= 0) return;
      const steps = [];
      const total = Math.max(ms, 1);
      const per = total / 3;
      for (let i = 0; i < 3; i++) steps.push([3 - i, i * per]);
      const show = (txt, go) => {
        countEl.textContent = txt;
        countEl.className = `ar-count on${go ? ' go' : ''}`;
        void countEl.offsetWidth;
        countEl.classList.add('tick');
      };
      for (const [n, at] of steps) later(() => show(String(n), false), at);
      later(() => show('¡YA!', true), total);
      later(() => (countEl.className = 'ar-count'), total + 800);
    },
    pop: (text, kind) => popAt(text, kind || 'good', true),
    cheer(side) {
      const S = sides[side === 'b' ? 'b' : 'a'];
      const h = document.createElement('div');
      h.className = 'ar-heart';
      h.innerHTML = heartSVG(S.s === 'a' ? '#FF7B8A' : '#7BB3FF');
      h.style.left = `${(S.isLeft ? 18 : 82) + (Math.random() * 12 - 6)}%`;
      addFx(h, 1400);
    },
    end({ winner } = {}) {
      if (dead) return;
      for (const S of Object.values(sides)) {
        S.inner.classList.remove('hit-l', 'hit-r', 'hop');
        if (winner && S.s !== winner) S.inner.classList.add('ko');
        else if (winner) S.inner.classList.add('win');
      }
      popAt(winner ? '¡K.O.!' : '¡Empate!', 'super', true);
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      for (const id of timers) clearTimeout(id);
      timers.clear();
      el.innerHTML = '';
      el.classList.remove('arena', 'big', 'shake');
    },
  };
  return api;
}
