// Turns a robot.json design into validated, derived physical performance numbers.
import { IN, LB, G, LIMITS, clamp } from './constants.js';
import { MOTORS, SWERVE_MODULES, WHEELS } from './parts.js';

const num = (v, d) => (Number.isFinite(v) ? v : d);

export function analyzeDesign(design) {
  const errors = [], warnings = [], breakdown = [];
  const d = design && typeof design === 'object' ? design : {};
  let motorCount = 0;
  const fail = (m) => errors.push(m);
  if (d.schema !== 1) fail('"schema" must be 1.');
  if (!d.name) fail('"name" is required.');

  const motor = (spec, where) => {
    const m = MOTORS[spec];
    if (!m) { fail(`${where}: unknown motor "${spec}". Options: ${Object.keys(MOTORS).join(', ')}`); return MOTORS.krakenX60; }
    return m;
  };
  const range = (v, lo, hi, label, def) => {
    if (v === undefined && def !== undefined) return def;
    if (!Number.isFinite(v) || v < lo || v > hi) { fail(`${label} must be a number from ${lo} to ${hi} (got ${v}).`); return clamp(num(v, lo), lo, hi); }
    return v;
  };
  const add = (name, massLb, zIn) => { breakdown.push({ name, massLb, zIn }); };

  // Frame
  const f = d.frame || {};
  const lengthIn = range(f.length_in, 20, 36, 'frame.length_in', 28);
  const widthIn = range(f.width_in, 20, 36, 'frame.width_in', 28);
  const heightIn = range(f.height_in, 12, LIMITS.startHeightIn, 'frame.height_in', 26);
  const perimeter = 2 * (lengthIn + widthIn);
  if (perimeter > LIMITS.perimeterIn + 1e-6) fail(`Frame perimeter ${perimeter.toFixed(1)} in exceeds ${LIMITS.perimeterIn} in.`);
  add('Frame + belly pan', perimeter * 0.11 + lengthIn * widthIn * 0.004, 3);
  add('Control system + wiring', 12, 4);

  // Drivetrain
  const dt = d.drivetrain || {};
  const type = dt.type === 'tank' ? 'tank' : 'swerve';
  if (dt.type !== 'tank' && dt.type !== 'swerve') fail('drivetrain.type must be "swerve" or "tank".');
  const dm = motor(dt.motor || 'krakenX60', 'drivetrain');
  const ratio = range(dt.ratio, 4, 14, 'drivetrain.ratio', 6.5);
  const wheelIn = range(dt.wheel_diameter_in, 3, 8, 'drivetrain.wheel_diameter_in', 4);
  const wheel = WHEELS[dt.wheel || 'nitrile'] || (fail(`drivetrain.wheel must be one of ${Object.keys(WHEELS).join(', ')}`), WHEELS.nitrile);
  const driveA = range(dt.current_limit_a, 20, 80, 'drivetrain.current_limit_a', 60);
  let driveMotors;
  if (type === 'swerve') {
    const mod = SWERVE_MODULES[dt.module || 'mk5n'] || (fail(`drivetrain.module must be one of ${Object.keys(SWERVE_MODULES).join(', ')}`), SWERVE_MODULES.mk5n);
    if (dt.wheel === 'omni') fail('Omni wheels are tank-only.');
    driveMotors = 4; motorCount += 8;
    add(`4x ${mod.name} + motors`, 4 * (mod.massLb + 2 * dm.massLb), 3.5);
  } else {
    driveMotors = range(dt.motors, 4, 6, 'drivetrain.motors (tank, total)', 4); motorCount += driveMotors;
    add('Tank drive (gearboxes, wheels, motors)', 11 + driveMotors * dm.massLb, 3.5);
  }

  // Intake
  let intake = null;
  if (d.intake) {
    const i = d.intake;
    const pieces = Array.isArray(i.pieces) ? i.pieces.filter((p) => p === 'ore' || p === 'crate') : [];
    if (!pieces.length) fail('intake.pieces must list "ore" and/or "crate".');
    const m = motor(i.motor || 'krakenX44', 'intake');
    const motors = range(i.motors, 1, 2, 'intake.motors', 1);
    const w = range(i.width_in, 10, widthIn, 'intake.width_in', widthIn - 4);
    const ext = range(i.extension_in, 0, LIMITS.extensionIn, 'intake.extension_in', 10);
    motorCount += motors + (ext > 0 ? 1 : 0);
    intake = { pieces, widthM: w * IN, extM: ext * IN, widthIn: w, extensionIn: ext, motors,
      // seconds a piece must stay in the intake before it is indexed
      acquireS: (pieces.length > 1 ? 0.24 : 0.16) / Math.sqrt(motors) * (m.freeRpm > 7000 ? 1 : 1.1),
      reversible: true };
    add('Intake', 3.5 + w * 0.14 + ext * 0.2 + motors * m.massLb + (pieces.length > 1 ? 1.5 : 0), 7);
  }

  // Hopper / indexer
  const capacity = d.hopper ? range(d.hopper.ore_capacity, 0, LIMITS.oreCapacity, 'hopper.ore_capacity') : (intake && intake.pieces.includes('ore') ? 1 : 0);
  if (d.hopper && capacity > 1) { motorCount += 1; add('Hopper + indexer', 2 + 0.9 * capacity, 10); }
  const dumpHeightIn = d.hopper ? range(d.hopper.dump_height_in, 4, heightIn, 'hopper.dump_height_in', 8) : 6;

  // Shooter
  let shooter = null;
  if (d.shooter) {
    const s = d.shooter;
    const m = motor(s.motor || 'krakenX60', 'shooter');
    const motors = range(s.motors, 1, 4, 'shooter.motors', 2);
    const gear = range(s.gear_ratio, 0.5, 4, 'shooter.gear_ratio', 1);
    const wIn = range(s.wheel_diameter_in, 2, 6, 'shooter.wheel_diameter_in', 4);
    const inertia = range(s.flywheel_inertia_kgm2, 0.0005, 0.02, 'shooter.flywheel_inertia_kgm2', 0.003);
    const dual = s.type === 'dual';
    const hoodMin = range(s.hood_min_deg, 20, 85, 'shooter.hood_min_deg', 45);
    const hoodMax = range(s.hood_max_deg, hoodMin, 85, 'shooter.hood_max_deg', 75);
    const exitIn = range(s.exit_height_in, 8, heightIn, 'shooter.exit_height_in', Math.min(22, heightIn));
    const turretDeg = range(s.turret_range_deg, 0, 360, 'shooter.turret_range_deg', 0);
    const maxRpm = (m.freeRpm / gear) * 0.9;
    motorCount += motors + 1 /* hood */ + (turretDeg > 0 ? 1 : 0);
    if (!(intake && intake.pieces.includes('ore'))) warnings.push('Shooter has no ore intake; it can only shoot preloaded ore.');
    shooter = { motor: m, motors, gear, wheelM: wIn * IN, inertia, dual, grip: dual ? 0.8 : 0.45,
      hoodMin, hoodMax, exitM: exitIn * IN, turretDeg, maxRpm,
      maxExit: (maxRpm / 60) * Math.PI * wIn * IN * (dual ? 0.8 : 0.45),
      feedS: s.dual_feed ? 0.14 : 0.24, sigmaDeg: (turretDeg > 0 ? 0.9 : 0.8) * (dual ? 0.85 : 1) };
    const fwLb = inertia / (0.5 * (wIn * IN / 2) ** 2) / LB;
    add('Shooter + hood', 4.5 + fwLb + motors * m.massLb + (dual ? 2 : 0) + (s.dual_feed ? 1.2 : 0), exitIn);
    if (s.dual_feed) motorCount += 1;
    if (turretDeg > 0) add('Turret', 8.5, exitIn - 4);
  }

  // Elevator (crate end effector)
  let elevator = null;
  if (d.elevator) {
    const e = d.elevator;
    const m = motor(e.motor || 'krakenX60', 'elevator');
    const motors = range(e.motors, 1, 2, 'elevator.motors', 2);
    const stages = range(e.stages, 1, 3, 'elevator.stages', 2);
    const maxIn = range(e.max_height_in, 18, LIMITS.maxHeightIn, 'elevator.max_height_in', 72);
    const gear = range(e.ratio, 2, 40, 'elevator.ratio', 6);
    const drumIn = range(e.drum_diameter_in, 0.75, 3, 'elevator.drum_diameter_in', 1.75);
    const reachIn = range(e.reach_in, 0, LIMITS.extensionIn, 'elevator.reach_in', 9);
    if (maxIn > heightIn + stages * 24) fail(`elevator: ${stages} stage(s) from a ${heightIn} in robot can only reach ${heightIn + stages * 24} in, not ${maxIn} in.`);
    const carriageLb = 8;
    const loadNm = ((carriageLb + 1) * LB * G * stages * (drumIn * IN / 2)) / gear; // at motors
    const availNm = motors * m.stallNm * Math.min(1, 50 / m.stallA);
    if (loadNm > 0.8 * availNm) fail('elevator: not enough torque to lift the carriage; increase ratio or motors.');
    const free = (m.freeRpm / gear / 60) * Math.PI * drumIn * IN * stages;
    elevator = { maxM: maxIn * IN, reachM: reachIn * IN, reachIn, maxIn, stages, speed: free * Math.max(0.1, 1 - loadNm / (motors * m.stallNm)) * 0.85,
      accel: clamp((availNm - loadNm) / Math.max(loadNm, 0.05) * 6, 2, 14) };
    motorCount += motors + 1 /* end effector */;
    if (!(intake && intake.pieces.includes('crate'))) warnings.push('Elevator without a crate intake can only place a preloaded crate.');
    add('Elevator', 4 + 3.5 * stages + maxIn * 0.07 + motors * m.massLb, heightIn * 0.55);
    add('Carriage + gripper', carriageLb, 14);
  }

  // Climber
  let climber = null;
  if (d.climber) {
    const c = d.climber;
    const m = motor(c.motor || 'krakenX60', 'climber');
    const motors = range(c.motors, 1, 2, 'climber.motors', 1);
    const level = range(c.max_level, 1, 2, 'climber.max_level', 1);
    const gear = range(c.ratio, 10, 400, 'climber.ratio', 100);
    const drumIn = range(c.drum_diameter_in, 0.5, 3, 'climber.drum_diameter_in', 1);
    const hookIn = range(c.hook_height_in, 30, LIMITS.maxHeightIn, 'climber.hook_height_in', level === 2 ? 77 : 42);
    if (level === 2 && hookIn < 76) fail('climber.hook_height_in must be at least 76 in to reach the HIGH rung.');
    if (level === 1 && hookIn < 41) fail('climber.hook_height_in must be at least 41 in to reach the LOW rung.');
    motorCount += motors;
    climber = { level, gear, drumIn, motor: m, motors, hookM: hookIn * IN };
    add('Climber', 3.5 + (level - 1) * 5 + motors * m.massLb + hookIn * 0.03, 12);
  }

  // Cameras
  const cams = Array.isArray(d.cameras) ? d.cameras : [];
  if (cams.length > LIMITS.cameras) fail(`At most ${LIMITS.cameras} cameras.`);
  const cameras = cams.slice(0, LIMITS.cameras).map((c, i) => {
    const x = range(c.x_in, -lengthIn / 2, lengthIn / 2, `cameras[${i}].x_in`, 0);
    const y = range(c.y_in, -widthIn / 2, widthIn / 2, `cameras[${i}].y_in`, 0);
    const z = range(c.z_in, 6, heightIn, `cameras[${i}].z_in`, 20);
    add(`Camera ${c.name || i}`, 0.45, z);
    return { name: c.name || `cam${i}`, x: x * IN, y: y * IN, z: z * IN,
      yaw: range(c.yaw_deg, -180, 180, `cameras[${i}].yaw_deg`, 0) * Math.PI / 180,
      pitch: range(c.pitch_deg, -60, 45, `cameras[${i}].pitch_deg`, -15) * Math.PI / 180,
      hfov: range(c.hfov_deg, 40, 100, `cameras[${i}].hfov_deg`, 70) * Math.PI / 180 };
  });

  for (const [i, e] of (d.extra_mass || []).entries()) add(e.name || `extra ${i}`, range(e.mass_lb, 0, 40, `extra_mass[${i}].mass_lb`), num(e.z_in, 6));

  // Packaging: subsystems must fit inside the frame footprint (square inches).
  const footprint = [
    ['Battery + electronics', 130],
    intake && ['Intake (stowed)', intake.widthIn * 4],
    capacity > 1 && ['Hopper', 55 * capacity],
    shooter && ['Shooter', shooter.turretDeg > 0 ? 200 : 110],
    elevator && ['Elevator', 190],
    climber && ['Climber', 30 * climber.level],
  ].filter(Boolean);
  const usedIn2 = footprint.reduce((s, x) => s + x[1], 0);
  if (usedIn2 > lengthIn * widthIn) fail(`Packaging: subsystems need ${usedIn2.toFixed(0)} in^2 but the frame only has ${(lengthIn * widthIn).toFixed(0)} in^2 (${footprint.map((x) => `${x[0]} ${x[1].toFixed(0)}`).join(', ')}).`);

  const weightLb = breakdown.reduce((s, b) => s + b.massLb, 0);
  if (weightLb > LIMITS.weightLb) fail(`Robot weighs ${weightLb.toFixed(1)} lb; limit is ${LIMITS.weightLb} lb.`);
  if (motorCount > LIMITS.motors) fail(`${motorCount} motors; limit is ${LIMITS.motors}.`);
  const matchLb = weightLb + LIMITS.bumperLb + LIMITS.batteryLb;
  const mass = matchLb * LB;
  const comH = (breakdown.reduce((s, b) => s + b.massLb * b.zIn, 0) + (LIMITS.bumperLb + LIMITS.batteryLb) * 4) / matchLb * IN;

  // Drive performance
  const r = wheelIn * IN / 2;
  const freeSpeed = (dm.freeRpm / ratio / 60) * 2 * Math.PI * r;
  const motorForce = driveMotors * dm.stallNm * Math.min(1, driveA / dm.stallA) * ratio * 0.92 / r;
  const mu = wheel.mu;
  const length = lengthIn * IN, width = widthIn * IN, bumper = LIMITS.bumperIn * IN;
  const moduleR = type === 'swerve' ? Math.hypot(length / 2 - 0.07, width / 2 - 0.07) : width / 2 - 0.05;
  const maxSpeed = freeSpeed * 0.92;
  const perf = {
    type, maxSpeed, maxAccel: Math.min(motorForce, mu * mass * G) / mass, mu,
    maxOmega: (maxSpeed / moduleR) * (type === 'swerve' ? 0.85 : 0.7), moduleR,
    motorForce, driveMotors, driveMotor: dm, driveA, freeSpeed,
  };
  if (climber) {
    const stall = climber.motors * climber.motor.stallNm * Math.min(1, 60 / climber.motor.stallA);
    const load = (mass * G * (climber.drumIn * IN / 2)) / climber.gear;
    if (load > 0.9 * stall) fail('climber: not enough torque to lift the robot; increase ratio or motors.');
    climber.speed = (climber.motor.freeRpm * Math.max(0.05, 1 - load / (climber.motors * climber.motor.stallNm)) / climber.gear / 60) * Math.PI * climber.drumIn * IN;
    climber.timeLow = 0.5 + 0.35 / climber.speed;
    climber.timeHigh = climber.level === 2 ? climber.timeLow + 2.0 + 0.6 / climber.speed : Infinity;
    if (climber.timeHigh > 20 && climber.level === 2) warnings.push('High climb takes more than 20 s.');
  }

  return {
    ok: errors.length === 0, errors, warnings, breakdown, footprint,
    weightLb, mass, comH, motorCount, lengthIn, widthIn, heightIn,
    length, width, height: heightIn * IN,
    halfL: length / 2 + bumper, halfW: width / 2 + bumper,
    perf, intake, capacity, dumpHeight: dumpHeightIn * IN, shooter, elevator, climber, cameras,
  };
}
