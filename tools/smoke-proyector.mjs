// Smoke test for the projector: real server, 5 teams, every phase driven from the toolbar, screenshots.
// Usage: NODE_PATH=/path/to/node_modules node tools/smoke-proyector.mjs [--fast]
//   default: real timings (fights run at TICK_MS=25); --fast: FAST=1 timings (screens flash by).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'shots');
mkdirSync(SHOTS, { recursive: true });
const FAST = process.argv.includes('--fast');
const PORT = 3470 + Math.floor(Math.random() * 20);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

const server = spawn('node', ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), FAST: FAST ? '1' : '0', TICK_MS: '25', CLASS_AUTO: '0' }, stdio: 'ignore' });
let browser = null;
const errors = [];
let failed = false;

async function post(p, body) {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
}
const check = (ok, msg) => { log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) failed = true; };

async function main() {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--disable-gpu', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(BASE + '/proyector', { waitUntil: 'load' });
  await page.waitForSelector('.v-llegada');

  const shot = async (name) => {
    for (const [w, h] of [[1920, 1080], [1280, 720]]) {
      await page.setViewportSize({ width: w, height: h });
      await sleep(350);
      await page.screenshot({ path: path.join(SHOTS, `proyector-${name}-${w}.png`) });
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
  };
  const click = (a) => page.click(`#tb button[data-a="${a}"]`);
  const phaseIs = (id) => page.waitForSelector(`.v-${id}`, { timeout: 15000 });

  // Llegada: teams join through the HTTP API.
  const names = [['Juli', 'Tomi', 'Cata'], ['Lola', 'Fran'], ['Mateo'], ['Sofi', 'Benja'], ['Emi', 'Ana', 'Pipo']];
  const teams = [];
  const EXTRA = Number((process.argv.find((a) => a.startsWith('--teams=')) || '').slice(8)) || 0; // extra teams, for crowded layouts
  for (let i = 0; i < EXTRA; i++) names.push(['Equipo' + (i + 1), 'Amigo' + (i + 1)].slice(0, 1 + (i % 3 ? 1 : 0)));
  for (const n of names) { teams.push(await post('/api/join', { names: n })); await sleep(FAST ? 40 : 300); }
  await page.waitForFunction((n) => document.querySelectorAll('.v-llegada .tc').length === n, names.length);
  check(true, '5 teams appear on the Llegada screen');
  await shot('1-llegada');

  // Liga: next phase, then every team beats bot 0 (the starter build wins).
  await click('next'); await phaseIs('liga');
  check(true, 'toolbar next -> Liga');
  for (const t of teams) { const r = await post('/api/fightBot', { token: t.token, bot: 0 }); if (!r.ok) log('fightBot', r); }
  await page.waitForFunction(() => document.querySelectorAll('.v-liga .dots i.on').length >= 3, null, { timeout: 60000 });
  await shot('2-liga');
  // Classmate challenges also work in liga, and the projector shows them live.
  const lc = await post('/api/challenge', { token: teams[0].token, target: teams[1].teamId });
  check(lc.ok, 'challenge accepted during liga');
  await page.waitForSelector('.v-liga .ligawrap, .ligawrap .v-clase .ft', { timeout: 10000 }).catch(() => {});
  await page.waitForSelector('.ligawrap .v-clase:not(.hidden) .ft .arena, .ligawrap .v-clase .ft .arena', { timeout: 10000 });
  check(true, 'liga projector shows the live classmate fight');
  await sleep(FAST ? 100 : 2500);
  await shot('2b-liga-pelea');
  await page.waitForFunction(() => !document.querySelector('.ligawrap .ft'), null, { timeout: 90000 }).catch(() => {});

  // Clase: two challenges at once.
  await click('next'); await phaseIs('clase');
  const c1 = await post('/api/challenge', { token: teams[4].token, target: teams[2].teamId });
  const c2 = await post('/api/challenge', { token: teams[3].token, target: teams[0].teamId });
  check(c1.ok && c2.ok, 'two challenges accepted');
  await page.waitForSelector('.v-clase .ft .arena, .v-clase .ft .stillfight', { timeout: 10000 });
  await sleep(FAST ? 150 : 5500);
  await shot('3-clase');
  await page.waitForFunction(() => !document.querySelector('.v-clase .ft'), null, { timeout: 90000 }).catch(() => {});

  // Torneo: boxes first, then the bracket and the big fight.
  await click('next'); await phaseIs('torneo');
  if (!FAST) { await page.waitForSelector('.pit .w1'); await sleep(500); await shot('4a-torneo-boxes'); await click('skipBoxes'); }
  await page.waitForSelector('.v-torneo .ft .arena, .v-torneo .ft .stillfight', { timeout: 30000 });
  await sleep(FAST ? 100 : 6000);
  // Cheers from the spectators (the two fighters cannot cheer).
  const f = await (await fetch(BASE + '/api/state?role=proyector')).json();
  const cur = f.tournament && f.tournament.current && f.tournament.current.length;
  const fighting = (f.fights || []).find((x) => x.kind === 'torneo');
  if (fighting) {
    const busy = [fighting.a.teamId, fighting.b.teamId];
    for (const t of teams.filter((x) => !busy.includes(x.teamId))) for (let i = 0; i < 5; i++) { await post('/api/cheer', { token: t.token, side: i % 2 ? 'a' : 'b', fightId: fighting.fightId }); await sleep(FAST ? 12 : 300); }
  }
  check(!!cur || !!fighting, 'a tournament fight is running');
  await sleep(FAST ? 50 : 700);
  await shot('4b-torneo-pelea');
  if (!FAST) {
    // Run the bracket through the toolbar: skip every pit until the champion shows.
    const t0 = Date.now();
    while (Date.now() - t0 < 240000) {
      if (await page.$('.champ')) break;
      const pit = await page.$('.pit .w1');
      if (pit) await click('skipBoxes').catch(() => {});
      await sleep(700);
    }
    await page.waitForSelector('.champ', { timeout: 5000 });
    await sleep(2500);
    await shot('4c-torneo-campeon');
  }

  // Premios (the server moves there on its own after the champion).
  await phaseIs('premios').catch(async () => { await click('next'); await phaseIs('premios'); });
  await sleep(FAST ? 200 : 5500);
  await shot('5a-premios-podio');
  await page.click('.v-premios', { position: { x: 600, y: 400 } }).catch(() => {});
  await sleep(1000);
  await page.click('.v-premios', { position: { x: 600, y: 400 } }).catch(() => {});
  await sleep(900);
  await shot('5b-premios-premios');
  check((await page.$$('.v-premios .aw')).length === teams.length, 'one award card per team');

  // Menu and confirm dialog.
  await click('teams'); await sleep(200);
  await page.screenshot({ path: path.join(SHOTS, 'proyector-menu-equipos.png') });
  await click('teams');
  await click('reset'); await page.waitForSelector('.modal');
  await page.screenshot({ path: path.join(SHOTS, 'proyector-confirmar.png') });
  await page.click('.modal [data-a=yes]');
  await page.waitForSelector('.v-llegada', { timeout: 10000 });
  await page.waitForFunction(() => document.querySelectorAll('.v-llegada .tc').length === 0);
  check(true, 'Nueva clase resets to Llegada with no teams');
}

try {
  await main();
} catch (e) {
  failed = true;
  log('FAIL', e.message);
} finally {
  if (browser) await browser.close();
  server.kill();
}
check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`);
log(failed ? 'SMOKE FAILED' : 'SMOKE OK', '(shots in shots/)');
process.exit(failed ? 1 : 0);
