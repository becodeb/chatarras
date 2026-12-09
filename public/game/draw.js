// SVG string builders for "Choque de Chatarras": hand-drawn marker look, side view facing right.
// No DOM, no dependencies. Every part sits in a group `class="p-<slot>"` so the client can
// animate breaks and swings. Rotating saws carry class "spin", the hammer class "swing",
// turbo flames class "flame", the rotor class "rotor". Ship MACHINE_CSS with the page.
import { PARTS, COSMETIC_SLOTS, SLOTS } from './parts.js?v=__V__';

const INK = '#2A2833';
const K = `stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
const K3 = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const K2 = `stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;
const METAL = '#C9C6CF';
const DARK = '#6b6877';
const GROUND = 140;
const VB = { x: -40, y: -72, w: 300, h: 244 };

export const MACHINE_CSS = `
.spin{animation:ch-spin .7s linear infinite}
@keyframes ch-spin{to{transform:rotate(360deg)}}
.flame{animation:ch-fl .18s ease-in-out infinite alternate}
@keyframes ch-fl{from{transform:scaleX(1)}to{transform:scaleX(.55)}}
.rotor{animation:ch-rotor .1s linear infinite alternate}
@keyframes ch-rotor{from{transform:scaleX(1)}to{transform:scaleX(.35)}}
.swing.go{animation:ch-swing .55s ease-in-out}
@keyframes ch-swing{0%{transform:rotate(0)}35%{transform:rotate(-55deg)}65%{transform:rotate(62deg)}100%{transform:rotate(0)}}
.super-aura{animation:ch-aura .5s ease-in-out infinite alternate}
@keyframes ch-aura{from{opacity:.45}to{opacity:.9}}
@media (prefers-reduced-motion:reduce){.spin,.flame,.rotor,.super-aura{animation:none}}
`;

const pts = (cx, cy, R, r, n, rot = -Math.PI / 2) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = rot + (i * Math.PI) / n;
    const q = i % 2 ? r : R;
    return `${(cx + q * Math.cos(a)).toFixed(1)},${(cy + q * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

const zig = (x0, y, x1, amp, n) => {
  const dx = (x1 - x0) / (n * 2);
  let d = `M${x0} ${y}`;
  for (let i = 0; i < n * 2; i++) d += ` L${(x0 + dx * (i + 1)).toFixed(1)} ${y + (i % 2 ? amp : -amp)}`;
  return d;
};

// ---------------------------------------------------------------- layout

const BODY_BOX = {
  caja: { x0: 50, x1: 170, H: 46, dome: [84, 25], mount: 140 },
  bolido: { x0: 46, x1: 176, H: 30, dome: [96, 19], mount: 146 },
  tanque: { x0: 44, x1: 176, H: 62, dome: [90, 26], mount: 148 },
  torre: { x0: 64, x1: 156, H: 76, dome: [104, 22], mount: 140 },
  huevo: { x0: 50, x1: 170, H: 56, dome: [90, 25], mount: 140 },
  nada: { x0: 52, x1: 168, H: 14, dome: [92, 20], mount: 140 },
};
const WHEEL_BOT = { chicas: 112, grandes: 101, orugas: 108, patas: 94, monociclo: 90, nada: 120 };

const partOf = (cfg, slot) => {
  const id = cfg && cfg[slot];
  return PARTS[id] && (PARTS[id].slot === slot || id === 'nada') ? id : 'nada';
};

function layout(cfg) {
  const bodyId = BODY_BOX[partOf(cfg, 'cuerpo')] ? partOf(cfg, 'cuerpo') : 'nada';
  const wheelsId = WHEEL_BOT[partOf(cfg, 'ruedas')] ? partOf(cfg, 'ruedas') : 'nada';
  const b = BODY_BOX[bodyId];
  const bot = WHEEL_BOT[wheelsId];
  const top = bot - b.H;
  const roofAt = (x) => {
    if (bodyId === 'huevo') {
      const t = (x - 110) / 60;
      return top + b.H / 2 - (b.H / 2) * Math.sqrt(Math.max(0, 1 - t * t));
    }
    if (bodyId === 'bolido') return top + (x > 140 ? (x - 140) * 0.3 : 2);
    return top;
  };
  return {
    bodyId,
    wheelsId,
    ...b,
    bot,
    top,
    domeX: b.dome[0],
    domeR: b.dome[1],
    ftY: Math.round(top + b.H * 0.3),
    fbY: Math.round(bot - Math.min(14, b.H * 0.28)),
    mountY: roofAt(b.mount),
    roofAt,
    midY: Math.round(top + b.H / 2),
    frontAt: (y) => {
      if (bodyId === 'huevo') {
        const cy = top + b.H / 2;
        const t = (y - cy) / (b.H / 2);
        return 110 + 60 * Math.sqrt(Math.max(0, 1 - t * t));
      }
      if (bodyId === 'bolido') return b.x1 - Math.max(0, bot - 9 - y) * 0.9;
      return b.x1;
    },
  };
}

// ---------------------------------------------------------------- bodies

function body(c, pc) {
  const { x0, x1, top, bot, H, bodyId } = c;
  const shade = `<rect x="${x1 - 18}" y="${top + 5}" width="14" height="${H - 10}" rx="6" fill="${INK}" opacity=".13"/>`;
  const hi = (x, y, w) => `<path d="M${x} ${y} h${w}" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/>`;
  const rivet = (x, y) => `<circle cx="${x}" cy="${y}" r="3" fill="${INK}"/>`;
  switch (bodyId) {
    case 'caja':
      return (
        `<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${H}" rx="9" fill="${pc}" ${K}/>` +
        shade +
        hi(x0 + 10, top + 9, 34) +
        rivet(x0 + 8, top + 7) + rivet(x1 - 8, top + 7) + rivet(x0 + 8, bot - 7) + rivet(x1 - 8, bot - 7) +
        `<path d="M${x0 + 56} ${top + 3} V${bot - 3}" stroke="${INK}" stroke-width="2" opacity=".25"/>`
      );
    case 'bolido':
      return (
        `<path d="M${x0} ${bot} L${x0} ${bot - 15} Q${x0 + 8} ${top + 3} ${x0 + 36} ${top + 1} L${x0 + 84} ${top + 1} Q${x1 - 14} ${top + 4} ${x1} ${bot - 9} L${x1} ${bot} Z" fill="${pc}" ${K}/>` +
        `<path d="M${x0 + 4} ${bot - 12} H${x1 - 4}" stroke="#fff" stroke-width="5" opacity=".7"/>` +
        `<path d="M${x0 + 2} ${top + 6} L${x0 - 2} ${top - 12} H${x0 + 22} L${x0 + 20} ${top + 4} Z" fill="${INK}"/>` +
        hi(x0 + 36, top + 8, 30) +
        `<circle cx="${x1 - 10}" cy="${bot - 10}" r="3.5" fill="#FFE14D" stroke="${INK}" stroke-width="2"/>`
      );
    case 'tanque':
      return (
        `<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${H}" rx="8" fill="${pc}" ${K}/>` +
        shade +
        `<rect x="${x0 + 4}" y="${bot - 22}" width="${x1 - x0 - 8}" height="16" fill="${INK}" opacity=".2"/>` +
        `<path d="M${x0 + 6} ${bot - 20} l12 12 M${x0 + 30} ${bot - 20} l12 12 M${x0 + 54} ${bot - 20} l12 12 M${x0 + 78} ${bot - 20} l12 12 M${x0 + 102} ${bot - 20} l12 12" stroke="#FFE14D" stroke-width="4" opacity=".85"/>` +
        hi(x0 + 12, top + 10, 40) +
        rivet(x0 + 9, top + 8) + rivet(x0 + 9, top + 30) + rivet(x1 - 9, top + 8) + rivet(x1 - 9, top + 30) +
        `<rect x="${x0 + 30}" y="${top + 24}" width="70" height="8" rx="4" fill="${INK}" opacity=".25"/>`
      );
    case 'torre':
      return (
        `<path d="M${x0} ${bot} V${top + 10} Q${x0} ${top} ${x0 + 10} ${top} H${x1 - 10} Q${x1} ${top} ${x1} ${top + 10} V${bot} Z" fill="${pc}" ${K}/>` +
        `<path d="M${x0 + 3} ${top + 25} H${x1 - 3} M${x0 + 3} ${top + 50} H${x1 - 3}" stroke="${INK}" stroke-width="2.5" opacity=".4"/>` +
        `<path d="M${x0 + 22} ${top + 25} V${top + 50} M${x1 - 22} ${top + 50} V${bot - 2} M${x0 + 38} ${top} V${top + 25} M${x1 - 24} ${top + 25} V${top + 50}" stroke="${INK}" stroke-width="2.5" opacity=".4"/>` +
        `<rect x="${x1 - 17}" y="${top + 7}" width="12" height="${H - 14}" rx="5" fill="${INK}" opacity=".13"/>` +
        hi(x0 + 10, top + 12, 20) +
        `<rect x="${x0 + 28}" y="${top + 31}" width="14" height="13" rx="3" fill="#7FE3FF" ${K2}/><rect x="${x0 + 50}" y="${top + 56}" width="14" height="12" rx="3" fill="#7FE3FF" ${K2}/>`
      );
    case 'huevo':
      return (
        `<ellipse cx="110" cy="${top + H / 2}" rx="60" ry="${H / 2}" fill="${pc}" ${K}/>` +
        `<path d="M${x0 + 18} ${top + H / 2 + 2} l12 -9 l12 10 l12 -10 l12 10 l12 -10 l12 10 l12 -9" fill="none" stroke="${INK}" stroke-width="3" opacity=".5"/>` +
        `<path d="M${x0 + 18} ${top + 17} Q${x0 + 28} ${top + 6} ${x0 + 52} ${top + 4}" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".6"/>` +
        `<circle cx="${x1 - 30}" cy="${bot - 12}" r="3" fill="${INK}" opacity=".35"/><circle cx="${x0 + 38}" cy="${bot - 9}" r="2.5" fill="${INK}" opacity=".35"/>`
      );
    default:
      return (
        `<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${H}" rx="4" fill="#B07A4A" ${K}/>` +
        rivet(x0 + 8, top + 7) + rivet(x1 - 8, top + 7)
      );
  }
}

// ---------------------------------------------------------------- wheels

const tire = (cx, cy, r, hub) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${INK}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.42}" fill="${hub}" stroke="${INK}" stroke-width="3"/>` +
  `<path d="M${cx - r * 0.7} ${cy - r * 0.45} A${r * 0.85} ${r * 0.85} 0 0 1 ${cx - r * 0.2} ${cy - r * 0.82}" stroke="#fff" stroke-width="2.5" fill="none" opacity=".4" stroke-linecap="round"/>`;

function wheels(c) {
  const id = c.wheelsId;
  switch (id) {
    case 'chicas':
      return tire(c.x0 + 28, 125, 15, '#FFC53D') + tire(c.x1 - 26, 125, 15, '#FFC53D');
    case 'grandes': {
      const lug = (cx, cy) => Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return `<line x1="${cx + 17 * Math.cos(a)}" y1="${cy + 17 * Math.sin(a)}" x2="${cx + 25 * Math.cos(a)}" y2="${cy + 25 * Math.sin(a)}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`;
      }).join('');
      const one = (cx) => lug(cx, 115) + tire(cx, 115, 23, '#E5484D');
      return one(c.x0 + 30) + one(c.x1 - 28);
    }
    case 'orugas': {
      const wx = [c.x0 + 24, c.x0 + 52, c.x1 - 52, c.x1 - 24];
      return (
        `<rect x="${c.x0 - 8}" y="104" width="${c.x1 - c.x0 + 16}" height="36" rx="18" fill="${DARK}" ${K}/>` +
        Array.from({ length: 11 }, (_, i) => `<path d="M${c.x0 + 6 + i * 11} 104 v-1 M${c.x0 + 6 + i * 11} 140 v1" stroke="${INK}" stroke-width="5"/>`).join('') +
        wx.map((x) => `<circle cx="${x}" cy="122" r="10" fill="${METAL}" ${K3}/><circle cx="${x}" cy="122" r="3.5" fill="${INK}"/>`).join('') +
        `<path d="M${c.x0 + 8} 112 H${c.x1 - 8}" stroke="#fff" stroke-width="3" opacity=".25" stroke-linecap="round"/>`
      );
    }
    case 'patas': {
      const leg = (hx, dir) => {
        const kx = hx + dir * 14;
        return (
          `<path d="M${hx} ${c.bot - 2} L${kx} 118 L${hx - dir * 4} ${GROUND - 8}" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>` +
          `<path d="M${hx} ${c.bot - 2} L${kx} 118 L${hx - dir * 4} ${GROUND - 8}" fill="none" stroke="${METAL}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` +
          `<circle cx="${kx}" cy="118" r="7" fill="#FFC53D" ${K3}/>` +
          `<path d="M${hx - dir * 22} ${GROUND - 1} Q${hx - dir * 4} ${GROUND - 20} ${hx + dir * 16} ${GROUND - 1} Z" fill="${DARK}" ${K3}/>`
        );
      };
      return leg(c.x0 + 30, 1) + leg(c.x1 - 30, 1);
    }
    case 'monociclo': {
      const cx = 110;
      const spokes = Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return `<line x1="${cx}" y1="108" x2="${cx + 24 * Math.cos(a)}" y2="${108 + 24 * Math.sin(a)}" stroke="${METAL}" stroke-width="3"/>`;
      }).join('');
      return (
        `<circle cx="${cx}" cy="108" r="32" fill="${INK}"/><circle cx="${cx}" cy="108" r="25" fill="#ECE8F5" stroke="${INK}" stroke-width="3"/>` +
        spokes +
        `<circle cx="${cx}" cy="108" r="9" fill="#8E4EC6" ${K3}/>` +
        `<path d="M${cx - 24} 90 A28 28 0 0 1 ${cx - 6} 82" stroke="#fff" stroke-width="3" fill="none" opacity=".5" stroke-linecap="round"/>` +
        `<path d="M${c.x0 + 6} ${GROUND - 6} q10 4 26 0 M${c.x1 - 32} ${GROUND - 6} q16 4 26 0" stroke="${INK}" stroke-width="3" fill="none" opacity=".4"/>`
      );
    }
    default:
      return (
        `<path d="M${c.x0 - 6} ${GROUND - 1} Q${c.x0 + 6} ${GROUND - 16} ${c.x0 + 46} ${GROUND - 14} L${c.x0 + 52} ${c.bot} H${c.x0 + 4} Z" fill="${DARK}" ${K3}/>` +
        `<path d="M${c.x1 + 6} ${GROUND - 1} Q${c.x1 - 6} ${GROUND - 16} ${c.x1 - 46} ${GROUND - 14} L${c.x1 - 52} ${c.bot} H${c.x1 - 4} Z" fill="${DARK}" ${K3}/>`
      );
  }
}

// ---------------------------------------------------------------- front parts (anchor X = front edge)

const spinStyle = 'style="transform-box:fill-box;transform-origin:center"';

const FRONT = {
  sierra: (X, y) =>
    `<rect x="${X - 6}" y="${y - 5}" width="22" height="10" rx="3" fill="${DARK}" ${K}/>` +
    `<g class="spin" ${spinStyle}><polygon points="${pts(X + 26, y, 21, 15, 11)}" fill="${METAL}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
    `<circle cx="${X + 26}" cy="${y}" r="7" fill="#E5484D" ${K3}/><path d="M${X + 14} ${y - 8} q6 -6 14 -6" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/></g>`,
  guante: (X, y) =>
    `<path d="${zig(X - 2, y, X + 16, 7, 3)}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="${zig(X - 2, y, X + 16, 7, 3)}" fill="none" stroke="${METAL}" stroke-width="4" stroke-linejoin="round"/>` +
    `<rect x="${X + 14}" y="${y - 11}" width="9" height="22" rx="3" fill="#fff" ${K3}/>` +
    `<ellipse cx="${X + 36}" cy="${y}" rx="17" ry="15" fill="#F76B15" ${K}/><ellipse cx="${X + 31}" cy="${y + 13}" rx="8" ry="5.5" fill="#F76B15" ${K3}/>` +
    `<path d="M${X + 28} ${y - 6} q8 -6 16 -1" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/><path d="M${X + 44} ${y - 4} v8" stroke="${INK}" stroke-width="2.5" opacity=".45"/>`,
  taladro: (X, y) =>
    `<rect x="${X - 6}" y="${y - 10}" width="18" height="20" rx="4" fill="${DARK}" ${K}/>` +
    `<path d="M${X + 12} ${y - 14} L${X + 58} ${y} L${X + 12} ${y + 14} Z" fill="#FFC53D" ${K}/>` +
    `<path d="M${X + 20} ${y - 12} l8 22 M${X + 30} ${y - 9} l7 16 M${X + 40} ${y - 6} l5 11" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    `<path d="M${X + 16} ${y - 9} L${X + 40} ${y - 3}" stroke="#fff" stroke-width="2.5" opacity=".6" stroke-linecap="round"/>`,
  lanza: (X, y) =>
    `<rect x="${X - 6}" y="${y - 4}" width="62" height="8" rx="3" fill="#B07A4A" ${K3}/>` +
    `<path d="M${X + 50} ${y - 7} L${X + 78} ${y} L${X + 50} ${y + 7} Z" fill="${METAL}" ${K}/><path d="M${X + 56} ${y - 2} H${X + 70}" stroke="#fff" stroke-width="2" opacity=".8"/>` +
    `<rect x="${X + 46}" y="${y - 10}" width="5" height="20" rx="2" fill="${DARK}" ${K2}/>` +
    `<path d="M${X + 36} ${y} q-8 -12 -16 -2 q8 -2 -4 12 q10 -2 20 -10 z" fill="#E5484D" ${K2}/>`,
  pinza: (X, y) =>
    `<rect x="${X - 6}" y="${y - 6}" width="22" height="12" rx="3" fill="${DARK}" ${K}/><circle cx="${X + 16}" cy="${y}" r="8" fill="#FFC53D" ${K3}/>` +
    `<path d="M${X + 18} ${y - 7} Q${X + 30} ${y - 38} ${X + 54} ${y - 20} Q${X + 40} ${y - 22} ${X + 36} ${y - 6} Z" fill="#E93D82" ${K}/>` +
    `<path d="M${X + 18} ${y + 7} Q${X + 30} ${y + 38} ${X + 54} ${y + 20} Q${X + 40} ${y + 22} ${X + 36} ${y + 6} Z" fill="#E93D82" ${K}/>` +
    `<path d="M${X + 28} ${y - 22} q8 -6 16 -3" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/>`,
  soplador: (X, y) =>
    `<rect x="${X - 6}" y="${y - 13}" width="28" height="26" rx="8" fill="#7FD1F5" ${K}/>` +
    `<path d="M${X + 22} ${y - 11} L${X + 36} ${y - 18} V${y + 18} L${X + 22} ${y + 11} Z" fill="#4FB4E8" ${K}/>` +
    `<path d="M${X + 2} ${y - 7} v14 M${X + 9} ${y - 7} v14 M${X + 16} ${y - 7} v14" stroke="${INK}" stroke-width="2.5" opacity=".5"/>` +
    `<path d="M${X + 42} ${y - 12} q10 -6 20 0 M${X + 44} ${y} q14 -6 26 0 M${X + 42} ${y + 12} q10 6 20 0" stroke="#7FD1F5" stroke-width="4" fill="none" stroke-linecap="round"/>` +
    `<path d="M${X + 42} ${y - 12} q10 -6 20 0 M${X + 44} ${y} q14 -6 26 0 M${X + 42} ${y + 12} q10 6 20 0" stroke="${INK}" stroke-width="1.2" fill="none" opacity=".35"/>`,
  pala: (X, y, gy) => {
    const g = gy - 3;
    return (
      `<rect x="${X - 8}" y="${y - 6}" width="26" height="12" rx="3" fill="${DARK}" ${K}/>` +
      `<path d="M${X + 8} ${y - 22} H${X + 22} L${X + 50} ${g} H${X + 10} Z" fill="#30A46C" ${K}/>` +
      `<path d="M${X + 20} ${y - 12} L${X + 38} ${g - 6} M${X + 14} ${y + 4} L${X + 28} ${g - 6}" stroke="#FFE14D" stroke-width="4" stroke-linecap="round"/>` +
      `<path d="M${X + 11} ${y - 16} L${X + 14} ${g - 8}" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".55"/>` +
      `<path d="M${X + 10} ${g} H${X + 50}" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>`
    );
  },
  escudo: (X, y) =>
    `<path d="M${X} ${y - 30} Q${X + 34} ${y - 22} ${X + 34} ${y + 2} Q${X + 34} ${y + 28} ${X} ${y + 34} Q${X + 14} ${y + 2} ${X} ${y - 30} Z" fill="#3E7BFA" ${K}/>` +
    `<polygon points="${pts(X + 19, y + 2, 9, 4, 5)}" fill="#FFE14D" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<path d="M${X + 8} ${y - 22} Q${X + 26} ${y - 14} ${X + 26} ${y - 8}" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>`,
  pinchos: (X, y) =>
    `<rect x="${X - 6}" y="${y - 26}" width="14" height="52" rx="5" fill="#E5484D" ${K}/>` +
    [-20, -10, 0, 10, 20]
      .map((dy, i) => `<path d="M${X + 6} ${y + dy - 6} L${X + (i === 2 ? 40 : i % 2 ? 30 : 34)} ${y + dy} L${X + 6} ${y + dy + 6} Z" fill="${METAL}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>`)
      .join(''),
  iman: (X, y) =>
    `<path d="M${X + 2} ${y - 18} H${X + 12} A18 18 0 0 1 ${X + 12} ${y + 18} H${X + 2}" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="butt" stroke-linejoin="round"/>` +
    `<path d="M${X + 2} ${y - 18} H${X + 12} A18 18 0 0 1 ${X + 12} ${y + 18} H${X + 2}" fill="none" stroke="#E5484D" stroke-width="11" stroke-linecap="butt"/>` +
    `<rect x="${X + 10}" y="${y - 24}" width="16" height="11" fill="#fff" ${K3}/><rect x="${X + 10}" y="${y + 13}" width="16" height="11" fill="#fff" ${K3}/>` +
    `<path d="M${X + 34} ${y - 12} l6 -5 l-2 7 l7 -2 M${X + 34} ${y + 12} l6 5 l-2 -7 l7 2" stroke="#FFC53D" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  paragolpes: (X, y) =>
    `<path d="${zig(X - 4, y, X + 16, 10, 3)}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="${zig(X - 4, y, X + 16, 10, 3)}" fill="none" stroke="${METAL}" stroke-width="4" stroke-linejoin="round"/>` +
    `<rect x="${X + 14}" y="${y - 22}" width="16" height="44" rx="8" fill="#8E4EC6" ${K}/><path d="M${X + 20} ${y - 14} v10" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>`,
};

// ---------------------------------------------------------------- roof parts (mount m, roof y ry)

const TOP = {
  martillo: (m, ry) =>
    `<g class="swing" style="transform-box:fill-box;transform-origin:50% 100%">` +
    `<rect x="${m - 4}" y="${ry - 52}" width="9" height="56" rx="3" fill="#B07A4A" ${K}/>` +
    `<rect x="${m - 24}" y="${ry - 74}" width="48" height="26" rx="5" fill="${DARK}" ${K}/>` +
    `<rect x="${m - 24}" y="${ry - 66}" width="48" height="8" fill="#E5484D" stroke="${INK}" stroke-width="2.5"/>` +
    `<path d="M${m - 18} ${ry - 70} h12" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/></g>`,
  cohete: (m, ry) => {
    const rocket = (dx) =>
      `<g transform="rotate(-24 ${m + dx} ${ry - 8})"><rect x="${m + dx - 7}" y="${ry - 48}" width="14" height="42" rx="4" fill="#fff" ${K3}/>` +
      `<path d="M${m + dx - 7} ${ry - 48} Q${m + dx} ${ry - 66} ${m + dx + 7} ${ry - 48} Z" fill="#F76B15" ${K3}/>` +
      `<rect x="${m + dx - 7}" y="${ry - 30}" width="14" height="7" fill="#E5484D" stroke="${INK}" stroke-width="2"/>` +
      `<path d="M${m + dx - 7} ${ry - 8} l-6 8 h6 z M${m + dx + 7} ${ry - 8} l6 8 h-6 z" fill="#E5484D" ${K2}/></g>`;
    return `<rect x="${m - 22}" y="${ry - 12}" width="44" height="16" rx="4" fill="${DARK}" ${K}/>` + rocket(-8) + rocket(10);
  },
  canon: (m, ry) =>
    `<g transform="rotate(-22 ${m} ${ry - 14})"><rect x="${m - 10}" y="${ry - 26}" width="52" height="22" rx="8" fill="#3d3a48" ${K}/>` +
    `<rect x="${m + 34}" y="${ry - 29}" width="11" height="28" rx="3" fill="#D9A441" ${K3}/><path d="M${m - 2} ${ry - 21} h22" stroke="#fff" stroke-width="3" opacity=".35" stroke-linecap="round"/></g>` +
    `<circle cx="${m + 2}" cy="${ry - 2}" r="9" fill="#B07A4A" ${K}/><circle cx="${m + 2}" cy="${ry - 2}" r="3" fill="${INK}"/>`,
  helice: (m, ry) =>
    `<rect x="${m - 4}" y="${ry - 28}" width="8" height="30" rx="2" fill="${METAL}" ${K3}/>` +
    `<g class="rotor" style="transform-box:fill-box;transform-origin:center"><ellipse cx="${m}" cy="${ry - 32}" rx="38" ry="5" fill="#7FD1F5" opacity=".75" ${K3}/>` +
    `<path d="M${m - 34} ${ry - 32} h68" stroke="#fff" stroke-width="2" opacity=".7"/></g>` +
    `<circle cx="${m}" cy="${ry - 32}" r="6" fill="#E5484D" ${K3}/>`,
};

// ---------------------------------------------------------------- back parts (rear edge X0, mid y)

const BACK = {
  turbo: (x0, my, c) => {
    const nozzle = (y) =>
      `<g class="flame" style="transform-box:fill-box;transform-origin:right center"><path d="M${x0 - 20} ${y - 6} L${x0 - 50} ${y} L${x0 - 20} ${y + 6} Z" fill="#FFC53D" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M${x0 - 20} ${y - 3} L${x0 - 38} ${y} L${x0 - 20} ${y + 3} Z" fill="#F76B15"/></g>` +
      `<path d="M${x0 + 4} ${y - 8} L${x0 - 8} ${y - 8} L${x0 - 22} ${y - 13} V${y + 13} L${x0 - 8} ${y + 8} L${x0 + 4} ${y + 8} Z" fill="${DARK}" ${K3}/>`;
    return nozzle(c.top + Math.max(11, c.H * 0.3)) + nozzle(c.bot - Math.max(10, c.H * 0.26));
  },
  cajaExtra: (x0, my) =>
    `<rect x="${x0 - 36}" y="${my - 22}" width="40" height="44" rx="3" fill="#C98B4E" ${K}/>` +
    `<path d="M${x0 - 36} ${my - 22} L${x0 + 4} ${my + 22} M${x0 + 4} ${my - 22} L${x0 - 36} ${my + 22}" stroke="${INK}" stroke-width="3"/>` +
    `<rect x="${x0 - 22}" y="${my - 22}" width="12" height="44" fill="#F5E6B8" opacity=".75" stroke="${INK}" stroke-width="2"/>`,
  cola: (x0, my) =>
    `<path d="M${x0 + 6} ${my + 6} Q${x0 - 30} ${my + 10} ${x0 - 34} ${my - 20} Q${x0 - 34} ${my - 40} ${x0 - 16} ${my - 42}" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round"/>` +
    `<path d="M${x0 + 6} ${my + 6} Q${x0 - 30} ${my + 10} ${x0 - 34} ${my - 20} Q${x0 - 34} ${my - 40} ${x0 - 16} ${my - 42}" fill="none" stroke="${METAL}" stroke-width="7" stroke-linecap="round"/>` +
    `<path d="M${x0 - 36} ${my - 8} l-12 -2 l8 -9 z M${x0 - 40} ${my - 26} l-13 -1 l9 -9 z M${x0 - 10} ${my - 48} l-2 -13 l11 7 z M${x0 - 30} ${my + 6} l-6 11 l-6 -10 z" fill="#E5484D" ${K2}/>`,
  resorte: (x0, my) =>
    `<path d="${zig(x0 + 4, my, x0 - 28, 13, 4)}" fill="none" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="${zig(x0 + 4, my, x0 - 28, 13, 4)}" fill="none" stroke="#A3D635" stroke-width="5" stroke-linejoin="round"/>` +
    `<rect x="${x0 - 38}" y="${my - 22}" width="12" height="44" rx="5" fill="${DARK}" ${K}/>`,
  bateria: (x0, my) =>
    `<rect x="${x0 - 36}" y="${my - 17}" width="40" height="34" rx="5" fill="#30A46C" ${K}/>` +
    `<rect x="${x0 - 30}" y="${my - 24}" width="9" height="8" fill="#FFC53D" ${K3}/><rect x="${x0 - 12}" y="${my - 24}" width="9" height="8" fill="#FFC53D" ${K3}/>` +
    `<path d="M${x0 - 14} ${my - 10} l-8 12 h7 l-3 10 l11 -15 h-7 l3 -7 z" fill="#FFE14D" ${K2}/>`,
};

// ---------------------------------------------------------------- cosmetics

const faceColors = { contento: '#FFC53D', enojado: '#F76B15', ciclope: '#7DDB6B', robot: '#D7D4DE', dormilon: '#C9B6F2' };

function pilot(c, id) {
  const { domeX: x, domeR: r, top } = c;
  const fy = top - r * 0.4;
  const s = r / 25;
  const f = (n) => (n * s).toFixed(1);
  const head = id === 'robot'
    ? `<rect x="${x - 13 * s}" y="${fy - 12 * s}" width="${f(26)}" height="${f(24)}" rx="${f(5)}" fill="${faceColors.robot}" ${K3}/>`
    : `<circle cx="${x}" cy="${fy}" r="${f(13)}" fill="${faceColors[id] || '#FFC53D'}" ${K3}/>`;
  let face = '';
  const e = (dx, dy = 0, rr = 3) => `<circle cx="${(x + dx * s).toFixed(1)}" cy="${(fy + (dy - 2) * s).toFixed(1)}" r="${(rr * s).toFixed(1)}" fill="${INK}"/>`;
  if (id === 'contento') face = e(-5) + e(5) + `<path d="M${x - 6 * s} ${fy + 4 * s} Q${x} ${fy + 11 * s} ${x + 6 * s} ${fy + 4 * s}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
  else if (id === 'enojado') face = e(-5, 0, 2.6) + e(5, 0, 2.6) + `<path d="M${x - 9 * s} ${fy - 9 * s} L${x - 2 * s} ${fy - 4 * s} M${x + 9 * s} ${fy - 9 * s} L${x + 2 * s} ${fy - 4 * s}" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M${x - 5 * s} ${fy + 8 * s} Q${x} ${fy + 3 * s} ${x + 5 * s} ${fy + 8 * s}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
  else if (id === 'ciclope') face = `<circle cx="${x}" cy="${fy - 2 * s}" r="${f(7)}" fill="#fff" stroke="${INK}" stroke-width="2.2"/><circle cx="${x + 1.5 * s}" cy="${fy - 2 * s}" r="${f(3.2)}" fill="${INK}"/><path d="M${x - 4 * s} ${fy + 7 * s} h${f(8)}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
  else if (id === 'robot') face = `<rect x="${x - 9 * s}" y="${fy - 7 * s}" width="${f(7)}" height="${f(7)}" fill="#7FE3FF" stroke="${INK}" stroke-width="2"/><rect x="${x + 2 * s}" y="${fy - 7 * s}" width="${f(7)}" height="${f(7)}" fill="#7FE3FF" stroke="${INK}" stroke-width="2"/><path d="M${x - 6 * s} ${fy + 6 * s} h${f(12)} M${x - 3 * s} ${fy + 4 * s} v${f(4)} M${x + 3 * s} ${fy + 4 * s} v${f(4)}" stroke="${INK}" stroke-width="2"/><path d="M${x} ${fy - 12 * s} v${f(-6)}" stroke="${INK}" stroke-width="2.4"/><circle cx="${x}" cy="${fy - 19 * s}" r="${f(2.5)}" fill="#E5484D"/>`;
  else face = `<path d="M${x - 8 * s} ${fy - 2 * s} q${f(3)} ${f(4)} ${f(6)} 0 M${x + 2 * s} ${fy - 2 * s} q${f(3)} ${f(4)} ${f(6)} 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M${x - 3 * s} ${fy + 7 * s} h${f(6)}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><text x="${x + 11 * s}" y="${fy - 10 * s}" font-size="${f(11)}" font-family="Caveat Brush,cursive" fill="${INK}">z</text>`;
  return (
    `<path d="M${x - r} ${top + 2} A${r} ${r} 0 0 1 ${x + r} ${top + 2} Z" fill="#d6f1ff" ${K}/>` +
    head + face +
    `<path d="M${x - r * 0.72} ${top - 6} Q${x - r * 0.62} ${top - r * 0.8} ${x - r * 0.2} ${top - r * 0.9}" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".75"/>`
  );
}

function sticker(c, id, at = {}) {
  const sc = at.sc || Math.min(1, c.H / 44);
  const cx = at.cx ?? (c.bodyId === 'torre' ? 110 : c.bodyId === 'bolido' ? 128 : 124);
  const cy = at.cy ?? c.top + c.H * (c.bodyId === 'bolido' ? 0.45 : 0.52);
  const g = (inner) => `<g transform="translate(${cx} ${cy}) scale(${sc.toFixed(2)})">${inner}</g>`;
  switch (id) {
    case 'rayo': return g(`<path d="M3 -14 L-9 3 H-1 L-5 15 L10 -3 H2 Z" fill="#FFE14D" ${K3}/>`);
    case 'estrella': return g(`<polygon points="${pts(0, 0, 15, 6.5, 5)}" fill="#FFE14D" ${K3}/>`);
    case 'corazon': return g(`<path d="M0 13 C-20 0 -14 -14 -6 -14 C-2 -14 0 -10 0 -8 C0 -10 2 -14 6 -14 C14 -14 20 0 0 13Z" fill="#FF5A7A" ${K3}/>`);
    case 'llama': return g(`<path d="M0 14 C-14 12 -14 -2 -6 -8 C-6 -2 -2 -2 0 -14 C6 -6 14 -2 12 6 C11 12 6 14 0 14Z" fill="#F76B15" ${K3}/><path d="M0 12 C-6 10 -5 4 0 0 C5 4 5 10 0 12Z" fill="#FFE14D"/>`);
    case 'flor': return g(Array.from({ length: 5 }, (_, i) => `<circle cx="${(8 * Math.cos((i * 2 * Math.PI) / 5 - 1.57)).toFixed(1)}" cy="${(8 * Math.sin((i * 2 * Math.PI) / 5 - 1.57)).toFixed(1)}" r="6.5" fill="#fff" ${K2}/>`).join('') + `<circle r="5" fill="#FFC53D" ${K2}/>`);
    default: return g(`<path d="M-16 0 Q0 -14 16 0 Q0 14 -16 0Z" fill="#fff" ${K3}/><circle r="6.5" fill="#3E7BFA" ${K2}/><circle r="2.8" fill="${INK}"/>`);
  }
}

function antenna(c, id) {
  const ax = c.x0 + 16;
  const ay = c.roofAt(ax);
  const s = `<path d="M${ax} ${ay + 2} V${ay - 34}" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`;
  const topY = ay - 34;
  switch (id) {
    case 'banderin':
      return s + `<path d="M${ax} ${topY} L${ax - 28} ${topY + 8} L${ax} ${topY + 18} Z" fill="#E5484D" ${K3}/>`;
    case 'cuadros': {
      let sq = '';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) sq += `<rect x="${ax - 4 - (i + 1) * 7}" y="${topY + j * 7}" width="7" height="7" fill="${(i + j) % 2 ? INK : '#fff'}"/>`;
      return s + sq + `<rect x="${ax - 32}" y="${topY}" width="28" height="21" fill="none" stroke="${INK}" stroke-width="2.4"/>`;
    }
    case 'pirata':
      return s + `<path d="M${ax} ${topY} H${ax - 30} V${topY + 22} H${ax} Z" fill="${INK}" ${K2}/><circle cx="${ax - 15}" cy="${topY + 9}" r="5.5" fill="#fff"/><circle cx="${ax - 17}" cy="${topY + 8}" r="1.4" fill="${INK}"/><circle cx="${ax - 13}" cy="${topY + 8}" r="1.4" fill="${INK}"/><path d="M${ax - 24} ${topY + 15} L${ax - 6} ${topY + 20} M${ax - 6} ${topY + 15} L${ax - 24} ${topY + 20}" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`;
    case 'lazo':
      return s + `<path d="M${ax} ${topY} L${ax - 16} ${topY - 10} V${topY + 10} Z M${ax} ${topY} L${ax + 16} ${topY - 10} V${topY + 10} Z" fill="#E93D82" ${K3}/><circle cx="${ax}" cy="${topY}" r="5" fill="#FFC53D" ${K3}/>`;
    case 'ojitos':
      return `<path d="M${ax} ${ay + 2} q-8 -8 0 -14 q8 -6 0 -14" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/><path d="M${ax} ${ay - 30} l-9 -8 M${ax} ${ay - 30} l9 -8" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="${ax - 11}" cy="${ay - 44}" r="8" fill="#fff" ${K3}/><circle cx="${ax + 11}" cy="${ay - 44}" r="8" fill="#fff" ${K3}/><circle cx="${ax - 9}" cy="${ay - 43}" r="3" fill="${INK}"/><circle cx="${ax + 13}" cy="${ay - 43}" r="3" fill="${INK}"/>`;
    default:
      return s + `<circle cx="${ax}" cy="${topY - 3}" r="7" fill="#E5484D" ${K3}/><path d="M${ax - 3} ${topY - 6} q2 -2 4 -1" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  }
}

// ---------------------------------------------------------------- the machine

const optionColor = (id) => (COSMETIC_SLOTS.pintura.options.find((o) => o.id === id) || COSMETIC_SLOTS.pintura.options[0]).color;

function bossExtras(c) {
  const spikes = [58, 82, 106, 130, 154].map((x) => `<path d="M${x - 6} ${c.roofAt(x) + 1} L${x} ${c.roofAt(x) - 14} L${x + 6} ${c.roofAt(x) + 1} Z" fill="#E5484D" ${K3}/>`).join('');
  const teeth = Array.from({ length: 5 }, (_, i) => `<path d="M${c.x1 - 12 + 0} ${c.bot - 24 + i * 4.6} l9 2.5 l-9 2.3 z" fill="#fff" stroke="${INK}" stroke-width="1.4"/>`).join('');
  return spikes + teeth;
}

function inGroup(slot, inner, broken) {
  return `<g class="p-${slot}">${broken.includes(slot) ? '' : inner}</g>`;
}

/**
 * machineSVG(cfg, look, {flip, broken, flipped, superOn, size, big}) -> SVG string.
 * Faces right unless `flip`. `broken` lists slots whose part fell off. `size` is the CSS width in px.
 */
export function machineSVG(cfg, look = {}, opts = {}) {
  const { flip = false, broken = [], flipped = false, superOn = false, size = 0, big = false, cls = '' } = opts;
  const lk = { pintura: 'amarillo', calcomania: 'rayo', antena: 'antena', piloto: 'contento', ...look };
  const isBig = big || !!lk.big;
  const c = layout(cfg || {});
  const pc = optionColor(lk.pintura);
  const fa = partOf(cfg, 'frenteArriba');
  const fb = partOf(cfg, 'frenteAbajo');
  const tp = partOf(cfg, 'techo');
  const at = partOf(cfg, 'atras');
  let s = '';
  s += inGroup('atras', BACK[at] ? BACK[at](c.x0, c.midY, c) : '', broken);
  s += inGroup('techo', TOP[tp] ? TOP[tp](c.mount, c.mountY + 2) : '', broken);
  s += inGroup('frenteArriba', FRONT[fa] ? FRONT[fa](c.frontAt(c.ftY) - 5, c.ftY) : '', broken);
  s += inGroup('frenteAbajo', FRONT[fb] ? FRONT[fb](c.frontAt(c.fbY) - 5, c.fbY, GROUND) : '', broken);
  s += `<g class="p-cuerpo">${body(c, pc)}${isBig ? bossExtras(c) : ''}</g>`;
  s += `<g class="p-ruedas">${wheels(c)}</g>`;
  s += `<g class="p-piloto">${pilot(c, lk.piloto)}</g>`;
  s += `<g class="p-calcomania">${sticker(c, lk.calcomania)}</g>`;
  s += `<g class="p-antena">${antenna(c, lk.antena)}</g>`;
  let g = s;
  if (flipped) g = `<g class="flipped" transform="matrix(1 0 0 -1 0 156)">${g}</g>`;
  if (isBig) g = `<g class="big" transform="translate(110 ${GROUND}) scale(1.22) translate(-110 ${-GROUND})">${g}</g>`;
  if (flip) g = `<g class="mirror" transform="matrix(-1 0 0 1 220 0)">${g}</g>`;
  const aura = superOn
    ? `<ellipse class="super-aura" cx="110" cy="92" rx="${isBig ? 120 : 104}" ry="${isBig ? 82 : 70}" fill="#FFE14D" opacity=".6" stroke="#FFC53D" stroke-width="4" stroke-dasharray="10 7"/>`
    : '';
  const w = size ? ` width="${size}" height="${Math.round((size * VB.h) / VB.w)}"` : '';
  return (
    `<svg class="mach ${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}"${w} aria-hidden="true">` +
    `<ellipse cx="110" cy="${GROUND + 4}" rx="${isBig ? 104 : 88}" ry="7" fill="${INK}" opacity=".15"/>` +
    aura + g + `</svg>`
  );
}

// ---------------------------------------------------------------- icons for the picker tiles

// Per part: [centre x, centre y, view width] in machine coordinates; height is 3/4 of the width.
const ICON_VIEW = {
  sierra: [196, 80, 120], guante: [198, 80, 120], taladro: [198, 80, 124], lanza: [204, 80, 150], pinza: [196, 80, 120], soplador: [202, 80, 126],
  pala: [196, 106, 120], escudo: [190, 101, 120], pinchos: [194, 100, 120], iman: [192, 100, 112], paragolpes: [190, 100, 112],
  martillo: [140, 34, 132], cohete: [140, 50, 124], canon: [150, 50, 124], helice: [140, 42, 118],
  turbo: [38, 78, 124], cajaExtra: [34, 78, 120], cola: [30, 66, 124], resorte: [32, 78, 118], bateria: [34, 78, 116],
};

const BODY_ICON = { caja: [110, 100, 190], bolido: [110, 102, 190], tanque: [110, 92, 200], torre: [110, 72, 220], huevo: [110, 96, 190], nada: [110, 110, 190] };
const WHEEL_ICON = { chicas: [110, 108, 190], grandes: [110, 100, 190], orugas: [110, 108, 200], patas: [110, 106, 190], monociclo: [110, 100, 190], nada: [110, 108, 190] };

const frag = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#E3DEC9" ${K}/>`;

/** A small standalone SVG (4:3) for picker tiles showing one part. */
export function partIcon(partId, { size = 0 } = {}) {
  const p = PARTS[partId];
  const wAttr = (w) => (size ? ` width="${size}" height="${Math.round((size * 3) / 4)}"` : '');
  const wrap = (cx, cy, w, inner) => {
    const h = (w * 3) / 4;
    return `<svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="${(cx - w / 2).toFixed(1)} ${(cy - h / 2).toFixed(1)} ${w} ${h.toFixed(1)}"${wAttr(w)} aria-hidden="true">${inner}</svg>`;
  };
  if (!p || partId === 'nada') {
    return wrap(100, 100, 120, `<path d="M64 64 L136 136 M136 64 L64 136" stroke="${INK}" stroke-width="8" stroke-linecap="round" opacity=".35"/><circle cx="100" cy="100" r="42" fill="none" stroke="${INK}" stroke-width="6" stroke-dasharray="10 9" opacity=".35"/>`);
  }
  if (p.slot === 'cuerpo') {
    const c = layout({ cuerpo: partId, ruedas: 'chicas' });
    const [cx, cy, w] = BODY_ICON[partId];
    return wrap(cx, cy, w, `<g>${body(c, '#FFC53D')}${wheels(c)}${pilot(c, 'contento')}</g>`);
  }
  if (p.slot === 'ruedas') {
    const c = layout({ cuerpo: 'nada', ruedas: partId });
    const [cx, cy, w] = WHEEL_ICON[partId];
    return wrap(cx, cy, w, `<g>${body(c, '#E3DEC9')}${wheels(c)}</g>`);
  }
  const c = layout({ cuerpo: 'caja', ruedas: 'chicas' });
  const [cx, cy, w] = ICON_VIEW[partId];
  if (p.slot === 'frenteArriba') return wrap(cx, cy, w, frag(c.x1 - 70, c.ftY - 34, 70, 68) + FRONT[partId](c.x1 - 4, c.ftY));
  if (p.slot === 'frenteAbajo') return wrap(cx, cy, w, frag(c.x1 - 70, c.fbY - 40, 70, 62) + FRONT[partId](c.x1 - 4, c.fbY, GROUND));
  if (p.slot === 'techo') return wrap(cx, cy, w, frag(c.mount - 56, c.top, 112, 30) + TOP[partId](c.mount, c.top + 2));
  return wrap(cx, cy, w, frag(c.x0 - 2, c.midY - 34, 80, 68) + BACK[partId](c.x0, c.midY, c));
}

/** A small swatch for cosmetic options (paint colour, sticker, antenna, pilot face). */
export function cosmeticIcon(slot, id, { size = 0 } = {}) {
  const c = layout({ cuerpo: 'caja', ruedas: 'chicas' });
  const wAttr = size ? ` width="${size}" height="${Math.round((size * 3) / 4)}"` : '';
  const wrap = (cx, cy, w, inner) => {
    const h = (w * 3) / 4;
    return `<svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="${(cx - w / 2).toFixed(1)} ${(cy - h / 2).toFixed(1)} ${w} ${h.toFixed(1)}"${wAttr} aria-hidden="true">${inner}</svg>`;
  };
  if (slot === 'pintura') return wrap(100, 100, 120, `<circle cx="100" cy="100" r="40" fill="${optionColor(id)}" ${K}/><path d="M76 84 A30 30 0 0 1 98 68" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" opacity=".6"/>`);
  if (slot === 'calcomania') return wrap(100, 100, 66, sticker(c, id, { cx: 100, cy: 100, sc: 1.4 }));
  if (slot === 'antena') {
    const c2 = { ...c, x0: 50 };
    return wrap(66, c.top - 26, 86, antenna(c2, id));
  }
  return wrap(c.domeX, c.top - 8, 74, pilot(c, id));
}

export const _internals = { layout, SLOTS };
