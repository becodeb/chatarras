// Smoke test for the student screen. Starts the real server (FAST=1), joins teams in several pages and
// walks through: config, a bot fight, a surprise box, the clase phase, a challenge shown on BOTH pages,
// SUPER via keys, the torneo spectator and the premios screen. Fails on any console error.
//
//   NODE_PATH=/home/opencode/.render-tools/node_modules node tools/smoke-alumno.mjs
//   SMOKE_REAL=1 ...   real timings (3 s countdown, 10 Hz): better screenshots, slower run
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3420;
const BASE = `http://localhost:${PORT}`;
const REAL = process.env.SMOKE_REAL === '1';
const SHOTS = path.join(ROOT, 'shots');
mkdirSync(SHOTS, { recursive: true });

const env = { ...process.env, PORT: String(PORT) };
env.CLASS_AUTO = '0';
if (!REAL) {
  env.FAST = '1';
  env.TICK_MS = process.env.TICK_MS || '30';
}
const server = spawn('node', ['server.mjs'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
let browser;
const errors = [];
let failed = 0;
const ok = (cond, msg) => {
  if (cond) console.log(`  ok   ${msg}`);
  else {
    failed += 1;
    console.log(`  FAIL ${msg}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cleanup(code) {
  try {
    if (browser) await browser.close();
  } catch {}
  server.kill('SIGTERM');
  process.exit(code);
}

async function waitHealth() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {}
    await sleep(100);
  }
  throw new Error('server did not start');
}

const teacher = (body) => fetch(`${BASE}/api/teacher`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());

async function newPage(ctx, label) {
  const p = await ctx.newPage();
  p.label = label;
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${label}] ${m.text()}`);
  });
  p.on('pageerror', (e) => errors.push(`[${label}] PAGEERROR ${e.message}`));
  await p.goto(`${BASE}/`);
  await p.evaluate(() => {
    window.__seen = { super: 0, banner: 0 };
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.classList.contains('ar-pop') && n.classList.contains('super')) window.__seen.super += 1;
        if (n.classList.contains('fv-banner') || n.querySelector?.('.fv-banner')) window.__seen.banner += 1;
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  return p;
}

async function join(p, names) {
  for (let i = 0; i < names.length; i++) {
    if (i > 0) await p.click('[data-add]');
    await p.fill(`input[data-i="${i}"]`, names[i]);
  }
  await p.click('button[type=submit]');
  await p.waitForSelector('.g', { timeout: 5000 });
}

const fclick = (p, sel) => p.click(sel, { force: true });
const state = (p) => p.evaluate(() => window.__chatarras.state);
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, `${name}.png`) });

async function pressAll(p, keys, gap = 12, until = '.endcard', maxMs = 40000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (await p.$(until)) return true;
    for (const k of keys) await p.keyboard.press(k);
    await sleep(gap);
  }
  return false;
}

async function ritual(p, keys) {
  await p.waitForSelector('.rit', { timeout: 3000 });
  for (const k of keys) await p.keyboard.press(k);
}

async function closeEnd(p) {
  await p.waitForSelector('.endcard', { timeout: 15000 });
  await sleep(150);
  await p.click('[data-act="closefight"]');
  await p.waitForSelector('.fv', { state: 'hidden', timeout: 3000 }).catch(() => {});
}

/** Handles the celebrations and the surprise box that follow a fight. Returns true when a box was opened. */
async function afterFight(p, label) {
  let opened = false;
  for (let i = 0; i < 12; i++) {
    if (await p.$('.cel [data-ok]')) {
      await p.click('.cel [data-ok]');
      continue;
    }
    if (await p.$('.bx .bx-box')) {
      await sleep(300);
      await shot(p, `${label}-box-closed`);
      await fclick(p, '.bx-box');
      await p.waitForSelector('.bcard', { timeout: 4000 });
      await sleep(900);
      await shot(p, `${label}-box-cards`);
      await fclick(p, '.bcard >> nth=0');
      await p.waitForSelector('.bx', { state: 'hidden', timeout: 4000 });
      opened = true;
      continue;
    }
    await sleep(250);
  }
  return opened;
}

try {
  await waitHealth();
  console.log(`server up on ${PORT} (${REAL ? 'real' : 'FAST'} timings)`);
  browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--disable-gpu', '--no-sandbox'] });
  const mk = () => browser.newContext({ viewport: { width: 1366, height: 768 } });
  const pA = await newPage(await mk(), 'A');
  const pB = await newPage(await mk(), 'B');
  const pC = await newPage(await mk(), 'C');
  await shot(pA, 'arrival');

  console.log('arrival');
  await join(pA, ['Juli', 'Tomi', 'Cata']);
  await join(pB, ['Lola', 'Fran']);
  await join(pC, ['Nico']);
  let sA = await state(pA);
  ok(sA.me.kids.length === 3, 'team A has 3 kids');
  await shot(pA, 'garage-llegada');

  console.log('config');
  await pA.click('.tile[data-id="bolido"]');
  await sleep(500);
  sA = await state(pA);
  ok(sA.me.cfg.cuerpo === 'bolido', 'picking Bólido sent the config');
  await pA.click('.tile[data-id="caja"]');
  await pA.click('[data-tab="pintura"]');
  await pA.click('.tile[data-id="verde"]');
  await pA.click('[data-tab="frenteArriba"]');
  await sleep(500);
  sA = await state(pA);
  ok(sA.me.cfg.cuerpo === 'caja' && sA.me.look.pintura === 'verde', 'body and paint saved');
  const err1 = await pA.$eval('.tiles', (e) => e.scrollHeight <= e.clientHeight + 2).catch(() => true);
  void err1;

  console.log('liga: bot fight');
  await teacher({ action: 'phase', phase: 'liga' });
  await pA.waitForSelector('.bc.next [data-act="bot"]', { timeout: 3000 });
  await sleep(2800);
  await shot(pA, 'garage-liga');
  await fclick(pA, '.bc.next [data-act="bot"]');
  await pA.waitForSelector('.rit');
  await sleep(300);
  await shot(pA, 'ritual');
  await ritual(pA, ['a', 'l', 'b']);
  await pA.waitForSelector('.fv .ar-m', { timeout: 6000 });
  ok(true, 'fight overlay with arena opened');
  if (REAL) {
    await sleep(1200);
    await shot(pA, 'fight-countdown');
    await sleep(5500);
  } else await sleep(600);
  await shot(pA, 'fight-live');
  const finished = await pressAll(pA, ['a', 'l', 'b']);
  ok(finished, 'bot fight ended');
  await sleep(500);
  const superA = await pA.evaluate(() => window.__seen.super);
  ok(superA > 0, 'SUPER fired from the keys');
  await sleep(1500);
  await shot(pA, 'fight-end-bot');
  sA = await state(pA);
  await closeEnd(pA);
  const boxed = await afterFight(pA, 'bot');
  sA = await state(pA);
  ok(sA.me.botsBeaten >= 1 || boxed, `bot result handled (botsBeaten=${sA.me.botsBeaten}, boxOpened=${boxed})`);
  await shot(pA, 'garage-after-box');

  console.log('clase: challenge');
  await teacher({ action: 'phase', phase: 'clase' });
  await pA.waitForSelector('.tc [data-act="challenge"]', { timeout: 5000 });
  await sleep(2800);
  await shot(pA, 'garage-clase');
  const lay = await pA.evaluate(() => ({
    page: document.scrollingElement.scrollHeight - innerHeight,
    cards: [...document.querySelectorAll('.g-left,.g-right')].map((e) => e.scrollHeight - e.clientHeight),
  }));
  ok(lay.page <= 1 && lay.cards.every((d) => d <= 2), `garage fits 1366x768 without vertical scroll (${JSON.stringify(lay)})`);
  const cards = await pA.$$('.tc [data-act="challenge"]');
  ok(cards.length >= 2, `clase list shows the other teams (${cards.length})`);
  await fclick(pA, '.tc [data-act="challenge"] >> nth=0');
  await ritual(pA, ['a', 'l', 'b']);
  await pA.waitForSelector('.fv .ar-m', { timeout: 6000 });
  await pB.waitForSelector('.fv .ar-m', { timeout: 6000 });
  ok(true, 'both pages show the fight');
  if (REAL) {
    await sleep(1000);
    await shot(pB, 'fight-challenged-banner');
    await shot(pA, 'fight-challenger-countdown');
    await sleep(2500);
  } else await sleep(500);
  const bannerB = await pB.evaluate(() => window.__seen.banner);
  const bannerA = await pA.evaluate(() => window.__seen.banner);
  ok(bannerB > 0 && bannerA === 0, `defender saw the challenge banner (B=${bannerB}, A=${bannerA})`);
  await sleep(REAL ? 3000 : 800);
  await shot(pA, 'fight-clase-A');
  await shot(pB, 'fight-clase-B');
  const both = await Promise.all([pressAll(pA, ['a', 'l', 'b'], 14), pressAll(pB, ['a', 'l'], 14)]);
  ok(both[0] && both[1], 'challenge fight ended on both pages');
  await sleep(1800);
  await shot(pA, 'end-clase-A');
  await shot(pB, 'end-clase-B');
  const superB = await pB.evaluate(() => window.__seen.super);
  ok(superB > 0, 'SUPER fired on the defender page too');
  await closeEnd(pA);
  await closeEnd(pB);
  await afterFight(pA, 'clase-A');
  await afterFight(pB, 'clase-B');

  console.log('torneo: spectator');
  await teacher({ action: 'phase', phase: 'torneo' });
  await pA.waitForSelector('.pit', { timeout: 4000 });
  await shot(pA, 'garage-torneo-pit');
  // find the page that is NOT in the current fight and wait for its spectator panel
  let spec = null;
  for (let i = 0; i < 160 && !spec; i++) {
    for (const p of [pA, pB, pC]) {
      if (await p.$('.lv:not(.hidden) .lv-tile .vamos')) {
        spec = p;
        break;
      }
    }
    await sleep(100);
  }
  ok(!!spec, 'a spectator page shows the ¡Vamos! buttons');
  if (spec) {
    await sleep(700);
    await fclick(spec, '.lv-tile .vamos[data-side="a"]');
    await fclick(spec, '.lv-tile .vamos[data-side="b"]');
    await shot(spec, 'fight-spectator');
  }
  // drive the whole tournament with SUPER on every page until the premios phase
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    const s = await state(pA);
    if (s.phase === 'premios') break;
    for (const p of [pA, pB, pC]) {
      if (await p.$('.fv:not(.spec) .sb')) for (const k of ['a', 'l', 'b']) await p.keyboard.press(k);
      if (await p.$('[data-act="closefight"]')) await p.click('[data-act="closefight"]').catch(() => {});
      if (await p.$('.cel [data-ok]')) await p.click('.cel [data-ok]').catch(() => {});
      if (await p.$('.bx [data-act="later"]')) await p.click('.bx [data-act="later"]').catch(() => {});
    }
    await sleep(30);
  }
  await teacher({ action: 'phase', phase: 'premios' });
  // a tournament fight may still be running: let it finish and close its card
  for (let i = 0; i < 400 && (await pA.isVisible('.fv')); i++) {
    if (await pA.$('[data-act="closefight"]')) await pA.click('[data-act="closefight"]').catch(() => {});
    else for (const k of ['a', 'l', 'b']) await pA.keyboard.press(k);
    await sleep(50);
  }
  await pA.waitForSelector('.prem', { state: 'visible', timeout: 5000 });
  await sleep(800);
  await shot(pA, 'premios-A');
  ok(await pA.isVisible('.award'), 'premios screen shows an award');
} catch (e) {
  failed += 1;
  console.log('ERROR', e && e.stack ? e.stack : e);
}

console.log(`console errors: ${errors.length}`);
for (const e of errors) console.log('  ', e);
ok(errors.length === 0, 'no console errors');
console.log(failed ? `\n${failed} check(s) FAILED` : '\nsmoke OK');
await cleanup(failed ? 1 : 0);
