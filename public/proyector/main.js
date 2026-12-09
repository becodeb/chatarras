// Projector + teacher screen: connects to the server, keeps the state, switches the phase views.
import { MACHINE_CSS } from '../game/draw.js?v=__V__';
import { icons, esc } from './art.js?v=__V__';
import { h, fmtClock, loadArena } from './util.js?v=__V__';
import { VIEWS } from './views.js?v=__V__';
import * as audio from './audio.js?v=__V__';
import { sfx } from './audio.js?v=__V__';

const PHASES = [
  { id: 'llegada', name: 'Llegada' },
  { id: 'liga', name: 'Liga de robots' },
  { id: 'clase', name: 'Contra la clase' },
  { id: 'torneo', name: 'Torneo' },
  { id: 'premios', name: 'Premios' },
];

const S = {
  phase: 'llegada', phaseEndsAt: 0, teams: [], teamById: new Map(), feed: [], tour: null,
  awards: null, podium: null, offset: 0, ready: false,
};
const fights = new Map(); // fightId -> fightStart payload (plus .ended)
const now = () => Date.now() + S.offset;
const ctx = { now, activeFights: () => [...fights.values()].filter((f) => !f.ended) };

document.head.appendChild(Object.assign(document.createElement('style'), { textContent: MACHINE_CSS + '.stillfight{display:flex;align-items:center;justify-content:center;height:100%}.stillfight svg{width:44%;height:auto}' }));

const app = document.getElementById('app');
app.innerHTML = `
  <header class="top">
    <div class="brand">Choque de <i>Chatarras</i></div>
    <nav class="steps"></nav>
    <div class="sched"></div>
    <div class="clock off"><span class="t">0:00</span></div>
  </header>
  <main id="stage"></main>`;
const stageEl = document.getElementById('stage');
const stepsEl = app.querySelector('.steps');
const schedEl = app.querySelector('.sched');
const clockEl = app.querySelector('.clock');
const clockT = clockEl.querySelector('.t');

let view = null;
let viewPhase = null;

function api(body) {
  return fetch('/api/teacher', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json())
    .catch(() => ({ ok: false }));
}

// ---------------------------------------------------------------- state

function onState(d) {
  if (d.serverNow) S.offset = d.serverNow - Date.now();
  const prevPhase = S.phase;
  S.phase = d.phase;
  S.phaseEndsAt = d.phaseEndsAt;
  S.schedule = d.schedule || null;
  S.teams = d.teams || [];
  S.teamById = new Map(S.teams.map((t) => [t.id, t]));
  S.feed = d.feed || [];
  S.tour = d.tournament || null;
  S.awards = d.awards || null;
  S.podium = d.podium || null;
  for (const f of d.fights || []) if (!fights.has(f.fightId)) { /* summary only; fightStart carries the full payload */ }
  if (S.ready && prevPhase !== S.phase) sfx.whoosh();
  S.ready = true;
  render();
}

function render() {
  if (viewPhase !== S.phase) {
    view?.destroy();
    stageEl.innerHTML = '';
    view = VIEWS[S.phase](S, ctx);
    viewPhase = S.phase;
    stageEl.appendChild(view.el);
  }
  view.update(S);
  renderTop();
  renderToolbar();
}

const SCHED_TEXT = {
  llegada: 'La clase empieza a las',
  liga: 'Empieza la Liga a las',
  clase: 'Empieza Contra la clase a las',
  torneo: 'Empieza el Torneo a las',
};
const hm = (at) => { const d = new Date(at - 3 * 3600 * 1000); return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };

function renderSched() {
  const sc = S.schedule;
  const nx = sc && sc.auto && sc.next;
  const txt = nx && SCHED_TEXT[nx.phase] ? `${SCHED_TEXT[nx.phase]} ${hm(nx.at)}` : '';
  if (schedEl._t !== txt) { schedEl._t = txt; schedEl.textContent = txt; }
  schedEl.classList.toggle('off', !txt);
}

function renderTop() {
  renderSched();
  const ci = PHASES.findIndex((p) => p.id === S.phase);
  const sig = String(ci);
  if (stepsEl._sig !== sig) {
    stepsEl._sig = sig;
    stepsEl.innerHTML = PHASES.map((p, i) => `<span class="step ${i < ci ? 'past' : i === ci ? 'cur' : ''}"${i === ci ? ' aria-current="step"' : ''}>${p.name}</span>`).join('');
  }
}

let lastClock = '';
function tickClock() {
  if (!S.ready) return;
  const left = S.phaseEndsAt - now();
  clockEl.classList.toggle('off', !S.phaseEndsAt);
  clockEl.classList.toggle('low', left <= 10000 && left > 0 && S.phase !== 'premios');
  const txt = fmtClock(left);
  if (txt !== lastClock) { lastClock = txt; clockT.textContent = txt; }
  if (view && S.tour && viewPhase === 'torneo') view.update(S); // keeps the pit countdown fresh
}
// Last 3 minutes before the torneo: a big countdown over the stage.
let cdEl = null;
function torneoLeftMs() {
  if (S.phase === 'torneo' || S.phase === 'premios') return null;
  const nx = S.schedule && S.schedule.next;
  if (nx && nx.phase === 'torneo') return nx.at - now();
  if (S.phase === 'clase' && S.phaseEndsAt) return S.phaseEndsAt - now();
  return null;
}
function tickCountdown() {
  const left = S.ready ? torneoLeftMs() : null;
  if (left == null || left <= 0 || left > 180000) { cdEl?.remove(); cdEl = null; return; }
  if (!cdEl) { cdEl = h('<div class="countdown-big"><div class="w1">¡El torneo empieza en…!</div><div class="w2"></div><div class="w3">Terminen su máquina</div></div>'); stageEl.appendChild(cdEl); }
  const txt = fmtClock(left);
  const t = cdEl.querySelector('.w2');
  if (t.textContent !== txt) { t.textContent = txt; if (left <= 10000) sfx.tick(); }
}
setInterval(tickCountdown, 250);
setInterval(tickClock, 250);

// ---------------------------------------------------------------- events

function connect() {
  const es = new EventSource('/events?role=proyector');
  let conn = null;
  const parse = (fn) => (e) => { try { fn(JSON.parse(e.data)); } catch (err) { console.error('bad event', err); } };
  es.addEventListener('hello', () => { conn?.remove(); conn = null; });
  es.addEventListener('state', parse(onState));
  es.addEventListener('fightStart', parse((f) => {
    fights.set(f.fightId, f);
    view?.fight('start', f, null);
  }));
  es.addEventListener('frame', parse((m) => {
    const f = fights.get(m.fightId);
    if (f) view?.fight('frame', f, m);
  }));
  es.addEventListener('fightEnd', parse((m) => {
    const f = fights.get(m.fightId);
    if (!f) return;
    f.ended = true;
    view?.fight('end', f, m);
    setTimeout(() => fights.delete(m.fightId), 15000);
  }));
  es.addEventListener('cheer', parse((m) => view?.cheer(m)));
  es.onerror = () => {
    if (!conn) { conn = h('<div class="conn">Sin conexión con el servidor…</div>'); app.appendChild(conn); }
  };
}

// ---------------------------------------------------------------- toolbar

const tb = h('<div id="tb"></div>');
app.appendChild(tb);
let collapsed = localStorage.getItem('chatarras.tb') === '1';
let menuOpen = false;
let armed = null;

function phaseIdx() { return PHASES.findIndex((p) => p.id === S.phase); }

function renderToolbar() {
  const i = phaseIdx();
  const prev = PHASES[i - 1];
  const next = PHASES[i + 1];
  const tn = S.tour;
  const inT = S.phase === 'torneo';
  const sig = JSON.stringify([S.teams.length, !!(S.schedule && S.schedule.auto), collapsed, i, inT && tn && tn.state, menuOpen, audio.isMuted(), audio.isRunning(), armed, menuOpen ? S.teams.map((t) => t.id + t.name) : 0]);
  if (tb._sig === sig) return;
  tb._sig = sig;
  const pitOn = inT && tn && tn.state === 'pit';
  const canBoxes = inT && tn && (tn.state === 'gap' || tn.state === 'fighting' ? tn.state === 'gap' : false);
  tb.classList.toggle('collapsed', collapsed);
  tb.innerHTML = `
    <button class="tg" data-a="collapse" title="Controles de la profe" aria-label="Controles">${collapsed ? icons.gear : icons.x}</button>
    <button data-a="prev" ${prev ? '' : 'disabled'} aria-label="Fase anterior">${icons.prev}<span>${prev ? prev.name : ''}</span></button>
    <button data-a="next" class="hl" ${next ? '' : 'disabled'} aria-label="Fase siguiente"><span>${next ? next.name : 'Fin'}</span>${icons.next}</button>
    ${inT ? `<span class="sep"></span><button data-a="startBoxes" ${canBoxes ? '' : 'disabled'}>${icons.box}<span>Boxes</span></button><button data-a="skipBoxes" ${pitOn ? '' : 'disabled'}>${icons.skip}<span>Saltar boxes</span></button>` : ''}
    <span class="sep"></span>
    <button data-a="teams">${icons.users}<span>Equipos ${S.teams.length}</span></button>
    <button data-a="auto" class="chip ${S.schedule && S.schedule.auto ? 'on' : ''}" aria-pressed="${!!(S.schedule && S.schedule.auto)}" title="La clase avanza sola con el reloj"><span>Automático</span></button>
    <button data-a="mute" aria-label="Sonido">${audio.isMuted() ? icons.mute : icons.sound}</button>
    <button data-a="reset" class="dng">${icons.new}<span>Nueva clase</span></button>
    ${menuOpen ? `<div class="menu"><h5>Equipos</h5>${S.teams.length ? S.teams.map((t) => `<div class="row"><span>${esc(t.name)}</span><button data-a="remove" data-id="${esc(t.id)}" class="${armed === t.id ? 'dng' : ''}">${armed === t.id ? '¿Seguro?' : 'Sacar'}</button></div>`).join('') : '<div class="row">No hay equipos.</div>'}</div>` : ''}`;
  if (!audio.isRunning()) {
    // handled by the global chip
  }
}

tb.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  audio.unlock();
  const a = b.dataset.a;
  if (a === 'collapse') { collapsed = !collapsed; menuOpen = false; localStorage.setItem('chatarras.tb', collapsed ? '1' : '0'); }
  else if (a === 'prev' || a === 'next') api({ action: a });
  else if (a === 'startBoxes' || a === 'skipBoxes') api({ action: a });
  else if (a === 'auto') api({ action: S.schedule && S.schedule.auto ? 'autoOff' : 'autoOn' });
  else if (a === 'teams') menuOpen = !menuOpen;
  else if (a === 'mute') audio.setMuted(!audio.isMuted());
  else if (a === 'remove') {
    if (armed === b.dataset.id) { api({ action: 'remove', teamId: b.dataset.id }); armed = null; }
    else { armed = b.dataset.id; setTimeout(() => { armed = null; renderToolbar(); }, 3000); }
  } else if (a === 'reset') confirmReset();
  tb._sig = null;
  renderToolbar();
});

function confirmReset() {
  const m = h(`<div class="modal"><div class="box"><h3>¿Empezar una clase nueva?</h3><p>Se borran todos los equipos, las piezas y las copas.</p><div class="btns"><button data-a="no">No, seguir</button><button data-a="yes" class="go">Sí, nueva clase</button></div></div></div>`);
  m.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b && e.target !== m) return;
    if (b && b.dataset.a === 'yes') api({ action: 'reset' });
    m.remove();
  });
  document.body.appendChild(m);
  m.querySelector('[data-a=no]').focus();
}

addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.target.closest && e.target.closest('input,textarea')) return;
  if (e.key === 'ArrowRight' && !document.querySelector('.modal')) api({ action: 'next' });
  if (e.key === 'ArrowLeft' && !document.querySelector('.modal')) api({ action: 'prev' });
});

// Sound can only start after a gesture: a chip asks for one.
const chip = h('<div class="snd">Tocá la pantalla para activar el sonido</div>');
function chipUpdate() {
  if (!audio.isRunning() && !audio.isMuted()) { if (!chip.isConnected) app.appendChild(chip); } else chip.remove();
  tb._sig = null;
}
audio.onChange(chipUpdate);
addEventListener('pointerdown', () => audio.unlock(), { capture: true });
chipUpdate();

(async () => {
  await loadArena();
  connect();
})();
