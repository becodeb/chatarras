// Drawn SVG helpers for the projector: kid tokens, logo, trophy, hearts, stars. No emojis.
import { machineSVG } from '../game/draw.js?v=__V__';
import { BOTS } from '../game/parts.js?v=__V__';

export const INK = '#2A2833';

export const KIDS = {
  rojo: { key: 'rojo', color: '#E5484D', shape: 'circle', label: 'Rojo' },
  azul: { key: 'azul', color: '#3E7BFA', shape: 'tri', label: 'Azul' },
  verde: { key: 'verde', color: '#30A46C', shape: 'sq', label: 'Verde' },
};
const ORDER = ['rojo', 'azul', 'verde'];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Resolve the kid look (color + shape) for the i-th kid of a team, whatever form `colors` takes. */
export function kidOf(team, i) {
  const kk = team && team.kids && team.kids[i];
  let c = kk ? kk.color : team && team.colors ? team.colors[i] : undefined;
  if (typeof c === 'string') {
    const k = c.toLowerCase();
    if (KIDS[k]) return KIDS[k];
    const byHex = Object.values(KIDS).find((v) => v.color.toLowerCase() === k);
    if (byHex) return byHex;
  }
  if (c && typeof c === 'object') {
    const k = String(c.key || c.id || c.name || '').toLowerCase();
    if (KIDS[k]) return KIDS[k];
  }
  if (typeof c === 'number') return KIDS[ORDER[((c % 3) + 3) % 3]];
  return KIDS[ORDER[i % 3]];
}

export function token(kid, size = '1em') {
  const k = typeof kid === 'string' ? KIDS[kid] : kid;
  const st = `fill="${k.color}" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"`;
  const shape =
    k.shape === 'circle' ? `<circle cx="12" cy="12" r="8.5" ${st}/>` :
    k.shape === 'tri' ? `<path d="M12 3.5 L21.5 20 L2.5 20 Z" ${st}/>` :
    `<rect x="4" y="4" width="16" height="16" rx="2.5" ${st}/>`;
  return `<svg class="tok" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${shape}</svg>`;
}

/** HTML for the names of a team, each one with its colored token. */
export function namesHTML(team) {
  const names = (team && team.names) || [];
  return names.map((n, i) => `<span class="nm">${token(kidOf(team, i))}<b>${esc(n)}</b></span>`).join('');
}

export function teamLabel(team) {
  const n = ((team && team.names) || []).filter(Boolean);
  if (!n.length) return 'Equipo';
  if (n.length === 1) return n[0];
  return n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1];
}

export function machine(team, opts = {}) {
  return machineSVG(team.cfg, team.look || {}, opts);
}

const pum = `<svg class="pum" viewBox="0 0 200 200" aria-hidden="true"><path d="M100 6 L118 62 L174 34 L146 86 L196 100 L146 114 L174 166 L118 138 L100 194 L82 138 L26 166 L54 114 L4 100 L54 86 L26 34 L82 62 Z" fill="#FFE14D" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><text x="100" y="116" text-anchor="middle" font-family="Caveat Brush, cursive" font-size="54" fill="${INK}">¡PUM!</text></svg>`;

/** The title drawing: two machines about to crash. */
export function logo() {
  const a = machineSVG(BOTS[0].cfg, BOTS[0].look, {});
  const b = machineSVG(BOTS[6].cfg, BOTS[6].look, { flip: true });
  return `<div class="logo"><div class="lg-m">${a}</div>${pum}<div class="lg-m">${b}</div></div>`;
}

export function trophy(cls = '') {
  return `<svg class="trophy ${cls}" viewBox="0 0 200 220" aria-hidden="true">
  <path d="M52 40 C20 40 14 92 62 104" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/>
  <path d="M148 40 C180 40 186 92 138 104" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/>
  <path d="M50 24 H150 C150 92 132 120 100 126 C68 120 50 92 50 24 Z" fill="#FFD23F" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
  <path d="M68 40 C68 74 76 92 90 104" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".7"/>
  <rect x="88" y="124" width="24" height="34" fill="#FFD23F" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M60 158 H140 L148 196 H52 Z" fill="#FFC53D" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
  <path d="M100 48 L108 66 L128 68 L113 80 L118 99 L100 89 L82 99 L87 80 L72 68 L92 66 Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  </svg>`;
}

export function heart(color = '#E5484D') {
  return `<svg viewBox="0 0 48 44" aria-hidden="true"><path d="M24 40 C4 26 2 14 8 8 C14 2 22 6 24 13 C26 6 34 2 40 8 C46 14 44 26 24 40 Z" fill="${color}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M12 14 C14 11 17 11 19 13" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/></svg>`;
}

export function star(color = '#FFD23F') {
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 L30 18 L46 19 L34 29 L38 45 L24 36 L10 45 L14 29 L2 19 L18 18 Z" fill="${color}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/></svg>`;
}

export const icons = {
  prev: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 L6 12 L15 20" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  next: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 L18 12 L9 20" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 2.5 V6 M12 18 V21.5 M2.5 12 H6 M18 12 H21.5 M5.3 5.3 L7.8 7.8 M16.2 16.2 L18.7 18.7 M5.3 18.7 L7.8 16.2 M16.2 7.8 L18.7 5.3" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`,
  sound: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9 H7 L12 4.5 V19.5 L7 15 H3 Z" fill="currentColor"/><path d="M16 8.5 C18 10.5 18 13.5 16 15.5 M18.8 5.5 C22 9 22 15 18.8 18.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  mute: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9 H7 L12 4.5 V19.5 L7 15 H3 Z" fill="currentColor"/><path d="M16 9 L22 15 M22 9 L16 15" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>`,
  x: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 L18 18 M18 6 L6 18" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg>`,
  box: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8 L12 4 L21 8 V17 L12 21 L3 17 Z M3 8 L12 12 L21 8 M12 12 V21" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>`,
  skip: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5 L13 12 L4 19 Z M14 5 L23 12 L14 19 Z" fill="currentColor"/></svg>`,
  users: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M2.5 20 C2.5 14 15.5 14 15.5 20 Z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><circle cx="17.5" cy="9" r="2.8" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M17.5 14 C20.5 14 22 16 22 19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  new: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12 A8 8 0 1 1 15 4.6 M20 3 V8 H15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
