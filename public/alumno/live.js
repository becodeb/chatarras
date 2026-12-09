// Tournament spectator screen: every team that is not fighting watches a grid of all live fights
// (small arenas with names and ¡Vamos! buttons) or, when no fight is live, the bracket.
import { createArena } from '../shared/arena.js?v=__V__';
import { esc } from './ui.js?v=__V__';
import { api } from './net.js?v=__V__';
import { sfx } from './sound.js?v=__V__';

export function createLive(app) {
  const root = document.createElement('div');
  root.className = 'lv hidden';
  root.innerHTML = `<div class="lv-top"><b>Torneo</b><span class="lv-msg"></span></div><div class="lv-grid"></div><div class="lv-bracket"></div>`;
  document.body.appendChild(root);
  const grid = root.querySelector('.lv-grid');
  const bracketEl = root.querySelector('.lv-bracket');
  const msg = root.querySelector('.lv-msg');
  const tiles = new Map(); // fightId -> {el, arena, p}
  let bracketSig = '';

  function layout() {
    const n = tiles.size;
    const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
    grid.style.setProperty('--cols', cols);
    grid.style.setProperty('--rows', Math.ceil(Math.max(n, 1) / cols));
    grid.classList.toggle('dense', n > 4);
    grid.classList.toggle('hidden', n === 0);
    bracketEl.classList.toggle('hidden', n > 0);
    msg.textContent = n ? (n === 1 ? '1 pelea en vivo' : `${n} peleas en vivo`) : 'Esperando la próxima ronda';
  }

  function start(p) {
    if (tiles.has(p.fightId)) return;
    const el = document.createElement('div');
    el.className = 'lv-tile';
    el.innerHTML = `<div class="lv-vs"><span>${esc(p.a.name)}</span><em>contra</em><span>${esc(p.b.name)}</span></div>
      <div class="lv-ar"></div>
      <div class="lv-btns"><button class="vamos" data-side="a" style="--kc:#E5484D"><b>¡Vamos!</b></button><button class="vamos" data-side="b" style="--kc:#3E7BFA"><b>¡Vamos!</b></button></div>`;
    el.dataset.fight = p.fightId;
    grid.appendChild(el);
    const arena = createArena(el.querySelector('.lv-ar'), { a: p.a, b: p.b, view: 'a' });
    if (p.countdownMs > 0) arena.countdown(p.countdownMs);
    tiles.set(p.fightId, { el, arena, p });
    layout();
  }

  function frame(m) {
    const t = tiles.get(m.fightId);
    if (t) t.arena.frame(m);
  }

  function end(e) {
    const t = tiles.get(e.fightId);
    if (!t) return;
    t.arena.end({ winner: e.winner, reason: e.reason });
    t.el.classList.add('done');
    t.el.querySelector('.lv-btns').classList.add('hidden');
    setTimeout(() => {
      t.arena.destroy();
      t.el.remove();
      tiles.delete(e.fightId);
      layout();
    }, 2800);
  }

  function bracketHTML(tn, me) {
    const labels = tn.labels || {};
    const live = new Set((tn.current || []).map((c) => `${c.round}:${c.idx}`));
    const names = new Map((app.state.teams || []).map((t) => [t.id, t.name]));
    names.set(me.id, me.name);
    const nameOf = (id) => (id ? esc(labels[id] || names.get(id) || '') : '');
    const name = (m, id, mine) => {
      if (!id) return `<div class="bye">${m.bye ? 'pasa directo' : '?'}</div>`;
      return `<div class="${m.winner ? (m.winner === id ? 'w' : 'l') : ''}${id === me.id ? ' me' : ''}">${nameOf(id)}</div>`;
    };
    return (tn.rounds || [])
      .map((r, ri) => `<div class="lb-rd"><h4>${r.length === 1 ? 'Final' : r.length === 2 ? 'Semis' : r.length === 4 ? 'Cuartos' : r.length === 8 ? 'Octavos' : 'Ronda'}</h4>${r
        .map((m, mi) => `<div class="lb-m${live.has(`${ri}:${mi}`) ? ' cur' : ''}">${name(m, m.a)}${name(m, m.b)}</div>`)
        .join('')}</div>`)
      .join('');
  }

  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.vamos');
    if (!b) return;
    e.preventDefault();
    const tile = b.closest('.lv-tile');
    const t = tile && tiles.get(Number(tile.dataset.fight));
    if (!t) return;
    sfx.cheer();
    t.arena.cheer(b.dataset.side);
    api('cheer', { side: b.dataset.side, fightId: t.p.fightId });
  });

  return {
    start, frame, end,
    /** Called on every state push: show the grid while the tournament is fighting. */
    sync(state) {
      const tn = state.tournament;
      const me = state.me;
      const show = !!(state.phase === 'torneo' && tn && (tn.state === 'fighting' || tn.state === 'gap') && me);
      root.classList.toggle('hidden', !show);
      if (!show) {
        if (tiles.size && (!tn || tn.state === 'pit' || tn.state === 'done' || state.phase !== 'torneo')) {
          for (const t of tiles.values()) { t.arena.destroy(); t.el.remove(); }
          tiles.clear();
        }
        layout();
        return;
      }
      const sig = JSON.stringify([tn.rounds, tn.current, tn.labels]);
      if (sig !== bracketSig) {
        bracketSig = sig;
        bracketEl.innerHTML = bracketHTML(tn, me);
      }
      layout();
    },
  };
}
