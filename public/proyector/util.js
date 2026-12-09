// Small helpers shared by the projector views: keyed lists, feed, confetti, arena host, time.
import { esc, machine } from './art.js?v=__V__';
import { machineSVG } from '../game/draw.js?v=__V__';

export const $ = (sel, root = document) => root.querySelector(sel);

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/** Keep `parent`'s children in step with `items`, reusing nodes by key. */
export function sync(parent, items, keyFn, make, update) {
  const have = new Map();
  for (const el of parent.children) have.set(el.dataset.k, el);
  items.forEach((it, i) => {
    const k = String(keyFn(it));
    let el = have.get(k);
    if (el) have.delete(k);
    else {
      el = make(it);
      el.dataset.k = k;
      el._isNew = true;
    }
    if (update) update(el, it);
    if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] || null);
  });
  for (const el of have.values()) el.remove();
}

/** Set innerHTML only when the signature changed (keeps animations running). */
export function setHTML(el, sig, html) {
  if (el._sig === sig) return false;
  el._sig = sig;
  el.innerHTML = html;
  return true;
}

export const fmtClock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function confetti(root, n = 90) {
  if (reduced()) return;
  const box = h('<div class="confetti"></div>');
  const colors = ['#E5484D', '#3E7BFA', '#30A46C', '#FFD23F', '#fff', '#B26BFF'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--dx', (Math.random() * 16 - 8) + 'rem');
    p.style.setProperty('--rot', Math.floor(360 + Math.random() * 720) + 'deg');
    p.style.animationDuration = 3 + Math.random() * 3 + 's';
    p.style.animationDelay = Math.random() * 2.5 + 's';
    if (i % 3 === 0) p.style.borderRadius = '50%';
    box.appendChild(p);
  }
  root.appendChild(box);
  setTimeout(() => box.remove(), 9000);
}

// ---------------------------------------------------------------- feed

const FEED_KIND = { box: 'box', unlock: 'win', torneo: 'win', join: '', phase: '', info: '' };

export function feedBlock(title = 'Lo que pasa') {
  const el = h(`<div class="card feed"><div class="sec">${esc(title)}</div><ul></ul></div>`);
  const ul = el.querySelector('ul');
  let lastId = -1;
  let first = true;
  return {
    el,
    update(feed, { onNew } = {}) {
      const items = [...(feed || [])].reverse().slice(0, 14);
      const maxId = items.reduce((m, f) => Math.max(m, f.id), -1);
      const fresh = new Set(items.filter((f) => f.id > lastId).map((f) => f.id));
      sync(ul, items, (f) => f.id, (f) => h(`<li class="k-${esc(f.kind)} ${FEED_KIND[f.kind] || ''}">${esc(f.text)}</li>`), (li, f) => { const isNew = fresh.has(f.id) && !first; li.classList.toggle('new', isNew); if (isNew) setTimeout(() => li.classList.remove('new'), 3500); });
      if (!items.length && !ul.querySelector('.none')) ul.innerHTML = '<li class="none">Todavía no pasó nada.</li>';
      if (items.length) ul.querySelector('.none')?.remove();
      if (!first && fresh.size && onNew) onNew([...fresh].length, items.filter((f) => fresh.has(f.id)));
      lastId = Math.max(lastId, maxId);
      first = false;
    },
  };
}

// ---------------------------------------------------------------- arena host

let arenaMod = null;
export async function loadArena() {
  try {
    arenaMod = await Promise.race([
      import('../shared/arena.js?v=__V__'),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2500)),
    ]);
  } catch {
    arenaMod = null;
  }
  return !!arenaMod;
}

/** A shared arena in `el` for fightStart payload `f`; falls back to a still picture when the module is missing. */
export function makeArena(el, f, { big = false, onEvent = null } = {}) {
  if (arenaMod && arenaMod.createArena) {
    try {
      const arena = arenaMod.createArena(el, { a: f.a, b: f.b, big, onEvent });
      if (f.countdownMs > 0 && arena.countdown) arena.countdown(f.countdownMs);
      return arena;
    } catch (e) {
      console.warn('arena failed', e);
    }
  }
  el.innerHTML = `<div class="stillfight">${machineSVG(f.a.cfg, f.a.look, {})}${machineSVG(f.b.cfg, f.b.look, { flip: true })}</div>`;
  return { frame() {}, end() {}, destroy() { el.innerHTML = ''; } };
}

export const teamName = (t) => (t ? t.name || (t.names || []).join(', ') : '');
export { machine };

/** Columns for a grid of n cards, so a few cards grow big and many cards still fit. */
export function colsFor(n) {
  return n <= 5 ? Math.max(n, 3) : n <= 8 ? 4 : n <= 15 ? 5 : n <= 24 ? 6 : 8;
}
