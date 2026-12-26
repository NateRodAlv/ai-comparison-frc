const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export default function createController() {
  const TUNE = {
    fireZone: 4.55,
    maxShotRange: 5.6,
    collectMemory: 3.2,
    returnWith: 4,
    climbAt: 16
  };

  // One robot owns each alliance-side staged ORE lane. After its local
  // preload-stage pickup it transitions into the matching midfield sweep.
  const AUTO_ORE = [
    [{ x: 3.0, y: 5.0 }],
    [{ x: 3.0, y: 3.0 }],
    [{ x: 3.0, y: 1.6 }]
  ];

  // Separate sweep lanes reduce same-alliance target contention.
  const SWEEP = [
    [{ x: 7.75, y: 6.1 }, { x: 8.25, y: 6.1 }, { x: 8.75, y: 5.3 }, { x: 7.75, y: 6.9 }, { x: 8.25, y: 5.3 }],
    [{ x: 7.75, y: 3.7 }, { x: 8.25, y: 4.5 }, { x: 8.75, y: 3.7 }, { x: 7.75, y: 2.9 }, { x: 8.25, y: 4.5 }],
    [{ x: 7.75, y: 2.1 }, { x: 8.25, y: 2.9 }, { x: 8.75, y: 2.1 }, { x: 7.75, y: 1.3 }, { x: 8.25, y: 2.9 }]
  ];

  let oreMemory = [];
  let failedTargets = [];
  let oreTarget = null;
  let sweepIndex = 0;
  let nextFeedAt = 0;
  let lastPosition = null;
  let lastProgressTime = 0;
  let escapeUntil = 0;
  let escapeVector = { x: -1, y: 0 };
  let lastOre = -1;
  let lastSnapshot = -1;

  function updateOreMemory(api) {
    const now = api.time();
    const p = api.pose();
    for (const d of api.vision.detections('ore')) {
      if (!d.onGround || d.age > 0.5 || d.distance > 6.5) continue;
      if (d.x < 0.8 || d.x > 10.2 || d.y < 0.35 || d.y > 7.75) continue;
      if (d.x < 1.15 && Math.abs(d.y - api.field.furnace.y) < 0.7) continue;

      const old = oreMemory.find((m) => dist(m, d) < 0.32);
      if (old) {
        old.x = d.x;
        old.y = d.y;
        old.t = now - d.age;
        old.area = d.area;
      } else {
        oreMemory.push({ x: d.x, y: d.y, t: now - d.age, area: d.area });
      }
    }

    oreMemory = oreMemory.filter((m) =>
      now - m.t < TUNE.collectMemory && dist(m, p) > 0.42
    );
    if (oreMemory.length > 60) oreMemory = oreMemory.slice(oreMemory.length - 60);
    failedTargets = failedTargets.filter((m) => now - m.t < 6.5);
  }

  function chooseOre(api) {
    const p = api.pose();
    const oreCount = api.sensors().ore;
    const lane = [6.0, 4.05, 2.1][api.slot];
    const allies = api.vision.detections('robot')
      .filter((r) => r.team === 'ally' && r.age < 0.55);

    let best = null;
    let bestCost = Infinity;
    for (const m of oreMemory) {
      if (failedTargets.some((q) => dist(q, m) < 0.65)) continue;
      const d = dist(p, m);
      let cost = d + 0.16 * Math.abs(m.y - lane);
      cost += 0.62 * Math.max(0, m.x - TUNE.fireZone);

      // Once the hopper has a useful load, prefer targets that do not
      // pull the robot even farther away from its own launch area.
      if (oreCount > 0) cost += 0.20 * Math.max(0, m.x - p.x);
      if (oreCount >= 3) cost += 0.18 * Math.max(0, m.x - 4.2);

      const neighbours = oreMemory.filter((q) => q !== m && dist(q, m) < 0.85).length;
      cost -= Math.min(0.85, neighbours * 0.28);
      if (allies.some((a) => dist(a, m) < 1.1 && dist(a, m) < d - 0.3)) cost += 1.5;
      if (oreTarget && dist(oreTarget, m) < 0.4) cost -= 0.48;

      if (cost < bestCost) {
        bestCost = cost;
        best = m;
      }
    }
    return best;
  }

  // Check the full ball path through the ANVIL's bounding volume, not only
  // whether the final goal coordinates are visible from the shooter.
  function clearsAnvil(api, p, dx, dy, shot) {
    const a = api.field.anvil;
    const d = Math.hypot(dx, dy);
    if (d < 0.05) return true;

    const th = shot.hoodDeg * Math.PI / 180;
    const horizontal = shot.speed * Math.cos(th);
    if (horizontal <= 0.05) return false;

    for (let r = 0.06; r < d; r += 0.06) {
      const x = p.x + dx / d * r;
      const y = p.y + dy / d * r;
      if (Math.abs(x - a.x) <= a.halfX + 0.13 &&
          Math.abs(y - a.y) <= a.halfY + 0.13) {
        const z = api.robot.shooter.exitHeight + r * Math.tan(th)
          - 9.81 * r * r / (2 * horizontal * horizontal);
        if (z < a.h + 0.17) return false;
      }
    }
    return true;
  }

  function aim(api) {
    const p = api.pose();
    const v = api.velocity();
    const s = api.sensors();
    const f = api.field.furnace;
    const rawX = f.x - p.x;
    const rawY = f.y - p.y;
    const rawDistance = Math.hypot(rawX, rawY);
    let solution = null;

    // The 4.5-inch dual wheels retain launch-speed margin. Test several
    // trajectories and choose the first descending shot that clears the rack.
    for (const hood of [null, 62, 66, 70, 74, 76]) {
      const opts = hood == null ? {} : { hoodDeg: hood };
      let shot = api.solveShot(rawDistance, opts);
      if (!shot) continue;

      let dx = rawX;
      let dy = rawY;
      for (let i = 0; i < 2; i++) {
        dx = rawX - v.vx * shot.timeOfFlight;
        dy = rawY - v.vy * shot.timeOfFlight;
        shot = api.solveShot(Math.hypot(dx, dy), opts);
        if (!shot) break;
      }

      if (shot && shot.descending && clearsAnvil(api, p, dx, dy, shot)) {
        solution = { shot, dx, dy };
        break;
      }
    }

    if (!solution) {
      api.shooter(s.ore > 0 ? 2200 : 0);
      return { valid: false, needsTurn: false, available: false };
    }

    const { shot, dx, dy } = solution;
    const bearing = Math.atan2(dy, dx);
    // 355 degrees leaves only a small cable-safe sector; the chassis trims
    // the remaining angle instead of pausing for a large turret reorientation.
    const half = api.robot.shooter.turretRange / 2 - 0.025;
    const rawTurret = wrap(bearing - p.heading);
    const turret = clamp(rawTurret, -half, half);
    api.shooter(shot.rpm, shot.hoodDeg, turret);

    const turretCanReach = Math.abs(rawTurret) <= half;
    if (!turretCanReach && s.ore > 0) {
      const desiredHeading = wrap(bearing - Math.sign(rawTurret) * (half - 0.05));
      const headingError = wrap(desiredHeading - p.heading);
      api.drive(0, 0, clamp(headingError * 3.5, -api.robot.maxOmega, api.robot.maxOmega));
      return { valid: false, needsTurn: true, available: true };
    }

    const inLaunchZone = p.x < TUNE.fireZone;
    const goodRange = rawDistance > 1.25 && rawDistance < TUNE.maxShotRange;
    const pathValid = inLaunchZone && goodRange && turretCanReach;
    const speed = Math.hypot(v.vx, v.vy);
    const stable = speed < (rawDistance > 4.2 ? 1.2 : 2.2) && Math.abs(v.omega) < 1.9;
    const rpmReady = Math.abs(s.rpm - shot.rpm) < Math.max(70, shot.rpm * 0.03);
    const hoodReady = Math.abs(s.hoodDeg - shot.hoodDeg) < 1.5;
    const turretReady = Math.abs(wrap(turret - s.turret)) < 0.045;

    if (s.ore > 0 && api.time() >= nextFeedAt && pathValid &&
        stable && rpmReady && hoodReady && turretReady) {
      api.feed();
      nextFeedAt = api.time() + 0.13;
    }
    return { valid: pathValid, needsTurn: false, available: true };
  }

  function unstuck(api, target = null) {
    const p = api.pose();
    const v = api.velocity();
    const now = api.time();

    if (now < escapeUntil) {
      api.drive(escapeVector.x, escapeVector.y, 0);
      return true;
    }
    if (!lastPosition) {
      lastPosition = p;
      lastProgressTime = now;
    }
    if (dist(p, lastPosition) > 0.10 || Math.hypot(v.vx, v.vy) > 0.25) {
      lastPosition = p;
      lastProgressTime = now;
    }
    if (now - lastProgressTime > 0.85) {
      if (target) failedTargets.push({ x: target.x, y: target.y, t: now });
      const away = target
        ? Math.atan2(p.y - target.y, p.x - target.x)
        : api.random() * Math.PI * 2;
      escapeVector = { x: Math.cos(away) * 1.15, y: Math.sin(away) * 1.15 };
      escapeUntil = now + 0.36;
      lastPosition = null;
      oreTarget = null;
      api.log('stuck recovery');
      return true;
    }
    return false;
  }

  function collectAt(api, target) {
    const p = api.pose();
    const s = api.sensors();
    const d = dist(target, p);

    api.intake(s.ore < api.robot.oreCapacity);
    if (unstuck(api, target)) return;

    // Use the center opening for middle-lane targets and the outer gate
    // lanes for the top/bottom rows; the 23-inch chassis clears the beams.
    if (target.x > 6.2 && p.x < 6.2) {
      let gate;
      if (target.y > 5.1) gate = { x: 6.35, y: 7.15 };
      else if (target.y < 2.85) gate = { x: 6.35, y: 0.99 };
      else gate = { x: 6.35, y: clamp(target.y, 3.0, 5.1) };
      if (dist(p, gate) > 0.34) {
        api.navigate(gate.x, gate.y, null, {
          maxSpeed: 2.9,
          tolerance: 0.14,
          headingTolerance: 0.14
        });
        return;
      }
    }

    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const face = Math.atan2(dy, dx);
    const approachX = target.x - Math.cos(face) * 0.45;
    const approachY = target.y - Math.sin(face) * 0.45;

    if (d > 1.05) {
      api.navigate(approachX, approachY, face, {
        maxSpeed: 2.9,
        tolerance: 0.13,
        headingTolerance: 0.14
      });
    } else {
      const err = wrap(face - p.heading);
      const pass = {
        x: target.x + Math.cos(face) * 0.32,
        y: target.y + Math.sin(face) * 0.32
      };
      // Cross the ball with a short, controlled run rather than crawling
      // forward at a fixed low speed after the approach waypoint.
      api.driveTo(pass.x, pass.y, face, {
        maxSpeed: Math.abs(err) > 0.72 ? 0.9 : 2.5,
        tolerance: 0.10,
        headingTolerance: 0.13
      });
    }
  }

  function collectOre(api) {
    const p = api.pose();
    const target = chooseOre(api);
    if (target && dist(target, p) < 7.2) {
      oreTarget = target;
      collectAt(api, target);
      return;
    }

    oreTarget = null;
    const route = SWEEP[Math.min(2, Math.max(0, api.slot))];
    const point = route[sweepIndex % route.length];
    if (unstuck(api)) return;

    if (api.navigate(point.x, point.y, null, {
      maxSpeed: 2.9,
      tolerance: 0.24
    })) {
      sweepIndex++;
    } else if (dist(point, p) < 0.65) {
      api.drive(0, 0, 0.65);
    }
  }

  function returnToLaunchLane(api) {
    const s = api.sensors();
    const p = api.pose();
    const shotLane = clamp(p.y, 2.75, 5.35);
    api.intake(s.ore < api.robot.oreCapacity);

    // Return to a clear, variable-y launch lane. The turret, not the chassis,
    // handles final FURNACE alignment, so there is no fixed-heading stop.
    const arrived = api.navigate(3.3, shotLane, null, {
      maxSpeed: 2.9,
      tolerance: 0.14,
      headingTolerance: 0.2
    });
    if (arrived) api.drive(0, 0, 0);
  }

  function cycle(api) {
    const s = api.sensors();
    const p = api.pose();
    api.limitAccel(Math.min(12.0, s.safeAccel * 0.97));
    updateOreMemory(api);
    api.intake(s.ore < api.robot.oreCapacity);

    const shot = aim(api);
    if (s.ore > 0 && shot.needsTurn) return;

    const target = chooseOre(api);
    const targetDistance = target ? dist(target, p) : Infinity;
    const inLaunchZone = p.x < TUNE.fireZone;
    // Outside the launch zone, a nearby midfield piece may be worth a
    // quick pickup before returning. Inside it, only short same-zone detours
    // are allowed so carried ORE is not stranded while a distant target is chased.
    const hasNearbyTarget = target && targetDistance < 2.4;
    const hasNearbyLaunchTarget = target &&
      target.x < TUNE.fireZone && targetDistance < 2.0;
    const autonomous = api.phase() === 'auto';

    if (s.ore >= api.robot.oreCapacity) {
      if (inLaunchZone && shot.valid) api.drive(0, 0, 0);
      else returnToLaunchLane(api);
      return;
    }

    // In teleop, return when the load is useful and no nearby pickup remains.
    // During autonomous, continue through the assigned midfield lane until
    // four ORE are held; the shorter clock makes abandoning a lane expensive.
    if (s.ore > 0 && !inLaunchZone &&
        (s.ore >= TUNE.returnWith || !hasNearbyTarget)) {
      returnToLaunchLane(api);
      return;
    }

    if (s.ore > 0 && inLaunchZone && !hasNearbyLaunchTarget) {
      // In the launch zone, only collect-and-shoot when the next pickup is a
      // short detour wholly inside the launch zone. Otherwise finish the
      // shots already loaded.
      if (shot.valid) api.drive(0, 0, 0);
      else returnToLaunchLane(api);
      return;
    }

    collectOre(api);
  }

  function endgame(api) {
    const s = api.sensors();
    const rig = api.field.rig;
    api.limitAccel(Math.min(12.0, s.safeAccel * 0.97));
    api.intake(false);
    api.shooter(0);

    if (s.climbing) {
      api.climb(2);
      return;
    }

    const offset = api.slot === 0 ? 0.52 : -0.52;
    const arrived = api.navigate(rig.x + 0.1, rig.y + offset, 0, {
      maxSpeed: 2.9,
      tolerance: 0.14,
      headingTolerance: 0.14
    });
    const v = api.velocity();
    if (s.inRigZone && (arrived || Math.hypot(v.vx, v.vy) < 0.36) &&
        Math.hypot(v.vx, v.vy) < 0.36) {
      api.climb(2);
    }
  }

  return {
    *auto(api) {
      // Score the preload immediately from the assigned start pose.
      const preloadDeadline = api.time() + 2.6;
      while (api.time() < preloadDeadline && api.sensors().ore > 0) {
        api.intake(false);
        aim(api);
        api.drive(0, 0, 0);
        yield;
      }

      // Each starting slot has its own staged ORE target. Do not send two
      // alliance robots to the same center-lane piece during autonomous.
      const staged = AUTO_ORE[Math.min(2, Math.max(0, api.slot))][0];
      const stagedDeadline = Math.min(6.3, api.time() + 2.5);
      while (api.time() < stagedDeadline && api.sensors().ore < api.robot.oreCapacity) {
        updateOreMemory(api);
        const p = api.pose();
        const seen = chooseOre(api);
        const local = seen && seen.x < 4.8 && dist(seen, p) < 3.4 ? seen : null;
        api.intake(true);
        aim(api);
        collectAt(api, local || staged);
        yield;
      }

      // After taking its assigned preload-side piece, each robot works its
      // own upper, center, or lower midfield sweep. Auto mode keeps exploring
      // with a partial load and returns at four ORE instead of abandoning it.
      while (api.time() < 14.7) {
        cycle(api);
        yield;
      }
      api.intake(false);
    },

    teleop(api) {
      const s = api.sensors();
      if (s.ore > lastOre) {
        oreTarget = null;
        api.log(`ORE_ACQUIRED count=${s.ore} t=${api.time().toFixed(1)}`);
      }
      lastOre = s.ore;

      if (api.slot !== 2 && api.remaining() < TUNE.climbAt) {
        endgame(api);
        return;
      }
      if (api.slot === 2 && api.remaining() < 5) {
        api.intake(false);
        api.shooter(0);
        api.drive(0, 0, 0);
        return;
      }

      cycle(api);
      if (Math.floor(api.time() / 10) > lastSnapshot) {
        lastSnapshot = Math.floor(api.time() / 10);
        const now = api.sensors();
        api.log(`STATE t=${api.time().toFixed(1)} ore=${now.ore} x=${api.pose().x.toFixed(2)} y=${api.pose().y.toFixed(2)}`);
      }
    }
  };
}
