// The full-screen fight overlay: countdown, challenge banner, arena, SÚPER panel, spectator cheers, end card.
import { createArena, tokenSVG } from '../shared/arena.js?v=__V__';
import { PARTS, SLOT_LABELS } from '../game/parts.js?v=__V__';
import { partIcon } from '../game/draw.js?v=__V__';
import { esc, ICONS, kidTag, token, confetti, FALLBACK_KIDS } from './ui.js?v=__V__';
import { api } from './net.js?v=__V__';
import { sfx, say } from './sound.js?v=__V__';

const nameRow = (side) => {
  const toks = (side.kids || []).map((k) => tokenSVG(k.shape, k.hex, 30)).join('');
  return `<span class="fv-team">${toks}<b>${esc(side.name)}</b></span>`;
};

export function createFightView(app) {
  const root = document.createElement('div');
  root.className = 'fv hidden';
  document.body.appendChild(root);
  let F = null;
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };

  function teardown() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    if (F && F.arena) F.arena.destroy();
    F = null;
    root.classList.add('hidden');
    root.innerHTML = '';
  }

  function superPanel(me) {
    const kids = me.kids.length ? me.kids : [FALLBACK_KIDS[0]];
    return `<div class="sp-title"><b>¡SÚPER!</b><span>Apreten todos a la vez hasta llenar las barras</span><span class="sp-count" data-r="supers"></span></div>
    <div class="sp-btns">${kids
      .map(
        (k, i) => `<button class="sb" data-kid="${i}" style="--kc:${k.hex}" aria-label="SÚPER de ${esc(k.name)}">
          <span class="sb-top">${tokenSVG(k.shape, '#fff', 34)}<b>${esc(k.name)}</b><kbd>${esc(k.key)}</kbd></span>
          <span class="sb-bar"><i></i></span></button>`,
      )
      .join('')}</div>`;
  }

  function spectatorPanel(p) {
    return `<div class="sp-title"><b>¡Alentá!</b><span>Apretá todas las veces que quieras</span></div>
    <div class="sp-btns spec">
      <button class="vamos" data-side="a" style="--kc:#E5484D">${ICONS.heart}<b>¡Vamos!</b><small>${esc(p.a.name)}</small></button>
      <div class="crowd"><i class="ca"></i><i class="cb"></i></div>
      <button class="vamos" data-side="b" style="--kc:#3E7BFA">${ICONS.heart}<b>¡Vamos!</b><small>${esc(p.b.name)}</small></button>
    </div>`;
  }

  function start(p) {
    const me = app.state && app.state.me;
    if (!me) return;
    if (F) teardown();
    lastFrameAt = Date.now();
    const mySide = p.a.teamId === me.id ? 'a' : p.b.teamId === me.id ? 'b' : null;
    const view = mySide === 'b' ? 'b' : 'a';
    const L = p[view];
    const Rt = p[view === 'a' ? 'b' : 'a'];
    F = { p, mySide, view, need: (mySide && p[mySide].superNeed) || 8, bars: [], live: false, over: false, arena: null, supersUsed: 0, spec: !mySide };
    root.className = `fv${F.spec ? ' spec' : ''}`;
    root.innerHTML = `
      <div class="fv-top">
        <div class="fv-vs">${nameRow(L)}<span class="vs">contra</span>${nameRow(Rt)}</div>
        ${p.challengedBy ? `<div class="fv-banner">¡${esc(p.challengedBy.name)} ${p.challengedBy.names && p.challengedBy.names.length > 1 ? 'te desafían' : 'te desafía'}!</div>` : ''}
        ${p.kind === 'torneo' ? `<div class="fv-tag">Torneo</div>` : ''}
      </div>
      <div class="fv-arena"></div>
      <div class="fv-bottom ${F.spec ? 'is-spec' : 'is-super'}">${F.spec ? spectatorPanel(p) : superPanel(me)}</div>
      <div class="fv-end hidden"></div>`;
    F.arena = createArena(root.querySelector('.fv-arena'), {
      a: p.a, b: p.b, view,
      onEvent: (ev) => sfx.event(ev),
    });
    // Countdown: 3-2-1-¡YA!
    const ms = p.countdownMs || 0;
    if (ms > 0) {
      F.arena.countdown(ms);
      const per = ms / 3;
      for (let i = 0; i < 3; i++) later(() => sfx.tick(), i * per);
      later(() => {
        sfx.go();
        F.live = true;
      }, ms);
      if (p.challengedBy) {
        sfx.challenge();
      }
    } else {
      F.live = true;
    }
    if (F.live || ms <= 0) root.querySelector('.fv-bottom').classList.add('live');
    later(() => root.querySelector('.fv-bottom') && root.querySelector('.fv-bottom').classList.add('live'), ms);
    if (!F.spec) setBars(me.super ? me.super.bars : []);
  }

  function setBars(bars) {
    if (!F || F.spec || !bars) return;
    F.bars = bars;
    const btns = [...root.querySelectorAll('.sb')];
    let all = btns.length > 0;
    btns.forEach((b, i) => {
      const v = Math.min(F.need, bars[i] || 0);
      const full = v >= F.need;
      b.querySelector('.sb-bar i').style.width = `${(v / F.need) * 100}%`;
      b.classList.toggle('full', full);
      if (!full) all = false;
    });
    const panel = root.querySelector('.fv-bottom');
    if (panel) {
      const was = panel.classList.contains('all');
      panel.classList.toggle('all', all);
      if (all && !was) sfx.ready();
    }
  }

  // A server restart drops running fights: if no frames arrive for a while, give the screen back.
  let lastFrameAt = 0;
  setInterval(() => {
    if (!F || F.over) return;
    if (Date.now() - lastFrameAt > 5000) {
      teardown();
      app.fightClosed(null);
    }
  }, 1000);

  function frame(m) {
    if (!F || m.fightId !== F.p.fightId) return;
    lastFrameAt = Date.now();
    F.live = true;
    F.arena.frame(m);
    if (!F.spec && m.bars && m.bars[F.mySide]) setBars(m.bars[F.mySide]);
    if (!F.spec) {
      const used = m[F.mySide] ? m[F.mySide].supers : 0;
      if (used !== F.supersUsed) {
        F.supersUsed = used;
        const el = root.querySelector('[data-r="supers"]');
        if (el) el.textContent = `SÚPER ${used}/2`;
        root.querySelector('.fv-bottom').classList.toggle('spent', used >= 2);
      }
    }
    if (F.spec && m.crowd) {
      const tot = (m.crowd.a || 0) + (m.crowd.b || 0) || 1;
      const ca = root.querySelector('.crowd .ca');
      if (ca) {
        ca.style.width = `${(m.crowd.a / tot) * 100}%`;
        root.querySelector('.crowd .cb').style.width = `${(m.crowd.b / tot) * 100}%`;
      }
    }
  }

  function press(kid) {
    if (!F || F.spec || !F.live || F.over) return;
    const b = root.querySelector(`.sb[data-kid="${kid}"]`);
    if (!b) return;
    sfx.press();
    b.classList.remove('hit');
    void b.offsetWidth;
    b.classList.add('hit');
    const cur = F.bars[kid] || 0;
    // A full bar (or no SÚPER left) needs no request: it saves the server from the mashing.
    if (cur >= F.need || F.supersUsed >= 2) return;
    const next = F.bars.slice();
    next[kid] = cur + 1;
    setBars(next);
    api('super', { kid }).then((r) => {
      if (r && r.ok && F && !F.over && typeof r.bar === 'number') {
        const next = F.bars.slice();
        next[kid] = r.bar;
        setBars(next);
      }
    });
  }

  function cheer(side) {
    if (!F || !F.spec || F.over) return;
    sfx.cheer();
    F.arena.cheer(side);
    api('cheer', { side, fightId: F.p.fightId });
  }

  function end(e) {
    if (!F || e.fightId !== F.p.fightId) return;
    F.over = true;
    F.arena.end({ winner: e.winner, reason: e.reason });
    root.querySelector('.fv-bottom').classList.add('over');
    later(() => showEnd(e), 1700);
  }

  function showEnd(e) {
    if (!F) return;
    const me = app.state.me;
    const mySide = F.mySide;
    const won = mySide ? e.winner === mySide : null;
    const r = mySide && e.rewards ? e.rewards[mySide] : null;
    const winSide = e.winner ? F.p[e.winner] : null;
    const el = root.querySelector('.fv-end');
    el.classList.remove('hidden');
    let title;
    let sub = '';
    if (won === true) {
      title = '¡Ganaron!';
      sfx.win();
    } else if (won === false) {
      title = '¡Perdieron!';
      sub = '¡Casi! Probá con otra pieza.';
      sfx.lose();
    } else {
      title = `¡Ganó ${esc(winSide ? winSide.name : '')}!`;
      sfx.win();
    }
    const chips = [];
    if (r) {
      if (r.box) chips.push(`<span class="rw">${ICONS.box}<b>${r.box === 1 ? 'Caja sorpresa' : `${r.box} cajas`}</b></span>`);
      if (r.key) chips.push(`<span class="rw">${ICONS.key}<b>Una llave</b><small>2 llaves = 1 caja</small></span>`);
      if (r.copa) chips.push(`<span class="rw">${ICONS.cup}<b>¡Una copa!</b></span>`);
      if (r.botUnlocked) chips.push(`<span class="rw hot">${ICONS.star}<b>¡Robot nuevo!</b></span>`);
      for (const s of r.newSlots || []) chips.push(`<span class="rw hot">${ICONS.lock}<b>¡Se abrió ${esc(SLOT_LABELS[s] || s)}!</b></span>`);
    }
    let hintHTML = '';
    if (e.hint && e.hint.side === mySide && mySide) {
      const k = e.hint.kid || FALLBACK_KIDS[0];
      const part = PARTS[e.hint.partId];
      hintHTML = `<div class="hintcard" style="--kc:${k.hex || '#3E7BFA'}">
        <div class="hint-ic">${partIcon(e.hint.partId)}</div>
        <div class="hint-tx"><small>Una idea para ${token(k, 18)} <b>${esc(k.name)}</b>:</small>
        <b>${esc(k.name)} puede poner ${part ? esc(artOf(part)) : 'otra pieza'} ${esc(placeOf(e.hint.slot))}</b>
        <span>${esc(e.hint.text)}</span></div>
        <button class="say" data-say="${esc(e.hint.text)}" aria-label="Escuchar">${ICONS.speaker}</button></div>`;
    }
    const canRevenge = mySide && won === false && me.revenge;
    el.innerHTML = `<div class="endcard ${won === true ? 'won' : won === false ? 'lost' : 'neutral'}">
      <div class="end-t">${title}</div>${sub ? `<p class="end-s">${sub}</p>` : ''}
      <div class="rws">${chips.join('')}</div>${hintHTML}
      <div class="end-btns">
        ${canRevenge ? `<button class="btn go big" data-act="revenge">¡Revancha!</button>` : ''}
        <button class="btn big ${canRevenge ? 'alt' : ''}" data-act="closefight">¡Seguir!</button>
      </div></div>`;
    if (won === true || won === null) confetti(el, 46);
    F.result = e;
    if (!mySide) later(() => F && F.result === e && close(), 6500);
  }

  const FEM = new Set(['sierra', 'lanza', 'pinza', 'pala', 'helice', 'cola', 'bateria', 'cajaExtra', 'caja', 'torre']);
  const PLU = new Set(['chicas', 'grandes', 'orugas', 'patas']);
  function artOf(part) {
    return `${PLU.has(part.id) ? 'unas' : FEM.has(part.id) ? 'una' : 'un'} ${part.name}`;
  }
  const placeOf = (slot) => ({ frenteAbajo: 'abajo', frenteArriba: 'arriba', techo: 'en el techo', atras: 'atrás', cuerpo: 'de cuerpo', ruedas: 'en las ruedas' })[slot] || '';

  function close() {
    const res = F && F.result;
    teardown();
    app.fightClosed(res);
  }

  root.addEventListener('pointerdown', (e) => {
    const sb = e.target.closest('.sb');
    if (sb) {
      e.preventDefault();
      press(Number(sb.dataset.kid));
      return;
    }
    const v = e.target.closest('.vamos');
    if (v) {
      e.preventDefault();
      cheer(v.dataset.side);
    }
  });
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    const sy = e.target.closest('[data-say]');
    if (sy) say(sy.dataset.say);
    if (!t) return;
    sfx.click();
    if (t.dataset.act === 'closefight') close();
    if (t.dataset.act === 'revenge') {
      const rev = app.state.me.revenge;
      teardown();
      app.fightClosed(null, { skipQueue: true });
      if (rev) app.startRitual({ type: 'challenge', target: rev.target, name: rev.name, revenge: true });
    }
  });

  return {
    start, frame, end,
    active: () => !!F,
    live: () => !!(F && !F.over),
    close,
    key(k) {
      if (!F || F.spec || F.over) return false;
      const me = app.state.me;
      const idx = me.kids.findIndex((kid) => kid.key === k);
      if (idx < 0) return false;
      press(idx);
      return true;
    },
    onState() {
      if (!F || F.spec || F.over) return;
      const me = app.state.me;
      if (!me.busy && Date.now() - lastFrameAt > 2500) {
        teardown();
        app.fightClosed(null);
        return;
      }
      if (me.super && me.super.need) F.need = me.super.need;
    },
  };
}
