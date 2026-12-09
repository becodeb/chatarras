// "Cómo se juega": a big, drawn, auto-advancing carousel for the llegada phase. Almost no words.
import { machineSVG, partIcon } from '../game/draw.js?v=__V__';
import { BOTS } from '../game/parts.js?v=__V__';
import { KIDS, token, trophy, INK } from './art.js?v=__V__';
import { h } from './util.js?v=__V__';

const SLIDE_MS = 8000;
const bot = (i, opts = {}) => machineSVG(BOTS[i].cfg, BOTS[i].look, opts);

const crate = () => `<svg class="crate" viewBox="0 0 120 120" aria-hidden="true">
  <path d="M10 38 L60 16 L110 38 L110 96 L60 112 L10 96 Z" fill="#E9B36B" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M10 38 L60 60 L110 38 M60 60 V112" fill="none" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
  <text x="60" y="98" text-anchor="middle" font-family="Caveat Brush, cursive" font-size="42" fill="#fff" stroke="${INK}" stroke-width="2">?</text></svg>`;

const arrow = () => `<svg class="arr" viewBox="0 0 80 50" aria-hidden="true"><path d="M6 25 H62 M44 8 L66 25 L44 42" fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const keycap = (k, kid, fill) => `<div class="kc"><div class="bar"><i style="height:${fill}%;background:${KIDS[kid].color}"></i></div>
  <div class="cap" style="border-color:${KIDS[kid].color}"><b>${k}</b>${token(kid, '3.2rem')}</div></div>`;

const bracket = () => `<svg class="brk" viewBox="0 0 260 180" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
  <path d="M10 20 H60 V55 H110 M10 90 H60 V55"/><path d="M10 120 H60 V155 H110 M10 190 H60"/>
  <path d="M110 55 V105 H160 M110 155 V105"/><path d="M160 105 H250" stroke="#E5A800"/></svg>`;

const SLIDES = [
  {
    text: 'Escriban sus nombres',
    art: () => `<div class="mock"><div class="fld">${token('rojo', '3rem')}<b>Juli</b></div><div class="fld">${token('azul', '3rem')}<b>Tomi</b></div><div class="go">¡Entrar!</div></div>`,
  },
  {
    text: 'Cada uno elige SUS piezas: miren su color',
    art: () => `<div class="rows">
      <div class="row">${partIcon('sierra')}<span>${token('rojo', '3.4rem')} Juli</span></div>
      <div class="row">${partIcon('escudo')}<span>${token('azul', '3.4rem')} Tomi</span></div>
      <div class="row">${partIcon('chicas')}<span>${token('rojo', '3.4rem')} Juli</span></div></div>`,
  },
  {
    text: 'Peleen contra los robots y abran cajas sorpresa',
    art: () => `<div class="duo"><div class="m">${bot(3, { flip: true })}</div>${arrow()}<div class="m small">${crate()}</div></div>`,
  },
  {
    text: '¡SÚPER! Todos aprietan su tecla al mismo tiempo',
    art: () => `<div class="keys">${keycap('A', 'rojo', 100)}${keycap('L', 'azul', 100)}${keycap('B', 'verde', 100)}<div class="sup">¡SÚPER!</div></div>`,
  },
  {
    text: 'Después: ¡desafíen a sus compañeros!',
    art: () => `<div class="duo"><div class="m">${bot(1)}</div><div class="bub">¡te desafían!</div><div class="m">${bot(4, { flip: true })}</div></div>`,
  },
  {
    text: 'Al final: ¡TORNEO en el proyector!',
    art: () => `<div class="duo">${trophy('tr')}${bracket()}</div>`,
  },
];

export function tutorial() {
  const el = h(`<div class="tut">
    <button class="nav l" aria-label="Anterior">&#9664;</button>
    <div class="slides">${SLIDES.map((s) => `<div class="slide"><div class="art">${s.art()}</div><h2>${s.text}</h2></div>`).join('')}</div>
    <button class="nav r" aria-label="Siguiente">&#9654;</button>
    <div class="dots">${SLIDES.map((_, i) => `<i data-i="${i}"></i>`).join('')}</div></div>`);
  const slides = [...el.querySelectorAll('.slide')];
  const dots = [...el.querySelectorAll('.dots i')];
  let cur = 0;
  let timer = null;
  const show = (i) => {
    cur = (i + SLIDES.length) % SLIDES.length;
    slides.forEach((s, k) => s.classList.toggle('on', k === cur));
    dots.forEach((d, k) => d.classList.toggle('on', k === cur));
    clearTimeout(timer);
    timer = setTimeout(() => show(cur + 1), SLIDE_MS);
  };
  el.querySelector('.l').addEventListener('click', () => show(cur - 1));
  el.querySelector('.r').addEventListener('click', () => show(cur + 1));
  dots.forEach((d) => d.addEventListener('click', () => show(Number(d.dataset.i))));
  show(0);
  return { el, show, destroy: () => clearTimeout(timer) };
}
