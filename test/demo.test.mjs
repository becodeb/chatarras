import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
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

async function startServer(extraEnv = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), FAST: '1', TICK_MS: '10', CLASS_AUTO: '0', DEMO: '', ...extraEnv },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => String(d).includes('listening') && resolve());
    child.on('exit', () => reject(new Error('server exited early')));
  });
  return { base: `http://127.0.0.1:${port}`, child };
}

const post = async (S, name, body) => {
  const res = await fetch(`${S.base}/api/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
};
const proj = async (S) => (await fetch(`${S.base}/api/state?role=proyector`)).json();
const until = async (fn, ms = 30000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timeout');
    await sleep(40);
  }
};

describe('demo off (the real class)', () => {
  let S;
  before(async () => { S = await startServer(); });
  after(() => S.child.kill());

  test('/api/demo answers 404 for POST and GET', async () => {
    const r = await post(S, 'demo', { op: 'fakes', n: 3 });
    assert.equal(r.status, 404);
    assert.equal((await fetch(`${S.base}/api/demo`)).status, 404);
    assert.equal((await proj(S)).teams.length, 0);
  });

  test('/demo redirects to the demo deploy, and demo.html is not served', async () => {
    for (const p of ['/demo', '/demo/', '/demo.html']) {
      const res = await fetch(`${S.base}${p}`, { redirect: 'manual' });
      assert.equal(res.status, 302, p);
      assert.equal(res.headers.get('location'), 'https://chatarras-demo.becode.com.ar/demo');
    }
  });
});

describe('demo on', () => {
  let S;
  before(async () => { S = await startServer({ DEMO: '1' }); });
  after(() => S.child.kill());

  test('/demo serves the control panel', async () => {
    const res = await fetch(`${S.base}/demo`, { redirect: 'manual' });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Abrir otro equipo/);
  });

  test('bad op and missing real team are clean errors', async () => {
    assert.equal((await post(S, 'demo', { op: 'nope' })).json.error, 'bad_op');
    await post(S, 'demo', { op: 'reset' });
    const r = await post(S, 'demo', { op: 'boxes', n: 5 });
    assert.equal(r.status, 404);
    assert.equal(r.json.error, 'no_team');
  });

  test('shortcuts: boxes, keys, unlockAll on the latest real team', async () => {
    await post(S, 'demo', { op: 'reset' });
    const j = (await post(S, 'join', { names: ['Ana', 'Beto'] })).json;
    await post(S, 'demo', { op: 'boxes', n: 5 });
    await post(S, 'demo', { op: 'keys', n: 1 });
    await post(S, 'demo', { op: 'unlockAll' });
    const me = (await proj(S)).teams.find((t) => t.id === j.teamId);
    assert.equal(me.boxes, 5);
    assert.equal(me.keys, 1);
    assert.equal(me.botsBeaten, 7);
    assert.equal(me.unlockedSlots.techo, true);
    assert.equal(me.unlockedSlots.atras, true);
    const st = await (await fetch(`${S.base}/api/state?team=${j.teamId}&token=${j.token}`)).json();
    assert.ok(st.me.unlocked.length > 25);
  });

  test('torneoIn shows the countdown in schedule.next and phaseEndsAt', async () => {
    await post(S, 'demo', { op: 'reset' });
    await post(S, 'demo', { op: 'torneoIn', seconds: 120 });
    const s = await proj(S);
    assert.equal(s.phase, 'clase');
    assert.equal(s.schedule.next.phase, 'torneo');
    assert.equal(s.schedule.next.at, s.phaseEndsAt);
    assert.ok(s.phaseEndsAt - s.serverNow > 100000);
    await post(S, 'demo', { op: 'phase', phase: 'liga' });
    const after = await proj(S);
    assert.notEqual(after.schedule.next?.at, s.phaseEndsAt);
  });

  test('fakes join, fight and take part in a tournament that ends with a champion', async () => {
    await post(S, 'demo', { op: 'reset' });
    const add = await post(S, 'demo', { op: 'fakes', n: 6 });
    assert.equal(add.json.fakes, 6);
    const cap = await post(S, 'demo', { op: 'fakes', n: 100 });
    assert.equal(cap.json.real + cap.json.fakes, 25);
    await post(S, 'demo', { op: 'clearFakes' });
    assert.equal((await proj(S)).teams.length, 0);
    await post(S, 'demo', { op: 'fakes', n: 6 });
    await post(S, 'demo', { op: 'phase', phase: 'clase' });

    // They fight bots and each other without anyone touching a client.
    const fought = await until(async () => {
      const s = await proj(S);
      const f = s.teams.filter((t) => t.stats.fights > 0);
      const kinds = new Set(s.feed.map((e) => e.kind));
      return f.length >= 3 && kinds.has('clase') && kinds.has('bot') ? s : null;
    });
    assert.ok(fought.teams.every((t) => t.connected));

    await post(S, 'demo', { op: 'torneoNow' });
    const done = await until(async () => {
      const s = await proj(S);
      return s.tournament && s.tournament.state === 'done' ? s : null;
    }, 60000);
    assert.ok(done.tournament.champion);
    assert.ok(done.teams.some((t) => t.id === done.tournament.champion));
    await until(async () => (await proj(S)).phase === 'premios');
    const prem = await proj(S);
    assert.equal(prem.awards.length, 6);
  });

  test('fakes fill their SUPER during fights', async () => {
    await post(S, 'demo', { op: 'reset' });
    await post(S, 'demo', { op: 'fakes', n: 8 });
    await post(S, 'demo', { op: 'phase', phase: 'liga' });
    await until(async () => (await proj(S)).teams.some((t) => t.stats.supers > 0), 40000);
  });
});
