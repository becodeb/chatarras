// Demo mode (DEMO=1 only): fake classmates driven by a server-side timer plus shortcuts for the teacher to
// try every mechanic quickly. server.mjs imports this file lazily, so the real class never loads it.
// Everything here goes through the same action functions the clients use (join-like team creation, config,
// fightBot, challenge, openBox, super), so the demo exercises the real rules.
import {
  SLOTS, SLOT_UNLOCK_WINS, BOX_ORDER, COSMETIC_SLOTS, COSMETIC_KEYS, PARTS, defaultLook, slotOptions, isValidConfig,
} from './public/game/parts.js';

const TEAM_CAP = 25; // real + fake teams the demo room will hold
const NAMES = [
  'Lola', 'Tomi', 'Benja', 'Mora', 'Juan', 'Sofi', 'Facu', 'Cata', 'Nacho', 'Emi', 'Alma', 'Bauti', 'Mica', 'Santi',
  'Vale', 'Lucho', 'Juli', 'Mati', 'Pili', 'Thiago', 'Abril', 'Gael', 'Zoe', 'Dante', 'Mia', 'Joaco', 'Rosi', 'Lauti',
  'Nico', 'Agus', 'Fede', 'Cande', 'Luna', 'Ciro', 'Bruno', 'Olivia', 'Ema', 'Iñaki', 'Tobi', 'Male',
];

export function initDemo(ctx) {
  const { room, actions, fights, T, FAST, fail, now, rand, shuffle, teamName } = ctx;
  const pick = (arr) => arr[rand(arr.length)];
  const jitter = (a, b) => a + rand(b - a + 1);
  // Timings: production is relaxed so the feed moves every few seconds; FAST (tests) is compressed.
  const LOOP_MS = () => (FAST ? jitter(25, 60) : jitter(2500, 5500));
  const WATCH_MS = FAST ? 15 : 300;
  const PRESS_MS = T.superGap + (FAST ? 2 : 30);
  let loopTimer = null;
  let watchTimer = null;
  let torneoTimer = null;
  const plans = new Map(); // `${fightId}:${teamId}` -> super bursts still to fire (wall-clock times)

  const fakes = () => [...room.teams.values()].filter((t) => t.fake);
  const reals = () => [...room.teams.values()].filter((t) => !t.fake);

  // ---------------------------------------------------------------- fake teams

  function fakeNames() {
    const taken = new Set([...room.teams.values()].flatMap((t) => t.names));
    const n = [1, 1, 2, 2, 3][rand(5)];
    const names = [];
    for (const name of shuffle(NAMES)) {
      if (names.length === n) break;
      if (!taken.has(name)) names.push(name);
    }
    return names.length ? names : [`Equipo ${room.nextTeamId}`];
  }

  function randomCfg(t) {
    const cfg = {};
    for (const slot of SLOTS) {
      const slotOpen = !(SLOT_UNLOCK_WINS[slot] > t.botsBeaten);
      const opts = slotOptions(slot).filter((id) => id === 'nada' || t.unlocked.includes(id));
      const parts = opts.filter((id) => id !== 'nada');
      if (!slotOpen || !parts.length || (opts.includes('nada') && rand(4) === 0)) cfg[slot] = opts.includes('nada') ? 'nada' : parts[0];
      else cfg[slot] = pick(parts);
    }
    return isValidConfig(cfg, t.unlocked) ? cfg : { ...t.cfg };
  }

  function randomLook() {
    const look = defaultLook();
    for (const k of COSMETIC_KEYS) look[k] = pick(COSMETIC_SLOTS[k].options).id;
    return look;
  }

  function addFake() {
    const t = ctx.makeTeam(fakeNames());
    t.fake = true;
    t.boxes = 0; // makeTeam gives late joiners boxes; the fakes get their parts directly
    t.offer = null;
    t.botsBeaten = rand(5);
    const fresh = shuffle(BOX_ORDER.filter((id) => !t.unlocked.includes(id)));
    t.unlocked.push(...fresh.slice(0, 2 + t.botsBeaten + rand(4)));
    t.cfg = randomCfg(t);
    t.look = randomLook();
    room.teams.set(t.id, t);
    ctx.addFeed(`${teamName(t.names)} ${t.names.length > 1 ? 'entraron' : 'entró'} a la clase`, 'join', [t.id]);
    return t;
  }

  // ---------------------------------------------------------------- the fake players' brain

  const call = (name, body) => {
    try {
      return actions[name](body);
    } catch (e) {
      if (e && e.code) return null; // busy, protected, wrong phase...: just try again later
      throw e;
    }
  };

  function act(t) {
    const tok = { token: t.token };
    const r = Math.random();
    const botShare = room.phase === 'clase' ? 0.3 : 0.65; // in clase the projector only shows classmate fights
    if (r < 0.15) {
      call('config', { ...tok, cfg: randomCfg(t), ...(rand(3) === 0 ? { look: randomLook() } : {}) });
      return;
    }
    if (r < botShare) {
      const bot = rand(2) ? t.botsBeaten : rand(t.botsBeaten + 1);
      if (call('fightBot', { ...tok, bot })) return;
    }
    const free = [...room.teams.values()].filter((o) => o.id !== t.id && !ctx.isBusy(o) && !ctx.isProtected(o) && o.id !== t.lastOpponent);
    const reall = free.filter((o) => !o.fake);
    const target = reall.length && rand(10) < 4 ? pick(reall) : free.length ? pick(free) : null;
    if (target) call('challenge', { ...tok, target: target.id });
    else call('fightBot', { ...tok, bot: t.botsBeaten });
  }

  function loop() {
    loopTimer = null;
    const list = fakes();
    if (!list.length) return;
    for (const t of list) {
      if (t.offer && t.boxes > 0) call('openBox', { token: t.token, partId: pick(t.offer.parts) });
    }
    if (room.phase === 'liga' || room.phase === 'clase') {
      const idle = shuffle(list.filter((t) => !ctx.isBusy(t)));
      for (const t of idle.slice(0, Math.max(1, Math.ceil(list.length / 4)))) act(t);
    }
    loopTimer = setTimeout(loop, LOOP_MS());
    loopTimer.unref?.();
  }

  /** Fakes in any live fight fill their SÚPER at a random moment, pressing every kid's key like real kids do. */
  function watch() {
    const at = Date.now();
    for (const t of fakes()) {
      const f = t.fightId != null ? fights.get(t.fightId) : null;
      if (!f || f.phase !== 'live') continue;
      const key = `${f.id}:${t.id}`;
      if (!plans.has(key)) {
        const bursts = [at + (FAST ? jitter(10, 80) : jitter(1500, 9000))];
        if (rand(2)) bursts.push(bursts[0] + (FAST ? jitter(80, 200) : jitter(6000, 14000)));
        plans.set(key, bursts);
      }
      const bursts = plans.get(key);
      if (bursts.length && bursts[0] <= at) {
        bursts.shift();
        burst(t, f.id);
      }
    }
    for (const key of plans.keys()) if (!fights.has(Number(key.split(':')[0]))) plans.delete(key);
  }

  function burst(t, fightId) {
    const need = t.cfg.atras === 'bateria' ? 6 : 8;
    let i = 0;
    const total = need * t.names.length + 2;
    const press = () => {
      if (t.fightId !== fightId || i >= total) return;
      call('super', { token: t.token, kid: i % t.names.length });
      i += 1;
      setTimeout(press, PRESS_MS).unref?.();
    };
    press();
  }

  function ensureTimers() {
    if (fakes().length) {
      if (!loopTimer) {
        loopTimer = setTimeout(loop, LOOP_MS());
        loopTimer.unref?.();
      }
      if (!watchTimer) {
        watchTimer = setInterval(watch, WATCH_MS);
        watchTimer.unref?.();
      }
    } else {
      clearTimeout(loopTimer);
      clearInterval(watchTimer);
      loopTimer = null;
      watchTimer = null;
    }
  }

  // ---------------------------------------------------------------- the /api/demo ops

  function target(body) {
    if (typeof body.teamId === 'string' && body.teamId) {
      const t = room.teams.get(body.teamId);
      if (!t) fail(404, 'no_team', 'Ese equipo no está.');
      return t;
    }
    const list = reals().sort((a, b) => b.lastSeen - a.lastSeen);
    if (!list.length) fail(404, 'no_team', 'Primero abrí la pantalla de los chicos y entrá con un nombre.');
    return list[0];
  }

  const count = (v, def, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(1, Math.min(max, Math.floor(n))) : def;
  };

  function summary(extra = {}) {
    return {
      demo: true,
      phase: room.phase,
      real: reals().length,
      fakes: fakes().length,
      cap: TEAM_CAP,
      fights: [...fights.values()].map((f) => ({ id: f.id, kind: f.kind, phase: f.phase })),
      tournament: room.tournament ? { state: room.tournament.state, round: room.tournament.round, champion: room.tournament.champion } : null,
      next: room.demoNext || null,
      teams: [...room.teams.values()].map((t) => ({ id: t.id, name: teamName(t.names), fake: !!t.fake, lastSeen: t.lastSeen })),
      ...extra,
    };
  }

  const ops = {
    status: () => summary(),

    fakes(body) {
      const want = count(body.n, 3, TEAM_CAP);
      const free = TEAM_CAP - room.teams.size;
      if (free <= 0) fail(409, 'room_full', 'La clase de prueba ya está llena.');
      const added = [];
      for (let i = 0; i < Math.min(want, free); i++) added.push(addFake().id);
      ctx.touch();
      ensureTimers();
      return summary({ added });
    },

    clearFakes() {
      const list = fakes();
      for (const t of list) ctx.removeTeam(t, 'removed');
      ensureTimers();
      return summary({ removed: list.length });
    },

    boxes(body) {
      const t = target(body);
      ctx.addBox(t, count(body.n, 5, 20));
      ctx.touch();
      return summary({ team: t.id });
    },

    keys(body) {
      const t = target(body);
      for (let i = 0; i < count(body.n, 10, 20); i++) ctx.addKey(t);
      ctx.touch();
      return summary({ team: t.id });
    },

    unlockAll(body) {
      const t = target(body);
      t.unlocked = Object.keys(PARTS);
      t.botsBeaten = Math.max(t.botsBeaten, 7);
      ctx.touch();
      return summary({ team: t.id });
    },

    phase(body) {
      actions.teacher({ action: 'phase', phase: String(body.phase || '') });
      return summary();
    },

    torneoIn(body) {
      const secs = count(body.seconds, 180, 3600);
      if (room.phase !== 'clase') ctx.setPhase('clase');
      const at = now() + secs * 1000;
      room.demoNext = { phase: 'torneo', at };
      room.phaseEndsAt = at;
      clearTimeout(torneoTimer);
      torneoTimer = setTimeout(() => {
        if (room.demoNext && room.demoNext.at === at) ctx.setPhase('torneo');
      }, secs * 1000);
      torneoTimer.unref?.();
      ctx.touch();
      return summary();
    },

    torneoNow() {
      clearTimeout(torneoTimer);
      if (room.phase === 'torneo' && room.tournament && room.tournament.state === 'done') ctx.setPhase('clase');
      if (room.phase !== 'torneo') ctx.setPhase('torneo');
      // A fresh tournament starts with a pit stop: skip it so the bracket begins now.
      if (room.tournament && room.tournament.state === 'pit') actions.teacher({ action: 'skipBoxes' });
      return summary();
    },

    reset() {
      clearTimeout(torneoTimer);
      room.demoNext = null;
      actions.teacher({ action: 'reset' });
      ensureTimers();
      return summary();
    },
  };

  // A restart with fake teams in the snapshot resumes their timer.
  ensureTimers();

  return (body) => {
    const op = typeof body.op === 'string' ? body.op : '';
    if (!Object.hasOwn(ops, op)) fail(400, 'bad_op', 'Esa opción no existe.');
    return ops[op](body);
  };
}
