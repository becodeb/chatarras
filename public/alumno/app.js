// Student screen glue: arrival, session, SSE state, actions, the ready ritual and overlays.
import { PARTS, BOTS, botAt, SLOT_LABELS } from '../game/parts.js?v=__V__';
import { esc, $, ICONS, machine, FALLBACK_KIDS, tokenSVG, setHTML, confetti } from './ui.js?v=__V__';
import { session, setToken, api, connect } from './net.js?v=__V__';
import { sfx, say, isMuted, setMuted, unlock } from './sound.js?v=__V__';
import { createGarage, premiosHTML } from './garage.js?v=__V__';
import { createFightView } from './fight.js?v=__V__';
import { createLive } from './live.js?v=__V__';
import { createBoxView, celebrate } from './box.js?v=__V__';

const screen = $('#screen');
const toastEl = $('#toast');
const netEl = $('#net');

const app = {
  state: null,
  serverOffset: 0,
  U: { tab: 'cuerpo', fresh: {} },
  isMuted,
  toast(msg) {
    toastEl.textContent = msg;
    toastEl.className = 'toast on';
    clearTimeout(app._tt);
    app._tt = setTimeout(() => (toastEl.className = 'toast'), 3200);
  },
};

let garage = null;
let premEl = null;
let conn = null;
let lastPhase = null;
let fightView = null;
let live = null;
let boxView = null;
let ritual = null;

// ---------------------------------------------------------------- arrival

function showArrival(message = '') {
  document.body.classList.remove('in');
  if (conn) conn.close();
  conn = null;
  app.state = null;
  garage = null;
  premEl = null;
  screen.innerHTML = `
  <div class="arr">
    <div class="arr-hero">
      <div class="arr-title"><span class="brand-hl">Choque</span> de<br>Chatarras</div>
      <div class="arr-art">${machine({ cuerpo: 'tanque', ruedas: 'orugas', frenteArriba: 'taladro', frenteAbajo: 'pala', techo: 'martillo', atras: 'turbo' }, { pintura: 'naranja', calcomania: 'rayo', antena: 'banderin', piloto: 'contento' })}</div>
    </div>
    <form class="arr-card card tape" autocomplete="off">
      <div class="arr-q"><button type="button" class="say" data-say="¿Cómo se llaman? Escribí los nombres." aria-label="Escuchar">${ICONS.speaker}</button><h1>¿Cómo se llaman?</h1></div>
      ${message ? `<p class="arr-msg">${esc(message)}</p>` : ''}
      <div class="arr-rows"></div>
      <div class="arr-add"></div>
      <p class="arr-err" role="alert"></p>
      <button class="btn go big" type="submit">¡Entrar!</button>
      <p class="arr-tip">Escriban solo el primer nombre.</p>
    </form>
  </div>`;
  const form = $('form', screen);
  const rowsEl = $('.arr-rows', screen);
  const addEl = $('.arr-add', screen);
  const errEl = $('.arr-err', screen);
  const names = [''];
  const colorNames = ['Rojo', 'Azul', 'Verde'];
  function draw(focus = -1) {
    rowsEl.innerHTML = names
      .map((n, i) => {
        const k = FALLBACK_KIDS[i];
        return `<label class="arr-row" style="--kc:${k.hex}">${tokenSVG(k.shape, k.hex, 46)}<span class="sr">${colorNames[i]}</span><input type="text" maxlength="14" value="${esc(n)}" data-i="${i}" placeholder="${['Mi nombre', 'El nombre de mi compañero', 'El nombre del tercero'][i]}" aria-label="Nombre de ${colorNames[i]}">${i > 0 ? `<button type="button" class="x" data-del="${i}" aria-label="Sacar">${'×'}</button>` : ''}</label>`;
      })
      .join('');
    addEl.innerHTML = names.length < 3 ? `<button type="button" class="btn alt sm" data-add>+ Sumar otro chico</button>` : '';
    if (focus >= 0) rowsEl.querySelector(`input[data-i="${focus}"]`)?.focus();
  }
  draw(0);
  rowsEl.addEventListener('input', (e) => {
    const i = Number(e.target.dataset.i);
    if (!Number.isNaN(i)) names[i] = e.target.value;
  });
  addEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-add]') && names.length < 3) {
      sfx.click();
      names.push('');
      draw(names.length - 1);
    }
  });
  rowsEl.addEventListener('click', (e) => {
    const d = e.target.closest('[data-del]');
    if (d) {
      sfx.click();
      names.splice(Number(d.dataset.del), 1);
      draw();
    }
  });
  form.addEventListener('click', (e) => {
    const sy = e.target.closest('[data-say]');
    if (sy) say(sy.dataset.say);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    unlock();
    const list = names.map((n) => n.trim()).filter(Boolean);
    if (!list.length) {
      errEl.textContent = 'Escribí tu nombre.';
      sfx.nope();
      return;
    }
    const btn = $('button[type=submit]', form);
    btn.disabled = true;
    const r = await api('join', { names: list });
    btn.disabled = false;
    if (!r.ok) {
      errEl.textContent = r.message || 'No se pudo entrar. Probá de nuevo.';
      sfx.nope();
      return;
    }
    sfx.ready();
    session.save({ teamId: r.teamId, token: r.token });
    start(r);
  });
}

// ---------------------------------------------------------------- connection

function start(s) {
  setToken(s.token);
  if (!fightView) {
    fightView = createFightView(app);
    live = createLive(app);
    boxView = createBoxView(app);
  }
  conn = connect(s, {
    state: onState,
    fightStart: onFightStart,
    frame: (m) => { fightView.frame(m); live.frame(m); },
    fightEnd: (e) => { fightView.end(e); live.end(e); },
    removed: (d) => {
      session.clear();
      fightView.close && fightView.active() && fightView.close();
      showArrival(d && d.reason === 'reset' ? 'Empezó una clase nueva. Entren de nuevo.' : 'Salieron de la clase. Entren de nuevo.');
    },
    status: (on) => netEl.classList.toggle('on', !on),
    badToken: () => {
      session.clear();
      showArrival('Esa clase ya terminó. Entren de nuevo.');
    },
  });
}

function onState(d) {
  app.state = d;
  app.serverOffset = (d.serverNow || Date.now()) - Date.now();
  const me = d.me;
  if (!me) return;
  document.body.classList.add('in');
  if (!garage) {
    screen.innerHTML = '<div id="garage"></div><div id="prem" class="hidden"></div>';
    garage = createGarage($('#garage'), app);
    premEl = $('#prem');
  }
  if (!app.U.tab) app.U.tab = 'cuerpo';
  const prem = d.phase === 'premios';
  $('#garage').classList.toggle('hidden', prem);
  premEl.classList.toggle('hidden', !prem);
  if (prem) {
    if (setHTML(premEl, JSON.stringify([d.awards, d.podium, me.cfg, me.look]), () => premiosHTML(d)) && !app.premShown) {
      app.premShown = true;
      const layer = document.createElement('div');
      layer.className = 'conflayer';
      document.body.appendChild(layer);
      confetti(layer, 70);
      setTimeout(() => confetti(layer, 50), 1200);
      setTimeout(() => layer.remove(), 6000);
      sfx.win();
    }
  } else {
    app.premShown = false;
    garage.update(d);
  }
  if (d.phase !== lastPhase) {
    if (lastPhase !== null) phaseBanner(d);
    lastPhase = d.phase;
  }
  fightView.onState();
  live.sync(d);
  countdownBanner(d);
}

/** Last 3 minutes before the torneo: a banner with the countdown. */
let cdEl = null;
function countdownLeft(d) {
  if (d.phase === 'torneo' || d.phase === 'premios') return null;
  const nx = d.schedule && d.schedule.next;
  if (nx && nx.phase === 'torneo') return nx.at - (Date.now() + app.serverOffset);
  if (d.phase === 'clase' && d.phaseEndsAt) return d.phaseEndsAt - (Date.now() + app.serverOffset);
  return null;
}
function countdownBanner(d) {
  const left = countdownLeft(d);
  if (left == null || left <= 0 || left > 180000) {
    if (cdEl) { cdEl.remove(); cdEl = null; }
    return;
  }
  const s = Math.ceil(left / 1000);
  const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (!cdEl) {
    cdEl = document.createElement('div');
    cdEl.className = 'cdbanner';
    document.body.appendChild(cdEl);
  }
  const html = `¡El torneo empieza en <b>${txt}</b>! Terminen su máquina`;
  if (cdEl._h !== html) { cdEl._h = html; cdEl.innerHTML = html; }
}

function phaseBanner(d) {
  if (fightView && fightView.active()) return;
  const ph = (d.phases || []).find((p) => p.id === d.phase);
  sfx.unlock();
  const el = document.createElement('div');
  el.className = 'phasebanner';
  el.innerHTML = d.phase === 'torneo'
    ? '<div><small>¡Empieza el torneo!</small><b>Miren su pantalla</b></div>'
    : `<div><small>Ahora</small><b>${esc(ph ? ph.name : d.phase)}</b></div>`;
  if (d.phase === 'torneo') say('Empieza el torneo. Miren su pantalla.');
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function onFightStart(p) {
  const meId = app.state && app.state.me && app.state.me.id;
  // Tournament fights of others go to the spectator grid; only your own fight takes the screen.
  if (p.kind === 'torneo' && p.a.teamId !== meId && p.b.teamId !== meId) return live.start(p);
  closeRitual();
  document.querySelectorAll('.phasebanner,.cel').forEach((n) => n.remove());
  if (boxView.isOpen()) boxView.close();
  fightView.start(p);
}

// ---------------------------------------------------------------- actions

async function resync() {
  const s = session.load();
  if (!s) return;
  try {
    const r = await fetch(`/api/state?team=${encodeURIComponent(s.teamId)}&token=${encodeURIComponent(s.token)}`);
    if (r.ok) onState(await r.json());
  } catch {}
}

async function pickPart(slot, id) {
  const me = app.state.me;
  if (me.cfg[slot] === id) return;
  sfx.pick();
  me.cfg = { ...me.cfg, [slot]: id };
  if (app.U.fresh[slot] === id) delete app.U.fresh[slot];
  garage.update(app.state);
  const r = await api('config', { cfg: { [slot]: id } });
  if (!r.ok) {
    app.toast(r.message || 'No se pudo.');
    sfx.nope();
    resync();
  }
}

async function pickLook(key, id) {
  const me = app.state.me;
  if (me.look[key] === id) return;
  sfx.pick();
  me.look = { ...me.look, [key]: id };
  garage.update(app.state);
  const r = await api('config', { look: { [key]: id } });
  if (!r.ok) {
    app.toast(r.message || 'No se pudo.');
    resync();
  }
}

app.boxClosed = () => {
  const el = document.querySelector('.stage-art');
  if (!el) return;
  el.classList.remove('got');
  void el.offsetWidth;
  el.classList.add('got');
  sfx.part();
};

app.boxOpened = (r) => {
  const slot = PARTS[r.partId] && PARTS[r.partId].slot;
  if (slot) {
    // A new part for an empty open slot goes straight onto the machine: the reward is visible.
    const me0 = app.state && app.state.me;
    if (me0 && SLOT_LABELS[slot] && me0.cfg[slot] === 'nada' && !(me0.unlockedSlots && me0.unlockedSlots[slot] === false)) {
      me0.unlocked = me0.unlocked.includes(r.partId) ? me0.unlocked : [...me0.unlocked, r.partId];
      pickPart(slot, r.partId);
    }
    app.U.fresh[slot] = r.partId;
    app.U.tab = slot;
    setTimeout(() => {
      if (app.U.fresh[slot] === r.partId) {
        delete app.U.fresh[slot];
        if (garage && app.state) garage.update(app.state);
      }
    }, 90000);
  }
  if (app.state) {
    const me = app.state.me;
    if (!me.unlocked.includes(r.partId)) me.unlocked = [...me.unlocked, r.partId];
    me.boxes = r.boxes;
    garage.update(app.state);
  }
};

/** After the fight card closes: celebrations (new slot), then the surprise box. */
app.fightClosed = async (res, opts = {}) => {
  if (opts.skipQueue || !res || !app.state) return;
  const me = app.state.me;
  const side = res.a && res.a.teamId === me.id ? 'a' : res.b && res.b.teamId === me.id ? 'b' : null;
  const r = side && res.rewards ? res.rewards[side] : null;
  if (!r) return;
  if (r.botUnlocked) {
    const nxt = botAt(me.botsBeaten, me.id);
    await celebrate({ title: '¡Robot nuevo!', sub: `Ahora podés pelear con ${nxt.name}.`, icon: ICONS.star, say: '¡Robot nuevo!' });
  }
  for (const s of r.newSlots || []) {
    await celebrate({ title: `¡Se abrió ${SLOT_LABELS[s] || s}!`, sub: 'Ahora pueden poner una pieza nueva.', icon: ICONS.lock, say: `Se abrió un lugar nuevo` });
    app.U.tab = s;
    if (garage && app.state) garage.update(app.state);
  }
  if ((r.boxes || 0) > 0 || app.state.me.boxes > 0) {
    // the state may arrive a moment after the fight end: wait briefly for the offer
    for (let i = 0; i < 10 && !(app.state.me.offer); i++) await new Promise((ok) => setTimeout(ok, 120));
    if (app.state.me.offer) await boxView.show();
  }
};

// ---------------------------------------------------------------- ready ritual

function startRitual(action) {
  if (!app.state || fightView.active() || ritual) return;
  const me = app.state.me;
  ritual = { action, ready: new Set(), busy: false };
  const el = document.createElement('div');
  el.className = 'rit';
  ritual.el = el;
  const bot = action.type === 'bot' ? botAt(action.bot, me.id) : null;
  const title = bot ? `¡Contra ${bot.name}!` : action.revenge ? `¡Revancha contra ${esc(action.name)}!` : `¡Contra ${esc(action.name)}!`;
  const art = bot ? machine(bot.cfg, bot.look, { flip: true }) : '';
  el.innerHTML = `<div class="rit-in card">
      <div class="rit-t">${bot ? title : esc(title)}</div>
      <div class="rit-art"><div>${machine(me.cfg, me.look)}</div><span class="vs">contra</span><div>${art || `<div class="rit-who">${ICONS.swords}</div>`}</div></div>
      <p class="rit-s">${me.kids.length > 1 ? 'Cada uno aprieta su botón.' : 'Apretá tu botón.'}</p>
      <div class="rit-btns">${me.kids
        .map((k, i) => `<button class="ready" data-kid="${i}" style="--kc:${k.hex}"><span class="r1">${tokenSVG(k.shape, '#fff', 40)}<b>${esc(k.name)}</b></span><span class="r2">¡Listo!</span><kbd>${esc(k.key)}</kbd></button>`)
        .join('')}</div>
      <button class="rit-no" data-no>Mejor no</button>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-no]')) {
      sfx.click();
      return closeRitual();
    }
    const b = e.target.closest('.ready');
    if (b) readyKid(Number(b.dataset.kid));
  });
}

function closeRitual() {
  if (ritual && ritual.el) ritual.el.remove();
  ritual = null;
}

async function readyKid(i) {
  if (!ritual || ritual.busy) return;
  const me = app.state.me;
  if (ritual.ready.has(i) || i >= me.kids.length) return;
  ritual.ready.add(i);
  sfx.pick();
  const b = ritual.el.querySelector(`.ready[data-kid="${i}"]`);
  if (b) b.classList.add('on');
  if (ritual.ready.size < me.kids.length) return;
  ritual.busy = true;
  sfx.ready();
  ritual.el.classList.add('go');
  await new Promise((ok) => setTimeout(ok, 450));
  const a = ritual && ritual.action;
  if (!a) return;
  const r = a.type === 'bot' ? await api('fightBot', { bot: a.bot }) : await api('challenge', { target: a.target });
  if (!r.ok) {
    app.toast(r.message || 'No se pudo empezar.');
    sfx.nope();
    closeRitual();
    resync();
  }
  // on success the fightStart event closes the ritual
}

// ---------------------------------------------------------------- events

document.addEventListener('pointerdown', unlock, { once: true });
document.addEventListener('keydown', unlock, { once: true });

document.addEventListener('click', (e) => {
  if (!app.state) return;
  const sy = e.target.closest('[data-say]');
  if (sy && !e.target.closest('.fv') && !e.target.closest('.bx')) {
    say(sy.dataset.say);
    return;
  }
  const t = e.target.closest('[data-act]');
  if (!t || e.target.closest('.fv') || e.target.closest('.bx') || e.target.closest('.rit')) return;
  const d = t.dataset;
  switch (d.act) {
    case 'tab':
      sfx.tab();
      app.U.tab = d.tab;
      garage.update(app.state);
      break;
    case 'pick':
      pickPart(d.slot, d.id);
      break;
    case 'look':
      pickLook(d.key, d.id);
      break;
    case 'mystery':
      sfx.nope();
      app.toast('¡Se gana en una caja sorpresa!');
      break;
    case 'mute':
      setMuted(!isMuted());
      sfx.click();
      garage.renderHead(app.state);
      break;
    case 'box':
      sfx.click();
      boxView.show();
      break;
    case 'bot':
      sfx.click();
      startRitual({ type: 'bot', bot: Number(d.bot) });
      break;
    case 'stripTab':
      sfx.tab();
      app.U.stripTab = d.tab;
      garage.update(app.state);
      break;
    case 'challenge': {
      sfx.click();
      const t2 = (app.state.teams || []).find((x) => x.id === d.target);
      startRitual({ type: 'challenge', target: d.target, name: t2 ? t2.name : '', revenge: !!(app.state.me.revenge && app.state.me.revenge.target === d.target) });
      break;
    }
    default:
  }
});

document.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const k = e.key.length === 1 ? e.key.toUpperCase() : '';
  if (!k) {
    if (e.key === 'Escape' && ritual && !ritual.busy) closeRitual();
    return;
  }
  if (fightView && fightView.active()) {
    if (fightView.key(k)) e.preventDefault();
    return;
  }
  if (ritual && app.state) {
    const i = app.state.me.kids.findIndex((kid) => kid.key === k);
    if (i >= 0) {
      e.preventDefault();
      readyKid(i);
    }
  }
});

setInterval(() => {
  if (garage && app.state && !$('#garage').classList.contains('hidden')) garage.tick(app.state);
  if (app.state && app.state.me) countdownBanner(app.state);
}, 500);

// ---------------------------------------------------------------- boot

$('#screen').addEventListener('click', (e) => {
  if (e.target.closest('[data-new]')) {
    session.clear();
    location.reload();
  }
});
$('#notus').addEventListener('click', () => {
  session.clear();
  if (conn) conn.close();
  location.reload();
});

const saved = session.load();
if (saved) start(saved);
else showArrival();

window.__chatarras = app; // handy for tests
