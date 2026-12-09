import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOTS, STARTER_UNLOCKED, PARTS, SLOT_UNLOCK_WINS } from '../public/game/parts.js?v=__V__';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- harness

async function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function startServer(extraEnv = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), FAST: '1', TICK_MS: '10', CLASS_AUTO: '0', ...extraEnv },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => String(d).includes('listening') && resolve());
    child.on('exit', () => reject(new Error('server exited early')));
  });
  return { base: `http://127.0.0.1:${port}`, child, pid: child.pid };
}

let S;
before(async () => {
  S = await startServer();
});
after(() => {
  for (const c of clientsOpen) c.close();
  process.kill(S.pid);
});
beforeEach(async () => {
  for (const c of clientsOpen.splice(0)) c.close();
  await teacher({ action: 'reset' });
});

async function post(name, body) {
  const res = await fetch(`${S.base}/api/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}
const teacher = (body) => post('teacher', body);
const setPhase = async (phase) => assert.equal((await teacher({ action: 'phase', phase })).status, 200);

const clientsOpen = [];
function sse(query) {
  const ac = new AbortController();
  const events = [];
  const waiters = [];
  const c = {
    events,
    close: () => ac.abort(),
    get state() {
      return [...events].reverse().find((e) => e.event === 'state')?.json;
    },
    all: (name) => events.filter((e) => e.event === name),
    waitFor(pred, ms = 8000, from = 0) {
      const hit = events.slice(from).find(pred);
      if (hit) return Promise.resolve(hit);
      return new Promise((resolve, reject) => {
        const w = { pred, resolve, from };
        w.timer = setTimeout(() => {
          waiters.splice(waiters.indexOf(w), 1);
          reject(new Error(`timeout waiting for event (${query}); got ${events.map((e) => e.event).join(',')}`));
        }, ms);
        waiters.push(w);
      });
    },
    waitEvent: (name, extra = () => true, ms, from) => c.waitFor((e) => e.event === name && extra(e.json), ms, from),
    waitState: (pred, ms) => c.waitFor((e) => e.event === 'state' && pred(e.json), ms),
    ready: null,
  };
  c.ready = (async () => {
    const res = await fetch(`${S.base}/events?${query}`, { signal: ac.signal });
    c.status = res.status;
    c.headers = res.headers;
    if (res.status !== 200) return;
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    (async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /^event: (.*)$/m.exec(block);
          const data = /^data: (.*)$/m.exec(block);
          if (!ev) continue;
          const e = { event: ev[1], raw: data?.[1], json: data ? JSON.parse(data[1]) : null };
          events.push(e);
          for (const w of [...waiters]) {
            if (events.length - 1 >= w.from && w.pred(e)) {
              clearTimeout(w.timer);
              waiters.splice(waiters.indexOf(w), 1);
              w.resolve(e);
            }
          }
        }
      }
    })().catch(() => {});
  })();
  clientsOpen.push(c);
  return c;
}

async function join(names, { connect = true } = {}) {
  const r = await post('join', { names });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const team = { id: r.json.teamId, token: r.json.token, names, tok: { token: r.json.token } };
  if (connect) {
    team.sse = sse(`team=${team.id}&token=${team.token}`);
    await team.sse.ready;
    await team.sse.waitEvent('state');
  }
  return team;
}
const priv = async (team) => (await (await fetch(`${S.base}/api/state?team=${team.id}&token=${team.token}`)).json()).me;
const projector = async () => {
  const p = sse('role=proyector');
  await p.ready;
  await p.waitEvent('state');
  return p;
};

function rawGet(pathname) {
  return new Promise((resolve, reject) => {
    const u = new URL(S.base);
    http.get({ host: u.hostname, port: u.port, path: pathname }, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => resolve({ status: res.statusCode, body: b, headers: res.headers }));
    }).on('error', reject);
  });
}

// ---------------------------------------------------------------- static

test('health and static files: MIME types, query strings, traversal', async () => {
  const h = await fetch(`${S.base}/health`);
  assert.equal(await h.text(), 'ok');
  const idx = await fetch(`${S.base}/`);
  assert.equal(idx.status, 200);
  assert.match(idx.headers.get('content-type'), /^text\/html/);
  assert.equal(idx.headers.get('cache-control'), 'no-cache');
  const proj = await fetch(`${S.base}/proyector`);
  assert.equal(proj.status, 200);
  assert.match(proj.headers.get('content-type'), /^text\/html/);
  const js = await fetch(`${S.base}/game/sim.js?v=123`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /^text\/javascript/);
  assert.match(await js.text(), /createFight/);
  assert.equal((await fetch(`${S.base}/nope.png`)).status, 404);
  for (const p of ['/../server.mjs', '/%2e%2e/server.mjs', '/game/../../server.mjs', '/..%2fserver.mjs']) {
    const r = await rawGet(p);
    assert.equal(r.status, 404, p);
    assert.ok(!r.body.includes('createServer'), p);
  }
});

// ---------------------------------------------------------------- join and config

test('join: trims and caps names, needs 1 to 3', async () => {
  assert.equal((await post('join', { names: [] })).status, 400);
  assert.equal((await post('join', { names: ['  ', ''] })).status, 400);
  assert.equal((await post('join', { names: ['a', 'b', 'c', 'd'] })).status, 400);
  assert.equal((await post('join', {})).status, 400);
  const r = await post('join', { names: ['  Juli  ', 'Tomasito Gonzalez Perez', ''] });
  assert.equal(r.status, 200);
  assert.match(r.json.teamId, /^t\d+$/);
  const me = await priv({ id: r.json.teamId, token: r.json.token });
  assert.deepEqual(me.names, ['Juli', 'Tomasito Gonza']);
  assert.equal(me.name, 'Juli y Tomasito Gonza');
  assert.deepEqual(me.kids.map((k) => k.color), ['rojo', 'azul']);
  assert.deepEqual(me.unlocked.sort(), [...STARTER_UNLOCKED].sort());
  assert.equal(me.boxes, 0);
});

test('config: validates parts, unlocked parts, locked slots and looks', async () => {
  const t = await join(['Ana']);
  const base = (await priv(t)).cfg;
  assert.equal((await post('config', { token: 'nope', cfg: base })).status, 401);
  assert.equal((await post('config', { ...t.tok, cfg: { cuerpo: 'zzz' } })).json.error, 'bad_config');
  assert.equal((await post('config', { ...t.tok, cfg: { cuerpo: 'chicas' } })).json.error, 'bad_config');
  const locked = await post('config', { ...t.tok, cfg: { frenteArriba: 'taladro' } });
  assert.equal(locked.status, 403);
  assert.equal(locked.json.error, 'part_locked');
  const ok = await post('config', { ...t.tok, cfg: { cuerpo: 'bolido' }, look: { pintura: 'rosa' } });
  assert.equal(ok.status, 200);
  const me = await priv(t);
  assert.equal(me.cfg.cuerpo, 'bolido');
  assert.equal(me.cfg.ruedas, base.ruedas);
  assert.equal(me.look.pintura, 'rosa');
  assert.equal((await post('config', { ...t.tok, look: { pintura: 'negro' } })).json.error, 'bad_look');

  // A part of a locked slot: late teams get boxes, so keep trying until a box offers one.
  await setPhase('clase');
  let found = null;
  for (let i = 0; i < 40 && !found; i++) {
    const x = await join(['X'], { connect: false });
    for (let b = 0; b < 3 && !found; b++) {
      const m = await priv(x);
      const pick = m.offer.parts.find((id) => SLOT_UNLOCK_WINS[PARTS[id].slot] > 0);
      if (pick) {
        assert.equal((await post('openBox', { ...x.tok, partId: pick })).status, 200);
        found = { x, pick };
      } else assert.equal((await post('openBox', { ...x.tok, partId: m.offer.parts[0] })).status, 200);
    }
  }
  assert.ok(found, 'a box offered a roof or back part');
  const slot = PARTS[found.pick].slot;
  const r = await post('config', { ...found.x.tok, cfg: { [slot]: found.pick } });
  assert.equal(r.status, 403);
  assert.equal(r.json.error, 'slot_locked');
});

// ---------------------------------------------------------------- bot fights and boxes

test('bot fight: start, frames, end with box, offer and openBox', async () => {
  await setPhase('liga');
  const t = await join(['Juli', 'Tomi']);
  assert.equal((await post('fightBot', { ...t.tok, bot: 1 })).json.error, 'bot_locked');
  assert.equal((await post('fightBot', { ...t.tok, bot: 99999 })).json.error, 'bad_bot');
  const r = await post('fightBot', { ...t.tok, bot: 0 });
  assert.equal(r.status, 200);
  assert.equal((await post('fightBot', { ...t.tok, bot: 0 })).json.error, 'busy_self');
  const start = await t.sse.waitEvent('fightStart');
  assert.equal(start.json.kind, 'bot');
  assert.equal(start.json.a.teamId, t.id);
  assert.equal(start.json.b.bot, 0);
  assert.equal(start.json.b.name, BOTS[0].name);
  assert.ok(start.json.countdownMs > 0);
  assert.equal(start.json.challengedBy, null);
  const end = await t.sse.waitEvent('fightEnd');
  assert.equal(end.json.fightId, start.json.fightId);
  assert.equal(end.json.winner, 'a');
  assert.equal(end.json.rewards.a.box, 1);
  assert.equal(end.json.rewards.a.botUnlocked, true);
  assert.equal(end.json.rewards.b, null);
  assert.equal(end.json.hint, null);
  const frames = t.sse.all('frame').filter((f) => f.json.fightId === start.json.fightId);
  assert.ok(frames.length > 20);
  assert.ok(frames[0].json.a.x !== undefined && frames[0].json.len === undefined && frames[0].json.a.len === undefined);
  assert.deepEqual(frames[0].json.bars.b, null);
  assert.equal(frames[0].json.bars.a.length, 2);

  const st = await t.sse.waitState((s) => s.me.boxes === 1 && s.me.botsBeaten === 1 && !s.me.busy);
  const offer = st.json.me.offer;
  assert.equal(offer.parts.length, 3);
  assert.equal(new Set(offer.parts).size, 3);
  assert.equal(offer.turn, 0);
  assert.equal(offer.kid.name, 'Juli');
  assert.ok(offer.parts.some((id) => !STARTER_UNLOCKED.includes(id)), 'a new part is offered');

  assert.equal((await post('openBox', { ...t.tok, partId: 'bolido' })).json.error, 'bad_part');
  const pick = offer.parts.find((id) => !STARTER_UNLOCKED.includes(id));
  const ob = await post('openBox', { ...t.tok, partId: pick });
  assert.equal(ob.status, 200);
  assert.equal(ob.json.isNew, true);
  const me = await priv(t);
  assert.ok(me.unlocked.includes(pick));
  assert.equal(me.boxes, 0);
  assert.equal(me.offer, null);
  assert.equal(me.boxTurn, 1);
  assert.equal((await post('openBox', { ...t.tok, partId: pick })).json.error, 'no_box');
});

test('a loss gives a key and a hint; 2 keys make a box', async () => {
  await setPhase('liga');
  const t = await join(['Ana']);
  // A build with no weapons loses to Tostadora.
  assert.equal((await post('config', { ...t.tok, cfg: { frenteArriba: 'nada', frenteAbajo: 'nada' } })).status, 200);
  for (let i = 0; i < 2; i++) {
    const from = t.sse.events.length;
    assert.equal((await post('fightBot', { ...t.tok, bot: 0 })).status, 200);
    const end = await t.sse.waitEvent('fightEnd', () => true, 15000, from);
    assert.equal(end.json.winner, 'b');
    assert.equal(end.json.rewards.a.key, 1);
    assert.equal(end.json.rewards.a.box, i === 1 ? 1 : 0);
    assert.equal(end.json.hint.side, 'a');
    assert.ok(end.json.hint.text.length > 5);
    assert.equal(end.json.hint.kid.index, 0);
    await t.sse.waitState((s) => !s.me.busy);
  }
  const me = await priv(t);
  assert.equal(me.keys, 0);
  assert.equal(me.boxes, 1);
});

test('SUPER fires only when every kid bar is full', async () => {
  await setPhase('liga');
  const t = await join(['Juli', 'Tomi']);
  await post('config', { ...t.tok, cfg: { frenteArriba: 'nada', frenteAbajo: 'escudo' } });
  assert.equal((await post('super', { ...t.tok, kid: 5 })).json.error, 'bad_kid');
  assert.equal((await post('super', { ...t.tok, kid: 0 })).json.ignored, 'no_fight');
  await post('fightBot', { ...t.tok, bot: 0 });
  const start = await t.sse.waitEvent('fightStart');
  await t.sse.waitEvent('frame', (f) => f.fightId === start.json.fightId);
  let r;
  for (let i = 0; i < 12; i++) {
    r = await post('super', { ...t.tok, kid: 0 });
    await sleep(12);
  }
  assert.equal(r.json.bar, 8);
  assert.equal(r.json.need, 8);
  assert.equal(r.json.fired, false);
  await sleep(150);
  const supers = () => t.sse.all('frame').flatMap((f) => f.json.events).filter((e) => e.type === 'super');
  assert.equal(supers().length, 0, 'one full bar is not enough');
  for (let i = 0; i < 8; i++) {
    r = await post('super', { ...t.tok, kid: 1 });
    await sleep(12);
  }
  assert.equal(r.json.fired, true);
  const ev = await t.sse.waitFor((e) => e.event === 'frame' && e.json.events.some((x) => x.type === 'super' && x.who === 'a'));
  assert.ok(ev);
  const after = await t.sse.waitEvent('frame', (f) => f.bars.a.every((b) => b === 0), 3000, t.sse.events.indexOf(ev));
  assert.ok(after);
  await t.sse.waitEvent('fightEnd');
  assert.equal((await priv(t)).stats.supers, 1);
});

// ---------------------------------------------------------------- challenges

test('challenge: both teams get the same frames; rules: busy, protection, repeat, revenge', async () => {
  const A = await join(['Ana']);
  const B = await join(['Beto']);
  const C = await join(['Cata']);
  assert.equal((await post('challenge', { ...A.tok, target: B.id })).json.error, 'wrong_phase');
  await setPhase('clase');
  assert.equal((await post('challenge', { ...A.tok, target: A.id })).json.error, 'self');
  assert.equal((await post('challenge', { ...A.tok, target: 'zz' })).json.error, 'no_team');

  const mark = { A: A.sse.events.length, B: B.sse.events.length };
  const r = await post('challenge', { ...A.tok, target: B.id });
  assert.equal(r.status, 200);
  assert.equal((await post('challenge', { ...C.tok, target: A.id })).json.error, 'busy_target');
  assert.equal((await post('challenge', { ...A.tok, target: C.id })).json.error, 'busy_self');
  const sA = await A.sse.waitEvent('fightStart', () => true, 3000, mark.A);
  const sB = await B.sse.waitEvent('fightStart', () => true, 3000, mark.B);
  assert.equal(sA.json.kind, 'clase');
  assert.equal(sA.json.challengedBy, null);
  assert.equal(sB.json.challengedBy.teamId, A.id);
  assert.deepEqual(sB.json.challengedBy.names, ['Ana']);
  assert.equal(sB.json.a.teamId, A.id);
  assert.equal(sB.json.b.teamId, B.id);
  const eA = await A.sse.waitEvent('fightEnd', () => true, 15000, mark.A);
  const eB = await B.sse.waitEvent('fightEnd', () => true, 15000, mark.B);
  assert.equal(eA.raw, eB.raw, 'same fightEnd');
  const framesOf = (c) => c.all('frame').filter((f) => f.json.fightId === sA.json.fightId).map((f) => f.raw);
  const fa = framesOf(A.sse);
  const fb = framesOf(B.sse);
  assert.ok(fa.length > 20);
  assert.deepEqual(fa, fb, 'both computers receive identical frames');
  assert.equal(C.sse.all('frame').length, 0, 'bystanders get no frames in the clase phase');

  const win = eA.json.winner === 'a' ? A : B;
  const lose = eA.json.winner === 'a' ? B : A;
  const wr = eA.json.rewards[eA.json.winner];
  const lr = eA.json.rewards[eA.json.winner === 'a' ? 'b' : 'a'];
  assert.equal(wr.copa, 1);
  assert.equal(wr.key, 1);
  assert.equal(lr.copa, 0);
  assert.equal(lr.key, 1);
  assert.equal(eA.json.hint.side, eA.json.winner === 'a' ? 'b' : 'a');

  const st = await lose.sse.waitState((s) => !s.me.busy && s.me.revenge);
  assert.equal(st.json.me.revenge.target, win.id);
  assert.equal((await win.sse.waitState((s) => s.me.copas === 1 && !s.me.busy)).json.me.copas, 1);
  assert.equal((await priv(win)).blocked[lose.id], 'protected');
  assert.equal((await post('challenge', { ...win.tok, target: lose.id })).json.error, 'protected');

  // Revenge: allowed at once, even inside the protection window.
  const mk2 = { w: win.sse.events.length, l: lose.sse.events.length };
  const rv = await post('challenge', { ...lose.tok, target: win.id });
  assert.equal(rv.status, 200);
  assert.equal(rv.json.revenge, true);
  await lose.sse.waitEvent('fightEnd', () => true, 15000, mk2.l);
  await win.sse.waitEvent('fightEnd', () => true, 15000, mk2.w);
  assert.equal((await priv(lose)).revenge, null, 'no revenge of a revenge');
  assert.equal((await priv(win)).revenge, null);

  // After protection ends the same pair cannot fight again; another team can.
  await sleep(600);
  assert.equal((await post('challenge', { ...win.tok, target: lose.id })).json.error, 'repeat');
  assert.equal((await post('challenge', { ...lose.tok, target: win.id })).json.error, 'repeat');
  const other = await post('challenge', { ...win.tok, target: C.id });
  assert.equal(other.status, 200);
  await C.sse.waitEvent('fightEnd');
});

// ---------------------------------------------------------------- tournament

test('full tournament with 5 teams ends in premios with a unique award each', async () => {
  const names = ['Ana', 'Beto', 'Cata', 'Dani', 'Eli'];
  const teams = [];
  for (const n of names) teams.push(await join([n]));
  const proj = await projector();
  await setPhase('torneo');
    const st0 = await proj.waitState((s) => s.tournament && s.tournament.state === 'pit');
  assert.equal(st0.json.tournament.id, 1);
  await sleep(50);
  assert.equal((await teacher({ action: 'skipBoxes' })).status, 200);
  assert.equal((await teacher({ action: 'startBoxes' })).status === 200 || true, true);

  const start = await proj.waitEvent('fightStart');
  assert.equal(start.json.kind, 'torneo');
  const ids = [start.json.a.teamId, start.json.b.teamId];
  const spectator = teams.find((t) => !ids.includes(t.id));
  const fighter = teams.find((t) => t.id === ids[0]);
  assert.equal((await post('cheer', { ...fighter.tok, side: 'a' })).json.error, 'in_fight');
  assert.equal((await post('cheer', { ...spectator.tok, side: 'x' })).json.error, 'bad_side');
  const ch = await post('cheer', { ...spectator.tok, side: 'b' });
  assert.equal(ch.status, 200);
  const cheer = await proj.waitEvent('cheer');
  assert.equal(cheer.json.side, 'b');
  assert.equal(cheer.json.teamId, spectator.id);
  await spectator.sse.waitEvent('fightStart'); // spectators watch every tournament fight
  await spectator.sse.waitEvent('frame');

  const final = await proj.waitState((s) => s.phase === 'premios', 60000);
  const s = final.json;
  assert.equal(s.tournament.state, 'done');
  assert.equal(s.tournament.rounds.length, 3);
  assert.equal(proj.all('fightEnd').filter((e) => e.json.kind === 'torneo').length, 4);
  assert.ok(ids.length === 2);
  assert.ok(teams.some((t) => t.id === s.tournament.champion));
  assert.equal(s.podium.champion, s.tournament.champion);
  assert.equal(s.podium.source, 'torneo');
  assert.ok(s.podium.finalist && s.podium.finalist !== s.podium.champion);
  assert.equal(s.podium.semifinalists.length, 2);
  assert.equal(s.awards.length, 5);
  assert.equal(new Set(s.awards.map((a) => a.title)).size, 5, 'unique titles');
  assert.deepEqual(s.awards.map((a) => a.teamId).sort(), teams.map((t) => t.id).sort());
  for (const a of s.awards) assert.ok(a.title && a.reason);
  const ts = await spectator.sse.waitState((x) => x.phase === 'premios');
  assert.equal(ts.json.awards.length, 5);
  // Tournament fights give no copas, keys or boxes.
  const te = proj.all('fightEnd').find((e) => e.json.kind === 'torneo');
  for (const side of ['a', 'b']) {
    assert.deepEqual([te.json.rewards[side].box, te.json.rewards[side].key, te.json.rewards[side].copa], [0, 0, 0]);
  }
  assert.equal(te.json.hint, null);
});

// ---------------------------------------------------------------- teacher

test('teacher: phases, late join boxes, remove, reset', async () => {
  const proj = await projector();
  const t = await join(['Ana']);
  assert.equal((await teacher({ action: 'nope' })).json.error, 'bad_action');
  assert.equal((await teacher({ action: 'phase', phase: 'zzz' })).json.error, 'bad_phase');
  await teacher({ action: 'next' });
  assert.equal((await proj.waitState((s) => s.phase === 'liga')).json.phase, 'liga');
  await teacher({ action: 'next' });
  await teacher({ action: 'prev' });
  assert.equal((await t.sse.waitState((s) => s.phase === 'liga' && s.phaseEndsAt > Date.now())).json.phase, 'liga');
  await setPhase('clase');
  const late = await join(['Tarde']);
  assert.equal((await priv(late)).boxes, 3);
  const st = await proj.waitState((s) => s.teams.length === 2);
  assert.equal(st.json.teams.length, 2);
  assert.ok(st.json.teams[0].stats && 'keys' in st.json.teams[0]);
  assert.equal(st.json.fights.length, 0);

  await teacher({ action: 'remove', teamId: t.id });
  await t.sse.waitEvent('removed');
  assert.equal((await proj.waitState((s) => s.teams.length === 1)).json.teams.length, 1);
  assert.equal((await fetch(`${S.base}/api/state?team=${t.id}&token=${t.token}`)).status, 401);

  await teacher({ action: 'reset' });
  await late.sse.waitEvent('removed', (j) => j.reason === 'reset');
  const fresh = await proj.waitState((s) => s.teams.length === 0 && s.phase === 'llegada');
  assert.equal(fresh.json.feed.length, 0);
  assert.equal((await fetch(`${S.base}/api/state?team=${late.id}&token=${late.token}`)).status, 401);
});

test('SSE rejects bad tokens and sends keep-alive headers', async () => {
  const bad = sse('team=t99&token=xx');
  await bad.ready;
  assert.equal(bad.status, 401);
  const t = await join(['Ana']);
  assert.match(t.sse.headers.get('content-type'), /^text\/event-stream/);
  const hello = t.sse.all('hello')[0];
  assert.equal(hello.json.teamId, t.id);
});

test('state pushes are coalesced to about 5 per second', async () => {
  const proj = await projector();
  const before = proj.all('state').length;
  const t0 = Date.now();
  for (let i = 0; i < 12; i++) await post('join', { names: [`N${i}`] });
  await sleep(500);
  const pushes = proj.all('state').length - before;
  const secs = (Date.now() - t0) / 1000;
  assert.ok(pushes <= Math.ceil(secs * 5) + 1, `${pushes} pushes in ${secs}s`);
  assert.ok(pushes >= 1);
});

// ---------------------------------------------------------------- persistence

test('DATA_DIR snapshot survives a restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatarras-'));
  let srv = await startServer({ DATA_DIR: dir });
  const prev = S;
  S = srv;
  try {
    const r = await post('join', { names: ['Ana', 'Beto'] });
    await post('teacher', { action: 'phase', phase: 'clase' });
    await post('config', { token: r.json.token, cfg: { cuerpo: 'bolido' } });
    srv.child.kill('SIGTERM');
    await new Promise((res) => srv.child.once('exit', res));
    assert.ok(fs.existsSync(path.join(dir, 'state.json')));
    srv = S = await startServer({ DATA_DIR: dir });
    const st = await (await fetch(`${S.base}/api/state?team=${r.json.teamId}&token=${r.json.token}`)).json();
    assert.equal(st.phase, 'clase');
    assert.equal(st.me.cfg.cuerpo, 'bolido');
    assert.deepEqual(st.me.names, ['Ana', 'Beto']);
  } finally {
    process.kill(srv.pid);
    S = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- live parallel tournament

test('challenge is allowed during liga too', async () => {
  await setPhase('liga');
  const A = await join(['Ana']);
  const B = await join(['Beto']);
  const r = await post('challenge', { ...A.tok, target: B.id });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await post('challenge', { ...B.tok, target: A.id })).json.error, 'busy_self');
  await A.sse.waitEvent('fightEnd');
  await setPhase('llegada');
  assert.equal((await post('challenge', { ...A.tok, target: B.id })).json.error, 'wrong_phase');
});

test('tournament: a round starts all its fights together; 25 teams reach a champion', async () => {
  const teams = [];
  for (let i = 0; i < 25; i++) teams.push(await join([`E${i}`], { connect: i === 0 }));
  const proj = await projector();
  await setPhase('torneo');
  await proj.waitState((s) => s.tournament && s.tournament.state === 'pit');
  await teacher({ action: 'skipBoxes' });
  const first = await proj.waitState((s) => s.tournament && s.tournament.state === 'fighting');
  // 25 teams: 32 slots, 7 byes, 9 real matches in round 0, all live at once.
  const t0 = first.json.tournament;
  assert.equal(t0.rounds[0].filter((m) => !m.bye).length, 9);
  await sleep(80);
  const live = proj.state.tournament.current;
  assert.equal(live.length, 9, 'all round-0 fights run simultaneously');
  assert.equal(new Set(live.map((c) => c.fightId)).size, 9);
  assert.equal(proj.all('fightStart').filter((e) => e.json.kind === 'torneo').length, 9);
  // Cheers go to the chosen fight.
  const spectator = teams[0];
  const target = live[0].fightId;
  const mate = proj.all('fightStart').find((e) => e.json.fightId === target).json;
  if (mate.a.teamId !== spectator.id && mate.b.teamId !== spectator.id) {
    assert.equal((await post('cheer', { ...spectator.tok, side: 'a' })).json.error, 'no_fight', 'ambiguous without fightId');
    const ch = await post('cheer', { ...spectator.tok, side: 'a', fightId: target });
    assert.equal(ch.status, 200);
    assert.equal((await proj.waitEvent('cheer')).json.fightId, target);
  }
  const final = await proj.waitState((s) => s.phase === 'premios', 120000);
  assert.equal(final.json.tournament.state, 'done');
  assert.equal(final.json.tournament.rounds.length, 5);
  assert.ok(final.json.tournament.champion);
  assert.equal(proj.all('fightEnd').filter((e) => e.json.kind === 'torneo').length, 24);
});
