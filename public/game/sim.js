// Deterministic fight simulation for "Choque de Chatarras".
// Pure functions, no DOM, no dependencies. 1-D arena from 0 to 100, fixed tick of 0.1 s.
//
//   const s = createFight(cfgA, cfgB, {seed});
//   const frame = step(s, {superA, superB});   // advances 0.1 s
//   result(s)  -> null | {winner:'a'|'b', reason:'ko'|'time'}
//
// Side 'a' starts on the left facing right; side 'b' starts on the right facing left.
// x is the machine centre in arena units; `len` is its body length.
import { PARTS, BARE_BODY, BARE_WHEELS, SLOTS } from './parts.js?v=__V__';

export const DT = 0.1;
export const MAX_T = 45;
export const ARENA = 100;
export const WALL_ZONE = 2; // spiked wall thickness: touching it hurts
// Closing walls: after CLOSE_START seconds the spiked walls creep inwards so stalled fights end.
export const CLOSE_START = 15;
export const CLOSE_END = 35;
export const CLOSE_MAX = 28; // how far each wall travels (arena units)
/** Inner edge of the left wall at time t (the right one mirrors it at ARENA - wallAt(t)). */
export function wallAt(t) {
  const k = Math.min(1, Math.max(0, (t - CLOSE_START) / (CLOSE_END - CLOSE_START)));
  return WALL_ZONE + k * CLOSE_MAX;
}
export const MAX_SUPERS = 2;
export const SUPER_TIME = 2;
export const STAT_MAX = { ataque: 10, vida: 80, empuje: 8, rapidez: 18, peso: 30 };

const WALL_HIT = 2; // damage per wall tick
const WALL_TICK = 0.5;
const WEIGHT_SPEED = 0.35; // speed lost per weight unit
const MIN_SPEED = 3.5;
const PUSH_PER_WEIGHT = 0.18;
const PUSH_RATE = 1.6; // arena units per second per unit of push difference
const CONTACT = 0.3;
const WEAPON_SLOTS = ['frenteArriba', 'frenteAbajo', 'techo'];
const FRONT_SLOTS = ['frenteArriba', 'frenteAbajo'];

// ---------------------------------------------------------------- helpers

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n) => Math.round(n * 10) / 10;
const part = (id) => PARTS[id] || PARTS.nada;

/** Derived numbers of a build (shared by the fight and the stat bars). */
export function derive(cfg) {
  const body = part(cfg.cuerpo).slot === 'cuerpo' ? part(cfg.cuerpo) : BARE_BODY;
  const wheels = part(cfg.ruedas).slot === 'ruedas' ? part(cfg.ruedas) : BARE_WHEELS;
  let weight = 0;
  for (const slot of SLOTS) {
    const p = part(cfg[slot]);
    if (p.slot === slot) weight += p.w || 0;
    else if (slot === 'cuerpo') weight += BARE_BODY.w;
  }
  const speed = Math.max(MIN_SPEED, wheels.speed + (body.spd || 0) - weight * WEIGHT_SPEED);
  const push = Math.max(0.3, wheels.push + weight * PUSH_PER_WEIGHT);
  const atras = part(cfg.atras);
  const hp = body.hp + (atras.slot === 'atras' ? atras.hpBonus || 0 : 0) + (cfg.hpBonus || 0);
  return { body, wheels, weight, speed, push, hp };
}

function weaponDps(p) {
  if (p.dmg && p.cd) return p.dmg / p.cd;
  if (p.thorn) return p.thorn / 0.4 / 2;
  return 0;
}

/** Integers for the UI bars: ataque, vida, empuje, rapidez, peso. */
export function stats(cfg) {
  const d = derive(cfg);
  let ataque = 0;
  let vida = d.hp;
  for (const slot of WEAPON_SLOTS) {
    const p = part(cfg[slot]);
    if (p.slot !== slot) continue;
    let dps = weaponDps(p);
    if (p.top && d.body.roof) dps *= d.body.roof;
    ataque += dps;
    if (slot !== 'techo') vida += p.hp || 0;
  }
  return {
    ataque: Math.round(ataque),
    vida: Math.round(vida),
    empuje: Math.round(d.push),
    rapidez: Math.round(d.speed),
    peso: Math.max(0, Math.round(d.weight)),
  };
}

// ---------------------------------------------------------------- machine state

function makeMachine(cfg, side, rnd) {
  const d = derive(cfg);
  const M = {
    side,
    dir: side === 'a' ? 1 : -1,
    cfg,
    weight: d.weight,
    len: d.body.len,
    x: side === 'a' ? 20 : 80,
    speed: d.speed,
    push: d.push,
    body: d.hp,
    bodyMax: d.hp,
    bodyDef: d.body,
    wheelDef: d.wheels,
    frontResist: d.body.frontResist || 1,
    roof: d.body.roof || 1,
    low: !!d.body.low,
    parts: {},
    broken: [],
    weapons: [],
    kite: 0,
    hold: 0,
    magnet: null,
    blower: null,
    thorn: null,
    turbo: 0,
    ramKb: 0,
    ramDmg: 0,
    spring: null,
    springCd: 0,
    wallImmune: false,
    stun: 0,
    grab: 0,
    superT: 0,
    supersUsed: 0,
    lunge: 0,
    lungeKind: null,
    lungeDmg: 0,
    lungeKb: 0,
    wallT: 0,
    thornT: 0,
    pullEv: 0,
    blowEv: 0,
    hopUsed: false,
    cd: {},
    dealt: 0,
    taken: 0,
    wallDmg: 0,
    flips: 0,
    grabs: 0,
    pulls: 0,
    lost: [],
  };
  for (const slot of FRONT_SLOTS) {
    const p = part(cfg[slot]);
    if (p.slot === slot && p.hp) M.parts[slot] = { id: p.id, hp: p.hp, max: p.hp };
  }
  for (const slot of WEAPON_SLOTS) {
    const p = part(cfg[slot]);
    if (p.slot !== slot) continue;
    if (p.dmg || p.grab || p.flip || p.bounce) {
      M.weapons.push({ slot, p });
      M.cd[slot] = 0.5 + rnd() * 0.3;
    }
    if (p.kite) M.kite = Math.max(M.kite, p.kite);
    if (p.hold) M.hold = Math.max(M.hold, p.hold);
    if (p.pull) M.magnet = { slot, p };
    if (p.blow) M.blower = { slot, p };
    if (p.thorn) M.thorn = { slot, p };
  }
  const at = part(cfg.atras);
  if (at.slot === 'atras') {
    if (at.turbo) {
      M.turbo = at.turbo;
      M.ramDmg = at.ramDmg;
      M.ramKb = at.ramKb;
      M.lungeKind = 'turbo';
    }
    if (at.spring) M.spring = at;
    if (at.wallImmune) M.wallImmune = true;
  }
  return M;
}

function partAlive(M, slot) {
  const q = M.parts[slot];
  return !!q && q.hp > 0;
}

const LIGHT_WEIGHT = 6;
function isFlippable(M) {
  if (M.wheelDef.noFlip) return false;
  return !!(M.wheelDef.high || M.bodyDef.tall || M.weight <= LIGHT_WEIGHT);
}

// ---------------------------------------------------------------- fight

export function createFight(cfgA, cfgB, { seed = 1 } = {}) {
  const rnd = mulberry32(seed);
  const S = {
    t: 0,
    tick: 0,
    seed,
    over: false,
    res: null,
    a: makeMachine(cfgA, 'a', rnd),
    b: makeMachine(cfgB, 'b', rnd),
    last: null,
  };
  S.a.ramPending = S.a.turbo > 0;
  S.b.ramPending = S.b.turbo > 0;
  S.last = frameOf(S, []);
  return S;
}

function gapOf(S) {
  return S.b.x - S.b.len / 2 - (S.a.x + S.a.len / 2);
}

function otherOf(S, M) {
  return M === S.a ? S.b : S.a;
}

function poolOf(M) {
  let hp = Math.max(0, M.body);
  let max = M.bodyMax;
  for (const slot of FRONT_SLOTS) {
    const q = M.parts[slot];
    if (q) {
      hp += Math.max(0, q.hp);
      max += q.max;
    }
  }
  return { hp, max };
}

function frameOf(S, events) {
  const side = (M) => {
    const pool = poolOf(M);
    return {
      x: r1(M.x),
      len: M.len,
      hp: M.body <= 0 ? 0 : r1(pool.hp),
      hpMax: pool.max,
      body: r1(Math.max(0, M.body)),
      broken: [...M.broken],
      parts: Object.fromEntries(Object.entries(M.parts).map(([k, q]) => [k, r1(Math.max(0, q.hp))])),
      flipped: M.stun > 0,
      grabbed: M.grab > 0,
      superOn: M.superT > 0,
      supers: M.supersUsed,
      boost: M.turbo > 0 || M.lunge > 0,
      atWall: !!M.atWall,
    };
  };
  return { t: r1(S.t), a: side(S.a), b: side(S.b), events };
}

/** Deliver damage through the front (shield, upper, lower, body) or straight to the body. */
function dealHit(S, ev, src, tgt, dmg, { slot, partId, through = 'front', frontWeapon = false, extra }) {
  if (dmg <= 0 || tgt.body <= 0) return 0;
  if (src.superT > 0) dmg *= 2;
  if (frontWeapon) dmg *= tgt.frontResist;
  let hitSlot = 'cuerpo';
  if (through === 'front') {
    const order = [];
    if (partAlive(tgt, 'frenteAbajo') && tgt.parts.frenteAbajo.id === 'escudo') order.push('frenteAbajo');
    if (partAlive(tgt, 'frenteArriba')) order.push('frenteArriba');
    if (partAlive(tgt, 'frenteAbajo') && !order.includes('frenteAbajo')) order.push('frenteAbajo');
    if (order.length) hitSlot = order[0];
  }
  if (hitSlot !== 'cuerpo') {
    const q = tgt.parts[hitSlot];
    const vs = PARTS[partId] && PARTS[partId].vsShield;
    if (q.id === 'escudo' && vs) dmg *= vs;
    q.hp -= dmg;
    ev.push({ type: 'hit', who: src.side, target: tgt.side, dmg: r1(dmg), slot, partId, part: hitSlot, ...extra });
    if (q.hp <= 0) {
      tgt.broken.push(hitSlot);
      tgt.lost.push(q.id);
      if (tgt.thorn && tgt.thorn.slot === hitSlot) tgt.thorn = null;
      if (tgt.magnet && tgt.magnet.slot === hitSlot) tgt.magnet = null;
      if (tgt.blower && tgt.blower.slot === hitSlot) tgt.blower = null;
      tgt.weapons = tgt.weapons.filter((w) => w.slot !== hitSlot);
      tgt.kite = recomputeKite(tgt, 'kite');
      tgt.hold = recomputeKite(tgt, 'hold');
      ev.push({ type: 'off', who: src.side, target: tgt.side, slot: hitSlot, partId: q.id });
    }
  } else {
    tgt.body -= dmg;
    ev.push({ type: 'hit', who: src.side, target: tgt.side, dmg: r1(dmg), slot, partId, part: 'cuerpo', ...extra });
  }
  src.dealt += dmg;
  tgt.taken += dmg;
  return dmg;
}

function recomputeKite(M, key) {
  let k = 0;
  for (const slot of WEAPON_SLOTS) {
    const p = part(M.cfg[slot]);
    if (p.slot === slot && p[key] && !M.broken.includes(slot)) k = Math.max(k, p[key]);
  }
  return k;
}

function knock(M, amount) {
  // positive = pushed towards its own wall
  M.x -= M.dir * amount;
}

export function step(S, inputs = {}) {
  if (S.over) {
    S.last = { ...S.last, events: [] };
    return S.last;
  }
  const ev = [];
  const { a: A, b: B } = S;
  S.tick += 1;
  S.t = S.tick * DT;
  const W = wallAt(S.t);

  // 1. SUPER triggers
  for (const M of [A, B]) {
    const want = M === A ? inputs.superA : inputs.superB;
    if (want && M.supersUsed < MAX_SUPERS && M.superT <= 0 && M.stun <= 0) {
      M.supersUsed += 1;
      M.superT = SUPER_TIME;
      M.lunge = 0.7;
      M.lungeKind = 'super';
      M.lungeDmg = 5;
      M.lungeKb = 10;
      ev.push({ type: 'super', who: M.side, n: M.supersUsed });
    }
  }

  // 2. timers
  for (const M of [A, B]) {
    M.stun = Math.max(0, M.stun - DT);
    M.grab = Math.max(0, M.grab - DT);
    M.superT = Math.max(0, M.superT - DT);
    M.turbo = Math.max(0, M.turbo - DT);
    M.lunge = Math.max(0, M.lunge - DT);
    M.springCd = Math.max(0, M.springCd - DT);
    M.pullEv = Math.max(0, M.pullEv - DT);
    M.blowEv = Math.max(0, M.blowEv - DT);
  }

  // 3. movement
  let gap = gapOf(S);
  const intent = (M, O) => {
    if (M.stun > 0 || M.grab > 0) return 0;
    if (M.lunge > 0) return M.lungeKind === 'spring' ? 45 : 55;
    let sp = M.speed;
    if (M.turbo > 0) sp *= 2.4;
    if (M.kite) {
      const own = M.dir === 1 ? M.x - M.len / 2 : ARENA - (M.x + M.len / 2);
      if (gap > M.kite + 2) return sp;
      if (gap < M.kite - 2) return own > W + 6 ? -0.6 * sp : 0;
      return 0;
    }
    if (M.hold && gap <= M.hold) return 0;
    return gap > 0.05 ? sp : 0;
  };
  const vA = intent(A, B);
  const vB = intent(B, A);
  A.x += A.dir * vA * DT;
  B.x += B.dir * vB * DT;
  gap = gapOf(S);
  if (gap < 0) {
    // Whoever drives harder keeps its ground a little: split by relative speed.
    const sA = Math.max(0.1, Math.abs(vA));
    const sB = Math.max(0.1, Math.abs(vB));
    A.x += gap * (sB / (sA + sB));
    B.x -= gap * (sA / (sA + sB));
    gap = gapOf(S);
  }
  const inContact = gap <= CONTACT;
  let netPush = 0;
  if (inContact) {
    const eff = (M) => M.push * (M.stun > 0 ? 0.15 : M.grab > 0 ? 0.4 : 1) * (M.lunge > 0 ? 1.8 : 1);
    netPush = eff(A) - eff(B);
    const dx = netPush * PUSH_RATE * DT;
    A.x += dx;
    B.x += dx;
  }

  // wall clamp + overlap fix (twice so a machine on the wall pushes the other one back)
  const clamp = () => {
    A.x = Math.max(A.x, W + A.len / 2);
    B.x = Math.min(B.x, ARENA - W - B.len / 2);
  };
  clamp();
  gap = gapOf(S);
  if (gap < 0) {
    const aWall = A.x - A.len / 2 <= W + 0.01;
    const bWall = B.x + B.len / 2 >= ARENA - W - 0.01;
    if (aWall && !bWall) B.x -= gap;
    else if (bWall && !aWall) A.x += gap;
    else {
      A.x += gap / 2;
      B.x -= gap / 2;
    }
    clamp();
    gap = gapOf(S);
  }
  if (gap < 0) gap = 0;
  const contact = gap <= CONTACT;

  // wall damage
  const queue = [];
  for (const M of [A, B]) {
    const own = M.dir === 1 ? M.x - M.len / 2 : ARENA - (M.x + M.len / 2);
    const atWall = own <= W + 0.05;
    M.atWall = atWall;
    if (atWall && !M.wallImmune) {
      M.wallT += DT;
      if (M.wallT >= WALL_TICK - 1e-9) {
        M.wallT = 0;
        queue.push(() => {
          M.body -= WALL_HIT;
          M.taken += WALL_HIT;
          M.wallDmg += WALL_HIT;
          ev.push({ type: 'wall', target: M.side, dmg: WALL_HIT });
        });
      }
    } else if (!atWall) M.wallT = 0;
  }

  // 4. ram events (turbo, SUPER lunge, spring)
  const rams = [];
  for (const M of [A, B]) {
    const O = otherOf(S, M);
    if (contact && M.ramPending && M.turbo > 0) {
      M.ramPending = false;
      M.turbo = 0;
      rams.push({ M, O, dmg: M.ramDmg, kb: M.ramKb, kind: 'turbo' });
    }
    if (contact && M.lunge > 0 && M.lungeKind === 'super') {
      M.lunge = 0;
      rams.push({ M, O, dmg: M.lungeDmg, kb: M.lungeKb, kind: 'super' });
    }
    if (contact && M.lunge > 0 && M.lungeKind === 'spring') {
      M.lunge = 0;
      rams.push({ M, O, dmg: M.spring.spring, kb: 8, kind: 'spring' });
    }
    // spring launches when pressed against the wall
    if (M.spring && M.atWall && M.springCd <= 0 && M.stun <= 0) {
      M.springCd = M.spring.cd;
      M.lunge = 0.45;
      M.lungeKind = 'spring';
      ev.push({ type: 'bounce', who: M.side });
    }
  }
  for (const r of rams) {
    queue.push(() => {
      const { M, O } = r;
      const dealt = dealHit(S, ev, M, O, r.dmg, { slot: 'ram', partId: r.kind, extra: { ram: r.kind } });
      ev.push({ type: 'ram', who: M.side, target: O.side, dmg: r1(dealt), kind: r.kind });
      knock(O, r.kb / (1 + 0.12 * O.push));
      if (O.thorn && partAlive(O, O.thorn.slot)) {
        const back = 2;
        M.body -= back;
        M.taken += back;
        ev.push({ type: 'hit', who: O.side, target: M.side, dmg: back, slot: O.thorn.slot, partId: 'pinchos', part: 'cuerpo', thorn: true });
      }
    });
  }

  // 5. weapons
  for (const M of [A, B]) {
    const O = otherOf(S, M);
    if (M.stun > 0) continue;
    const rate = M.grab > 0 ? 0.5 : 1;
    for (const w of M.weapons) {
      const p = w.p;
      M.cd[w.slot] -= DT * rate;
      if (M.cd[w.slot] > 1e-9) continue;
      let ok;
      if (p.range) ok = gap <= p.range && gap >= (p.minRange || 0);
      else if (p.reach) ok = gap <= p.reach + CONTACT && gap >= (p.minRange || 0);
      else ok = contact;
      if (!ok) {
        M.cd[w.slot] = 0;
        continue;
      }
      M.cd[w.slot] = p.cd;
      queue.push(() => fire(S, ev, M, O, w));
    }
  }

  // 6. passive effects
  for (const M of [A, B]) {
    const O = otherOf(S, M);
    if (M.stun > 0) continue;
    if (M.magnet && partAlive(M, M.magnet.slot) && gap > CONTACT && gap <= M.magnet.p.pullRange) {
      const amount = (M.magnet.p.pull * DT) / (1 + 0.1 * O.push);
      O.x += O.dir * amount; // towards the magnet
      if (M.pullEv <= 0) {
        M.pullEv = 1;
        M.pulls += 1;
        ev.push({ type: 'pull', who: M.side, target: O.side });
      }
    }
    if (M.blower && partAlive(M, M.blower.slot) && gap > CONTACT && gap <= M.blower.p.blowRange) {
      knock(O, (M.blower.p.blow * DT) / (1 + 0.6 * O.push));
      if (M.blowEv <= 0) {
        M.blowEv = 1;
        ev.push({ type: 'blow', who: M.side, target: O.side });
      }
    }
    if (M.thorn && partAlive(M, M.thorn.slot) && contact) {
      M.thornT += DT;
      if (M.thornT >= 0.4 - 1e-9) {
        M.thornT = 0;
        const pushedIn = netPush * M.dir * -1 > 0 ? 2 : 1; // the other one is winning the push
        const spike = M.thorn;
        queue.push(() =>
          dealHit(S, ev, M, O, spike.p.thorn * pushedIn, { slot: spike.slot, partId: 'pinchos', extra: { thorn: true } }),
        );
      }
    } else M.thornT = 0;
  }

  for (const job of queue) job();

  // 7. final clamps
  clamp();
  gap = gapOf(S);
  if (gap < 0) {
    const aWall = A.x - A.len / 2 <= W + 0.01;
    const bWall = B.x + B.len / 2 >= ARENA - W - 0.01;
    if (aWall && !bWall) B.x -= gap;
    else if (bWall && !aWall) A.x += gap;
    else {
      A.x += gap / 2;
      B.x -= gap / 2;
    }
    clamp();
  }

  // 8. end of fight
  const koA = A.body <= 0;
  const koB = B.body <= 0;
  if (koA || koB) {
    S.over = true;
    let winner;
    if (koA && koB) winner = poolRatio(A) >= poolRatio(B) ? 'a' : 'b';
    else winner = koA ? 'b' : 'a';
    S.res = { winner, reason: 'ko' };
    const loser = winner === 'a' ? 'b' : 'a';
    ev.push({ type: 'ko', target: loser, who: winner });
  } else if (S.t >= MAX_T - 1e-9) {
    S.over = true;
    const ra = poolRatio(A);
    const rb = poolRatio(B);
    S.res = { winner: ra >= rb ? 'a' : 'b', reason: 'time' };
  }
  S.last = frameOf(S, ev);
  return S.last;
}

function poolRatio(M) {
  const p = poolOf(M);
  return p.hp / p.max;
}

function fire(S, ev, M, O, w) {
  const p = w.p;
  const base = { slot: w.slot, partId: p.id };
  if (O.body <= 0) return;
  // Pala hop: legs jump over the first one
  if (p.flip && O.wheelDef.hop && !O.hopUsed) {
    O.hopUsed = true;
    ev.push({ type: 'hop', who: M.side, target: O.side, ...base });
    return;
  }
  if (p.id === 'martillo' && O.low) {
    ev.push({ type: 'miss', who: M.side, target: O.side, ...base });
    return;
  }
  if (p.bounce) {
    knock(O, p.bounce / (1 + 0.1 * O.push));
    dealHit(S, ev, M, O, p.dmg, { ...base, frontWeapon: true });
    ev.push({ type: 'bump', who: M.side, target: O.side, ...base });
    return;
  }
  let dmg = p.dmg;
  if (p.top) dmg *= M.roof;
  const frontWeapon = !p.top;
  dealHit(S, ev, M, O, dmg, { ...base, through: p.top ? 'body' : 'front', frontWeapon });
  if (O.body <= 0) return;
  if (p.kb) knock(O, ((p.kb * (M.superT > 0 ? 1.5 : 1)) / (1 + 0.12 * O.push)));
  if (p.grab && O.grab <= 0 && O.stun <= 0) {
    O.grab = p.grab;
    M.grabs += 1;
    ev.push({ type: 'grab', who: M.side, target: O.side, ...base });
  }
  if (p.flip && O.stun <= 0 && isFlippable(O)) {
    O.stun = p.flip;
    O.flips += 1;
    O.grab = 0;
    ev.push({ type: 'flip', who: M.side, target: O.side, ...base });
    dealHit(S, ev, M, O, p.flipDmg, { ...base, through: 'body' });
  }
}

export function result(S) {
  return S.res;
}

/** Plain-number digest of a finished (or running) fight, used by hint() and awards. */
export function summarize(S) {
  const one = (M) => ({
    dealt: r1(M.dealt),
    taken: r1(M.taken),
    wallDmg: M.wallDmg,
    flipped: M.flips,
    grabbed: M.grabs,
    pulled: M.pulls,
    lost: [...M.lost],
    supers: M.supersUsed,
  });
  return { t: r1(S.t), a: one(S.a), b: one(S.b) };
}

/** Run a whole fight with no SÚPER inputs. Returns {state, frames, result, seconds}. */
export function simulate(cfgA, cfgB, { seed = 1, supers } = {}) {
  const S = createFight(cfgA, cfgB, { seed });
  const frames = [];
  while (!S.over) {
    const sup = supers ? supers(S) || {} : {};
    frames.push(step(S, sup));
  }
  return { state: S, frames, result: S.res, seconds: r1(S.t) };
}

// ---------------------------------------------------------------- hints

const HINT_TEXT = {
  orugas: 'Poné Orugas: nadie te da vuelta.',
  patas: 'Probá Patas: saltan la Pala.',
  taladro: 'Poné un Taladro: rompe el Escudo.',
  iman: 'Poné un Imán abajo: los atrae.',
  pinchos: 'Poné Pinchos abajo: pinchan al empujar.',
  escudo: 'Poné un Escudo abajo: frena los golpes.',
  bolido: 'Probá un Bólido: el Martillo no le llega.',
  cola: 'Poné una Cola de pinchos atrás: las paredes no duelen.',
  tanque: 'Probá un Tanque: tiene mucha vida.',
  cajaExtra: 'Poné una Caja extra atrás: más vida.',
  paragolpes: 'Poné un Paragolpes: lo rebota lejos.',
  cohete: 'Poné un Cohete arriba: pega de lejos.',
  soplador: 'Probá un Soplador: lo aleja sin tocarlo.',
  huevo: 'Probá un Huevo: los golpes rebotan.',
  pala: 'Poné una Pala abajo: lo da vuelta.',
  resorte: 'Poné un Resorte atrás: rebota en la pared.',
  grandes: 'Poné ruedas Grandes: empujan más.',
};

/**
 * A short Spanish tip naming a counter part. `summary` is the LOSER's side of summarize().
 * Returns {slot, partId, text}.
 */
export function hint(loserCfg, winnerCfg, summary = {}) {
  const has = (cfg, id) => Object.values(cfg).includes(id);
  const lo = (id) => has(loserCfg, id);
  const w = (id) => has(winnerCfg, id);
  const picks = [];
  const add = (partId, cond = true) => {
    if (cond && !lo(partId)) picks.push(partId);
  };
  const slotOf = (id) => PARTS[id].slot;

  const wallBad = (summary.wallDmg || 0) >= 6;
  if (w('pala') && !lo('orugas')) add('orugas');
  if (w('pala')) add('patas');
  if (w('escudo')) add('taladro');
  if (w('lanza') || w('cohete') || w('canon')) add('iman');
  if (w('martillo')) add('bolido');
  if (w('orugas') || wallBad) {
    add('pinchos');
    add('cola', wallBad);
    add('paragolpes');
  }
  if (w('pinchos')) {
    add('cohete');
    add('soplador');
  }
  if (w('pinza')) add('paragolpes');
  if (w('soplador')) add('orugas');
  if (w('iman')) add('orugas');
  if (w('guante') || w('sierra')) {
    add('escudo');
    add('huevo');
  }
  if (w('taladro')) add('huevo');
  add('tanque');
  add('cajaExtra');
  add('taladro');
  add('escudo');
  add('cola');
  const partId = picks.find((id) => PARTS[id]) || 'tanque';
  const text = HINT_TEXT[partId] || `Probá con ${PARTS[partId].name}.`;
  return { slot: slotOf(partId), partId, text };
}
