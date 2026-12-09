// Small DOM and drawing helpers for the student screen. All icons are inline SVG: no emojis.
import { tokenSVG, machineCrop } from '../shared/arena.js?v=__V__';
import { machineSVG } from '../game/draw.js?v=__V__';

export { tokenSVG };
export const INK = '#2A2833';

export const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const KID_COLORS = { rojo: '#E5484D', azul: '#3E7BFA', verde: '#30A46C' };
export const KID_SHAPE_NAMES = { circulo: 'Rojo', triangulo: 'Azul', cuadrado: 'Verde' };
export const FALLBACK_KIDS = [
  { color: 'rojo', hex: '#E5484D', shape: 'circulo', key: 'A' },
  { color: 'azul', hex: '#3E7BFA', shape: 'triangulo', key: 'L' },
  { color: 'verde', hex: '#30A46C', shape: 'cuadrado', key: 'B' },
];

export const token = (kid, size = 22) => tokenSVG(kid.shape, kid.hex, size);
export const kidTag = (kid, size = 22) => `<span class="kt" style="--kc:${kid.hex}">${token(kid, size)}<b>${esc(kid.name)}</b></span>`;

/** A machine drawn with tighter margins, so it looks big in its box. */
export function machine(cfg, look, opts = {}) {
  const big = opts.big || (look && look.big);
  const s = machineSVG(cfg, look, opts);
  const crop = machineCrop(cfg, { flip: !!opts.flip, big: !!big });
  return s.replace(/viewBox="[^"]+"/, `viewBox="${crop.vb}"`);
}

const S = (inner, vb = '0 0 24 24', cls = 'ic') => `<svg class="${cls}" viewBox="${vb}" aria-hidden="true">${inner}</svg>`;
const st = `fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"`;

export const ICONS = {
  speaker: S(`<path d="M4 9 H8 L13 5 V19 L8 15 H4 Z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M16 9 Q18.5 12 16 15 M18.5 6.5 Q23 12 18.5 17.5" ${st}/>`),
  soundOn: S(`<path d="M3 9 H7 L12 5 V19 L7 15 H3 Z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M15 9 Q17.5 12 15 15 M17.5 6.5 Q22 12 17.5 17.5" ${st}/>`),
  soundOff: S(`<path d="M3 9 H7 L12 5 V19 L7 15 H3 Z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M16 9 L22 15 M22 9 L16 15" ${st}/>`),
  lock: S(`<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" fill="#FFC53D" stroke="${INK}" stroke-width="2.4"/><path d="M8 10.5 V8 A4 4 0 0 1 16 8 V10.5" ${st}/><circle cx="12" cy="15.5" r="1.6" fill="${INK}"/>`),
  check: S(`<path d="M4 12.5 L9.5 18 L20 6" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 12.5 L9.5 18 L20 6" fill="none" stroke="#30A46C" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`),
  key: S(`<circle cx="8" cy="12" r="5" fill="#FFC53D" stroke="${INK}" stroke-width="2.4"/><circle cx="8" cy="12" r="1.6" fill="${INK}"/><path d="M13 12 H22 M18 12 V16 M21.5 12 V15" ${st}/>`),
  keyOff: S(`<circle cx="8" cy="12" r="5" fill="#fff" stroke="${INK}" stroke-width="2" stroke-dasharray="3 3" opacity=".45"/><path d="M13 12 H22" fill="none" stroke="${INK}" stroke-width="2" opacity=".35"/>`),
  box: S(`<path d="M3 8 L12 4 L21 8 V18 L12 21 L3 18 Z" fill="#D9A55F" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M3 8 L12 12 L21 8 M12 12 V21" ${st}/><path d="M7.5 6 L16.5 10" stroke="#FFE14D" stroke-width="3" stroke-linecap="round"/>`),
  cup: S(`<path d="M7 4 H17 V10 A5 5 0 0 1 7 10 Z" fill="#FFC53D" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M7 6 H3.5 Q3.5 11 7.5 11.5 M17 6 H20.5 Q20.5 11 16.5 11.5" ${st}/><path d="M12 15 V18 M8 20 H16" ${st}/>`),
  star: S(`<path d="M12 3 L14.6 9 L21 9.5 L16.2 13.7 L17.8 20 L12 16.6 L6.2 20 L7.8 13.7 L3 9.5 L9.4 9 Z" fill="#FFE14D" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`),
  heart: S(`<path d="M12 21 C3 14 2 8 6 5.5 C9 4 11 5.5 12 7.5 C13 5.5 15 4 18 5.5 C22 8 21 14 12 21 Z" fill="#FF7B8A" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`),
  swords: S(`<path d="M4 4 L14 14 M20 4 L10 14" ${st}/><path d="M12.5 15.5 L16 19 M11.5 15.5 L8 19" ${st}/>`),
  mark: S(`<path d="M8.5 9 Q8.5 5 12 5 Q15.5 5 15.5 8.5 Q15.5 11 12 12.5 V14.5" ${st}/><circle cx="12" cy="19" r="1.5" fill="${INK}"/>`),
  trophy: S(`<path d="M7 3 H17 V10 A5 5 0 0 1 7 10 Z" fill="#FFC53D" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M7 5 H3 Q3 11 7.5 11.5 M17 5 H21 Q21 11 16.5 11.5" ${st}/><path d="M12 15 V18 M8 20.5 H16" ${st}/>`),
  rest: S(`<circle cx="12" cy="12" r="8" fill="#fff" stroke="${INK}" stroke-width="2.2"/><path d="M12 7 V12 L15.5 14" ${st}/>`),
};

/** Drawn cardboard box for the surprise screen. */
export function boxArt(cls = '') {
  return `<svg class="boxart ${cls}" viewBox="0 0 220 200" aria-hidden="true">
  <ellipse cx="110" cy="186" rx="84" ry="9" fill="${INK}" opacity=".16"/>
  <path d="M26 66 L110 30 L194 66 L194 160 L110 184 L26 160 Z" fill="#D9A55F" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
  <path d="M26 66 L110 104 L194 66" fill="#EBC27D" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
  <path d="M110 104 V184" stroke="${INK}" stroke-width="5"/>
  <path d="M80 44 L152 76 L152 100 L80 68 Z" fill="#FFE14D" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <text x="110" y="162" text-anchor="middle" font-family="Caveat Brush,cursive" font-size="64" fill="#fff" stroke="${INK}" stroke-width="3" paint-order="stroke" transform="rotate(-4 110 150)">?</text>
  </svg>`;
}

/** Paper confetti, drawn with divs. `n` pieces, fixed to the container. */
export function confetti(container, n = 40) {
  const cols = ['#E5484D', '#3E7BFA', '#30A46C', '#FFC53D', '#8E4EC6', '#F76B15', '#E93D82'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) n = 8;
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.className = 'conf';
    c.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % cols.length]};--d:${(1.6 + Math.random() * 1.8).toFixed(2)}s;--w:${(Math.random() * 120 - 60).toFixed(0)}px;--r:${(Math.random() * 720 - 360).toFixed(0)}deg;animation-delay:${(Math.random() * 0.5).toFixed(2)}s`;
    container.appendChild(c);
    setTimeout(() => c.remove(), 3800);
  }
}

export function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Replace the HTML of `el` only when `sig` changed (keeps animations and hover alive). */
export function setHTML(el, sig, html) {
  if (el._sig === sig) return false;
  el._sig = sig;
  el.innerHTML = typeof html === 'function' ? html() : html;
  return true;
}
