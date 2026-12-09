// The five phase views. Each view: { el, update(S), fight(type, f, msg), cheer(msg), destroy() }.
import { esc, namesHTML, token, kidOf, machine, logo, trophy, heart, star, teamLabel, icons } from './art.js?v=__V__';
import { h, sync, setHTML, fmtClock, confetti, feedBlock, makeArena, reduced, colsFor } from './util.js?v=__V__';
import { sfx } from './audio.js?v=__V__';
import { tutorial } from './tutorial.js?v=__V__';

const BOT_COUNT = 7;
const HOST = 'chatarras.becode.com.ar';

/** Display parts of a team-like object (state card or fightStart side). */
const nm = (t) => namesHTML(t);

function arenaSound(ev) {
  if (ev.type === 'hit') sfx.hit();
  else if (ev.type === 'super') sfx.go();
  else if (ev.type === 'ko' || ev.type === 'off' || ev.type === 'flip' || ev.type === 'ram') sfx.crash();
}

// ================================================================ Llegada

export function llegada(S) {
  const el = h(`<section class="view v-llegada">
    <div class="join"><div class="l1">Entren a</div><div class="url"><b>${HOST}</b></div></div>
    <div class="tutslot"></div>
    <div class="count"></div>
    <div class="teams"></div></section>`);
  const tut = tutorial();
  el.querySelector('.tutslot').appendChild(tut.el);
  const teams = el.querySelector('.teams');
  const count = el.querySelector('.count');
  let first = true;
  return {
    el,
    update(S) {
      const n = S.teams.length;
      count.textContent = n === 0 ? 'Todavía no entró nadie' : n === 1 ? '1 equipo adentro' : `${n} equipos adentro`;
      teams.classList.toggle('many', n > 10);
      el.classList.toggle('crowd', n > 10);
      let fresh = 0;
      sync(teams, S.teams, (t) => t.id,
        () => h('<div class="card tc"><div class="mw"></div><div class="nms"></div></div>'),
        (c, t) => {
          if (c._isNew) { c._isNew = false; if (!first) { c.classList.add('pop'); fresh++; } }
          c.classList.toggle('sm', n > 10);
          setHTML(c.querySelector('.mw'), JSON.stringify([t.cfg, t.look]), machine(t));
          setHTML(c.querySelector('.nms'), t.names.join('|'), nm(t));
        });
      if (fresh) sfx.pop();
      first = false;
    },
    fight() {}, cheer() {}, destroy() { tut.destroy(); },
  };
}

// ================================================================ Live fight tiles (shared)

/** Grid of live fights: 1 big, 2-4 as 2x2, 5-9 as 3x3, more as 4x4 (CSS classes n1..n25). */
function makeTiles(grid, { kinds, emptyHTML, big = false, keepMs = 4500 }) {
  const tiles = new Map(); // fightId -> {el, arena, crowd}
  const timers = new Set();

  function relayout() {
    const n = tiles.size;
    const dim = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : 5;
    grid.className = `fights n${n} d${dim}`;
    const e = grid.querySelector(':scope > .empty');
    if (!n && !e && emptyHTML) grid.appendChild(h(emptyHTML));
    if (n && e) e.remove();
  }

  function add(f) {
    if (tiles.has(f.fightId) || !kinds.includes(f.kind)) return null;
    const solo = big && tiles.size === 0;
    const t = h(`<div class="card ft pop"><div class="vs">${esc(f.a.name)}<em>contra</em>${esc(f.b.name)}</div><div class="ar"></div>${f.kind === 'torneo' ? '<div class="crowd"><span class="ca">¡Vamos!</span><span class="cb">¡Vamos!</span></div>' : ''}</div>`);
    grid.appendChild(t);
    const arena = makeArena(t.querySelector('.ar'), f, { big: solo, onEvent: (ev) => { if (ev.type === 'hit' && Math.random() < (solo ? 1 : 0.12)) sfx.hit(); } });
    const tile = { el: t, arena, crowd: { a: 0, b: 0 } };
    tiles.set(f.fightId, tile);
    relayout();
    return tile;
  }

  function showCrowd(tile) {
    const ca = tile.el.querySelector('.ca');
    if (!ca) return;
    ca.textContent = tile.crowd.a ? `${tile.crowd.a} ¡Vamos!` : '¡Vamos!';
    tile.el.querySelector('.cb').textContent = tile.crowd.b ? `${tile.crowd.b} ¡Vamos!` : '¡Vamos!';
  }

  return {
    count: () => tiles.size,
    adopt(list) { for (const f of list) add(f); relayout(); },
    fight(type, f, msg) {
      if (!kinds.includes(f.kind)) return;
      if (type === 'start') { add(f); sfx.whoosh(); }
      const tile = tiles.get(f.fightId);
      if (!tile) return;
      if (type === 'frame') {
        tile.arena.frame(msg);
        if (msg.crowd) { tile.crowd = { a: Math.max(tile.crowd.a, msg.crowd.a || 0), b: Math.max(tile.crowd.b, msg.crowd.b || 0) }; showCrowd(tile); }
      }
      if (type === 'end') {
        tile.arena.end(msg);
        tile.el.classList.add('done');
        sfx.win();
        const tm = setTimeout(() => { tile.arena.destroy(); tile.el.remove(); tiles.delete(f.fightId); timers.delete(tm); relayout(); }, keepMs);
        timers.add(tm);
      }
    },
    cheer(msg) {
      const tile = tiles.get(msg.fightId);
      if (!tile) return;
      const s = msg.side === 'b' ? 'b' : 'a';
      tile.crowd[s] += 1;
      showCrowd(tile);
      tile.arena.cheer(s);
      sfx.cheer(s === 'b' ? 1 : 0);
    },
    destroy() { timers.forEach(clearTimeout); tiles.forEach((t) => t.arena.destroy()); tiles.clear(); },
  };
}

// ================================================================ Liga

/** Liga: the machine gallery, replaced by the live classmate fights (clase layout) while any are running. */
export function liga(S, ctx) {
  const gallery = ligaGallery(S);
  const live = clase(S, ctx);
  live.el.classList.add('hidden');
  const el = h('<div class="ligawrap"></div>');
  el.append(gallery.el, live.el);
  let shown = false;
  const swap = () => {
    const on = live.count() > 0;
    if (on === shown) return;
    shown = on;
    live.el.classList.toggle('hidden', !on);
    gallery.el.classList.toggle('hidden', on);
  };
  return {
    el,
    update(S) { gallery.update(S); live.update(S); swap(); },
    fight(type, f, msg) { live.fight(type, f, msg); swap(); if (type === 'end') setTimeout(swap, 4700); },
    cheer() {},
    destroy() { gallery.destroy(); live.destroy(); },
  };
}

function ligaGallery(S) {
  const el = h(`<section class="view v-liga"><div class="grid"></div><div class="side"></div></section>`);
  const grid = el.querySelector('.grid');
  const feed = feedBlock('Lo que pasa');
  el.querySelector('.side').appendChild(feed.el);
  let first = true;
  return {
    el,
    update(S) {
      const n = S.teams.length;
      grid.classList.toggle('dense', n > 12);
      grid.style.setProperty('--cols', Math.min(colsFor(n), 6));
      sync(grid, S.teams, (t) => t.id,
        () => h('<div class="card lc"><div class="nms"></div><div class="mw"></div><div class="dots"></div><div class="meta"></div></div>'),
        (c, t) => {
          if (c._isNew) { c._isNew = false; if (!first) c.classList.add('pop'); }
          c.classList.toggle('busy', !!t.busy);
          setHTML(c.querySelector('.nms'), t.names.join('|') + t.kids?.length, nm(t));
          setHTML(c.querySelector('.mw'), JSON.stringify([t.cfg, t.look, t.busy]), machine(t));
          setHTML(c.querySelector('.dots'), String(t.botsBeaten), Array.from({ length: BOT_COUNT }, (_, i) => `<i class="${i < t.botsBeaten ? 'on' : ''}"></i>`).join(''));
          setHTML(c.querySelector('.meta'), [t.unlockedCount, t.boxes, t.busy].join(), `<span><b>${t.unlockedCount}</b> piezas</span>${t.busy ? '<span class="fgt">peleando</span>' : t.boxes ? `<span>${icons.box}<b>${t.boxes}</b></span>` : ''}`);
        });
      feed.update(S.feed, { onNew: () => sfx.blip() });
      first = false;
    },
    fight() {}, cheer() {}, destroy() {},
  };
}

// ================================================================ Contra la clase

const cup = `<svg class="cup" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3 H18 C18 11 16 14 12 15 C8 14 6 11 6 3 Z M6 5 C2 5 2 10 7 11 M18 5 C22 5 22 10 17 11 M10 15 V19 M7 21 H17 M8 19 H16" fill="#FFD23F" stroke="#2A2833" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;

export function clase(S, ctx) {
  const el = h(`<section class="view v-clase"><div class="main"><div class="sec">Peleas en vivo</div><div class="fights"></div></div>
    <div class="side"><div class="card rank"><div class="sec">Copas</div><ol></ol></div></div></section>`);
  const grid = el.querySelector('.fights');
  const ol = el.querySelector('ol');
  const feed = feedBlock('Lo que pasa');
  el.querySelector('.side').appendChild(feed.el);
  const tiles = makeTiles(grid, { kinds: ['clase'], emptyHTML: '<div class="empty">Esperando la próxima pelea<small>Los equipos se desafían desde su compu</small></div>' });
  tiles.adopt(ctx.activeFights());

  return {
    el,
    update(S) {
      const rank = [...S.teams].sort((a, b) => b.copas - a.copas).slice(0, 8);
      sync(ol, rank, (t) => t.id, () => h('<li><span class="n"></span><span class="who"></span><span class="c"></span></li>'), (li, t) => {
        li.querySelector('.n').textContent = rank.indexOf(t) + 1;
        setHTML(li.querySelector('.who'), t.names.join('|'), nm(t));
        setHTML(li.querySelector('.c'), String(t.copas), `${cup}${t.copas}`);
      });
      feed.update(S.feed, { onNew: () => sfx.blip() });
    },
    fight(type, f, msg) { tiles.fight(type, f, msg); },
    count: () => tiles.count(),
    cheer() {},
    destroy() { tiles.destroy(); },
  };
}

// ================================================================ Torneo

function roundName(count) {
  return count === 1 ? 'Final' : count === 2 ? 'Semis' : count === 4 ? 'Cuartos' : count === 8 ? 'Octavos' : 'Ronda';
}

export function torneo(S, ctx) {
  const el = h(`<section class="view v-torneo">
    <div class="bracket"></div>
    <div class="tstage"><div class="fights n0"></div></div></section>`);
  const bracket = el.querySelector('.bracket');
  const stage = el.querySelector('.tstage');
  const tiles = makeTiles(el.querySelector('.fights'), { kinds: ['torneo'], big: true, keepMs: 3500 });
  tiles.adopt(ctx.activeFights());
  let overlay = null;
  let overlayKey = '';
  let champDone = false;
  let lastTick = -1;

  function drawBracket(tn) {
    const labels = tn.labels || {};
    const nameOf = (id) => labels[id] || (S.teamById.get(id) || {}).name || '';
    const rounds = tn.rounds || [];
    const live = new Set((tn.current || []).map((c) => `${c.round}:${c.idx}`));
    const sig = JSON.stringify([rounds, [...live], labels]);
    if (bracket._sig === sig) return;
    bracket._sig = sig;
    const first = rounds[0] ? rounds[0].length : 1;
    bracket.style.setProperty('--bs', first > 8 ? '.62' : first > 4 ? '.8' : '1');
    bracket.innerHTML = rounds.map((r, ri) => `<div class="rd"><h4>${roundName(r.length)}</h4><div class="rm">${r.map((m, mi) => {
      const cur = live.has(`${ri}:${mi}`);
      const line = (id) => {
        if (!id) return `<div class="bye">${m.bye ? 'pasa directo' : '?'}</div>`;
        const cls = m.winner ? (m.winner === id ? 'w' : 'l') : '';
        return `<div class="${cls}">${esc(nameOf(id))}</div>`;
      };
      return `<div class="bm ${cur ? 'cur' : ''}">${line(m.a)}${line(m.b)}</div>`;
    }).join('')}</div></div>`).join('') || '<div class="rd"><h4>Cuadro</h4></div>';
  }

  function setOverlay(key, html) {
    if (overlayKey === key) return overlay;
    overlay?.remove();
    overlay = null;
    overlayKey = key;
    if (html) { overlay = h(html); stage.appendChild(overlay); }
    return overlay;
  }

  return {
    el,
    update(S) {
      const tn = S.tour;
      if (!tn) { setOverlay('none', '<div class="wait">Preparando el torneo…</div>'); bracket.innerHTML = ''; return; }
      drawBracket(tn);
      tiles.adopt(ctx.activeFights().filter((f) => (tn.current || []).some((c) => c.fightId === f.fightId)));
      const leftMs = (tn.pitEndsAt || 0) - ctx.now();
      if (tn.state === 'done') {
        const champ = tn.champion;
        const team = S.teamById.get(champ);
        const label = (tn.labels || {})[champ] || (team && team.name) || '';
        const names = team ? nm(team) : esc(label);
        const o = setOverlay('done:' + champ, `<div class="champ">${trophy()}<h2>${champ ? (team && team.names.length === 1 ? '¡Campeón del torneo!' : '¡Campeones del torneo!') : 'Torneo terminado'}</h2><div class="who">${names}</div>${team ? `<div class="mw">${machine(team)}</div>` : ''}</div>`);
        if (o && !champDone && champ) { champDone = true; confetti(o, 140); sfx.fanfare(); }
      } else if (tn.state === 'pit') {
        const secs = Math.max(0, Math.ceil(leftMs / 1000));
        const o = setOverlay('pit', `<div class="pit"><div class="w1">¡Boxes!</div><div class="w2">Abran cajas y arreglen su máquina</div><div class="w3"></div></div>`);
        if (o) {
          o.querySelector('.w3').textContent = secs;
          if (secs !== lastTick) { lastTick = secs; if (secs > 0 && secs <= 5) sfx.tick(); if (secs === 0) sfx.go(); }
        }
      } else if (!tiles.count() && tn.state !== 'fighting') {
        setOverlay('gap', '<div class="wait">Siguiente ronda…</div>');
      } else {
        setOverlay('', '');
      }
      if (tn.state !== 'pit') lastTick = -1;
    },
    fight(type, f, msg) { tiles.fight(type, f, msg); },
    cheer(msg) { tiles.cheer(msg); },
    destroy() { tiles.destroy(); },
  };
}

// ================================================================ Premios

export function premios(S, ctx) {
  const el = h(`<section class="view v-premios"></section>`);
  let built = '';
  let stage = 'podium';
  let timers = [];
  let awardEls = [];
  let podEls = [];
  let revealed = 0;
  let adv = null;

  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clear = () => { timers.forEach(clearTimeout); timers = []; };

  function podiumHTML(S) {
    const p = S.podium;
    if (!p || !p.champion) return '';
    const pick = (id, n) => ({ n, team: S.teamById.get(id), label: (S.tour && S.tour.labels && S.tour.labels[id]) || '' });
    const second = p.finalist ? pick(p.finalist, 2) : null;
    const third = p.semifinalists && p.semifinalists[0] ? pick(p.semifinalists[0], 3) : null;
    const col = (x) => (x ? `<div class="pod p${x.n} hidden">${x.n === 1 ? trophy() : ''}${x.team ? `<div class="mw">${machine(x.team)}</div>` : ''}<div class="nms">${x.team ? nm(x.team) : esc(x.label)}</div><div class="blk">${x.n}</div></div>` : '<div class="pod hidden"></div>');
    const title = p.source === 'copas' ? 'Podio de copas' : 'El podio';
    return `<div class="sec bigsec">${title}</div><div class="podium">${col(second)}${col(pick(p.champion, 1))}${col(third)}</div>`;
  }

  function awardsHTML(S) {
    const aw = S.awards || [];
    return `<div class="sec bigsec">Premios para todos</div><div class="awards" style="--cols:${colsFor(aw.length)}">${aw.map((a) => {
      const t = S.teamById.get(a.teamId);
      return `<div class="card aw hidden"><div class="ti">${esc(a.title)}</div><div class="mw">${t ? machine(t) : ''}</div><div class="nms">${t ? nm(t) : ''}</div><div class="ds">${esc(a.reason || '')}</div></div>`;
    }).join('')}</div>`;
  }

  function revealAll() {
    clear();
    revealed = awardEls.length;
    awardEls.forEach((a) => a.classList.remove('hidden'));
  }

  function nextAward() {
    if (revealed >= awardEls.length) return;
    const a = awardEls[revealed++];
    sfx.drum(0.7);
    later(() => { a.classList.remove('hidden'); a.classList.add('pop'); sfx.reveal(); later(nextAward, 900); }, 800);
  }

  function showAwards(S) {
    stage = 'awards';
    clear();
    el.innerHTML = awardsHTML(S);
    awardEls = [...el.querySelectorAll('.aw')];
    revealed = 0;
    adv = revealAll;
    nextAward();
  }

  function startPodium(S) {
    const html = podiumHTML(S);
    if (!html) return showAwards(S);
    stage = 'podium';
    el.innerHTML = html + '<div class="hint">Tocá la pantalla para ver los premios</div>';
    podEls = [...el.querySelectorAll('.pod')];
    const [p2, p1, p3] = podEls;
    const order = [p3, p2];
    let t = 800;
    order.forEach((p) => { if (!p) return; later(() => { p.classList.remove('hidden'); p.classList.add('pop'); sfx.reveal(); }, t); t += 1600; });
    later(() => sfx.drum(1.6), t);
    later(() => { p1.classList.remove('hidden'); p1.classList.add('pop'); sfx.fanfare(); confetti(el, 120); }, t + 1700);
    later(() => showAwards(S), t + 1700 + 9000);
    adv = () => showAwards(S);
  }

  const onClick = () => adv && adv();
  el.addEventListener('click', onClick);

  return {
    el,
    update(S) {
      if (!S.awards) return;
      const sig = String(S.awards.length) + (S.podium ? S.podium.champion : '');
      if (built === sig) return;
      const fresh = !built;
      built = sig;
      if (fresh) startPodium(S);
      else if (stage === 'awards') { const r = revealed; el.innerHTML = awardsHTML(S); awardEls = [...el.querySelectorAll('.aw')]; awardEls.forEach((a, i) => i < r && a.classList.remove('hidden')); }
    },
    fight() {}, cheer() {},
    destroy() { clear(); el.removeEventListener('click', onClick); },
  };
}

export const VIEWS = { llegada, liga, clase, torneo, premios };
