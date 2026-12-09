// Screenshots the llegada tutorial slides at 1280x720 into shots/. NODE_PATH must reach playwright.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3490 + Math.floor(Math.random() * 9);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ba = new Date(Date.now() - 3 * 3600e3 - 5 * 60e3).toISOString().slice(11, 16);
const server = spawn('node', ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), CLASS_START: ba }, stdio: 'ignore' });
const errors = [];
let browser;
try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await sleep(100); }
  for (const names of [['Juli', 'Tomi'], ['Ana', 'Beto', 'Cami'], ['Luz'], ['Dani', 'Mica']]) {
    await fetch(BASE + '/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names }) });
  }
  browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--disable-gpu', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.goto(BASE + '/proyector', { waitUntil: 'load' });
  await page.waitForSelector('.tut .slide.on');
  for (let i = 0; i < 6; i++) {
    await page.click(`.tut .dots i[data-i="${i}"]`);
    await sleep(700);
    await page.screenshot({ path: path.join(ROOT, 'shots', `llegada-tutorial-${i + 1}.png`) });
  }
  console.log('errors:', errors.length ? errors : 'none');
} finally {
  if (browser) await browser.close();
  process.kill(server.pid);
}
