// Balance harness: prints ladder duels and starter-vs-bot results. Run: node tools/balance.mjs
import { simulate } from '../public/game/sim.js?v=__V__';
import { BOTS, defaultConfig } from '../public/game/parts.js?v=__V__';

const seeds = [1, 2, 3, 4, 5];
function duel(cfgA, cfgB) {
  let winsA = 0, winsB = 0, secs = [];
  for (const s of seeds) {
    const r = simulate(cfgA, cfgB, { seed: s });
    if (r.result.winner === 'a') winsA++; else winsB++;
    secs.push(r.seconds);
  }
  return { winsA, winsB, secs: secs.join(',') };
}
const d = defaultConfig();
console.log('starter vs bots (starter as A / as B)');
BOTS.forEach((b, i) => {
  const x = duel(d, b.cfg), y = duel(b.cfg, d);
  console.log(i + 1, b.name.padEnd(16), 'A', x.winsA + '/5', x.secs.padEnd(22), 'B', y.winsB + '/5', y.secs);
});
console.log('ladder: bot i+1 vs bot i (i+1 as A / as B)');
for (let i = 1; i < BOTS.length; i++) {
  const x = duel(BOTS[i].cfg, BOTS[i - 1].cfg), y = duel(BOTS[i - 1].cfg, BOTS[i].cfg);
  console.log(BOTS[i].name.padEnd(16), 'A', x.winsA + '/5', x.secs.padEnd(22), 'B', y.winsB + '/5', y.secs);
}

// ---- build search: how many non-starter parts does it take to beat each bot?
import { slotOptions, STARTER_UNLOCKED, SLOTS } from '../public/game/parts.js?v=__V__';
const isStarter = (id) => STARTER_UNLOCKED.includes(id);
export function* builds(maxExtras, wins) {
  const opts = SLOTS.map((s) => slotOptions(s).filter((id) => id === 'nada' || ((s !== 'techo' || wins >= 2) && (s !== 'atras' || wins >= 4))));
  const cur = {};
  function* rec(i, extras) {
    if (i === SLOTS.length) { yield { ...cur, _extras: extras }; return; }
    for (const id of opts[i]) {
      const e = extras + (isStarter(id) ? 0 : 1);
      if (e > maxExtras) continue;
      cur[SLOTS[i]] = id;
      yield* rec(i + 1, e);
    }
  }
  yield* rec(0, 0);
}
if (process.argv[2] === 'search') {
  BOTS.forEach((b, i) => {
    const found = {};
    let n = 0, total = 0;
    for (const c of builds(i + 1, i)) {
      total++;
      const { _extras, ...cfg } = c;
      if (simulate(cfg, b.cfg, { seed: 1 }).result.winner === 'a') { n++; found[_extras] ??= cfg; }
    }
    const min = Math.min(...Object.keys(found).map(Number));
    console.log(i + 1, b.name, `winning ${n}/${total}`, 'min extras', min, JSON.stringify(found[min]));
  });
}
