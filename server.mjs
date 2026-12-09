// "Choque de Chatarras" server: static files, one class room, SSE pushes, JSON actions,
// live fights at 10 Hz, tournament bracket, awards and a JSON snapshot. Node 22, no dependencies.
// Protocol reference: docs/api.md
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  SLOTS, SLOT_UNLOCK_WINS, STARTER_UNLOCKED, BOTS, PARTS, BOX_ORDER, COSMETIC_SLOTS, COSMETIC_KEYS,
  defaultConfig, defaultLook, isValidConfig, isValidLook, botAt,
} from './public/game/parts.js';
import { createFight, step, summarize, hint as simHint, stats as buildStats, MAX_SUPERS } from './public/game/sim.js';

// ------------------------------------------------------------------ config

const FAST = process.env.FAST === '1';
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || '';
// Demo instance (a second deploy for the teacher to try every mechanic): see demo.mjs. Off in the real class.
const DEMO = process.env.DEMO === '1';
const PUBLIC = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'public');

// Every wall-clock constant in one place. FAST=1 shrinks them for the tests; TICK_MS overrides the tick.
const T = {
  countdown: FAST ? 60 : 3000,
  tick: Number(process.env.TICK_MS) || (FAST ? 5 : 100),
  pitFirst: FAST ? 300 : 45000,
  pitBetween: FAST ? 200 : 20000,
  matchGap: FAST ? 40 : 2000,
  schedTick: FAST ? 20 : 1000,
  toPremios: FAST ? 200 : 8000,
  protect: FAST ? 400 : 30000, // rest after a bot or classmate fight: nobody can challenge you
  revenge: FAST ? 4000 : 20000,
  superGap: FAST ? 8 : 66, // about 15 presses per second per kid
  cheerGap: FAST ? 8 : 120,
  pushGap: 200, // at most 5 state pushes per second
  keepAlive: 15000,
  saveEvery: 5000,
};

const PHASES = [
  { id: 'llegada', name: 'Llegada', seconds: 240 },
  { id: 'liga', name: 'Liga de robots', seconds: 780 },
  { id: 'clase', name: 'Contra la clase', seconds: 720 },
  { id: 'torneo', name: 'Torneo', seconds: 540 },
  { id: 'premios', name: 'Premios', seconds: 120 },
];
const PHASE_IDS = PHASES.map((p) => p.id);

// ------------------------------------------------------------------ class schedule
// Wall-clock plan in America/Argentina/Buenos_Aires (fixed UTC-3, no DST). Offsets are from CLASS_START.
// CLASS_SCALE (tests only) shrinks the offsets; NOW_OFFSET_MS shifts the clock.
const BA_OFFSET_MS = -3 * 3600 * 1000;
const CLASS_SCALE = Number(process.env.CLASS_SCALE) || 1;
const NOW_OFFSET_MS = Number(process.env.NOW_OFFSET_MS) || 0;
const CLASS_START = /^\d{1,2}:\d{2}(:\d{2})?$/.test(process.env.CLASS_START || '') ? process.env.CLASS_START : '13:30';
const MIN = 60000;
const PLAN = [
  { key: 'reset', at: -10 * MIN },
  { key: 'llegada', at: 0 },
  { key: 'liga', at: 12 * MIN },
  { key: 'clase', at: 27 * MIN },
  { key: 'torneo', at: 35 * MIN },
];

/** Start of the class today (epoch ms, BA day of the given instant) and the BA day label. */
function classDay(t) {
  const ba = new Date(t + BA_OFFSET_MS);
  const day = ba.toISOString().slice(0, 10);
  const [h, m, sec] = CLASS_START.split(':').map(Number);
  const start = Date.parse(`${day}T00:00:00Z`) - BA_OFFSET_MS + ((h * 60 + m) * 60 + (sec || 0)) * 1000;
  return { day, start };
}

/** Today's boundaries, in order, each with a stable id for the applied set. */
function boundaries(t) {
  const { day, start } = classDay(t);
  return PLAN.map((b) => ({ ...b, id: `${day}:${b.key}`, time: start + b.at * CLASS_SCALE }));
}

function fmtHM(t) {
  const d = new Date(t + BA_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

const KID_STYLES = [
  { color: 'rojo', hex: '#E5484D', shape: 'circulo', key: 'A' },
  { color: 'azul', hex: '#3E7BFA', shape: 'triangulo', key: 'L' },
  { color: 'verde', hex: '#30A46C', shape: 'cuadrado', key: 'B' },
];

const MAX_TEAMS = 60;
const NAME_MAX = 14;
const SUPER_NEED = 8;
const SUPER_NEED_BATTERY = 6;
const LATE_BOXES = 3;
// Scripted SUPER times (seconds of fight time) per bot index. Tougher bots use both.
const BOT_SUPERS = [[], [], [], [12], [10], [8, 20], [6, 16]];

// ------------------------------------------------------------------ state

const now = () => Date.now() + NOW_OFFSET_MS;
const room = {
  phase: 'llegada',
  phaseStartedAt: now(),
  phaseEndsAt: now() + PHASES[0].seconds * 1000,
  teams: new Map(),
  nextTeamId: 1,
  nextFightId: 1,
  nextTournamentId: 1,
  feed: [],
  feedSeq: 0,
  tournament: null,
  awards: null,
  podium: null,
  auto: process.env.CLASS_AUTO !== '0',
  applied: [], // boundary ids already handled (persisted, so a restart never re-fires them)
  lastResetAt: 0,
};
const processStartedAt = Date.now() + NOW_OFFSET_MS;
const fights = new Map();
const clients = new Set();
let tTimer = null;
let premiosTimer = null;

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => {
  throw new ApiError(status, code, message);
};

// ------------------------------------------------------------------ helpers

const rand = (n) => Math.floor(Math.random() * n);
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function teamName(names) {
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

const kidsOf = (t) => t.names.map((name, index) => ({ index, name, ...KID_STYLES[index] }));

/** Which kid owns each slot (social rule, shown in the UI; the server does not enforce it). */
function ownersOf(n) {
  if (n <= 1) return Object.fromEntries([...SLOTS, ...COSMETIC_KEYS].map((s) => [s, 0]));
  if (n === 2) {
    return {
      cuerpo: 0, frenteArriba: 0, techo: 0, pintura: 0, antena: 0,
      ruedas: 1, frenteAbajo: 1, atras: 1, calcomania: 1, piloto: 1,
    };
  }
  return {
    cuerpo: 0, frenteArriba: 0, pintura: 0,
    ruedas: 1, frenteAbajo: 1, calcomania: 1,
    techo: 2, atras: 2, antena: 2, piloto: 2,
  };
}

const slotsUnlocked = (t) => Object.fromEntries(Object.entries(SLOT_UNLOCK_WINS).map(([s, n]) => [s, t.botsBeaten >= n]));
const isBusy = (t) => t.fightId != null;
const isProtected = (t) => t.protectedUntil > now();
const isConnected = (t) => t.fake === true || [...clients].some((c) => c.teamId === t.id);
const cleanCfg = (cfg) => Object.fromEntries(SLOTS.map((s) => [s, cfg[s]]));

function addFeed(text, kind = 'info', teams = []) {
  room.feed.push({ id: ++room.feedSeq, at: now(), kind, text, teams });
  if (room.feed.length > 40) room.feed.shift();
}

function newStats() {
  return {
    fights: 0, wins: 0, losses: 0, botWins: 0, claseWins: 0, torneoWins: 0, supers: 0,
    boxesOpened: 0, partsUnlocked: 0, challengesSent: 0, cheers: 0, lookChanges: 0,
    dealt: 0, taken: 0, flips: 0, grabs: 0,
  };
}

function makeTeam(names) {
  const late = room.phase === 'clase' || room.phase === 'torneo';
  const look = defaultLook();
  look.pintura = COSMETIC_SLOTS.pintura.options[rand(COSMETIC_SLOTS.pintura.options.length)].id;
  const t = {
    id: `t${room.nextTeamId++}`,
    token: crypto.randomBytes(12).toString('hex'),
    names,
    cfg: defaultConfig(),
    look,
    unlocked: [...STARTER_UNLOCKED],
    botsBeaten: 0,
    keys: 0,
    boxes: late ? LATE_BOXES : 0,
    offer: null,
    boxTurn: 0,
    copas: 0,
    lastOpponent: null,
    protectedUntil: 0,
    revenge: null,
    joinedAt: now(),
    lastSeen: now(),
    stats: newStats(),
  };
  runtimeFields(t);
  ensureOffer(t);
  return t;
}

function runtimeFields(t) {
  t.fightId = null;
  t.bars = t.names.map(() => 0);
  t.lastSuper = t.names.map(() => 0);
  t.lastCheer = 0;
}

// ------------------------------------------------------------------ boxes

function genOffer(t) {
  const open = new Set(t.unlocked);
  const slotOpen = (slot) => !(SLOT_UNLOCK_WINS[slot] > t.botsBeaten);
  const weight = (id) => (open.has(id) ? 0.15 : 1) * (slotOpen(PARTS[id].slot) ? 3 : 1);
  const fresh = BOX_ORDER.filter((id) => !open.has(id));
  const picked = [];
  const pool = () => BOX_ORDER.filter((id) => !picked.includes(id));
  const draw = (ids) => {
    const total = ids.reduce((s, id) => s + weight(id), 0);
    let r = Math.random() * total;
    for (const id of ids) {
      r -= weight(id);
      if (r <= 0) return id;
    }
    return ids[ids.length - 1];
  };
  // At least one part the team does not have yet (when any is left).
  if (fresh.length) picked.push(draw(fresh));
  while (picked.length < 3) picked.push(draw(pool()));
  return shuffle(picked);
}

function ensureOffer(t) {
  if (t.boxes > 0 && !t.offer) {
    t.offer = { parts: genOffer(t), turn: t.boxTurn % t.names.length };
  }
  if (t.boxes <= 0) t.offer = null;
}

function addBox(t, n = 1) {
  t.boxes += n;
  ensureOffer(t);
}

/** A key; 2 keys become a box. Returns the boxes gained (0 or 1). */
function addKey(t) {
  t.keys += 1;
  if (t.keys >= 2) {
    t.keys -= 2;
    addBox(t, 1);
    return 1;
  }
  return 0;
}

// ------------------------------------------------------------------ public views

function card(t) {
  return {
    id: t.id,
    name: teamName(t.names),
    names: t.names,
    kids: kidsOf(t),
    look: t.look,
    cfg: t.cfg,
    copas: t.copas,
    busy: isBusy(t),
    protected: isProtected(t),
    protectedUntil: t.protectedUntil,
    botsBeaten: t.botsBeaten,
  };
}

function projectorCard(t) {
  return {
    ...card(t),
    keys: t.keys,
    boxes: t.boxes,
    unlockedCount: t.unlocked.filter((id) => id !== 'nada').length,
    unlockedSlots: slotsUnlocked(t),
    connected: isConnected(t),
    fightId: t.fightId,
    stats: t.stats,
  };
}

function blockedFor(t) {
  const out = {};
  const rev = activeRevenge(t);
  for (const o of room.teams.values()) {
    if (o.id === t.id) continue;
    const isRev = rev && rev.target === o.id;
    if (isBusy(o)) out[o.id] = 'busy';
    else if (!isRev && isProtected(o)) out[o.id] = 'protected';
    else if (!isRev && t.lastOpponent === o.id) out[o.id] = 'repeat';
  }
  return out;
}

function activeRevenge(t) {
  if (t.revenge && t.revenge.until > now() && room.teams.has(t.revenge.target)) return t.revenge;
  return null;
}

function privateState(t) {
  const kids = kidsOf(t).map((k) => ({ ...k, bar: t.bars[k.index] }));
  const f = t.fightId != null ? fights.get(t.fightId) : null;
  const rev = activeRevenge(t);
  const offerKid = t.offer ? kids[t.offer.turn] : null;
  return {
    id: t.id,
    name: teamName(t.names),
    names: t.names,
    kids,
    owners: ownersOf(t.names.length),
    cfg: t.cfg,
    look: t.look,
    unlocked: t.unlocked,
    unlockedSlots: slotsUnlocked(t),
    botsBeaten: t.botsBeaten,
    keys: t.keys,
    boxes: t.boxes,
    offer: t.offer ? { parts: t.offer.parts, turn: t.offer.turn, kid: offerKid } : null,
    boxTurn: t.boxTurn % t.names.length,
    copas: t.copas,
    revenge: rev ? { target: rev.target, name: teamName(room.teams.get(rev.target).names), endsAt: rev.until } : null,
    fightId: t.fightId,
    busy: isBusy(t),
    protectedUntil: t.protectedUntil,
    blocked: blockedFor(t),
    super: {
      need: f && f.sides[f.sideOf(t.id)] ? f.sides[f.sideOf(t.id)].superNeed : t.cfg.atras === 'bateria' ? SUPER_NEED_BATTERY : SUPER_NEED,
      bars: [...t.bars],
      max: MAX_SUPERS,
    },
    stats: t.stats,
  };
}

function publicTournament() {
  const t = room.tournament;
  if (!t) return null;
  return {
    id: t.id,
    state: t.state,
    round: t.round,
    rounds: t.rounds,
    pitEndsAt: t.pitEndsAt,
    current: t.current,
    champion: t.champion,
    finalist: t.finalist,
    semifinalists: t.semifinalists,
    labels: t.labels,
  };
}

function roomBase() {
  return {
    phase: room.phase,
    phaseStartedAt: room.phaseStartedAt,
    phaseEndsAt: room.phaseEndsAt,
    schedule: scheduleInfo(),
    phases: PHASES,
    tournament: publicTournament(),
    awards: room.phase === 'premios' ? room.awards : null,
    podium: room.phase === 'premios' ? room.podium : null,
  };
}

function fightSummary(f) {
  const side = (s) => ({ teamId: s.teamId, bot: s.bot, name: s.name });
  return { fightId: f.id, kind: f.kind, phase: f.phase, a: side(f.sides.a), b: side(f.sides.b) };
}

function stateFor(c) {
  if (c.role === 'proyector') {
    return {
      role: 'proyector',
      ...roomBase(),
      teams: [...room.teams.values()].map(projectorCard),
      feed: room.feed,
      fights: [...fights.values()].filter((f) => f.kind !== 'bot').map(fightSummary),
    };
  }
  const me = room.teams.get(c.teamId);
  return {
    role: 'team',
    ...roomBase(),
    teams: [...room.teams.values()].filter((o) => o.id !== me.id).map(card),
    me: privateState(me),
  };
}

// ------------------------------------------------------------------ SSE

const wire = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function write(c, chunk) {
  if (c.res.writableEnded || c.res.destroyed) return;
  if (c.res.writableLength > 2_000_000) {
    c.res.destroy(); // a stuck client must not eat the Pi's memory
    return;
  }
  c.res.write(chunk);
}

function emit(pred, event, data) {
  const chunk = wire(event, data);
  for (const c of clients) if (pred(c)) write(c, chunk);
}

const toProjector = (event, data) => emit((c) => c.role === 'proyector', event, data);
const toTeam = (id, event, data) => emit((c) => c.teamId === id, event, data);

function pushTo(c, force = false) {
  if (c.role === 'team' && !room.teams.has(c.teamId)) return;
  const body = JSON.stringify(stateFor(c));
  if (!force && c.last === body) return;
  c.last = body;
  write(c, `event: state\ndata: {"serverNow":${now()},${body.slice(1)}\n\n`);
}

let lastPush = 0;
let pushTimer = null;
let dirty = false;
let saveTimer = null;

/** Something changed: push state (coalesced, about 5 per second) and schedule a snapshot. */
function touch() {
  dirty = true;
  if (DATA_DIR && !saveTimer) saveTimer = setTimeout(() => ((saveTimer = null), save()), 1000);
  if (pushTimer) return;
  const wait = Math.max(0, lastPush + T.pushGap - now());
  pushTimer = setTimeout(() => {
    pushTimer = null;
    lastPush = now();
    for (const c of clients) pushTo(c);
  }, wait);
}

function handleEvents(req, res, url) {
  const role = url.searchParams.get('role');
  let c;
  if (role === 'proyector') {
    c = { role: 'proyector' };
  } else {
    const t = room.teams.get(url.searchParams.get('team') || '');
    if (!t || t.token !== url.searchParams.get('token')) {
      return sendJson(res, 401, { ok: false, error: 'bad_token', message: 'Tu equipo no está en la clase. Entrá de nuevo.' });
    }
    c = { role: 'team', teamId: t.id };
    t.lastSeen = now();
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  req.socket.setNoDelay(true);
  req.socket.setTimeout(0);
  c.res = res;
  clients.add(c);
  res.write('retry: 2000\n\n');
  write(c, wire('hello', { role: c.role, teamId: c.teamId || null, serverNow: now() }));
  pushTo(c, true);
  // Rejoin a fight that is already running.
  for (const f of fights.values()) {
    if (f.phase !== 'countdown' && f.phase !== 'live') continue;
    if (audience(f)(c)) {
      write(c, wire('fightStart', startPayload(f, c.teamId, true)));
    }
  }
  req.on('close', () => {
    clients.delete(c);
    const t = room.teams.get(c.teamId);
    if (t) t.lastSeen = now();
    touch();
  });
  if (c.teamId) touch();
}

setInterval(() => {
  for (const c of clients) write(c, ': ka\n\n');
}, T.keepAlive).unref();

// ------------------------------------------------------------------ fights

function sideInfo(spec) {
  if (spec.team) {
    const t = spec.team;
    return {
      teamId: t.id, bot: null, name: teamName(t.names), names: t.names, kids: kidsOf(t),
      cfg: cleanCfg(t.cfg), look: { ...t.look },
      superNeed: t.cfg.atras === 'bateria' ? SUPER_NEED_BATTERY : SUPER_NEED,
    };
  }
  const b = botAt(spec.bot, spec.seed);
  return {
    teamId: null, bot: spec.bot, name: b.name, names: [b.name], kids: [],
    cfg: { ...b.cfg }, look: { ...b.look }, big: !!b.big, superNeed: 0,
  };
}

/** Scripted SÚPER times of a bot: fixed table for the 7 ladder bots, generated for the surprise ones. */
function botScript(spec) {
  return spec.bot < BOTS.length ? [...BOT_SUPERS[spec.bot]] : [...botAt(spec.bot, spec.seed).supers];
}

function startPayload(f, forTeamId, resume = false) {
  const side = (s, st) => ({ ...s, len: st.len, hpMax: st.hpMax });
  const msLeft = f.phase === 'countdown' ? Math.max(0, f.liveAt - now()) : 0;
  const p = {
    fightId: f.id,
    kind: f.kind,
    a: side(f.sides.a, f.S.last.a),
    b: side(f.sides.b, f.S.last.b),
    countdownMs: msLeft,
    challengedBy: null,
    resume,
  };
  if (f.challenge && f.challenge.target === forTeamId) {
    p.challengedBy = { teamId: f.challenge.by, name: f.sides.a.name, names: f.sides.a.names };
  }
  return p;
}

// Who sees a fight: its own teams; the projector (except bot fights, which only reach the feed);
// and, in the tournament, every other team too (they watch the grid of live fights).
const audience = (f) => (c) => f.teamIds.includes(c.teamId) || (c.role === 'proyector' ? f.kind !== 'bot' : f.kind === 'torneo');

function startFight({ kind, a, b, challenge = null, isRevenge = false, match = null }) {
  const id = room.nextFightId++;
  const sides = { a: sideInfo(a), b: sideInfo(b) };
  const f = {
    id, kind, sides, match, challenge, isRevenge,
    teamIds: [sides.a.teamId, sides.b.teamId].filter(Boolean),
    phase: 'countdown',
    S: createFight(sides.a.cfg, sides.b.cfg, { seed: 1 + rand(1e9) }),
    want: { a: false, b: false },
    scripts: {
      a: a.bot != null ? botScript(a) : [],
      b: b.bot != null ? botScript(b) : [],
    },
    cheers: { a: 0, b: 0 },
    liveAt: now() + T.countdown,
    timer: null,
    sideOf(teamId) {
      return sides.a.teamId === teamId ? 'a' : sides.b.teamId === teamId ? 'b' : null;
    },
    teamOf(side) {
      return sides[side].teamId ? room.teams.get(sides[side].teamId) : null;
    },
  };
  fights.set(id, f);
  for (const tid of f.teamIds) {
    const t = room.teams.get(tid);
    t.fightId = id;
    t.bars = t.names.map(() => 0);
  }
  for (const c of clients) {
    if (audience(f)(c)) write(c, wire('fightStart', startPayload(f, c.teamId)));
  }
  f.timer = setTimeout(() => {
    f.phase = 'live';
    f.timer = setInterval(() => tick(f), T.tick);
  }, T.countdown);
  touch();
  return f;
}

function barsOf(f, side) {
  const t = f.teamOf(side);
  return t ? [...t.bars] : null;
}

function slim({ len, hpMax, ...rest }) {
  return rest;
}

function tick(f) {
  if (f.phase !== 'live') return;
  const S = f.S;
  const inputs = {};
  for (const side of ['a', 'b']) {
    const M = S[side];
    const canFire = M.supersUsed < MAX_SUPERS && M.superT <= 0 && M.stun <= 0;
    const key = side === 'a' ? 'superA' : 'superB';
    const team = f.teamOf(side);
    if (team) {
      if (f.want[side] && canFire) {
        inputs[key] = true;
        f.want[side] = false;
        team.bars = team.bars.map(() => 0);
      }
    } else if (f.scripts[side].length && S.t >= f.scripts[side][0] && canFire) {
      f.scripts[side].shift();
      inputs[key] = true;
    }
  }
  const fr = step(S, inputs);
  for (const ev of fr.events) {
    if (ev.type === 'super') {
      const t = f.teamOf(ev.who);
      if (t) t.stats.supers += 1;
    }
  }
  const msg = {
    fightId: f.id,
    n: S.tick,
    t: fr.t,
    a: slim(fr.a),
    b: slim(fr.b),
    events: fr.events,
    bars: { a: barsOf(f, 'a'), b: barsOf(f, 'b') },
  };
  if (f.kind === 'torneo') msg.crowd = { ...f.cheers };
  // Own fight: every tick (10 Hz). Spectators and the projector: every 2nd tick when several fights run.
  const chunk = wire('frame', msg);
  const shown = [...fights.values()].filter((x) => x.kind !== 'bot' && x.phase === 'live').length;
  const seen = audience(f);
  for (const c of clients) {
    if (!seen(c)) continue;
    const mine = f.teamIds.includes(c.teamId);
    if (mine || S.tick % 2 === 0 || S.over || (c.role === 'proyector' && shown <= 1)) write(c, chunk);
  }
  if (S.over) finishFight(f);
}

function plural(t) {
  return t.names.length > 1;
}

function chooseHint(team, side, f, sum) {
  const winnerSide = side === 'a' ? 'b' : 'a';
  const loserCfg = { ...f.sides[side].cfg };
  const winnerCfg = f.sides[winnerSide].cfg;
  const open = new Set(team.unlocked);
  let first = null;
  // Prefer a counter the team can already use; otherwise the first idea.
  for (let i = 0; i < 8; i++) {
    const h = simHint(loserCfg, winnerCfg, sum[side]);
    first = first || h;
    if (open.has(h.partId)) return h;
    loserCfg[`x${i}`] = h.partId;
  }
  return first;
}

function finishFight(f) {
  clearInterval(f.timer);
  clearTimeout(f.timer);
  f.phase = 'done';
  fights.delete(f.id);
  const res = f.S.res;
  const sum = summarize(f.S);
  const loserSide = res.winner === 'a' ? 'b' : 'a';
  const rewards = { a: null, b: null };
  let hintOut = null;
  const teams = { a: f.teamOf('a'), b: f.teamOf('b') };
  for (const side of ['a', 'b']) {
    const t = teams[side];
    if (!t) continue;
    t.fightId = null;
    t.bars = t.names.map(() => 0);
  }

  for (const side of ['a', 'b']) {
    const t = teams[side];
    if (!t || room.teams.get(t.id) !== t) continue;
    const o = side === 'a' ? 'b' : 'a';
    const won = res.winner === side;
    const r = { box: 0, key: 0, copa: 0, botUnlocked: false, newSlots: [], keys: 0, boxes: 0 };
    const before = slotsUnlocked(t);
    t.stats.fights += 1;
    t.stats[won ? 'wins' : 'losses'] += 1;
    t.stats.dealt += sum[side].dealt;
    t.stats.taken += sum[side].taken;
    t.stats.flips += sum[o].flipped;
    t.stats.grabs += sum[side].grabbed;

    if (f.kind === 'bot') {
      if (won) {
        t.stats.botWins += 1;
        if (f.sides.b.bot === t.botsBeaten) {
          // First win against this bot: a full box and the next bot.
          r.box += 1;
          addBox(t, 1);
          t.botsBeaten += 1;
          r.botUnlocked = true;
        } else {
          // Re-beating an old bot only gives a key, so boxes can't be farmed.
          r.key += 1;
          r.box += addKey(t);
        }
      } else {
        r.key += 1;
        r.box += addKey(t);
      }
    }
    if (f.kind === 'bot' || f.kind === 'clase') {
      // Time to open boxes and change parts before a classmate can challenge again.
      t.protectedUntil = now() + T.protect;
      setTimeout(touch, T.protect + 50).unref();
    }
    if (f.kind === 'clase') {
      r.key += 1;
      r.box += addKey(t);
      if (won) {
        t.copas += 1;
        r.copa = 1;
        t.stats.claseWins += 1;
      }
      t.lastOpponent = f.sides[o].teamId;
      if (!won && !f.isRevenge) {
        t.revenge = { target: f.sides[o].teamId, until: now() + T.revenge };
        setTimeout(touch, T.revenge + 50).unref();
      }
    } else if (f.kind === 'torneo' && won) {
      t.stats.torneoWins += 1;
    }
    const after = slotsUnlocked(t);
    r.newSlots = Object.keys(after).filter((s) => after[s] && !before[s]);
    r.keys = t.keys;
    r.boxes = t.boxes;
    rewards[side] = r;

    if (!won && f.kind !== 'torneo') {
      const h = chooseHint(t, side, f, sum);
      hintOut = { side, slot: h.slot, partId: h.partId, text: h.text, kid: kidsOf(t)[ownersOf(t.names.length)[h.slot] ?? 0] };
    }
  }

  // Feed
  const W = f.sides[res.winner];
  const L = f.sides[loserSide];
  const verb = W.names.length > 1 ? 'le ganaron a' : 'le ganó a';
  if (f.kind === 'torneo') addFeed(`${W.name} ${verb} ${L.name} en el torneo`, 'torneo', f.teamIds);
  else addFeed(`${W.name} ${verb} ${L.name}`, f.kind, f.teamIds);
  if (f.kind === 'bot') {
    for (const side of ['a', 'b']) {
      if (rewards[side]?.botUnlocked) addFeed(`${f.sides[side].name} ${(f.sides[side].kids || []).length > 1 ? 'ya pueden pelear' : 'ya puede pelear'} contra ${botAt(f.sides[side === 'a' ? 'b' : 'a'].bot + 1, f.sides[side].teamId).name}`, 'unlock', f.teamIds);
      for (const s of rewards[side]?.newSlots || []) addFeed(`${f.sides[side].name} ${(f.sides[side].kids || []).length > 1 ? 'abrieron' : 'abrió'} el lugar ${s === 'techo' ? 'de arriba' : 'de atrás'}`, 'unlock', f.teamIds);
    }
  }

  const end = {
    fightId: f.id,
    kind: f.kind,
    winner: res.winner,
    reason: res.reason,
    seconds: sum.t,
    a: { teamId: f.sides.a.teamId, bot: f.sides.a.bot, name: f.sides.a.name },
    b: { teamId: f.sides.b.teamId, bot: f.sides.b.bot, name: f.sides.b.name },
    rewards,
    hint: hintOut,
  };
  emit(audience(f), 'fightEnd', end);

  if (f.match && room.tournament && room.tournament.id === f.match.tid) onMatchEnd(f, res.winner);
  touch();
}

// ------------------------------------------------------------------ tournament

function tAfter(ms, fn) {
  clearTimeout(tTimer);
  tTimer = setTimeout(fn, ms);
}

function eligibleTeams() {
  return [...room.teams.values()].filter((t) => isConnected(t) || now() - t.lastSeen < 120000);
}

function startTournament() {
  clearTimeout(tTimer);
  const t = {
    id: room.nextTournamentId++,
    state: 'pit',
    round: 0,
    rounds: [],
    pitEndsAt: now() + T.pitFirst,
    current: [],
    champion: null,
    finalist: null,
    semifinalists: [],
    labels: {},
  };
  room.tournament = t;
  for (const team of room.teams.values()) addBox(team, 1);
  addFeed('¡Empieza el torneo! Abran sus cajas.', 'phase');
  tAfter(T.pitFirst, pitDone);
}

function pitDone() {
  const t = room.tournament;
  if (!t || t.state !== 'pit') return;
  if (!t.rounds.length) buildBracket(t);
  if (t.state !== 'done') playNext();
  touch();
}

function buildBracket(t) {
  const list = shuffle(eligibleTeams());
  const n = list.length;
  for (const team of list) t.labels[team.id] = teamName(team.names);
  if (n === 0) return finishTournament(t, null, null, []);
  if (n === 1) return finishTournament(t, list[0].id, null, []);
  let size = 2;
  while (size < n) size *= 2;
  const first = [];
  for (let i = 0; i < size / 2; i++) {
    const a = list[i].id;
    const b = size - 1 - i < n ? list[size - 1 - i].id : null;
    first.push({ a, b, winner: b ? null : a, bye: !b, fightId: null });
  }
  t.rounds = [first];
  t.round = 0;
}

/** Starts every match of the round at once. Matches whose teams are still busy are retried shortly. */
function playNext() {
  const t = room.tournament;
  if (!t || t.state === 'done') return;
  const matches = t.rounds[t.round];
  let waiting = false;
  for (let idx = 0; idx < matches.length; idx++) {
    const m = matches[idx];
    if (m.winner) continue;
    if (m.fightId != null && fights.has(m.fightId)) continue;
    const A = room.teams.get(m.a);
    const B = room.teams.get(m.b);
    if (!A || !B) {
      m.winner = A ? m.a : B ? m.b : m.a;
      m.forfeit = true;
      continue;
    }
    if (isBusy(A) || isBusy(B)) {
      waiting = true;
      continue;
    }
    const f = startFight({ kind: 'torneo', a: { team: A }, b: { team: B }, match: { tid: t.id, round: t.round, idx } });
    m.fightId = f.id;
    t.current.push({ round: t.round, idx, fightId: f.id });
  }
  t.state = t.current.length ? 'fighting' : 'gap';
  if (waiting) tAfter(300, playNext);
  else if (matches.every((m) => m.winner)) tAfter(T.matchGap, roundDone);
  touch();
}

function onMatchEnd(f, winnerSide) {
  const t = room.tournament;
  const m = t.rounds[f.match.round][f.match.idx];
  m.winner = f.sides[winnerSide].teamId;
  t.current = t.current.filter((c) => c.fightId !== f.id);
  addFeed(`${t.labels[m.winner] || f.sides[winnerSide].name} pasa a la siguiente ronda`, 'torneo', [m.winner]);
  if (!t.current.length) t.state = 'gap';
  if (t.rounds[t.round].every((x) => x.winner)) tAfter(T.matchGap, roundDone);
}

function roundDone() {
  const t = room.tournament;
  const matches = t.rounds[t.round];
  if (matches.length === 1) {
    const m = matches[0];
    const loser = m.a === m.winner ? m.b : m.a;
    const semis = [];
    if (t.round >= 1) {
      for (const pm of t.rounds[t.round - 1]) {
        if (pm.bye || !pm.winner) continue;
        semis.push(pm.a === pm.winner ? pm.b : pm.a);
      }
    }
    return finishTournament(t, m.winner, loser, semis);
  }
  const next = [];
  for (let i = 0; i < matches.length; i += 2) {
    const a = matches[i].winner;
    const b = matches[i + 1].winner;
    next.push({ a, b, winner: null, bye: false, fightId: null });
  }
  t.rounds.push(next);
  t.round += 1;
  t.state = 'pit';
  t.current = [];
  t.pitEndsAt = now() + T.pitBetween;
  const alive = new Set(next.flatMap((m) => [m.a, m.b]));
  for (const id of alive) if (room.teams.has(id)) addBox(room.teams.get(id), 1);
  addFeed('Ronda lista. Abran sus cajas.', 'torneo');
  tAfter(T.pitBetween, pitDone);
  touch();
}

function finishTournament(t, champion, finalist, semis) {
  t.state = 'done';
  t.current = [];
  t.champion = champion;
  t.finalist = finalist;
  t.semifinalists = semis.filter(Boolean);
  if (champion) addFeed(`¡${t.labels[champion] || 'Un equipo'} es campeón del torneo!`, 'torneo', [champion]);
  clearTimeout(premiosTimer);
  premiosTimer = setTimeout(() => {
    if (room.phase === 'torneo' && room.tournament === t) setPhase('premios');
  }, T.toPremios);
  touch();
}

// ------------------------------------------------------------------ awards

const AWARDS = [
  { key: 'rapida', title: 'Los más rápidos', reason: () => 'Su máquina corre más que todas.', metric: (t) => buildStats(t.cfg).rapidez, always: true },
  { key: 'pesada', title: 'Los más pesados', reason: () => 'Su máquina pesa un montón.', metric: (t) => buildStats(t.cfg).peso, always: true },
  { key: 'liviana', title: 'Los más livianos', reason: () => 'Su máquina casi vuela.', metric: (t) => 30 - buildStats(t.cfg).peso, always: true },
  {
    key: 'pinchuda', title: 'Los más pinchudos', reason: () => 'Tienen un montón de pinchos.',
    metric: (t) => (t.cfg.frenteAbajo === 'pinchos' ? 2 : 0) + (t.cfg.atras === 'cola' ? 1 : 0) + (t.cfg.frenteArriba === 'taladro' ? 1 : 0),
  },
  { key: 'super', title: 'Maestros del SÚPER', reason: (t) => `Hicieron ${t.stats.supers} SÚPER.`, metric: (t) => t.stats.supers },
  { key: 'copas', title: 'Los reyes de las copas', reason: (t) => `Ganaron ${t.copas} copas.`, metric: (t) => t.copas },
  { key: 'cajas', title: 'Los que más cajas abrieron', reason: (t) => `Abrieron ${t.stats.boxesOpened} cajas.`, metric: (t) => t.stats.boxesOpened },
  { key: 'elegantes', title: 'Los más elegantes', reason: () => 'Su máquina es la más linda.', metric: (t) => t.stats.lookChanges },
  { key: 'bots', title: 'Cazadores de robots', reason: (t) => `Le ganaron ${t.stats.botWins} veces a los robots.`, metric: (t) => t.stats.botWins },
  { key: 'aguante', title: 'Los que más aguantaron', reason: () => 'Recibieron muchos golpes y siguieron.', metric: (t) => t.stats.taken },
  { key: 'golpes', title: 'Los que más golpearon', reason: () => 'Pegaron un montón de golpes.', metric: (t) => t.stats.dealt },
  { key: 'vueltas', title: 'Los dadores de vueltas', reason: (t) => `Dieron vuelta ${t.stats.flips} máquinas.`, metric: (t) => t.stats.flips },
  { key: 'agarre', title: 'Los agarradores', reason: () => 'Agarraron a muchas máquinas.', metric: (t) => t.stats.grabs },
  { key: 'valientes', title: 'Los más valientes', reason: (t) => `Pelearon ${t.stats.fights} veces.`, metric: (t) => t.stats.fights },
  { key: 'desafiantes', title: 'Los más desafiantes', reason: () => 'Desafiaron a muchos compañeros.', metric: (t) => t.stats.challengesSent },
  { key: 'hinchada', title: 'La hinchada más fuerte', reason: () => 'Alentaron un montón en el torneo.', metric: (t) => t.stats.cheers },
  { key: 'coleccion', title: 'Los coleccionistas', reason: (t) => `Consiguieron ${t.stats.partsUnlocked} piezas nuevas.`, metric: (t) => t.stats.partsUnlocked },
  { key: 'perseverantes', title: 'Los que nunca se rinden', reason: () => 'Se cayeron y se levantaron.', metric: (t) => t.stats.losses },
];

const FALLBACK_AWARDS = [
  ['Los más simpáticos', 'Pusieron buena onda toda la clase.'],
  ['Los más curiosos', 'Probaron cosas nuevas.'],
  ['Los más misteriosos', 'Nadie sabe qué van a inventar.'],
  ['Los más divertidos', 'Se rieron un montón.'],
  ['Los más soñadores', 'Imaginaron una máquina única.'],
  ['Los más tranquilos', 'Armaron con calma.'],
  ['Los inventores', 'Hicieron una máquina distinta a todas.'],
  ['Los más sorpresa', 'Nadie esperaba su máquina.'],
  ['Los más creativos', 'Tienen mucha imaginación.'],
  ['Los más pacientes', 'Esperaron su turno.'],
  ['Los exploradores', 'Probaron todas las piezas.'],
  ['Los más alegres', 'Pusieron una sonrisa en la clase.'],
];

function computeAwards() {
  const list = [...room.teams.values()];
  const pairs = [];
  AWARDS.forEach((def, di) => {
    const vals = list.map((t) => def.metric(t));
    const max = Math.max(...vals, 0);
    list.forEach((t, i) => {
      const v = vals[i];
      if (v <= 0 && !def.always) return;
      pairs.push({ def, di, team: t, score: max > 0 ? v / max : 0 });
    });
  });
  pairs.sort((x, y) => y.score - x.score || x.di - y.di || x.team.id.localeCompare(y.team.id, 'en', { numeric: true }));
  const usedAward = new Set();
  const byTeam = new Map();
  for (const p of pairs) {
    if (usedAward.has(p.def.key) || byTeam.has(p.team.id)) continue;
    usedAward.add(p.def.key);
    byTeam.set(p.team.id, { teamId: p.team.id, title: p.def.title, reason: p.def.reason(p.team) });
  }
  let fb = 0;
  for (const t of list) {
    if (byTeam.has(t.id)) continue;
    const [title, reason] = FALLBACK_AWARDS[fb] || [`Los únicos número ${fb + 1}`, 'Son únicos.'];
    fb += 1;
    byTeam.set(t.id, { teamId: t.id, title, reason });
  }
  room.awards = list.map((t) => byTeam.get(t.id));

  const tn = room.tournament;
  if (tn && tn.state === 'done' && tn.champion) {
    room.podium = { source: 'torneo', champion: tn.champion, finalist: tn.finalist, semifinalists: tn.semifinalists };
  } else {
    const rank = [...list].sort((a, b) => b.copas - a.copas || b.stats.wins - a.stats.wins || a.id.localeCompare(b.id, 'en', { numeric: true }));
    room.podium = {
      source: 'copas',
      champion: rank[0]?.id ?? null,
      finalist: rank[1]?.id ?? null,
      semifinalists: rank[2] ? [rank[2].id] : [],
    };
  }
}

// ------------------------------------------------------------------ phases

function setPhase(name) {
  if (!PHASE_IDS.includes(name)) fail(400, 'bad_phase', 'Esa fase no existe.');
  if (name === room.phase) return;
  room.demoNext = null; // demo only: a manual phase change cancels a fake countdown
  const old = room.phase;
  room.phase = name;
  room.phaseStartedAt = now();
  room.phaseEndsAt = endsAtFor(name);
  clearTimeout(premiosTimer);
  if (old === 'torneo' && room.tournament && room.tournament.state !== 'done') {
    clearTimeout(tTimer);
    room.tournament = null;
  }
  if (name === 'torneo') startTournament();
  if (name === 'premios') computeAwards();
  else {
    room.awards = null;
    room.podium = null;
  }
  addFeed(`Fase: ${PHASES[PHASE_IDS.indexOf(name)].name}`, 'phase');
  touch();
}

// ------------------------------------------------------------------ actions

const str = (v) => (typeof v === 'string' ? v : '');

function teamFrom(body) {
  const token = str(body.token);
  if (!token) fail(401, 'bad_token', 'Falta tu ficha. Entrá de nuevo.');
  for (const t of room.teams.values()) if (t.token === token) {
    t.lastSeen = now();
    return t;
  }
  return fail(401, 'bad_token', 'Tu equipo no está en la clase. Entrá de nuevo.');
}

function cleanName(v) {
  return str(v).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

const actions = {
  join(body) {
    if (!Array.isArray(body.names)) fail(400, 'bad_names', 'Escribí tu nombre.');
    const names = body.names.slice(0, 3).map(cleanName).filter(Boolean);
    if (body.names.length > 3) fail(400, 'bad_names', 'Pueden ser hasta 3 chicos por compu.');
    if (!names.length) fail(400, 'bad_names', 'Escribí tu nombre.');
    if (room.teams.size >= MAX_TEAMS) fail(409, 'room_full', 'La clase está llena.');
    const t = makeTeam(names);
    room.teams.set(t.id, t);
    addFeed(`${teamName(names)} ${names.length > 1 ? 'entraron' : 'entró'} a la clase`, 'join', [t.id]);
    touch();
    return { teamId: t.id, token: t.token };
  },

  config(body) {
    const t = teamFrom(body);
    let cfg = { ...t.cfg };
    if (body.cfg !== undefined) {
      if (!body.cfg || typeof body.cfg !== 'object' || Array.isArray(body.cfg)) fail(400, 'bad_config', 'Esa máquina no es válida.');
      for (const s of SLOTS) if (body.cfg[s] !== undefined) cfg[s] = body.cfg[s];
      cfg = cleanCfg(cfg);
      if (!isValidConfig(cfg)) fail(400, 'bad_config', 'Esa pieza no va ahí.');
      if (!isValidConfig(cfg, t.unlocked)) fail(403, 'part_locked', 'Todavía no tenés esa pieza.');
      for (const [slot, need] of Object.entries(SLOT_UNLOCK_WINS)) {
        if (t.botsBeaten < need && cfg[slot] !== 'nada') fail(403, 'slot_locked', 'Ese lugar todavía está cerrado.');
      }
    }
    let look = { ...t.look };
    if (body.look !== undefined) {
      if (!body.look || typeof body.look !== 'object' || Array.isArray(body.look)) fail(400, 'bad_look', 'Ese dibujo no es válido.');
      for (const k of COSMETIC_KEYS) if (body.look[k] !== undefined) look[k] = body.look[k];
      look = Object.fromEntries(COSMETIC_KEYS.map((k) => [k, look[k]]));
      if (!isValidLook(look)) fail(400, 'bad_look', 'Ese dibujo no es válido.');
    }
    t.stats.lookChanges += COSMETIC_KEYS.filter((k) => look[k] !== t.look[k]).length;
    t.cfg = cfg;
    t.look = look;
    touch();
    return { cfg: t.cfg, look: t.look };
  },

  fightBot(body) {
    const t = teamFrom(body);
    if (room.phase !== 'liga' && room.phase !== 'clase') fail(409, 'wrong_phase', 'Todavía no se puede pelear con los robots.');
    if (!Number.isInteger(body.bot) || body.bot < 0 || body.bot > 5000) fail(400, 'bad_bot', 'Ese robot no existe.');
    if (body.bot > t.botsBeaten) fail(403, 'bot_locked', 'Primero ganale al robot de antes.');
    if (isBusy(t)) fail(409, 'busy_self', 'Tu máquina ya está peleando.');
    const f = startFight({ kind: 'bot', a: { team: t }, b: { bot: body.bot, seed: t.id } });
    return { fightId: f.id };
  },

  challenge(body) {
    const t = teamFrom(body);
    if (room.phase !== 'clase' && room.phase !== 'liga') fail(409, 'wrong_phase', 'Todavía no se puede desafiar.');
    const o = room.teams.get(str(body.target));
    if (!o) fail(404, 'no_team', 'Ese equipo no está.');
    if (o.id === t.id) fail(400, 'self', 'No podés desafiarte a vos.');
    if (isBusy(t)) fail(409, 'busy_self', 'Tu máquina ya está peleando.');
    if (isBusy(o)) fail(409, 'busy_target', 'Ese equipo está peleando. Probá con otro.');
    const rev = activeRevenge(t);
    const isRevenge = !!rev && rev.target === o.id;
    if (!isRevenge) {
      if (isProtected(o)) fail(409, 'protected', 'Ese equipo está descansando un ratito.');
      if (t.lastOpponent === o.id) fail(409, 'repeat', 'Ya pelearon recién. Probá con otro equipo.');
    }
    if (isRevenge) t.revenge = null;
    t.stats.challengesSent += 1;
    const f = startFight({
      kind: 'clase', a: { team: t }, b: { team: o },
      challenge: { by: t.id, target: o.id }, isRevenge,
    });
    return { fightId: f.id, revenge: isRevenge };
  },

  super(body) {
    const t = teamFrom(body);
    const kid = body.kid;
    if (!Number.isInteger(kid) || kid < 0 || kid >= t.names.length) fail(400, 'bad_kid', 'Ese chico no está en el equipo.');
    const f = t.fightId != null ? fights.get(t.fightId) : null;
    const need = f ? f.sides[f.sideOf(t.id)].superNeed : t.cfg.atras === 'bateria' ? SUPER_NEED_BATTERY : SUPER_NEED;
    const out = (counted, ignored) => ({ counted, ignored: ignored || null, bar: t.bars[kid], need, fired: false });
    if (!f) return out(false, 'no_fight');
    if (f.phase !== 'live') return out(false, 'countdown');
    const side = f.sideOf(t.id);
    if (f.S[side].supersUsed >= MAX_SUPERS) return out(false, 'max');
    const at = now();
    if (at - t.lastSuper[kid] < T.superGap) return out(false, 'rate');
    t.lastSuper[kid] = at;
    t.bars[kid] = Math.min(need, t.bars[kid] + 1);
    let fired = false;
    if (t.bars.every((b) => b >= need)) {
      f.want[side] = true;
      fired = true;
    }
    return { ...out(true), fired };
  },

  openBox(body) {
    const t = teamFrom(body);
    if (!t.offer) fail(409, 'no_box', 'No tenés cajas para abrir.');
    const id = str(body.partId);
    if (!t.offer.parts.includes(id)) fail(400, 'bad_part', 'Elegí una de las 3 piezas.');
    const isNew = !t.unlocked.includes(id);
    if (isNew) {
      t.unlocked.push(id);
      t.stats.partsUnlocked += 1;
    }
    t.stats.boxesOpened += 1;
    const kid = t.names[t.offer.turn];
    t.boxes -= 1;
    t.boxTurn += 1;
    t.offer = null;
    ensureOffer(t);
    addFeed(`${kid} abrió una caja y sacó ${PARTS[id].name}`, 'box', [t.id]);
    touch();
    return { partId: id, isNew, boxes: t.boxes, offer: privateState(t).offer };
  },

  cheer(body) {
    const t = teamFrom(body);
    const side = body.side;
    if (side !== 'a' && side !== 'b') fail(400, 'bad_side', 'Elegí un lado.');
    const live = [...fights.values()].filter((x) => x.kind === 'torneo');
    const f = body.fightId != null ? live.find((x) => x.id === body.fightId) : live.length === 1 ? live[0] : null;
    if (!f) fail(409, 'no_fight', 'No hay pelea del torneo.');
    if (f.teamIds.includes(t.id)) fail(409, 'in_fight', 'Vos estás peleando.');
    const at = now();
    if (at - t.lastCheer < T.cheerGap) return { counted: false };
    t.lastCheer = at;
    f.cheers[side] += 1;
    t.stats.cheers += 1;
    toProjector('cheer', { fightId: f.id, side, teamId: t.id, name: teamName(t.names) });
    return { counted: true };
  },

  teacher(body) {
    const act = str(body.action);
    switch (act) {
      case 'phase':
        setPhase(str(body.phase));
        break;
      case 'next':
      case 'prev': {
        const i = PHASE_IDS.indexOf(room.phase) + (act === 'next' ? 1 : -1);
        if (i >= 0 && i < PHASE_IDS.length) setPhase(PHASE_IDS[i]);
        break;
      }
      case 'startBoxes': {
        const tn = room.tournament;
        if (room.phase !== 'torneo' || !tn) fail(409, 'wrong_phase', 'Solo se puede en el torneo.');
        if (tn.state === 'fighting') fail(409, 'fight_running', 'Hay una pelea en juego.');
        if (tn.state === 'done') fail(409, 'tournament_done', 'El torneo ya terminó.');
        tn.state = 'pit';
        tn.pitEndsAt = now() + T.pitBetween;
        tAfter(T.pitBetween, pitDone);
        touch();
        break;
      }
      case 'skipBoxes': {
        const tn = room.tournament;
        if (room.phase !== 'torneo' || !tn) fail(409, 'wrong_phase', 'Solo se puede en el torneo.');
        if (tn.state === 'pit') tAfter(0, pitDone);
        break;
      }
      case 'remove': {
        const t = room.teams.get(str(body.teamId));
        if (!t) fail(404, 'no_team', 'Ese equipo no está.');
        removeTeam(t, 'removed');
        break;
      }
      case 'reset':
        resetRoom();
        break;
      case 'autoOn':
      case 'autoOff':
        room.auto = act === 'autoOn';
        if (room.phase !== 'torneo' && room.phase !== 'premios') room.phaseEndsAt = endsAtFor(room.phase);
        touch();
        break;
      default:
        fail(400, 'bad_action', 'Acción desconocida.');
    }
    return { phase: room.phase };
  },
};

function removeTeam(t, reason) {
  room.teams.delete(t.id);
  for (const c of [...clients]) {
    if (c.teamId !== t.id) continue;
    write(c, wire('removed', { reason }));
    clients.delete(c);
    c.res.end();
  }
  addFeed(`${teamName(t.names)} salió de la clase`, 'info');
  touch();
}

function resetRoom() {
  clearTimeout(tTimer);
  clearTimeout(premiosTimer);
  for (const f of fights.values()) {
    clearTimeout(f.timer);
    clearInterval(f.timer);
  }
  fights.clear();
  for (const c of [...clients]) {
    if (c.role !== 'team') continue;
    write(c, wire('removed', { reason: 'reset' }));
    clients.delete(c);
    c.res.end();
  }
  room.teams.clear();
  room.tournament = null;
  room.awards = null;
  room.podium = null;
  room.feed = [];
  room.phase = 'llegada';
  room.phaseStartedAt = now();
  room.phaseEndsAt = endsAtFor('llegada');
  room.lastResetAt = now();
  for (const c of clients) c.last = null;
  touch();
}

// ------------------------------------------------------------------ scheduler

/** Next phase boundary still ahead of the clock, or null. */
function nextBoundary() {
  const t = now();
  const b = boundaries(t).find((x) => x.key !== 'reset' && x.time > t);
  return b ? { phase: b.key, at: b.time } : null;
}

function scheduleInfo() {
  return { auto: room.auto, next: room.demoNext || nextBoundary(), start: classDay(now()).start, startLabel: fmtHM(classDay(now()).start) };
}

/** Where the phase countdown points: the next real boundary when auto, else the nominal length. */
function endsAtFor(name) {
  const nominal = now() + PHASES[PHASE_IDS.indexOf(name)].seconds * 1000;
  if (room.demoNext && name === 'clase') return room.demoNext.at;
  if (!room.auto || name === 'torneo' || name === 'premios') return nominal;
  const nb = nextBoundary();
  return nb ? nb.at : nominal;
}

function markApplied(id) {
  if (!room.applied.includes(id)) room.applied.push(id);
  if (room.applied.length > 40) room.applied.splice(0, room.applied.length - 40);
}

/**
 * Edge-triggered: a boundary fires once, the first time the clock is at or past it while the server runs.
 * At startup, boundaries already behind the clock are marked applied without firing (no jumping mid-class),
 * except the pre-class reset, which still clears a stale room.
 */
function runSchedule(startup = false) {
  const t = now();
  const list = boundaries(t);
  const classStart = list.find((b) => b.key === 'llegada').time;
  let changed = false;
  for (const b of list) {
    if (b.time > t || room.applied.includes(b.id)) continue;
    markApplied(b.id);
    changed = true;
    if (b.key === 'reset') {
      if (room.lastResetAt < b.time && (!startup || t < classStart)) resetRoom();
      continue;
    }
    if (startup || !room.auto) continue;
    if (room.phase === 'torneo' && room.tournament && room.tournament.state !== 'done') continue; // never cut a tournament
    if (PHASE_IDS.indexOf(b.key) > PHASE_IDS.indexOf(room.phase) || b.key === 'llegada') {
      if (b.key !== room.phase) setPhase(b.key);
    }
  }
  if (changed) {
    room.phaseEndsAt = room.phase === 'torneo' || room.phase === 'premios' ? room.phaseEndsAt : endsAtFor(room.phase);
    touch();
  }
}

// ------------------------------------------------------------------ persistence

const stateFile = DATA_DIR ? path.join(DATA_DIR, 'state.json') : '';

function save() {
  if (!stateFile) return;
  dirty = false;
  const snap = {
    v: 1,
    savedAt: now(),
    phase: room.phase,
    phaseStartedAt: room.phaseStartedAt,
    phaseEndsAt: room.phaseEndsAt,
    nextTeamId: room.nextTeamId,
    nextFightId: room.nextFightId,
    nextTournamentId: room.nextTournamentId,
    feed: room.feed,
    feedSeq: room.feedSeq,
    tournament: room.tournament,
    awards: room.awards,
    podium: room.podium,
    auto: room.auto,
    applied: room.applied,
    lastResetAt: room.lastResetAt,
    teams: [...room.teams.values()].map(({ fightId, bars, lastSuper, lastCheer, ...t }) => t),
  };
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snap));
    fs.renameSync(tmp, stateFile);
  } catch (e) {
    console.error('snapshot failed:', e.message);
  }
}

function load() {
  if (!stateFile || !fs.existsSync(stateFile)) return;
  try {
    const s = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    room.phase = PHASE_IDS.includes(s.phase) ? s.phase : 'llegada';
    room.phaseStartedAt = s.phaseStartedAt || now();
    room.phaseEndsAt = s.phaseEndsAt || now();
    room.nextTeamId = s.nextTeamId || 1;
    room.nextFightId = s.nextFightId || 1;
    room.nextTournamentId = s.nextTournamentId || 1;
    room.feed = s.feed || [];
    room.feedSeq = s.feedSeq || 0;
    room.awards = s.awards || null;
    room.podium = s.podium || null;
    if (typeof s.auto === 'boolean' && process.env.CLASS_AUTO !== '0') room.auto = s.auto;
    room.applied = Array.isArray(s.applied) ? s.applied : [];
    room.lastResetAt = s.lastResetAt || 0;
    room.tournament = s.tournament || null;
    for (const t of s.teams || []) {
      t.stats = { ...newStats(), ...t.stats };
      t.lastSeen = now();
      runtimeFields(t);
      room.teams.set(t.id, t);
      ensureOffer(t);
    }
    const tn = room.tournament;
    if (tn && room.phase === 'torneo') {
      if (tn.state === 'done') {
        premiosTimer = setTimeout(() => room.phase === 'torneo' && setPhase('premios'), T.toPremios);
      } else if (tn.state === 'pit') {
        tn.pitEndsAt = Math.max(tn.pitEndsAt, now() + 500);
        tAfter(tn.pitEndsAt - now(), pitDone);
      } else {
        tn.state = 'gap';
        tn.current = [];
        for (const m of tn.rounds[tn.round] || []) m.fightId = null;
        tAfter(500, playNext);
      }
    } else if (tn && room.phase !== 'torneo' && room.phase !== 'premios') {
      room.tournament = null;
    }
  } catch (e) {
    console.error('could not load snapshot:', e.message);
  }
}

// ------------------------------------------------------------------ HTTP

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return notFound(res);
  }
  if (rel.includes('\0')) return notFound(res);
  if (rel === '/' || rel === '') rel = '/index.html';
  else if (rel === '/proyector' || rel === '/proyector/') rel = '/proyector.html';
  const file = path.resolve(PUBLIC, `.${rel}`);
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return notFound(res);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('No encontrado');
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 20_000) {
        reject(new ApiError(413, 'too_big', 'Mensaje muy grande.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
        resolve(v);
      } catch {
        reject(new ApiError(400, 'bad_json', 'Mensaje inválido.'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    if (p === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      return res.end('ok');
    }
    if (p === '/events' && req.method === 'GET') return handleEvents(req, res, url);
    if (p === '/api/demo' && !DEMO) fail(404, 'bad_action', 'Acción desconocida.');
    if (p === '/api/demo' && req.method === 'GET') return sendJson(res, 200, { ok: true, ...actions.demo({ op: 'status' }) });
    if (p === '/demo' || p === '/demo/' || p === '/demo.html') {
      if (DEMO) return serveStatic(req, res, '/demo.html');
      res.writeHead(302, { Location: 'https://chatarras-demo.becode.com.ar/demo', 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (p === '/api/state' && req.method === 'GET') {
      let c;
      if (url.searchParams.get('role') === 'proyector') c = { role: 'proyector' };
      else {
        const t = room.teams.get(url.searchParams.get('team') || '');
        if (!t || t.token !== url.searchParams.get('token')) fail(401, 'bad_token', 'Tu equipo no está en la clase.');
        c = { role: 'team', teamId: t.id };
      }
      return sendJson(res, 200, { serverNow: now(), ...stateFor(c) });
    }
    if (p.startsWith('/api/')) {
      if (req.method !== 'POST') fail(405, 'bad_method', 'Usá POST.');
      const name = p.slice(5);
      if (!Object.hasOwn(actions, name)) fail(404, 'bad_action', 'Acción desconocida.');
      const body = await readBody(req);
      const out = actions[name](body);
      return sendJson(res, 200, { ok: true, ...out });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);
    return serveStatic(req, res, p);
  } catch (e) {
    if (e instanceof ApiError) return sendJson(res, e.status, { ok: false, error: e.code, message: e.message });
    console.error(e);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'server_error', message: 'Algo salió mal.' });
    else res.end();
  }
});

load();
if (DEMO) {
  // Loaded lazily so the real class never needs the file.
  const { initDemo } = await import('./demo.mjs');
  actions.demo = initDemo({
    room, actions, fights, T, FAST, ApiError, fail, now, rand, shuffle, teamName,
    makeTeam, addFeed, addBox, addKey, touch, setPhase, removeTeam, isBusy, isProtected,
  });
}
runSchedule(true);
if (room.phase !== 'torneo' && room.phase !== 'premios') room.phaseEndsAt = endsAtFor(room.phase);
setInterval(() => runSchedule(false), T.schedTick).unref();
if (DATA_DIR) setInterval(() => dirty && save(), T.saveEvery).unref();

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    save();
    process.exit(0);
  });
}

server.listen(PORT, () => console.log(`chatarras listening on :${PORT}${FAST ? ' (FAST)' : ''}`));
