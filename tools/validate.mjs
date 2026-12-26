#!/usr/bin/env node
// node tools/validate.mjs <robot-id or folder>
import { loadRobot, listRobots } from './load.mjs';
import { analyzeDesign } from '../src/sim/robotSpec.js';
import { checkControllerSource } from '../src/sim/check.js';

const ids = process.argv[2] ? [process.argv[2]] : await listRobots();
let bad = 0;
for (const id of ids) {
  const r = await loadRobot(id);
  const s = analyzeDesign(r.design);
  const code = checkControllerSource(r.source);
  const ok = s.ok && !code.length;
  if (!ok) bad++;
  console.log(`\n=== ${r.design.name} (${id}): ${ok ? 'LEGAL' : 'ILLEGAL'}`);
  for (const e of [...s.errors, ...code]) console.log('  ERROR ', e);
  for (const w of s.warnings) console.log('  warn  ', w);
  console.log(`  weight ${s.weightLb.toFixed(1)}/115 lb, ${s.motorCount}/18 motors, footprint ${s.footprint.reduce((a, b) => a + b[1], 0).toFixed(0)}/${(s.lengthIn * s.widthIn).toFixed(0)} in^2`);
  console.log(`  top speed ${s.perf.maxSpeed.toFixed(2)} m/s, accel ${s.perf.maxAccel.toFixed(1)} m/s^2, CoM ${(s.comH / 0.0254).toFixed(1)} in`);
  if (s.shooter) console.log(`  shooter exit up to ${s.shooter.maxExit.toFixed(1)} m/s`);
  if (s.elevator) console.log(`  elevator ${s.elevator.speed.toFixed(2)} m/s`);
  if (s.climber) console.log(`  climb LOW ${s.climber.timeLow.toFixed(1)} s${s.climber.level === 2 ? `, HIGH ${s.climber.timeHigh.toFixed(1)} s` : ''}`);
  if (process.argv.includes('--weights')) for (const b of s.breakdown) console.log(`    ${b.massLb.toFixed(1).padStart(5)} lb  ${b.name}`);
}
process.exit(bad ? 1 : 0);
