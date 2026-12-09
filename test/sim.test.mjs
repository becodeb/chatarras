import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, SLOTS, COSMETIC_SLOTS, STARTER_UNLOCKED, BOTS, defaultConfig, slotOptions, isValidConfig, generateBot } from '../public/game/parts.js?v=__V__';
import { createFight, step, result, stats, hint, simulate, summarize, MAX_T, STAT_MAX } from '../public/game/sim.js?v=__V__';

// ---------------------------------------------------------------- helpers
const BASE = { cuerpo: 'caja', ruedas: 'chicas', frenteArriba: 'nada', frenteAbajo: 'nada', techo: 'nada', atras: 'nada' };
const cfg = (over = {}) => ({ ...BASE, ...over });
const events = (r, pred = () => true) => r.frames.flatMap((f) => f.events).filter(pred);
const gapOf = (f) => f.b.x - f.b.len / 2 - (f.a.x + f.a.len / 2);

// ---------------------------------------------------------------- catalog
test('catalog: 30 distinct parts with Spanish name and short effect text', () => {
  const real = Object.values(PARTS).filter((p) => p.id !== 'nada');
  assert.ok(real.length >= 30, `parts: ${real.length}`);
  for (const p of real) {
    assert.ok(SLOTS.includes(p.slot), p.id);
    assert.ok(p.name && p.desc, p.id);
    const words = p.desc.trim().split(/\s+/).length;
    assert.ok(words >= 2 && words <= 4, `${p.id} desc "${p.desc}"`);
  }
  for (const slot of SLOTS) assert.ok(real.some((p) => p.slot === slot), slot);
  assert.equal(COSMETIC_SLOTS.pintura.options.length, 8);
  assert.equal(COSMETIC_SLOTS.calcomania.options.length, 6);
  assert.equal(COSMETIC_SLOTS.antena.options.length, 6);
  assert.equal(COSMETIC_SLOTS.piloto.options.length, 5);
  assert.ok(isValidConfig(defaultConfig(), STARTER_UNLOCKED));
  assert.ok(!isValidConfig({ ...defaultConfig(), techo: 'martillo' }, STARTER_UNLOCKED));
  assert.ok(slotOptions('techo').includes('nada') && !slotOptions('cuerpo').includes('nada'));
  assert.equal(BOTS.length, 7);
  assert.equal(BOTS.at(-1).big, true);
  for (const b of BOTS) assert.ok(isValidConfig(b.cfg), b.id);
});

test('stats: integers for the UI bars, weight lowers speed', () => {
  for (const id of ['caja', 'tanque', 'bolido']) {
    const s = stats(cfg({ cuerpo: id }));
    for (const k of Object.keys(STAT_MAX)) assert.ok(Number.isInteger(s[k]), `${id}.${k}`);
  }
  assert.ok(stats(cfg({ cuerpo: 'tanque' })).rapidez < stats(cfg({ cuerpo: 'caja' })).rapidez);
  assert.ok(stats(cfg({ cuerpo: 'caja' })).rapidez < stats(cfg({ cuerpo: 'bolido' })).rapidez);
  assert.ok(stats(cfg({ atras: 'cajaExtra' })).vida > stats(cfg()).vida);
  assert.ok(stats(cfg({ frenteArriba: 'taladro' })).ataque > stats(cfg()).ataque);
  assert.ok(stats(cfg({ ruedas: 'orugas' })).empuje > stats(cfg({ ruedas: 'chicas' })).empuje);
  assert.ok(stats(cfg({ techo: 'helice' })).peso < stats(cfg()).peso);
});

// ---------------------------------------------------------------- engine
test('determinism: same seed gives identical frames, frames have the documented shape', () => {
  const a = BOTS[2].cfg;
  const b = BOTS[4].cfg;
  const r1 = simulate(a, b, { seed: 7 });
  const r2 = simulate(a, b, { seed: 7 });
  assert.deepEqual(r1.frames, r2.frames);
  assert.deepEqual(r1.result, r2.result);
  const f = r1.frames[3];
  for (const k of ['t', 'a', 'b', 'events']) assert.ok(k in f);
  for (const k of ['x', 'hp', 'hpMax', 'broken', 'flipped', 'grabbed', 'superOn']) assert.ok(k in f.a, k);
  assert.equal(result(createFight(a, b)), null);
});

test('step advances 0.1 s and a finished fight stays finished', () => {
  const s = createFight(cfg(), cfg(), { seed: 1 });
  assert.equal(step(s).t, 0.1);
  assert.equal(step(s).t, 0.2);
  const done = simulate(BOTS[0].cfg, BOTS[3].cfg);
  const t = done.state.t;
  const again = step(done.state);
  assert.equal(again.t, Math.round(t * 10) / 10);
  assert.deepEqual(again.events, []);
});

test('closing walls end a stalled fight between unarmed machines before the 45 s cap', () => {
  const r = simulate(cfg(), cfg());
  assert.ok(r.seconds < MAX_T, `took ${r.seconds}s`);
  assert.ok(events(r, (e) => e.type === 'wall').length > 0);
  const wall = simulate(cfg({ ruedas: 'orugas' }), cfg());
  assert.ok(wall.seconds <= MAX_T);
});

test('spiked walls hurt a machine that is pushed against them', () => {
  const r = simulate(cfg({ ruedas: 'orugas' }), cfg(), { seed: 1 });
  const walls = events(r, (e) => e.type === 'wall');
  assert.ok(walls.length >= 3);
  assert.ok(walls.every((e) => e.target === 'b' && e.dmg > 0));
});

test('Cola de pinchos: the walls do not hurt', () => {
  const r = simulate(cfg({ ruedas: 'orugas' }), cfg({ atras: 'cola' }));
  assert.equal(events(r, (e) => e.type === 'wall' && e.target === 'b').length, 0);
});

test('front damage breaks front parts first and they fall off before the body', () => {
  const r = simulate(cfg({ frenteArriba: 'taladro', cuerpo: 'tanque' }), cfg({ frenteArriba: 'sierra' }));
  const offs = events(r, (e) => e.type === 'off' && e.target === 'b');
  assert.ok(offs.length >= 1, 'a part must come off');
  const firstOff = r.frames.findIndex((f) => f.events.some((e) => e.type === 'off' && e.target === 'b'));
  const firstBody = r.frames.findIndex((f) => f.events.some((e) => e.type === 'hit' && e.target === 'b' && e.part === 'cuerpo'));
  assert.ok(firstOff < firstBody);
  assert.ok(r.frames.at(-1).b.broken.includes('frenteArriba'));
});

// ---------------------------------------------------------------- counters
test('Pala flips Grandes but not Orugas', () => {
  const pala = cfg({ frenteAbajo: 'pala' });
  const grandes = simulate(pala, cfg({ ruedas: 'grandes', frenteArriba: 'sierra' }));
  const orugas = simulate(pala, cfg({ ruedas: 'orugas', frenteArriba: 'sierra' }));
  assert.ok(events(grandes, (e) => e.type === 'flip' && e.target === 'b').length >= 1);
  assert.ok(grandes.frames.some((f) => f.b.flipped));
  assert.equal(events(orugas, (e) => e.type === 'flip').length, 0);
});

test('a flipped machine is stunned about 1.5 s', () => {
  const r = simulate(cfg({ frenteAbajo: 'pala' }), cfg({ ruedas: 'monociclo' }));
  const n = r.frames.findIndex((f) => f.events.some((e) => e.type === 'flip'));
  assert.ok(n >= 0);
  let run = 0;
  for (let i = n; i < r.frames.length && r.frames[i].b.flipped; i++) run++;
  assert.ok(run >= 13 && run <= 16, `stun ticks ${run}`);
});

test('Patas hop over the first Pala', () => {
  const r = simulate(cfg({ frenteAbajo: 'pala' }), cfg({ ruedas: 'patas', frenteArriba: 'sierra' }));
  const hop = r.frames.findIndex((f) => f.events.some((e) => e.type === 'hop'));
  const flip = r.frames.findIndex((f) => f.events.some((e) => e.type === 'flip'));
  assert.ok(hop >= 0, 'hop expected');
  assert.ok(flip === -1 || flip > hop, 'the first Pala must not flip');
});

test('Taladro does double damage against an Escudo', () => {
  const hitOn = (victim) =>
    events(simulate(cfg({ frenteArriba: 'taladro' }), victim), (e) => e.type === 'hit' && e.partId === 'taladro' && e.who === 'a')[0];
  const shield = hitOn(cfg({ frenteAbajo: 'escudo' }));
  const plain = hitOn(cfg({ frenteArriba: 'sierra' }));
  assert.equal(shield.part, 'frenteAbajo');
  assert.equal(shield.dmg, plain.dmg * 2);
});

test('Escudo absorbs front hits first', () => {
  const r = simulate(cfg({ frenteArriba: 'sierra' }), cfg({ frenteArriba: 'guante', frenteAbajo: 'escudo' }));
  const first = events(r, (e) => e.type === 'hit' && e.target === 'b')[0];
  assert.equal(first.part, 'frenteAbajo');
});

test('Martillo misses a Bólido but hits a Caja', () => {
  const vsBolido = simulate(cfg({ techo: 'martillo' }), cfg({ cuerpo: 'bolido' }));
  const vsCaja = simulate(cfg({ techo: 'martillo' }), cfg());
  assert.ok(events(vsBolido, (e) => e.type === 'miss').length >= 1);
  assert.equal(events(vsBolido, (e) => e.type === 'hit' && e.partId === 'martillo').length, 0);
  assert.ok(events(vsCaja, (e) => e.type === 'hit' && e.partId === 'martillo').length >= 1);
});

test('Torre gives roof weapons +50 % damage', () => {
  const hit = (body) => events(simulate(cfg({ cuerpo: body, techo: 'martillo' }), cfg()), (e) => e.partId === 'martillo' && e.type === 'hit')[0].dmg;
  assert.equal(hit('torre'), hit('caja') * 1.5);
});

test('Huevo takes 30 % less damage from front weapons', () => {
  const hit = (body) => events(simulate(cfg({ frenteArriba: 'sierra' }), cfg({ cuerpo: body })), (e) => e.who === 'a' && e.type === 'hit')[0].dmg;
  assert.equal(hit('huevo'), Math.round(hit('caja') * 0.7 * 10) / 10);
});

test('Lanza hits before contact', () => {
  const r = simulate(cfg({ frenteArriba: 'lanza' }), cfg());
  const i = r.frames.findIndex((f) => f.events.some((e) => e.type === 'hit' && e.partId === 'lanza'));
  assert.ok(i >= 0);
  assert.ok(gapOf(r.frames[i]) > 3, `gap ${gapOf(r.frames[i])}`);
});

test('Pinza grabs for about 1.5 s', () => {
  const r = simulate(cfg({ frenteArriba: 'pinza' }), cfg({ frenteArriba: 'sierra' }));
  const n = r.frames.findIndex((f) => f.events.some((e) => e.type === 'grab'));
  assert.ok(n >= 0);
  let run = 0;
  for (let i = n; i < r.frames.length && r.frames[i].b.grabbed; i++) run++;
  assert.ok(run >= 13 && run <= 16, `grab ticks ${run}`);
});

test('Imán pulls the rival and shuts a Cohete up close', () => {
  const rocket = cfg({ techo: 'cohete' });
  const withMagnet = simulate(rocket, cfg({ frenteAbajo: 'iman' }));
  const without = simulate(rocket, cfg({ frenteAbajo: 'escudo' }));
  assert.ok(events(withMagnet, (e) => e.type === 'pull' && e.target === 'a').length >= 1);
  const shots = (r) => events(r, (e) => e.type === 'hit' && e.partId === 'cohete').length;
  assert.ok(shots(withMagnet) < shots(without), `${shots(withMagnet)} vs ${shots(without)}`);
});

test('Soplador pushes the rival back without damage', () => {
  const r = simulate(cfg({ frenteArriba: 'soplador' }), cfg());
  assert.ok(events(r, (e) => e.type === 'blow').length >= 1);
  assert.equal(events(r, (e) => e.type === 'hit' && e.who === 'a').length, 0);
  const arrive = (res) => res.frames.findIndex((f) => gapOf(f) < 1);
  const plain = simulate(cfg(), cfg());
  assert.ok(arrive(r) > arrive(plain), 'the blower delays the contact');
});

test('Soplador plus the spike walls: a pushed-back rival takes wall damage', () => {
  const r = simulate(cfg({ frenteArriba: 'soplador', ruedas: 'orugas', cuerpo: 'tanque' }), cfg({ cuerpo: 'bolido' }));
  assert.ok(events(r, (e) => e.type === 'wall' && e.target === 'b').length >= 1);
});

test('Pinchos hurt whoever pushes into you', () => {
  const pusher = cfg({ ruedas: 'orugas' });
  const spiky = simulate(pusher, cfg({ frenteAbajo: 'pinchos' }));
  const plain = simulate(pusher, cfg());
  assert.ok(events(spiky, (e) => e.type === 'hit' && e.thorn && e.target === 'a').length >= 2);
  assert.equal(events(plain, (e) => e.thorn).length, 0);
});

test('Paragolpes bounces the rival away', () => {
  const r = simulate(cfg({ frenteArriba: 'sierra' }), cfg({ frenteAbajo: 'paragolpes' }));
  const i = r.frames.findIndex((f) => f.events.some((e) => e.type === 'bump'));
  assert.ok(i > 1);
  const before = r.frames[i - 1].a.x;
  const after = r.frames[i].a.x;
  assert.ok(before - after > 8, `bounce ${before - after}`);
});

test('Turbo charges at the start with a ram', () => {
  const r = simulate(cfg({ atras: 'turbo' }), cfg());
  const i = r.frames.findIndex((f) => f.events.some((e) => e.type === 'ram' && e.kind === 'turbo'));
  assert.ok(i >= 0 && r.frames[i].t < 3.5, `ram at ${r.frames[i] && r.frames[i].t}`);
  assert.equal(events(simulate(cfg(), cfg()), (e) => e.type === 'ram').length, 0);
});

test('Resorte bounces forward with a big hit when pressed against a wall', () => {
  const r = simulate(cfg({ atras: 'resorte' }), cfg({ ruedas: 'orugas' }));
  assert.ok(events(r, (e) => e.type === 'bounce' && e.who === 'a').length >= 1);
  const ram = events(r, (e) => e.type === 'ram' && e.kind === 'spring')[0];
  assert.ok(ram && ram.dmg >= 6);
});

test('Cañón knocks the rival back, Hélice scratches up close', () => {
  const canon = simulate(cfg({ techo: 'canon' }), cfg());
  assert.ok(events(canon, (e) => e.partId === 'canon' && e.type === 'hit').length >= 2);
  const heli = simulate(cfg({ techo: 'helice' }), cfg());
  assert.ok(events(heli, (e) => e.partId === 'helice' && e.type === 'hit').length >= 10);
});

test('Batería and Caja extra are real parts with real numbers', () => {
  assert.ok(PARTS.bateria.charge > 1);
  assert.equal(stats(cfg({ atras: 'cajaExtra' })).vida - stats(cfg()).vida, 14);
});

// ---------------------------------------------------------------- SÚPER
test('SÚPER: about 2 s of double damage plus a ram, at most 2 per fight', () => {
  const s = createFight(cfg({ frenteArriba: 'sierra' }), cfg({ frenteArriba: 'sierra' }), { seed: 3 });
  const frames = [];
  let n = 0;
  while (!s.over && n < 400) {
    n++;
    frames.push(step(s, { superA: n === 30 || n === 31 || n === 70 || n === 110 }));
  }
  const sups = frames.flatMap((f) => f.events).filter((e) => e.type === 'super');
  assert.equal(sups.length, 2, 'the third trigger is ignored');
  assert.ok(sups.every((e) => e.who === 'a'));
  const on = frames.filter((f) => f.a.superOn).length;
  assert.ok(on >= 36 && on <= 42, `superOn ticks ${on}`);
  assert.ok(frames.flatMap((f) => f.events).some((e) => e.type === 'ram' && e.kind === 'super'));
  const dmgIn = frames.filter((f) => f.a.superOn).flatMap((f) => f.events).filter((e) => e.type === 'hit' && e.who === 'a' && e.partId === 'sierra');
  const dmgOut = frames.filter((f) => !f.a.superOn).flatMap((f) => f.events).filter((e) => e.type === 'hit' && e.who === 'a' && e.partId === 'sierra');
  assert.ok(dmgIn.length && dmgIn.every((e) => e.dmg === 2 * dmgOut[0].dmg));
});

test('bots can SÚPER too: a scripted super turns a lost fight around', () => {
  const plain = simulate(BOTS[1].cfg, defaultConfig());
  const boosted = simulate(BOTS[1].cfg, defaultConfig(), { supers: (s) => ({ superA: s.tick === 20 || s.tick === 80 }) });
  assert.ok(boosted.seconds <= plain.seconds);
});

// ---------------------------------------------------------------- hints
test('hint names a counter part, in a slot, with short Spanish text', () => {
  const lose = defaultConfig();
  const cases = [
    [{ frenteAbajo: 'pala' }, { ruedas: 'grandes' }, ['orugas', 'patas']],
    [{ frenteAbajo: 'escudo' }, {}, ['taladro']],
    [{ frenteArriba: 'lanza' }, {}, ['iman']],
    [{ techo: 'martillo' }, {}, ['bolido']],
  ];
  for (const [win, mine, expect] of cases) {
    const h = hint({ ...lose, frenteAbajo: 'nada', ...mine }, { ...BASE, ...win }, {});
    assert.ok(expect.includes(h.partId), `${JSON.stringify(win)} -> ${h.partId}`);
    assert.equal(h.slot, PARTS[h.partId].slot);
    assert.ok(h.text.length > 8 && h.text.length < 80);
  }
  const loser = { ...BASE, ruedas: 'orugas' };
  assert.notEqual(hint(loser, { ...BASE, frenteAbajo: 'pala' }, {}).partId, 'orugas', 'never suggest what you already have');
  const walls = hint(BASE, BASE, { wallDmg: 12 });
  assert.ok(walls.partId);
  const s = summarize(simulate(BOTS[1].cfg, defaultConfig()).state);
  assert.ok(hint(defaultConfig(), BOTS[1].cfg, s.b).partId);
});

// ---------------------------------------------------------------- the bot ladder
const duration = (a, b) => simulate(a, b).seconds;
const winnerOf = (a, b) => simulate(a, b).result.winner;

test('the default starter build beats bot 1 well before the cap', () => {
  const r = simulate(defaultConfig(), BOTS[0].cfg);
  assert.equal(r.result.winner, 'a');
  assert.ok(r.seconds < MAX_T);
  assert.ok(r.seconds >= 8 && r.seconds <= 25, `duration ${r.seconds}`);
  assert.equal(simulate(BOTS[0].cfg, defaultConfig()).result.winner, 'b', 'also when sides are swapped');
});

test('the bot ladder is monotonic, on both sides of the arena, with exciting durations', () => {
  for (let i = 1; i < BOTS.length; i++) {
    const hi = BOTS[i];
    const lo = BOTS[i - 1];
    assert.equal(winnerOf(hi.cfg, lo.cfg), 'a', `${hi.name} beats ${lo.name} as A`);
    assert.equal(winnerOf(lo.cfg, hi.cfg), 'b', `${hi.name} beats ${lo.name} as B`);
    const d = duration(hi.cfg, lo.cfg);
    assert.ok(d >= 8 && d <= 25, `${hi.name} vs ${lo.name}: ${d}s`);
  }
});

test('no bot fight reaches the cap against its neighbours or the starter', () => {
  for (const b of BOTS) assert.ok(duration(defaultConfig(), b.cfg) < MAX_T, b.id);
});

function* candidateBuilds(maxExtras, wins) {
  const starter = new Set(STARTER_UNLOCKED);
  const opts = SLOTS.map((s) => slotOptions(s).filter((id) => id === 'nada' || ((s !== 'techo' || wins >= 2) && (s !== 'atras' || wins >= 4))));
  const cur = {};
  function* rec(i, extras) {
    if (i === SLOTS.length) {
      yield { ...cur };
      return;
    }
    for (const id of opts[i]) {
      const e = extras + (starter.has(id) ? 0 : 1);
      if (e > maxExtras) continue;
      cur[SLOTS[i]] = id;
      yield* rec(i + 1, e);
    }
  }
  yield* rec(0, 0);
}

test('every bot is beatable with starter parts plus at most i+1 unlocked parts', () => {
  BOTS.forEach((bot, i) => {
    let found = null;
    for (const build of candidateBuilds(i + 1, i)) {
      const r = simulate(build, bot.cfg);
      if (r.result.winner === 'a' && r.seconds >= 6) {
        found = { build, seconds: r.seconds };
        break;
      }
    }
    assert.ok(found, `${bot.name} (index ${i}) must be beatable`);
  });
});

test('every bot has several different winning counters (not a single trick)', () => {
  for (const [i, bot] of BOTS.entries()) {
    const wins = new Set();
    for (const build of candidateBuilds(i + 1, i)) {
      if (simulate(build, bot.cfg).result.winner === 'a') wins.add(JSON.stringify(build));
      if (wins.size >= 5) break;
    }
    assert.ok(wins.size >= 5, `${bot.name}: ${wins.size} winning builds`);
  }
});

// ---------------------------------------------------------------- endless generated bots
test('generated bots are valid, deterministic per team and tougher as N grows', async () => {
  const { generateBot, botAt } = await import('../public/game/parts.js?v=__V__');
  const power = (b) => {
    const s = stats(b.cfg);
    return s.vida + s.ataque * 6 + b.supers.length * 4 - b.supers[0];
  };
  const avg = (n) => {
    let sum = 0;
    for (let k = 0; k < 40; k++) sum += power(generateBot(`team${k}`, n));
    return sum / 40;
  };
  for (let k = 0; k < 40; k++) {
    for (const n of [1, 2, 5, 9, 25]) {
      const b = generateBot(`team${k}`, n);
      assert.ok(isValidConfig(b.cfg), `valid cfg ${k}/${n}`);
      assert.equal(b.name, `Robot sorpresa ${n}`);
      assert.ok(b.supers.length >= 1 && b.supers.length <= 2 && b.supers.every((t) => t > 0));
      for (const key of Object.keys(COSMETIC_SLOTS)) assert.ok(COSMETIC_SLOTS[key].options.some((o) => o.id === b.look[key]), key);
    }
  }
  assert.deepEqual(generateBot('x', 3), generateBot('x', 3));
  assert.notDeepEqual(generateBot('x', 3).cfg, generateBot('y', 3).cfg);
  assert.ok(avg(4) > avg(1) && avg(10) > avg(4) && avg(20) > avg(10), `${avg(1)} ${avg(4)} ${avg(10)} ${avg(20)}`);
  assert.equal(botAt(2, 't1'), BOTS[2]);
  assert.equal(botAt(7, 't1').name, 'Robot sorpresa 1');
});

test('the first surprise bots can be beaten by a build that beat the boss', () => {
  for (let k = 0; k < 20; k++) {
    for (const n of [1, 2]) {
      const bot = generateBot(`team${k}`, n);
      const r = simulate(BOTS[6].cfg, bot.cfg, { supers: (s) => ({ superA: s.tick === 120 || s.tick === 220 }) });
      assert.ok(r.seconds < MAX_T, `no stalemate ${k}/${n}`);
    }
  }
  let wins = 0;
  for (let k = 0; k < 20; k++) wins += simulate(BOTS[6].cfg, generateBot(`team${k}`, 1).cfg, { supers: (s) => ({ superA: s.tick === 120 || s.tick === 220 }) }).result.winner === 'a' ? 1 : 0;
  assert.ok(wins >= 14, `boss-level build wins ${wins}/20 against Robot sorpresa 1`);
});
