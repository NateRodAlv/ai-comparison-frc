// The ONLY interface robot code gets. Everything is in the ALLIANCE frame: your wall is x = 0,
// +x points at the opponent, +y is left when looking downfield. Headings are radians, CCW.
import { makePlanner } from './nav.js';
import { FIELD, ELEMENTS, TAGS, START_SLOTS, MATCH, PIECE, G, IN, clamp, wrap, flip, buildObstacles, toAlliance, headingToAlliance } from './constants.js';

const freeze = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && !Object.isFrozen(v) && freeze(v)); return Object.freeze(o); };

function fieldInfo() {
  const copy = JSON.parse(JSON.stringify(ELEMENTS));
  copy.anvil.scoringX = ELEMENTS.anvil.x - ELEMENTS.anvil.halfX - ELEMENTS.anvil.slotOffset;
  return freeze({
    length: FIELD.L, width: FIELD.W, ...copy,
    opponent: { furnace: flip(ELEMENTS.furnace), rig: flip(ELEMENTS.rig), anvil: flip(ELEMENTS.anvil) },
    // alliance frame obstacles are identical for both alliances (rotational symmetry)
    obstacles: buildObstacles().map((o) => ({ kind: o.kind, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, height: o.h, clearance: o.beam || 0 })),
    startSlots: START_SLOTS.map((s) => ({ ...s })),
    tags: TAGS.map((t) => ({ ...t })),
  });
}
let FIELD_INFO;

export function createApi(world, robot, cameras, log) {
  const red = robot.alliance === 'red';
  const s = robot.spec;
  const cmd = () => robot.cmd;
  const paths = new WeakMap();

  const pose = () => {
    const p = toAlliance(robot.alliance, robot.odom.x, robot.odom.y);
    return { x: p.x, y: p.y, heading: headingToAlliance(robot.alliance, robot.odom.th) };
  };
  const velocity = () => ({ vx: red ? -robot.vx : robot.vx, vy: red ? -robot.vy : robot.vy, omega: robot.w });

  const driveRobot = (forward, left, omega) => { const c = cmd(); c.vx = +forward || 0; c.vy = +left || 0; c.omega = +omega || 0; };
  const drive = (vx, vy, omega) => {
    const h = pose().heading, c = Math.cos(h), sn = Math.sin(h);
    driveRobot(vx * c + vy * sn, -vx * sn + vy * c, omega);
  };

  const driveTo = (x, y, heading = null, opts = {}) => {
    const p = pose(), dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
    const tol = opts.tolerance ?? 0.08, hTol = opts.headingTolerance ?? 0.06;
    const vmax = Math.min(opts.maxSpeed ?? s.perf.maxSpeed, s.perf.maxSpeed);
    const decel = opts.decel ?? Math.min(s.perf.maxAccel, 4);
    const speed = Math.min(vmax, Math.sqrt(2 * decel * Math.max(0, d - 0.02)), d * 4) + (opts.endSpeed || 0);
    cmd().accelLimit = Math.min(cmd().accelLimit, robot.safeAccel);
    if (s.perf.type === 'swerve') {
      const herr = heading == null ? 0 : wrap(heading - p.heading);
      drive(d > 1e-4 ? (dx / d) * speed : 0, d > 1e-4 ? (dy / d) * speed : 0, clamp(herr * 5, -s.perf.maxOmega, s.perf.maxOmega));
      return d < tol && Math.abs(herr) < hTol;
    }
    // tank: turn toward the point (forwards or backwards), then drive
    if (d < Math.max(tol, 0.12)) {
      const herr = heading == null ? 0 : wrap(heading - p.heading);
      driveRobot(0, 0, clamp(herr * 4, -s.perf.maxOmega, s.perf.maxOmega));
      return Math.abs(herr) < hTol * 1.5;
    }
    let err = wrap(Math.atan2(dy, dx) - p.heading), dir = 1;
    if (opts.reverse === true || (opts.reverse !== false && Math.abs(err) > 2.2)) { err = wrap(err + Math.PI); dir = -1; }
    driveRobot(dir * speed * Math.max(0, Math.cos(err)) ** 3, 0, clamp(err * 5, -s.perf.maxOmega, s.perf.maxOmega));
    return false;
  };

  // Pure-pursuit follower. Keep the SAME array object between calls; returns true at the end.
  const followPath = (points, opts = {}) => {
    let st = paths.get(points);
    if (!st) { st = { i: 0 }; paths.set(points, st); }
    const p = pose(), look = opts.lookahead ?? 0.45;
    while (st.i < points.length - 1 && Math.hypot(points[st.i].x - p.x, points[st.i].y - p.y) < look) st.i++;
    const wp = points[st.i], last = st.i === points.length - 1;
    const heading = wp.heading ?? opts.heading ?? null;
    if (last) return driveTo(wp.x, wp.y, heading, opts);
    let rest = 0;
    for (let k = st.i; k < points.length - 1; k++) rest += Math.hypot(points[k + 1].x - points[k].x, points[k + 1].y - points[k].y);
    driveTo(wp.x, wp.y, heading, { ...opts, endSpeed: Math.min(opts.maxSpeed ?? s.perf.maxSpeed, Math.sqrt(2 * 3 * rest) + 0.8), decel: 40 });
    return false;
  };

  // Path planning around static obstacles, then pure pursuit. Call every loop; replans as needed.
  let planner, nav = null;
  const findPath = (x, y) => {
    planner ||= makePlanner((FIELD_INFO ||= fieldInfo()), Math.min(s.halfL, s.halfW) + 0.06, s.height);
    return planner(pose(), { x, y });
  };
  const navigate = (x, y, heading = null, opts = {}) => {
    const p = pose();
    if (!nav || Math.hypot(nav.x - x, nav.y - y) > 0.25 || world.t - nav.t > 0.6) {
      nav = { x, y, t: world.t, path: findPath(x, y) };
      robot.debugPath = [p, ...nav.path].map((q) => toAlliance(robot.alliance, q.x, q.y));
    }
    const path = nav.path;
    while (path.length > 1 && Math.hypot(path[0].x - p.x, path[0].y - p.y) < (opts.lookahead ?? (s.perf.type === 'tank' ? 0.22 : 0.35))) path.shift();
    if (path.length === 1) return driveTo(x, y, heading, opts);
    driveTo(path[0].x, path[0].y, heading, { ...opts, endSpeed: 1.6, decel: 40 });
    return false;
  };

  const solveShot = (distance, opts = {}) => {
    const sh = s.shooter;
    if (!sh) return null;
    const dz = (opts.targetHeight ?? ELEMENTS.furnace.rimZ - 0.05) - sh.exitM;
    let hood = opts.hoodDeg;
    if (hood == null) hood = clamp((Math.atan((2 * dz + 1.3) / Math.max(distance, 0.3)) * 180) / Math.PI, sh.hoodMin, sh.hoodMax);
    const th = (hood * Math.PI) / 180, den = 2 * Math.cos(th) ** 2 * (distance * Math.tan(th) - dz);
    if (den <= 0) return null;
    const speed = Math.sqrt((G * distance * distance) / den);
    const rpm = (speed / (Math.PI * sh.wheelM * sh.grip)) * 60;
    if (rpm > sh.maxRpm) return null;
    return { hoodDeg: hood, rpm, speed, timeOfFlight: distance / (speed * Math.cos(th)), descending: distance * Math.tan(th) - 2 * dz > 0 };
  };

  const detections = (type) => {
    const out = [];
    for (const cam of cameras) for (const d of cam.published) {
      if (type && d.type !== type) continue;
      const { wx, wy } = d;
      const q = toAlliance(robot.alliance, wx, wy);
      out.push({ type: d.type, team: d.type === 'robot' ? (d.alliance === robot.alliance ? 'ally' : 'opponent') : null,
        x: q.x, y: q.y, relX: d.relX, relY: d.relY, distance: d.distance, bearing: d.bearing,
        onGround: d.onGround, area: d.area, box: d.box.slice(), camera: d.camera, age: world.t - d.time });
    }
    return out.sort((a, b) => a.distance - b.distance);
  };

  return Object.freeze({
    alliance: robot.alliance, slot: robot.slot, dt: 0.02,
    field: (FIELD_INFO ||= fieldInfo()),
    robot: freeze({ drivetrain: s.perf.type, maxSpeed: s.perf.maxSpeed, maxOmega: s.perf.maxOmega, maxAccel: s.perf.maxAccel,
      length: s.length, width: s.width, bumperHalfLength: s.halfL, bumperHalfWidth: s.halfW, height: s.height,
      oreCapacity: s.capacity, intake: s.intake ? { pieces: s.intake.pieces.slice(), width: s.intake.widthM, extension: s.intake.extM } : null,
      shooter: s.shooter ? { hoodMin: s.shooter.hoodMin, hoodMax: s.shooter.hoodMax, maxRpm: s.shooter.maxRpm, turretRange: (s.shooter.turretDeg * Math.PI) / 180, exitHeight: s.shooter.exitM } : null,
      elevator: s.elevator ? { max: s.elevator.maxM, reach: s.elevator.reachM } : null,
      climber: s.climber ? { maxLevel: s.climber.level, timeLow: s.climber.timeLow, timeHigh: s.climber.timeHigh } : null,
      cameras: s.cameras.map((c) => ({ ...c })) }),
    time: () => world.t,
    remaining: () => world.remaining,
    phase: () => world.phase,
    random: () => robot.rng(),
    pose, velocity,
    sensors: () => ({ ore: robot.ore, hasCrate: robot.crate > 0, elevatorHeight: robot.elevH, rpm: robot.rpm,
      hoodDeg: robot.hood, turret: robot.turret, intakeDeployed: robot.intakeDeploy > 0.8, intaking: !!robot.acquire,
      climbing: !!robot.climb, climbLevel: robot.climbLevel, inRigZone: robot.inRigZone(), battery: robot.battery,
      tipped: robot.tipped, safeAccel: robot.safeAccel,
      // alliance-wide data your driver station would show
      score: { ...world.scores[robot.alliance], crateLevels: world.scores[robot.alliance].crateLevels.slice() },
      opponentScore: world.scores[red ? 'blue' : 'red'].total, anvilSlots: world.slots[robot.alliance].slice() }),
    vision: Object.freeze({
      detections,
      tags: () => cameras.flatMap((c) => c.publishedTags.map((t) => ({ ...t }))),
    }),
    drive, driveRobot, driveTo, followPath, findPath, navigate,
    limitAccel: (a) => { cmd().accelLimit = Math.min(cmd().accelLimit, a); },
    intake: (on = true) => { cmd().intake = !!on; },
    outtake: () => { cmd().outtake = true; },
    shooter: (rpm, hoodDeg = null, turret = null) => { const c = cmd(); c.rpm = +rpm || 0; if (hoodDeg != null) c.hood = +hoodDeg; if (turret != null) c.turret = +turret; },
    feed: () => { cmd().feed = true; },
    eject: () => { cmd().eject = true; },
    elevator: (h) => { cmd().elevator = +h; },
    place: () => { cmd().place = true; },
    climb: (level = 1) => { cmd().climb = level; },
    solveShot,
    log,
    drawPath: (points) => { robot.debugPath = points ? points.map((p) => toAlliance(robot.alliance, p.x, p.y)) : null; },
  });
}
