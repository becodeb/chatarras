// Class schedule (edge-triggered wall-clock boundaries) and persistence across restarts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function start(env = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), FAST: '1', TICK_MS: '10', CLASS_AUTO: '', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => String(d).includes('listening') && resolve());
    child.on('exit', () => reject(new Error('server exited early')));
  });
  const base = `http://127.0.0.1:${port}`;
  const post = async (name, body) => {
    const res = await fetch(`${base}/api/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  const state = async (t) => (await fetch(`${base}/api/state?team=${t.teamId}&token=${t.token}`)).json();
  const stop = async () => {
    child.kill('SIGTERM');
    await new Promise((res) => (child.exitCode !== null ? res() : child.once('exit', res)));
  };
  return { base, child, post, state, stop, teacher: (b) => post('teacher', b) };
}

/** "HH:MM:SS" in Buenos Aires time (fixed UTC-3) for an epoch ms. */
const baClock = (t) => new Date(t - 3 * 3600 * 1000).toISOString().slice(11, 19);

/** A class start `ahead` ms from now, aligned to a whole second. Returns { env, startAt }. */
function startIn(ahead, scale) {
  const startAt = Math.ceil((Date.now() + ahead) / 1000) * 1000;
  return { startAt, env: { CLASS_START: baClock(startAt), CLASS_SCALE: String(scale) } };
}

async function until(fn, ms = 6000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await sleep(15);
  }
}

test('schedule: reset at -10, then llegada, liga, clase, torneo once and in order', async () => {
  const { startAt, env } = startIn(2500, 0.001); // reset -0.6 s, liga +0.72 s, clase +1.62 s, torneo +2.1 s
  const s = await start({ ...env, DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'chatarras-')) });
  try {
    const stale = (await s.post('join', { names: ['Vieja', 'Prueba'] })).json;
    assert.ok(Date.now() < startAt - 600, 'joined before the reset boundary');
    const sched0 = (await s.state(stale)).schedule;
    assert.equal(sched0.auto, true);
    assert.equal(sched0.next.phase, 'llegada');
    // the reset clears the stale team: the old token stops working
    await until(async () => (await fetch(`${s.base}/api/state?team=${stale.teamId}&token=${stale.token}`)).status !== 200);
    const fresh = (await s.post('join', { names: ['Nueva', 'Prueba'] })).json;
    const seen = [];
    while (Date.now() < startAt + 3000) {
      const st = await s.state(fresh);
      if (seen.at(-1) !== st.phase) seen.push(st.phase);
      await sleep(10);
    }
    assert.deepEqual(seen.slice(0, 4), ['llegada', 'liga', 'clase', 'torneo']);
    assert.equal(seen.filter((p) => p === 'liga').length, 1);
  } finally {
    await s.stop();
  }
});

test('schedule: phaseEndsAt is the next boundary; autoOff stops boundaries, autoOn resumes', async () => {
  const { startAt, env } = startIn(1500, 0.001);
  const s = await start(env);
  try {
    await until(() => Date.now() > startAt + 20); // after the pre-class reset
    const t = (await s.post('join', { names: ['A', 'B'] })).json;
    const st = await s.state(t);
    assert.equal(st.phaseEndsAt, st.schedule.next.at);
    assert.equal(st.schedule.next.phase, 'liga');
    await s.teacher({ action: 'autoOff' });
    assert.equal((await s.state(t)).schedule.auto, false);
    await sleep(1650); // liga (+0.72 s) and clase (+1.62 s) pass with auto off
    assert.equal((await s.state(t)).phase, 'llegada');
    await s.teacher({ action: 'autoOn' });
    assert.equal((await s.state(t)).schedule.auto, true);
    await sleep(300);
    assert.equal((await s.state(t)).phase, 'llegada', 'boundaries already passed are not re-applied');
  } finally {
    await s.stop();
  }
});

test('schedule: a manual phase sticks until the next boundary', async () => {
  const { startAt, env } = startIn(1500, 0.001);
  const s = await start(env);
  try {
    await until(async () => Date.now() > startAt + 50);
    const t = (await s.post('join', { names: ['A', 'B'] })).json;
    await s.teacher({ action: 'phase', phase: 'clase' }); // before liga (+0.72 s)
    await sleep(900); // liga boundary passes
    assert.equal((await s.state(t)).phase, 'clase');
    await until(async () => (await s.state(t)).phase === 'torneo'); // torneo boundary (+2.1 s)
  } finally {
    await s.stop();
  }
});

test('schedule: a restart with the same DATA_DIR does not re-fire applied boundaries', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatarras-'));
  const { startAt, env } = startIn(1500, 0.002); // liga +1.44 s, clase +3.24 s
  let s = await start({ ...env, DATA_DIR: dir });
  try {
    await until(async () => Date.now() > startAt + 50);
    const t = (await s.post('join', { names: ['A', 'B'] })).json;
    await until(async () => (await s.state(t)).phase === 'liga', 8000);
    await s.teacher({ action: 'phase', phase: 'llegada' }); // teacher goes back by hand
    await s.stop();
    s = await start({ ...env, DATA_DIR: dir });
    assert.equal((await s.state(t)).phase, 'llegada', 'liga boundary was already applied');
    await sleep(300);
    assert.equal((await s.state(t)).phase, 'llegada');
    await until(async () => (await s.state(t)).phase === 'clase', 8000); // clase still fires after the restart
  } finally {
    await s.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('schedule: starting mid-class neither resets nor jumps phases', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatarras-'));
  const env = { CLASS_START: baClock(Date.now() - 20 * 60000), DATA_DIR: dir }; // started 20 min ago, real scale
  let s = await start(env);
  try {
    const t = (await s.post('join', { names: ['A', 'B'] })).json;
    await s.stop();
    s = await start(env);
    const st = await s.state(t);
    assert.equal(st.phase, 'llegada');
    assert.deepEqual(st.me.names, ['A', 'B']);
    assert.equal(st.schedule.next.phase, 'clase');
    assert.ok(st.phaseEndsAt === st.schedule.next.at);
  } finally {
    await s.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('persistence: token, boxes, unlocks, cfg and schedule survive a restart; client can resume', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatarras-'));
  const env = { DATA_DIR: dir, CLASS_AUTO: '0' };
  let s = await start(env);
  try {
    await s.teacher({ action: 'phase', phase: 'liga' });
    const t = (await s.post('join', { names: ['Juli', 'Tomi'] })).json;
    const tok = { token: t.token };
    assert.equal((await s.post('fightBot', { ...tok, bot: 0 })).status, 200);
    const st1 = await until(async () => {
      const x = await s.state(t);
      return x.me.boxes === 1 && !x.me.busy && x.me.offer ? x : null;
    });
    const pick = st1.me.offer.parts.find((id) => !st1.me.unlocked.includes(id));
    assert.equal((await s.post('openBox', { ...tok, partId: pick })).status, 200);
    assert.equal((await s.post('config', { ...tok, cfg: { cuerpo: 'bolido' } })).status, 200);
    // a second fight is running when the process stops: it is simply dropped
    await s.post('fightBot', { ...tok, bot: 0 });
    const before = (await s.state(t)).me;
    await s.teacher({ action: 'autoOff' });
    await s.stop();
    s = await start(env);
    const after = await s.state(t);
    assert.equal(after.phase, 'liga');
    assert.equal(after.schedule.auto, false);
    assert.equal(after.me.cfg.cuerpo, 'bolido');
    assert.deepEqual(after.me.unlocked, before.unlocked);
    assert.ok(after.me.unlocked.includes(pick));
    assert.equal(after.me.boxes, before.boxes);
    assert.equal(after.me.keys, before.keys);
    assert.deepEqual(after.me.names, ['Juli', 'Tomi']);
    assert.equal(after.me.busy, false, 'a dropped fight leaves the team free');
    const ev = await fetch(`${s.base}/events?team=${t.teamId}&token=${t.token}`);
    assert.equal(ev.status, 200);
    await ev.body.cancel();
    const bad = await fetch(`${s.base}/events?team=${t.teamId}&token=nope`);
    assert.notEqual(bad.status, 200);
  } finally {
    await s.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
