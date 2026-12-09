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

// ================================================================ Liga

export function liga(S) {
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
  const tiles = new Map(); // fightId -> {el, arena}
  const timers = new Set();

  function relayout() {
    const n = Math.min(tiles.size, 9);
    grid.className = 'fights n' + n;
    let e = grid.querySelector(':scope > .empty');
    if (!tiles.size && !e) grid.appendChild(h('<div class="empty">Esperando la próxima pelea<small>Los equipos se desafían desde su compu</small></div>'));
    if (tiles.size && e) e.remove();
  }

  function addTile(f) {
    if (tiles.has(f.fightId) || f.kind === 'bot') return;
    const t = h(`<div class="card ft pop"><div class="vs">${esc(f.a.name)}<em>contra</em>${esc(f.b.name)}</div><div class="ar"></div></div>`);
    grid.appendChild(t);
    const holder = t.querySelector('.ar');
    const arena = makeArena(holder, f, { onEvent: (ev) => { if (ev.type === 'hit' && Math.random() < 0.15) sfx.hit(); } });
    tiles.set(f.fightId, { el: t, arena });
    relayout();
  }

  for (const f of ctx.activeFights()) addTile(f);
  relayout();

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
    fight(type, f, msg) {
      if (f.kind === 'bot') return;
      if (type === 'start') { addTile(f); sfx.whoosh(); }
      const tile = tiles.get(f.fightId);
      if (!tile) return;
      if (type === 'frame') tile.arena.frame(msg);
      if (type === 'end') {
        tile.arena.end(msg);
        tile.el.classList.add('done');
        sfx.win();
        const tm = setTimeout(() => { tile.arena.destroy(); tile.el.remove(); tiles.delete(f.fightId); timers.delete(tm); relayout(); }, 4500);
        timers.add(tm);
      }
    },
    cheer() {},
    destroy() { timers.forEach(clearTimeout); tiles.forEach((t) => t.arena.destroy()); },
  };
}

// ================================================================ Torneo

function roundName(count) {
  return count === 1 ? 'Final' : count === 2 ? 'Semis' : count === 4 ? 'Cuartos' : count === 8 ? 'Octavos' : 'Ronda';
}

export function torneo(S, ctx) {
  const el = h(`<section class="view v-torneo">
    <div class="bracket"></div>
    <div class="tstage">
      <div class="tnames">
        <div class="tside a"><span class="big"></span><div class="meter"><i></i></div><div class="cheers"></div></div>
        <div class="tvs">contra</div>
        <div class="tside b"><span class="big"></span><div class="meter"><i></i></div><div class="cheers"></div></div>
      </div>
      <div class="tarena"><div class="arw"></div></div>
      <div class="fx"></div>
    </div></section>`);
  const bracket = el.querySelector('.bracket');
  const stage = el.querySelector('.tstage');
  const holder = el.querySelector('.arw');
  const fx = el.querySelector('.fx');
  const sideEl = { a: el.querySelector('.tside.a'), b: el.querySelector('.tside.b') };
  let arena = null;
  let curFight = null;
  let overlay = null;
  let overlayKey = '';
  let crowd = { a: 0, b: 0 };
  let champDone = false;
  let lastTick = -1;

  function showCrowd() {
    const mx = Math.max(12, crowd.a, crowd.b) * 1.1;
    for (const s of ['a', 'b']) {
      sideEl[s].querySelector('.meter i').style.width = Math.min(100, (100 * crowd[s]) / mx) + '%';
      sideEl[s].querySelector('.cheers').textContent = crowd[s] ? `${crowd[s]} ¡Vamos!` : '¡Vamos!';
    }
  }

  function setNames(f) {
    for (const s of ['a', 'b']) setHTML(sideEl[s].querySelector('.big'), f ? f[s].names.join('|') : 'none', f ? nm(f[s]) : '');
    el.querySelector('.tvs').style.visibility = f ? 'visible' : 'hidden';
  }

  function openFight(f) {
    if (curFight && curFight.fightId === f.fightId) return;
    arena?.destroy();
    holder.innerHTML = '';
    curFight = f;
    crowd = { a: 0, b: 0 };
    arena = makeArena(holder, f, { big: true, onEvent: arenaSound });
    setNames(f);
    showCrowd();
  }

  function drawBracket(tn) {
    const labels = tn.labels || {};
    const nameOf = (id) => labels[id] || (S.teamById.get(id) || {}).name || '';
    const rounds = tn.rounds || [];
    const sig = JSON.stringify([rounds, tn.current, labels]);
    if (bracket._sig === sig) return;
    bracket._sig = sig;
    bracket.innerHTML = rounds.map((r, ri) => `<div class="rd"><h4>${roundName(r.length)}</h4><div class="rm">${r.map((m, mi) => {
      const cur = tn.current && tn.current.round === ri && tn.current.idx === mi;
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
      if (!tn) { setNames(null); setOverlay('none', '<div class="wait">Preparando el torneo…</div>'); bracket.innerHTML = ''; return; }
      drawBracket(tn);
      // Adopt the current fight (if its fightStart arrived before this view existed).
      if (tn.current) {
        const f = ctx.activeFights().find((x) => x.fightId === tn.current.fightId);
        if (f) openFight(f);
      }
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
      } else if (!curFight && tn.state !== 'fighting') {
        setOverlay('gap', '<div class="wait">Siguiente pelea…</div>');
      } else {
        setOverlay('', '');
      }
      if (tn.state !== 'pit') lastTick = -1;
    },
    fight(type, f, msg) {
      if (f.kind !== 'torneo') return;
      if (type === 'start') { openFight(f); sfx.whoosh(); }
      if (!curFight || curFight.fightId !== f.fightId) return;
      if (type === 'frame') {
        arena.frame(msg);
        if (msg.crowd) { crowd = { a: Math.max(crowd.a, msg.crowd.a || 0), b: Math.max(crowd.b, msg.crowd.b || 0) }; showCrowd(); }
      }
      if (type === 'end') { arena.end(msg); sfx.win(); }
    },
    cheer(msg) {
      if (!curFight || msg.fightId !== curFight.fightId) return;
      const s = msg.side === 'b' ? 'b' : 'a';
      crowd[s] += 1;
      showCrowd();
      sfx.cheer(s === 'b' ? 1 : 0);
      if (reduced() || fx.childElementCount > 60) return;
      const d = document.createElement('div');
      d.className = 'fly';
      d.innerHTML = Math.random() < 0.55 ? heart(s === 'a' ? '#E5484D' : '#3E7BFA') : star(s === 'a' ? '#FFD23F' : '#7FD1FF');
      d.style.left = (s === 'a' ? 3 + Math.random() * 6 : 91 - Math.random() * 6) + '%';
      d.style.top = 50 + Math.random() * 38 + '%';
      d.style.setProperty('--dx', (s === 'a' ? 1 : -1) * (6 + Math.random() * 22) + 'rem');
      d.style.setProperty('--dy', -(14 + Math.random() * 18) + 'rem');
      d.style.setProperty('--rot', (Math.random() * 60 - 30) + 'deg');
      d.addEventListener('animationend', () => d.remove());
      fx.appendChild(d);
    },
    destroy() { arena?.destroy(); },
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
