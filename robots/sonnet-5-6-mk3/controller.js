// Emberline Mk III. Carries a CRATE and ORE at the same time: one trip home delivers both,
// with the turret firing while the elevator places.
export default function createController() {
  const TUNE = { fireZone: 4.4, maxRange: 5.6, climbAt: 14, returnCount: 4, crates0: 5, crates1: 5, crates2: 5, parkAt: 4, crateBias: 1.5, carryOre: 2, nearOre: 2.5, carryTime: 5, avoid: 4,
    vFar: 2.0, vNear: 3.5, aimTol: 0.065, minRange: 1.3, preloadWait: 1.6, memory: 1.5 };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  let ores = [], crates = [], bots = [], banned = [];
  let target = null, mode = 'collect', modeT = 0;
  let plan = null, stuckT = 0, escapeT = 0, escape = null;
  let climbTry = 0, climbWait = 0, column = -1;
  let crateSince = -1, delivering = false;

  // ---------- perception ----------
  function upsert(list, d, now, radius) {
    const m = list.find((q) => dist(q, d) < radius);
    if (m) { m.x = d.x; m.y = d.y; m.t = now - d.age; } else list.push({ x: d.x, y: d.y, t: now - d.age, team: d.team });
  }
  function remember(api) {
    const now = api.time(), p = api.pose(), F = api.field;
    for (const d of api.vision.detections()) {
      if (d.type === 'robot') { if (d.distance < 5) upsert(bots, d, now, 0.8); continue; }
      if (!d.onGround || d.distance > 6 || d.x < 0.3 || d.x > F.length * 0.62) continue;
      if (d.x < 1.15 && Math.abs(d.y - F.furnace.y) < 0.65) continue;          // under the tower
      if (d.type === 'ore') upsert(ores, d, now, 0.3);
      else if (d.x > F.anvil.x + 0.5) { upsert(crates, d, now, 0.4); const m = crates.find((q) => dist(q, d) < 0.4); if (m) m.crate = true; }
    }
    banned = banned.filter((b) => now < b.until);
    const live = (m) => now - m.t < TUNE.memory && dist(m, p) > 0.45 && !banned.some((b) => dist(b, m) < 0.5);
    ores = ores.filter(live); crates = crates.filter(live);
    bots = bots.filter((b) => now - b.t < 0.7);
  }

  // ---------- driving ----------
  // Distance vector to the closest thing we could be wedged against.
  function nearestHazard(api, p) {
    const F = api.field;
    let best = { d: Infinity, x: 0, y: 0 };
    const consider = (hx, hy, extra = 0) => { const d = Math.hypot(p.x - hx, p.y - hy) - extra; if (d < best.d) best = { d, x: p.x - hx, y: p.y - hy }; };
    for (const b of bots) consider(b.x, b.y, 0.4);
    for (const o of F.obstacles) {
      if (o.clearance && api.robot.height <= o.clearance) continue;
      consider(clamp(p.x, o.x0, o.x1), clamp(p.y, o.y0, o.y1));
    }
    consider(0, p.y); consider(F.length, p.y); consider(p.x, 0); consider(p.x, F.width);
    return best;
  }

  function steer(api, vx, vy, omega) {
    const s = api.sensors(), now = api.time(), p = api.pose(), v = api.velocity();
    api.limitAccel(s.safeAccel);
    if (s.elevatorHeight > 0.6) { const m = Math.hypot(vx, vy); if (m > 1.1) { vx *= 1.1 / m; vy *= 1.1 / m; } }
    if (now < escapeT) { api.drive(escape.x, escape.y, escape.w); return; }
    stuckT = Math.hypot(vx, vy) > 0.5 && Math.hypot(v.vx, v.vy) < 0.2 ? stuckT + api.dt : Math.max(0, stuckT - api.dt);
    if (stuckT > 0.5) {
      // back straight off whatever is closest, sliding to one side so we don't drive back into it
      const h = nearestHazard(api, p), m = Math.hypot(h.x, h.y) || 1, side = api.random() < 0.5 ? -1 : 1;
      escape = { x: (h.x / m - side * h.y / m * 0.8) * 1.8, y: (h.y / m + side * h.x / m * 0.8) * 1.8, w: side * 2 };
      escapeT = now + 0.45; stuckT = 0; plan = null;
      if (target) { banned.push({ x: target.x, y: target.y, until: now + 2.5 }); target = null; }
    }
    api.drive(vx, vy, omega);
  }

  // Follow a static-obstacle path, bending around robots the cameras can see.
  function goto(api, x, y, face, opts = {}) {
    const p = api.pose(), now = api.time(), F = api.field;
    if (!plan || Math.hypot(plan.x - x, plan.y - y) > 0.25 || now - plan.t > 0.4) plan = { x, y, t: now, path: api.findPath(x, y) };
    while (plan.path.length > 1 && dist(plan.path[0], p) < 0.35) plan.path.shift();
    const wp = plan.path[0];
    let rest = dist(p, wp);
    for (let i = 1; i < plan.path.length; i++) rest += dist(plan.path[i - 1], plan.path[i]);
    const tol = opts.tolerance ?? 0.08;
    const speed = Math.min(opts.maxSpeed ?? api.robot.maxSpeed, Math.sqrt(8 * Math.max(0, rest - 0.02)), rest * 4 + (opts.through || 0));
    const d = dist(p, wp) || 1, ux = (wp.x - p.x) / d, uy = (wp.y - p.y) / d;
    let vx = ux * speed, vy = uy * speed;
    for (const b of bots) {
      const rx = b.x - p.x, ry = b.y - p.y, r = Math.hypot(rx, ry) || 1;
      if (r > 1.7 || r > rest + 0.6 || (rx * ux + ry * uy) / r < 0.25) continue;
      let side = ux * ry - uy * rx > 0 ? -1 : 1;                                // pass on the side away from it
      const tx = -uy * side, ty = ux * side;
      const py = p.y + ty * 0.9, px = p.x + tx * 0.9;
      if (py < 0.5 || py > F.width - 0.5 || px < 0.5) side = -side;             // no room that way
      const k = TUNE.avoid * (1.7 - r);
      vx += -uy * side * k - (rx / r) * Math.max(0, 1.05 - r) * 3;
      vy += ux * side * k - (ry / r) * Math.max(0, 1.05 - r) * 3;
    }
    const herr = face == null ? 0 : wrap(face - p.heading);
    steer(api, vx, vy, clamp(herr * 5, -api.robot.maxOmega, api.robot.maxOmega));
    return dist(p, { x, y }) < tol && Math.abs(herr) < (opts.headingTolerance ?? 0.08);
  }

  // Line up with a piece and drive the intake over it.
  function collectAt(api, m) {
    const p = api.pose(), d = dist(m, p), face = Math.atan2(m.y - p.y, m.x - p.x);
    target = m;
    if (d > 1.5) return goto(api, m.x, m.y, face, { through: 1 });
    const off = Math.abs(wrap(face - p.heading)), sp = off > 0.7 ? 0.8 : 2.8;
    steer(api, Math.cos(face) * sp, Math.sin(face) * sp, clamp(wrap(face - p.heading) * 5, -8, 8));
  }

  function choose(api, list) {
    const p = api.pose(), s = api.sensors(), lane = [6.2, 4.05, 1.9][api.slot];
    const cost = (m) => {
      let c = dist(m, p) - (m.crate ? TUNE.crateBias : 0) + 0.25 * Math.abs(m.y - lane) + 0.55 * Math.max(0, m.x - TUNE.fireZone);
      if (s.ore > 0) c += 0.15 * Math.max(0, m.x - p.x);
      if (list.some((q) => q !== m && dist(q, m) < 0.8)) c -= 0.5;
      // someone else is much closer: let them have it
      if (bots.some((a) => dist(a, m) < dist(p, m) - 0.3 && dist(a, m) < 1.2)) c += 2;
      if (target && dist(m, target) < 0.35) c -= 0.6;
      return c;
    };
    let best = null, bc = Infinity;
    for (const m of list) { const c = cost(m); if (c < bc) { bc = c; best = m; } }
    return best;
  }

  // ---------- shooting ----------
  function clearsAnvil(api, p, ax, ay, shot) {
    const A = api.field.anvil, d = Math.hypot(ax, ay), th = (shot.hoodDeg * Math.PI) / 180, z0 = api.robot.shooter.exitHeight;
    for (let r = 0.1; r < d; r += 0.12) {
      const x = p.x + (ax / d) * r, y = p.y + (ay / d) * r;
      if (Math.abs(x - A.x) < A.halfX + 0.12 && Math.abs(y - A.y) < A.halfY + 0.12) {
        if (z0 + r * Math.tan(th) - (9.81 * r * r) / (2 * (shot.speed * Math.cos(th)) ** 2) < A.h + 0.14) return false;
      }
    }
    return true;
  }

  // Returns { heading, ready } and fires when everything lines up.
  function aim(api) {
    const F = api.field, p = api.pose(), v = api.velocity(), s = api.sensors(), sh = api.robot.shooter;
    const dx = F.furnace.x - p.x, dy = F.furnace.y - p.y;
    let solution = null;
    for (const hood of [null, 62, 68, 74]) {
      const opt = hood == null ? {} : { hoodDeg: hood };
      let shot = api.solveShot(Math.hypot(dx, dy), opt), ax = dx, ay = dy;
      for (let i = 0; i < 2 && shot; i++) {
        ax = dx - v.vx * shot.timeOfFlight; ay = dy - v.vy * shot.timeOfFlight;
        shot = api.solveShot(Math.hypot(ax, ay), opt);
      }
      if (shot && shot.descending && clearsAnvil(api, p, ax, ay, shot)) { solution = { shot, ax, ay }; break; }
    }
    if (!solution) { api.shooter(s.ore ? 2600 : 0); return { heading: Math.atan2(dy, dx), ready: false }; }
    const { shot, ax, ay } = solution, heading = Math.atan2(ay, ax);
    const turret = sh.turretRange > 0 ? wrap(heading - p.heading) : null;
    api.shooter(s.ore ? shot.rpm : 2200, shot.hoodDeg, turret);
    const d = Math.hypot(ax, ay);
    const err = turret == null ? wrap(heading - p.heading) : wrap(turret - s.turret);
    const ready = p.x < TUNE.fireZone && d > TUNE.minRange && d < TUNE.maxRange
      && Math.hypot(v.vx, v.vy) < (d > 4 ? TUNE.vFar : TUNE.vNear) && Math.abs(v.omega) < 2
      && Math.abs(err) < TUNE.aimTol && Math.abs(s.rpm - shot.rpm) < 70 && Math.abs(s.hoodDeg - shot.hoodDeg) < 1.5;
    if (ready && s.ore > 0) api.feed();
    return { heading, ready };
  }

  // ---------- ORE ----------
  function oreCycle(api) {
    const s = api.sensors(), p = api.pose(), now = api.time(), turret = api.robot.shooter.turretRange > 0;
    api.intake(s.ore < api.robot.oreCapacity);
    const shot = aim(api);
    const next = choose(api, ores);
    const farAway = !next || dist(next, p) > 2.2;
    const full = Math.min(TUNE.returnCount, api.robot.oreCapacity);
    if (mode === 'collect' && (s.ore >= full || (s.ore >= 2 && farAway && p.x > TUNE.fireZone))) { mode = 'score'; modeT = now; }
    if (mode === 'score' && (s.ore === 0 || now - modeT > 7)) { mode = 'collect'; modeT = now; }

    if (mode === 'score') {
      if (turret && p.x < TUNE.fireZone - 0.1 && next && next.x < TUNE.fireZone && s.ore < api.robot.oreCapacity && dist(next, p) < 2) return collectAt(api, next);
      const face = turret ? null : shot.heading;
      if (p.x >= TUNE.fireZone - 0.1) return goto(api, TUNE.fireZone - 0.45, clamp(p.y, 3.1, 5.0), face, { through: 0.5 });
      const d = dist(p, api.field.furnace);
      if (d < 1.5 || d > TUNE.maxRange || (!shot.ready && now - modeT > 2.5)) return goto(api, 2.9, [5.0, 3.0, 2.2][api.slot], face);
      return steer(api, 0, 0, face == null ? 0 : clamp(wrap(face - p.heading) * 6, -8, 8));
    }
    if (next) return collectAt(api, next);
    target = null;
    const lane = [5.4, 4.05, 2.7][api.slot];
    const spots = [{ x: 7.4, y: lane }, { x: 8.4, y: lane + 1.2 }, { x: 8.0, y: lane - 1.6 }, { x: 3.0, y: lane }];
    const g = spots[Math.floor(now / 4) % spots.length];
    goto(api, g.x, g.y, wrap(now * 1.8));
  }

  // ---------- CRATES ----------
  const placedCount = (s) => s.anvilSlots.filter(Boolean).length;

  function place(api) {
    const F = api.field, A = F.anvil, s = api.sensors(), p = api.pose(), R = api.robot;
    const col = [2, 1, 0][api.slot];
    const reachable = (i) => A.levels[Math.floor(i / 3)] <= R.elevator.max + 0.05;
    if (column < 0 || s.anvilSlots[column]) {
      column = [6 + col, 6 + (col + 1) % 3, 6 + (col + 2) % 3, 3 + col, 3 + (col + 1) % 3, 3 + (col + 2) % 3, col, (col + 1) % 3, (col + 2) % 3].find((i) => reachable(i) && !s.anvilSlots[i]) ?? -1;
    }
    if (column < 0) return;
    const level = A.levels[Math.floor(column / 3)], y = A.y + A.cols[column % 3];
    const x = A.scoringX - R.length / 2 - R.elevator.reach;
    const near = Math.hypot(x - p.x, y - p.y), v = api.velocity();
    if (p.x > x + 0.15 || Math.abs(p.y - y) > 0.45) goto(api, x - 0.4, y, 0, { through: 0.6 });
    else {
      const sp = Math.min(1.6, near * 3.5);
      steer(api, ((x - p.x) / (near || 1)) * sp, ((y - p.y) / (near || 1)) * sp, clamp(wrap(-p.heading) * 5, -6, 6));
    }
    api.elevator(near < 1.2 ? level : 0.3);
    if (near < 0.1 && Math.hypot(v.vx, v.vy) < 0.35 && Math.abs(p.heading) < 0.12 && Math.abs(s.elevatorHeight - level) < 0.08) api.place();
  }

  // Carrying a crate doesn't stop ORE collection or shooting, so only break off to deliver when
  // there is enough ore to make the trip home pay twice (or nothing else is close).
  function cycle(api) {
    remember(api);
    const s = api.sensors(), p = api.pose(), now = api.time(), goal = [TUNE.crates0, TUNE.crates1, TUNE.crates2][api.slot];
    const hasElevator = !!api.robot.elevator;
    const wantCrate = hasElevator && !s.hasCrate && placedCount(s) < goal;
    if (!s.hasCrate) { delivering = false; crateSince = -1; }
    else if (crateSince < 0) crateSince = now;

    if (s.hasCrate) {
      const nextOre = choose(api, ores);
      const full = s.ore >= api.robot.oreCapacity;
      if (full || s.ore >= TUNE.carryOre && (!nextOre || dist(nextOre, p) > TUNE.nearOre)
          || now - crateSince > TUNE.carryTime || p.x < TUNE.fireZone) delivering = true;
      if (delivering || !nextOre) {
        if (s.ore > 0) aim(api); else api.shooter(2200);
        api.intake(s.ore < api.robot.oreCapacity);
        return place(api);                       // goto/steer inside; turret keeps firing en route
      }
      api.elevator(0.3); api.intake(true); aim(api);
      return collectAt(api, nextOre);
    }

    if (hasElevator) api.elevator(0.3);
    if (hasElevator && s.elevatorHeight > 0.7) { api.intake(false); return steer(api, -0.8, 0, 0); }
    if (wantCrate && mode === 'collect' && s.ore < api.robot.oreCapacity) {
      const pool = ores.concat(crates), next = choose(api, pool);
      if (next && next.crate) { api.intake(true); aim(api); return collectAt(api, next); }
      if (!crates.length && !ores.length) {
        const F = api.field;
        const spots = [{ x: 6.5, y: 4.05 }, { x: 6.5, y: 2.6 }, { x: F.chute.x - 0.3, y: F.chute.y + 0.9 }, { x: 6.5, y: 5.5 }];
        const g = spots[Math.floor(now / 3) % spots.length];
        api.intake(true); aim(api);
        return goto(api, g.x, g.y, wrap(now * 1.5));
      }
    }
    oreCycle(api);
  }

  // ---------- endgame ----------
  function climb(api) {
    const R = api.field.rig, s = api.sensors(), v = api.velocity(), level = api.robot.climber.maxLevel;
    remember(api);
    api.intake(false); api.shooter(0); if (api.robot.elevator) api.elevator(0.3);
    if (s.climbing) { api.climb(level); return; }
    const ys = [R.y + 0.55, R.y - 0.55, R.y];
    const y = ys[(api.slot + climbTry) % ys.length];
    goto(api, R.x - 0.1, y, 0, { tolerance: 0.2, headingTolerance: 0.5 });
    if (s.inRigZone && Math.abs(api.pose().y - y) < 0.3 && Math.hypot(v.vx, v.vy) < 0.35) {
      api.climb(level);
      climbWait += api.dt;
      if (climbWait > 0.8) { climbTry++; climbWait = 0; }
    }
    if (s.inRigZone && api.remaining() < 8) api.climb(level);
  }

  // No climber: finish the match standing in the rig zone for the park points.
  function park(api) {
    const R = api.field.rig;
    remember(api);
    api.intake(false); api.elevator(0.3); aim(api);
    goto(api, R.x + 0.5, R.y + [0.6, -0.6, 0][api.slot], 0, { tolerance: 0.2, headingTolerance: 1 });
  }

  return {
    *auto(api) {
      const t0 = api.time();
      if (api.sensors().hasCrate) {                                   // preload CRATE straight onto level 3
        while (api.sensors().hasCrate && api.time() - t0 < 7) { remember(api); place(api); yield; }
        api.elevator(0.3);
      }
      while (api.sensors().ore > 0 && api.time() - t0 < TUNE.preloadWait) { aim(api); steer(api, 0, 0, 0); yield; }
      while (true) { cycle(api); yield; }
    },
    teleop(api) {
      // a third robot with no room on the rig keeps scoring
      if (api.robot.climber && api.remaining() < TUNE.climbAt && api.slot !== 2) climb(api);
      else if (!api.robot.climber && api.remaining() < TUNE.parkAt) park(api);
      else cycle(api);
    },
  };
}
