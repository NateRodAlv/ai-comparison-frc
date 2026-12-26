#!/usr/bin/env node
// Scorecard for one robot entry:  node tools/bench.mjs <robot-id> [--matches 5]
// Three scenarios: solo (no defense), 3v3 with baseline partners, and 3 copies vs the baselines.
import { createMatch } from '../src/sim/match.js';
import { loadRobot } from './load.mjs';

const id = process.argv[2];
if (!id) { console.log('usage: node tools/bench.mjs <robot-id> [--matches 5]'); process.exit(1); }
const i = process.argv.indexOf('--matches');
const N = i > 0 ? +process.argv[i + 1] : 5;
const me = await loadRobot(id);
const [gunner, stacker, kitbot] = await Promise.all(['gunner', 'stacker', 'kitbot'].map(loadRobot));
const base = [gunner, stacker, kitbot];
const side = (list, alliance) => list.map((r, k) => ({ ...r, alliance, slot: list.length === 1 ? 1 : k }));

const scenarios = {
  'Solo (1 robot, no opponents)': (flip) => [...side([me], flip ? 'red' : 'blue')],
  'Partner test (me + gunner + kitbot vs baselines)': (flip) => [...side([gunner, me, kitbot], flip ? 'red' : 'blue'), ...side(base, flip ? 'blue' : 'red')],
  'Alliance of three (3x me vs baselines)': (flip) => [...side([me, me, me], flip ? 'red' : 'blue'), ...side(base, flip ? 'blue' : 'red')],
};
console.log(`Scorecard: ${me.design.name} (${id}), ${N} matches per scenario, alternating colors\n`);
for (const [name, make] of Object.entries(scenarios)) {
  const t = { us: 0, them: 0, wins: 0, rp: 0, ore: 0, crate: 0, climb: 0, auto: 0, errors: new Set(), fouls: 0 };
  for (let m = 0; m < N; m++) {
    const flip = m % 2 === 1;
    const res = createMatch({ entries: make(flip), seed: 100 + m }).run();
    const us = res.scores[flip ? 'red' : 'blue'], them = res.scores[flip ? 'blue' : 'red'];
    t.us += us.total; t.them += them.total; t.wins += us.total > them.total; t.rp += us.rp; t.ore += us.ore; t.crate += us.crate; t.climb += us.climb; t.auto += us.auto; t.fouls += them.foulPoints;
    res.robots.forEach((r) => r.error && t.errors.add(`${r.name}: ${r.error}`));
  }
  const f = (v) => (v / N).toFixed(1);
  console.log(name);
  console.log(`  score ${f(t.us)}${name.startsWith('Solo') ? '' : ` vs ${f(t.them)} (won ${t.wins}/${N})`}  | auto ${f(t.auto)}  ore ${f(t.ore)}  crate ${f(t.crate)}  climb ${f(t.climb)}  | RP ${f(t.rp)}  | foul points given ${f(t.fouls)}`);
  t.errors.forEach((e) => console.log('  CODE ERROR', e));
}
