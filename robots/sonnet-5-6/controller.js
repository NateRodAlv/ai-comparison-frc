// Emberline: collect with the intake while the turret scores, stay in the launch zone, HIGH climb.
export default function createController() {
  const TUNE = { fireZone: 4.4, maxRange: 5.6, climbAt: 14, returnCount: 4 };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let memory = [];          // remembered ore positions
  let target = null, mode = 'collect', modeT = 0;
  let stuckT = 0, escapeT = 0, escape = null;
  let climbTry = 0, climbWait = 0;

  // ---------- perception ----------
  function remember(api) {
    const now = api.time(), p = api.pose(), F = api.field;
    for (const d of api.vision.detections('ore')) {
      if (!d.onGround || d.distance > 6 || d.x < 0.3 || d.x > F.length * 0.62) continue;
      if (d.x < 1.15 && Math.abs(d.y - F.furnace.y) < 0.65) continue;            // under the tower
      const m = memory.find((q) => dist(q, d) < 0.3);
      if (m) { m.x = d.x; m.y = d.y; m.t = now - d.age; } else memory.push({ x: d.x, y: d.y, t: now - d.age });
    }
    // forget stale entries, and ones we are on top of (collected or gone)
    memory = memory.filter((m) => now - m.t < 3 && dist(m, p) > 0.45);
  }

  function chooseOre(api) {
    const p = api.pose(), F = api.field, s = api.sensors();
    const lane = [6.2, 4.05, 1.9][api.slot];
    const allies = api.vision.detections('robot').filter((r) => r.team === 'ally');
    const cost = (m) => {
      let c = dist(m, p) + 0.25 * Math.abs(m.y - lane);
      c += 0.55 * Math.max(0, m.x - TUNE.fireZone);                              // must be carried back
      if (s.ore > 0) c += 0.15 * Math.max(0, m.x - p.x);
      if (memory.some((q) => q !== m && dist(q, m) < 0.8)) c -= 0.5;             // clusters are better
      if (allies.some((a) => dist(a, m) < dist(p, m) - 0.3 && dist(a, m) < 1.2)) c += 2;
      if (target && dist(m, target) < 0.35) c -= 0.6;                            // hysteresis
      return c;
    };
    let best = null, bc = Infinity;
    for (const m of memory) { const c = cost(m); if (c < bc) { bc = c; best = m; } }
    return best;
  }

  // ---------- shooting ----------
  // Height of the ball when it crosses the anvil rack, or Infinity if it never does.
  function clearsAnvil(api, p, ax, ay, shot) {
    const A = api.field.anvil, d = Math.hypot(ax, ay), th = (shot.hoodDeg * Math.PI) / 180, z0 = api.robot.shooter.exitHeight;
    for (let r = 0.1; r < d; r += 0.12) {
      const x = p.x + (ax / d) * r, y = p.y + (ay / d) * r;
      if (Math.abs(x - A.x) < A.halfX + 0.12 && Math.abs(y - A.y) < A.halfY + 0.12) {
        const z = z0 + r * Math.tan(th) - (9.81 * r * r) / (2 * (shot.speed * Math.cos(th)) ** 2);
        if (z < A.h + 0.14) return false;
      }
    }
    return true;
  }

  function aim(api) {
    const F = api.field, p = api.pose(), v = api.velocity(), s = api.sensors();
    const dx = F.furnace.x - p.x, dy = F.furnace.y - p.y;
    let solution = null;
    for (const hood of [null, 62, 68, 74]) {
      const opt = hood == null ? {} : { hoodDeg: hood };
      let shot = api.solveShot(Math.hypot(dx, dy), opt);
      if (!shot) continue;
      let ax = dx, ay = dy;
      for (let i = 0; i < 2 && shot; i++) {                                      // lead for our own motion
        ax = dx - v.vx * shot.timeOfFlight; ay = dy - v.vy * shot.timeOfFlight;
        shot = api.solveShot(Math.hypot(ax, ay), opt);
      }
      if (shot && shot.descending && clearsAnvil(api, p, ax, ay, shot)) { solution = { shot, ax, ay }; break; }
    }
    if (!solution) { api.shooter(s.ore ? 2600 : 0); return false; }
    const { shot, ax, ay } = solution;
    const turret = wrap(Math.atan2(ay, ax) - p.heading);
    api.shooter(s.ore ? shot.rpm : 2200, shot.hoodDeg, turret);
    const d = Math.hypot(ax, ay);
    const ready = p.x < TUNE.fireZone && d > 1.3 && d < TUNE.maxRange
      && Math.hypot(v.vx, v.vy) < (d > 4 ? 1.2 : 2.2) && Math.abs(v.omega) < 2
      && Math.abs(wrap(turret - s.turret)) < 0.045 && Math.abs(s.rpm - shot.rpm) < 70 && Math.abs(s.hoodDeg - shot.hoodDeg) < 1.5;
    if (ready && s.ore > 0) api.feed();
    return ready;
  }

  // ---------- driving ----------
  function unstick(api, wantsToMove) {
    const v = api.velocity(), now = api.time();
    if (now < escapeT) { api.drive(escape.x, escape.y, 1.5); return true; }
    stuckT = wantsToMove && Math.hypot(v.vx, v.vy) < 0.15 ? stuckT + api.dt : 0;
    if (stuckT > 0.8) {
      const a = api.random() * Math.PI * 2;
      escape = { x: Math.cos(a) * 1.8, y: Math.sin(a) * 1.8 }; escapeT = now + 0.45; stuckT = 0; target = null;
    }
    return false;
  }

  function goto(api, x, y, face, opts) {
    const p = api.pose();
    if (unstick(api, Math.hypot(x - p.x, y - p.y) > 0.3)) return false;
    return api.navigate(x, y, face, opts);
  }

  // Line up with an ore and drive the intake over it.
  function collectAt(api, m) {
    const p = api.pose(), d = dist(m, p), face = Math.atan2(m.y - p.y, m.x - p.x);
    if (d > 1.5) return goto(api, m.x, m.y, face);
    if (unstick(api, d > 0.55)) return;
    const off = Math.abs(wrap(face - p.heading));
    api.driveTo(m.x + Math.cos(face) * 0.35, m.y + Math.sin(face) * 0.35, face, { maxSpeed: off > 0.7 ? 0.8 : 2.8 });
  }

  function returnSpot(api) {
    const p = api.pose();
    if (p.x < TUNE.fireZone) return { x: p.x, y: p.y };
    return { x: TUNE.fireZone - 0.45, y: Math.min(5.0, Math.max(3.1, p.y)) };     // back through the middle opening
  }

  function cycle(api) {
    const s = api.sensors(), p = api.pose(), now = api.time();
    remember(api);
    api.intake(s.ore < api.robot.oreCapacity);
    const ready = aim(api);
    const next = chooseOre(api);
    const farAway = !next || dist(next, p) > 2.2;
    if (mode === 'collect' && (s.ore >= TUNE.returnCount || (s.ore >= 2 && farAway && p.x > TUNE.fireZone))) { mode = 'score'; modeT = now; }
    if (mode === 'score' && (s.ore === 0 || now - modeT > 7)) { mode = 'collect'; modeT = now; }

    if (mode === 'score') {
      if (p.x < TUNE.fireZone - 0.1 && next && next.x < TUNE.fireZone && s.ore < api.robot.oreCapacity && dist(next, p) < 2) { target = next; collectAt(api, next); return; }
      const d = dist(p, api.field.furnace);
      if (p.x >= TUNE.fireZone - 0.1) { const g = returnSpot(api); goto(api, g.x, g.y, null); }
      else if (d < 1.5 || d > TUNE.maxRange || !ready && now - modeT > 2.5) goto(api, 2.9, [5.0, 3.0, 2.2][api.slot], null);
      else api.drive(0, 0, 0);
      return;
    }
    if (next) { target = next; collectAt(api, next); return; }
    target = null;
    // nothing remembered: sweep the midfield in this robot's lane, spinning gently to look around
    const lane = [5.4, 4.05, 2.7][api.slot];
    const spots = [{ x: 7.4, y: lane }, { x: 8.4, y: lane + 1.2 }, { x: 8.0, y: lane - 1.6 }, { x: 3.0, y: lane }];
    const g = spots[Math.floor(now / 4) % spots.length];
    goto(api, g.x, g.y, wrap(now * 1.8));
  }

  // ---------- endgame ----------
  function climb(api) {
    const R = api.field.rig, s = api.sensors(), v = api.velocity();
    api.intake(false); api.shooter(0);
    if (s.climbing) { api.climb(2); return; }
    const ys = [R.y + 0.55, R.y - 0.55, R.y];
    const y = ys[(api.slot + climbTry) % ys.length];
    goto(api, R.x - 0.1, y, 0, { tolerance: 0.2, headingTolerance: 0.5 });
    if (s.inRigZone && Math.abs(api.pose().y - y) < 0.3 && Math.hypot(v.vx, v.vy) < 0.35) {
      api.climb(2);
      climbWait += api.dt;
      if (climbWait > 0.8) { climbTry++; climbWait = 0; }                       // spot taken by an ally
    }
    if (s.inRigZone && api.remaining() < 8) api.climb(2);
  }

  return {
    *auto(api) {
      const t0 = api.time();
      // 1) score the preload from the starting spot
      while (api.sensors().ore > 0 && api.time() - t0 < 2.5) { aim(api); api.drive(0, 0, 0); yield; }
      // 2) planned sweep of the staged ore on our side, firing as we go
      const routes = [
        [{ x: 2.6, y: 5.3 }, { x: 3.25, y: 5.0 }, { x: 3.3, y: 5.9 }],
        [{ x: 2.6, y: 3.0 }, { x: 3.2, y: 3.0 }, { x: 2.6, y: 4.0 }],
        [{ x: 2.6, y: 1.6 }, { x: 3.25, y: 1.6 }, { x: 3.2, y: 2.4 }],
      ];
      for (const wp of routes[api.slot]) {
        const start = api.time();
        while (api.time() - start < 1.8) {
          remember(api); aim(api); api.intake(true);
          if (goto(api, wp.x, wp.y, 0, { maxSpeed: 2.2, tolerance: 0.15, headingTolerance: 0.3 })) break;
          yield;
        }
      }
      // 3) normal cycling for whatever is left of autonomous
      while (true) { cycle(api); yield; }
    },
    teleop(api) {
      if (api.remaining() < TUNE.climbAt && api.slot !== 2) climb(api);
      else cycle(api);
    },
  };
}
