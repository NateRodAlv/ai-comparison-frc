import assert from 'node:assert/strict';
import { createMatch } from '../src/sim/match.js';
import { analyzeDesign } from '../src/sim/robotSpec.js';
import { checkControllerSource } from '../src/sim/check.js';
import { loadRobot, listRobots } from '../tools/load.mjs';

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('ok', name); };

const ids = await listRobots();
const robots = await Promise.all(ids.map(loadRobot));

await test('all bundled robots are legal', () => {
  for (const r of robots) {
    assert.deepEqual(analyzeDesign(r.design).errors, [], r.id);
    assert.deepEqual(checkControllerSource(r.source), [], r.id);
  }
});
await test('illegal designs are rejected', () => {
  const d = structuredClone(robots.find((r) => r.id === 'gunner').design);
  d.frame.length_in = 36; d.frame.width_in = 36;
  assert.ok(analyzeDesign(d).errors.some((e) => e.includes('perimeter')));
});
await test('lint catches cheating', () => {
  assert.ok(checkControllerSource('import x from "y"; export default 1').length);
  assert.ok(checkControllerSource('export default () => Math.random()').length);
});
await test('matches are deterministic and error free', () => {
  const run = () => createMatch({ entries: robots.map((r, i) => ({ ...r, alliance: i % 2 ? 'red' : 'blue', slot: i % 3 })), seed: 5 }).run();
  const a = run(), b = run();
  assert.deepEqual(a, b);
  assert.ok(a.robots.every((r) => !r.error), JSON.stringify(a.robots));
});
console.log(`\n${n} tests passed`);
