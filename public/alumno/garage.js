// The garage: the main student screen (machine, stat bars, slot pickers, cosmetics, phase strip).
import { PARTS, SLOTS, SLOT_LABELS, SLOT_UNLOCK_WINS, COSMETIC_SLOTS, COSMETIC_KEYS, slotOptions, BOTS, botAt } from '../game/parts.js?v=__V__';
import { stats, STAT_MAX } from '../game/sim.js?v=__V__';
import { partIcon, cosmeticIcon } from '../game/draw.js?v=__V__';
import { $, $$, esc, token, kidTag, machine, ICONS, setHTML, fmtClock, FALLBACK_KIDS } from './ui.js?v=__V__';

const STAT_DEF = [
  ['ataque', 'Ataque', '#E5484D'],
  ['vida', 'Vida', '#30A46C'],
  ['empuje', 'Empuje', '#3E7BFA'],
  ['rapidez', 'Rapidez', '#FFC53D'],
  ['peso', 'Peso', '#8E4EC6'],
];
const COSM_LABEL = { pintura: 'Pintura', calcomania: 'Calcomanía', antena: 'Antena', piloto: 'Piloto' };
const WINS_TEXT = (n) => (n === 1 ? '1 victoria' : `${n} victorias`);

/** "13:42" from the schedule when the next phase is the league, else ''. */
const ligaAt = (state) => {
  const nx = state.schedule && state.schedule.auto && state.schedule.next;
  if (!nx || nx.phase !== 'liga') return '';
  const d = new Date(nx.at - 3 * 3600 * 1000);
  return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

export const missionText = (state) => {
  const me = state.me;
  const tn = state.tournament;
  switch (state.phase) {
    case 'llegada':
      return ligaAt(state) ? `Decoren su máquina. A las ${ligaAt(state)} empiezan las peleas.` : 'Armá tu máquina. Cada uno elige sus piezas.';
    case 'liga':
      return me.botsBeaten >= BOTS.length ? `Ganale a ${botAt(me.botsBeaten, me.id).name} o desafiá a un compañero.` : `Ganale a ${BOTS[me.botsBeaten].name} para abrir una caja. También podés desafiar a un compañero.`;
    case 'clase':
      return me.revenge ? `¡Revancha! Desafiá otra vez a ${me.revenge.name}.` : 'Desafiá a otro equipo. Peleen juntos con el SÚPER.';
    case 'torneo':
      if (tn && tn.state === 'pit') return '¡Boxes! Cambien piezas y abran cajas.';
      if (tn && tn.state === 'done') return '¡El torneo terminó!';
      return 'Mirá la pelea y alentá con ¡Vamos!';
    case 'premios':
      return '¡Premios para todos!';
    default:
      return '';
  }
};

export function createGarage(root, app) {
  root.innerHTML = `
  <div class="g">
    <header class="g-head">
      <div class="brand"><span class="brand-hl">Choque</span> de Chatarras</div>
      <div class="g-pill" data-r="pill"></div>
      <div class="g-grow"></div>
      <div class="g-count" data-r="counts"></div>
      <button class="icon-btn" data-act="mute" aria-label="Sonido"></button>
    </header>
    <div class="g-mission card" data-r="mission"></div>
    <div class="g-main">
      <section class="g-left card"><div data-r="stage"></div><div data-r="stats"></div></section>
      <section class="g-right card"><div class="g-slots" data-r="slots"></div><div class="g-tiles" data-r="tiles"></div></section>
    </div>
    <section class="g-strip" data-r="strip"></section>
  </div>`;
  const R = Object.fromEntries($$('[data-r]', root).map((e) => [e.dataset.r, e]));

  function owner(me, key) {
    const i = me.owners ? me.owners[key] ?? 0 : 0;
    return me.kids[Math.min(i, me.kids.length - 1)] || FALLBACK_KIDS[0];
  }

  function slotLocked(me, slot) {
    return SLOT_UNLOCK_WINS[slot] != null && !(me.unlockedSlots && me.unlockedSlots[slot]);
  }

  function renderHead(state) {
    const me = state.me;
    const ph = (state.phases || []).find((p) => p.id === state.phase);
    setHTML(R.pill, `${state.phase}`, `<b>${esc(ph ? ph.name : state.phase)}</b><span data-clock="phase"></span>`);
    const keys = [0, 1].map((i) => (i < me.keys ? ICONS.key : ICONS.keyOff)).join('');
    const boxBtn =
      me.boxes > 0
        ? `<button class="boxbtn" data-act="box" aria-label="Abrir caja"><span class="boxbtn-ic">${ICONS.box}</span><b>×${me.boxes}</b><span class="boxbtn-t">¡Abrir!</span></button>`
        : `<span class="boxbtn off" title="Cajas">${ICONS.box}<b>×0</b></span>`;
    setHTML(R.counts, `${me.keys}|${me.boxes}|${me.copas}`, `<span class="keys" title="Llaves: 2 llaves abren una caja">${keys}</span>${boxBtn}<span class="cups" title="Copas">${ICONS.cup}<b>×${me.copas}</b></span>`);
    const muteBtn = $('[data-act="mute"]', root);
    muteBtn.innerHTML = app.isMuted() ? ICONS.soundOff : ICONS.soundOn;
  }

  function renderMission(state) {
    const text = missionText(state);
    setHTML(R.mission, text, `<button class="say" data-act="say" data-say="${esc(text)}" aria-label="Escuchar">${ICONS.speaker}</button><p>${esc(text)}</p>`);
  }

  function renderStage(state) {
    const me = state.me;
    const kids = me.kids.map((k) => kidTag(k, 24)).join('');
    setHTML(R.stage, JSON.stringify([me.cfg, me.look]) + me.kids.map((k) => k.name).join(), () =>
      `<div class="stage"><div class="stage-art">${machine(me.cfg, me.look)}</div></div><div class="stage-names">${kids}</div>`);
    const s = stats(me.cfg);
    setHTML(R.stats, JSON.stringify(s), () =>
      `<div class="stats">${STAT_DEF.map(([k, label, c]) => {
        const pct = Math.max(4, Math.min(100, (s[k] / STAT_MAX[k]) * 100));
        return `<div class="stat"><span class="stat-l">${label}</span><span class="stat-bar"><i style="width:${pct}%;background:${c}"></i></span><b>${s[k]}</b></div>`;
      }).join('')}</div>`);
  }

  function renderSlots(state) {
    const me = state.me;
    const tab = app.U.tab;
    const rows = [];
    for (const slot of SLOTS) {
      const k = owner(me, slot);
      const locked = slotLocked(me, slot);
      const cur = PARTS[me.cfg[slot]];
      rows.push(
        `<button class="srow${tab === slot ? ' on' : ''}${locked ? ' locked' : ''}" style="--kc:${k.hex}" data-act="tab" data-tab="${slot}">
          <span class="srow-tk">${token(k, 26)}</span>
          <span class="srow-t"><b>${SLOT_LABELS[slot]}</b><small>${locked ? 'Cerrado' : esc(cur && me.cfg[slot] !== 'nada' ? cur.name : 'Nada')}</small></span>
          ${locked ? ICONS.lock : app.U.fresh[slot] ? '<span class="newdot">¡Nuevo!</span>' : ''}</button>`,
      );
    }
    rows.push('<div class="srow-sep">Para lucirse</div><div class="cosgrid">');
    for (const key of COSMETIC_KEYS) {
      const k = owner(me, key);
      rows.push(
        `<button class="srow cos${tab === key ? ' on' : ''}" style="--kc:${k.hex}" data-act="tab" data-tab="${key}">
          <span class="srow-tk">${token(k, 20)}</span><span class="srow-t"><b>${COSM_LABEL[key]}</b></span></button>`,
      );
    }
    rows.push('</div>');
    setHTML(R.slots, JSON.stringify([tab, me.cfg, me.look, me.unlockedSlots, me.kids.length, app.U.fresh]), rows.join(''));
  }

  function renderTiles(state) {
    const me = state.me;
    const tab = app.U.tab;
    const isCos = COSMETIC_KEYS.includes(tab);
    const k = owner(me, tab);
    const title = isCos ? COSM_LABEL[tab] : SLOT_LABELS[tab];
    const head = `<div class="tiles-head" style="--kc:${k.hex}"><b>${title}</b><span class="elige">elige ${token(k, 22)}<b>${esc(k.name)}</b></span></div>`;
    let body;
    if (!isCos && slotLocked(me, tab)) {
      const n = SLOT_UNLOCK_WINS[tab];
      body = `<div class="lockbig">${ICONS.lock}<b>Se abre con ${WINS_TEXT(n)}</b><span>Ganale a los robots de la liga.</span></div>`;
    } else if (isCos) {
      body = `<div class="tiles">${COSMETIC_SLOTS[tab].options
        .map((o) => `<button class="tile cos${me.look[tab] === o.id ? ' sel' : ''}" data-act="look" data-key="${tab}" data-id="${o.id}">${cosmeticIcon(tab, o.id)}<b>${esc(o.name)}</b></button>`)
        .join('')}</div>`;
    } else {
      body = `<div class="tiles">${slotOptions(tab)
        .map((id) => {
          const p = PARTS[id];
          const open = me.unlocked.includes(id);
          if (!open) {
            return `<button class="tile mystery" data-act="mystery" data-id="${id}"><span class="q">${ICONS.mark}</span><b>Caja sorpresa</b><small>Se gana en una caja</small></button>`;
          }
          const sel = me.cfg[tab] === id;
          const isNew = app.U.fresh[tab] === id;
          return `<button class="tile${sel ? ' sel' : ''}${isNew ? ' fresh' : ''}" data-act="pick" data-slot="${tab}" data-id="${id}">${partIcon(id)}<b>${esc(p.name)}</b><small>${esc(p.desc)}</small>${sel ? `<span class="tick">${ICONS.check}</span>` : ''}${isNew ? '<span class="ribbon">¡Nueva!</span>' : ''}</button>`;
        })
        .join('')}</div>`;
    }
    setHTML(R.tiles, JSON.stringify([tab, me.cfg[tab], me.look[tab], me.unlocked.length, me.unlockedSlots, app.U.fresh, me.kids.length]), head + body);
  }

  // ---------------------------------------------------------------- strip
  function botCard(me, i, mode) {
    const b = botAt(i, me.id);
    const beaten = me.botsBeaten > i;
    const next = me.botsBeaten === i;
    const locked = i > me.botsBeaten;
    const art = machine(b.cfg, b.look, { flip: true });
    let action = '';
    if (beaten) action = `<span class="bc-done">${ICONS.check}</span><button class="btn sm alt" data-act="bot" data-bot="${i}">Otra vez</button>`;
    else if (next) action = `<button class="btn sm go" data-act="bot" data-bot="${i}">¡A pelear!</button>`;
    else action = `<span class="bc-lock">${ICONS.lock}</span>`;
    return `<div class="bc${beaten ? ' beaten' : ''}${next ? ' next' : ''}${locked ? ' dark' : ''}">
      <span class="bc-n">${i + 1}</span>
      <div class="bc-art">${art}${locked ? `<span class="bc-q">${ICONS.mark}</span>` : ''}</div>
      <div class="bc-name">${locked ? '¿Quién será?' : esc(b.name)}</div>
      <div class="bc-act">${mode === 'locked' ? `<span class="bc-lock">${ICONS.lock}</span>` : action}</div></div>`;
  }

  function teamCard(me, t) {
    const why = me.blocked ? me.blocked[t.id] : null;
    const rev = me.revenge && me.revenge.target === t.id;
    let act;
    if (why === 'busy' || t.busy) act = `<span class="chip busy">peleando…</span>`;
    else if (why === 'protected') act = `<span class="chip rest">${ICONS.rest} descansando</span>`;
    else if (why === 'repeat') act = `<span class="chip rest">Ya pelearon</span>`;
    else act = `<button class="btn sm ${rev ? 'rev' : 'go'}" data-act="challenge" data-target="${t.id}">${rev ? '¡Revancha!' : '¡Desafiar!'}</button>`;
    const cups = t.copas ? `<span class="tc-cups">${ICONS.cup}<b>×${t.copas}</b></span>` : '';
    return `<div class="tc${rev ? ' rev' : ''}${why ? ' off' : ''}">
      <div class="bc-art">${machine(t.cfg, t.look, { flip: true })}</div>
      <div class="tc-names">${(t.kids || []).map((k) => kidTag(k, 18)).join('') || esc(t.name)}</div>
      <div class="tc-row">${cups}${act}</div></div>`;
  }

  function stripHTML(state) {
    const me = state.me;
    const tn = state.tournament;
    // The 7 ladder bots, then only the last beaten surprise robots and the next one.
    const ids = [];
    for (let i = 0; i < Math.max(BOTS.length, me.botsBeaten + 1); i++) if (i < BOTS.length || i >= me.botsBeaten - 1) ids.push(i);
    const bots = (mode) => ids.map((i) => botCard(me, i, mode)).join('');
    const mates = () => {
      const others = state.teams || [];
      return others.length ? others.map((t) => teamCard(me, t)).join('') : `<div class="strip-msg small"><p>Todavía no entró nadie más.</p></div>`;
    };
    switch (state.phase) {
      case 'llegada':
        return `<div class="strip-msg"><div class="strip-big">¡Ya casi!</div><p>Armá tu máquina mientras esperamos a los demás.</p></div><div class="strip-row dim">${bots('locked')}</div>`;
      case 'liga':
        {
          const tab = app.U.stripTab === 'mates' ? 'mates' : 'bots';
          const tabs = `<div class="strip-tabs"><button class="${tab === 'bots' ? 'on' : ''}" data-act="stripTab" data-tab="bots">Robots</button><button class="${tab === 'mates' ? 'on' : ''}" data-act="stripTab" data-tab="mates">Compañeros</button></div>`;
          return `${tabs}<div class="strip-row">${tab === 'bots' ? bots('play') : mates()}</div>`;
        }
      case 'clase': {
        const list = mates();
        return `<div class="strip-label">Contra la clase</div><div class="strip-row">${list}<div class="strip-sep"><span>Practicar</span></div>${bots('play')}</div>`;
      }
      case 'torneo': {
        if (tn && tn.state === 'pit') {
          return `<div class="pit"><div class="pit-flag">${ICONS.star}<b>¡Boxes!</b>${ICONS.star}</div><p>Cambien piezas y abran cajas.</p><div class="pit-clock" data-clock="pit"></div></div>`;
        }
        if (tn && tn.state === 'done') return `<div class="pit"><div class="pit-flag"><b>¡Terminó el torneo!</b></div><p>Ya vienen los premios.</p></div>`;
        return `<div class="pit calm"><div class="pit-flag"><b>Torneo</b></div><p>Mirá la pelea y alentá con ¡Vamos!</p></div>`;
      }
      default:
        return '';
    }
  }

  function renderStrip(state) {
    const me = state.me;
    const tn = state.tournament;
    const sig = JSON.stringify([
      state.phase, app.U.stripTab, me.id, me.botsBeaten, me.revenge, me.blocked, me.cfg, me.look,
      (state.teams || []).map((t) => [t.id, t.cfg, t.look, t.copas, t.busy, t.protected]),
      tn && [tn.state, tn.round],
    ]);
    setHTML(R.strip, sig, () => stripHTML(state));
  }

  function tickClocks(state) {
    const off = app.serverOffset;
    const nowS = Date.now() + off;
    const pc = $('[data-clock="phase"]', root);
    if (pc && state.phaseEndsAt) pc.textContent = fmtClock(state.phaseEndsAt - nowS);
    const pit = $('[data-clock="pit"]', root);
    if (pit && state.tournament) pit.textContent = fmtClock(state.tournament.pitEndsAt - nowS);
  }

  return {
    update(state) {
      renderHead(state);
      renderMission(state);
      renderStage(state);
      renderSlots(state);
      renderTiles(state);
      renderStrip(state);
      tickClocks(state);
    },
    tick: tickClocks,
    renderHead,
  };
}

// ---------------------------------------------------------------- premios

export function premiosHTML(state) {
  const me = state.me;
  const aw = (state.awards || []).find((a) => a.teamId === me.id);
  const names = new Map();
  names.set(me.id, { name: me.name, kids: me.kids });
  for (const t of state.teams || []) names.set(t.id, { name: t.name, kids: t.kids });
  const labels = (state.tournament && state.tournament.labels) || {};
  const who = (id) => {
    const n = names.get(id);
    return n ? esc(n.name) : esc(labels[id] || '');
  };
  const pod = state.podium || {};
  const place = (id, rank, cls) =>
    id ? `<div class="pod ${cls}"><div class="pod-who">${who(id)}</div><div class="pod-step"><b>${rank}</b></div></div>` : '';
  const semis = (pod.semifinalists || []).slice(0, 1);
  return `<div class="prem">
    <div class="prem-title">¡Premios!</div>
    <div class="prem-main">
      <div class="award card tape">
        <div class="award-ic">${ICONS.trophy}</div>
        <div class="award-for">${me.kids.map((k) => kidTag(k, 28)).join('')}</div>
        <div class="award-t">${esc(aw ? aw.title : 'Los campeones')}</div>
        <p>${esc(aw ? aw.reason : 'Jugaron muy bien.')}</p>
        <button class="say" data-act="say" data-say="${esc(aw ? `${aw.title}. ${aw.reason}` : 'Los campeones')}" aria-label="Escuchar">${ICONS.speaker}</button>
      </div>
      <div class="podium">${place(pod.finalist, 2, 'p2')}${place(pod.champion, 1, 'p1')}${place(semis[0], 3, 'p3')}</div>
    </div>
    <div class="prem-art">${machine(me.cfg, me.look)}</div>
  </div>`;
}
