#!/usr/bin/env node
// Headless matches.  node tools/match.mjs --red gunner,stacker,kitbot --blue gunner,gunner,gunner --matches 5
import { createMatch } from '../src/sim/match.js';
import { loadRobot } from './load.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((s) => { const [k, ...v] = s.trim().split(/\s+/); return [k, v.join(' ') || true]; }));
const red = String(args.red || 'gunner').split(','), blue = String(args.blue || 'kitbot').split(',');
const n = +(args.matches || 1), seed0 = +(args.seed || 1);
const robots = {};
for (const id of new Set([...red, ...blue])) robots[id] = await loadRobot(id);

const sum = { blue: 0, red: 0, bw: 0, rw: 0 };
for (let m = 0; m < n; m++) {
  const entries = [];
  blue.forEach((id, i) => entries.push({ ...robots[id], alliance: 'blue', slot: blue.length === 1 ? 1 : i }));
  red.forEach((id, i) => entries.push({ ...robots[id], alliance: 'red', slot: red.length === 1 ? 1 : i }));
  const t0 = performance.now();
  const match = createMatch({ entries, seed: seed0 + m });
  const res = match.run();
  const b = res.scores.blue, r = res.scores.red;
  sum.blue += b.total; sum.red += r.total; if (b.total > r.total) sum.bw++; else if (r.total > b.total) sum.rw++;
  console.log(`match ${m + 1} seed ${seed0 + m}: BLUE ${b.total} (auto ${b.auto}, ore ${b.ore}, crate ${b.crate}, climb ${b.climb}, fouls+${b.foulPoints}, rp ${b.rp}) | RED ${r.total} (auto ${r.auto}, ore ${r.ore}, crate ${r.crate}, climb ${r.climb}, fouls+${r.foulPoints}, rp ${r.rp})  [${((performance.now() - t0) / 1000).toFixed(1)}s]`);
  if (args.verbose) for (const q of res.robots) console.log('   ', JSON.stringify(q));
  else for (const q of res.robots) if (q.error) console.log('    ERROR', q.name, q.error);
}
console.log(`\nAverage: blue ${(sum.blue / n).toFixed(1)} (${sum.bw} wins) | red ${(sum.red / n).toFixed(1)} (${sum.rw} wins)`);
