const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export default function createController() {
  const SHOT_SPOT = { x: 3.25, y: 4.05, heading: Math.PI };
  const AUTO_ORE = [
    { x: 3.0, y: 5.0 },
    { x: 3.0, y: 3.0 },
    { x: 3.0, y: 3.0 }
  ];
  const SWEEP = [
    [{ x: 7.45, y: 4.9 }, { x: 8.25, y: 4.55 }, { x: 7.7, y: 3.65 }, { x: 6.9, y: 4.65 }],
    [{ x: 7.45, y: 4.05 }, { x: 8.25, y: 4.55 }, { x: 7.7, y: 3.25 }, { x: 6.9, y: 4.65 }],
    [{ x: 7.45, y: 3.25 }, { x: 8.25, y: 3.8 }, { x: 7.7, y: 4.7 }, { x: 6.9, y: 3.65 }]
  ];

  let oreMemory = [];
  let failedTargets = [];
  let oreTarget = null;
  let targetSince = 0;
  let sweepIndex = 0;
  let nextFeedAt = 0;
  let lastPosition = null;
  let lastProgressTime = 0;
  let escapeUntil = 0;
  let escapeVector = { x: -1, y: 0 };
  let lastShotLog = -100;
  let lastSnapshot = -1;
  let lastOre = -1;

  function updateOreMemory(api) {
    const now = api.time();
    const p = api.pose();
    for (const d of api.vision.detections('ore')) {
      if (!d.onGround || d.age > 0.45 || d.distance > 7.5) continue;
      // Keep valid detections from the full field. Far-side edge targets
      // are reachable after the controller deliberately crosses the matching
      // gate lane; the route planner must not treat them as direct approaches.
      if (d.x < 0.8 || d.x > 10.2 || d.y < 0.55 || d.y > 7.55) continue;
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
    oreMemory = oreMemory.filter((m) => now - m.t < 3.0 && dist(m, p) > 0.42);
    if (oreMemory.length > 60) oreMemory = oreMemory.slice(oreMemory.length - 60);
    failedTargets = failedTargets.filter((m) => now - m.t < 7.0);
  }

  function chooseOre(api) {
    const p = api.pose();
    const oreCount = api.sensors().ore;
    const lane = [4.8, 4.05, 3.3][api.slot];
    const allies = api.vision.detections('robot').filter((r) => r.team === 'ally' && r.age < 0.4);
    let best = null;
    let bestCost = Infinity;
    for (const m of oreMemory) {
      if (failedTargets.some((q) => dist(q, m) < 0.65)) continue;
      const d = dist(p, m);
      let cost = d + 0.19 * Math.abs(m.y - lane);
      cost += 0.55 * Math.max(0, m.x - 4.4);
      if (oreCount > 0) cost += 0.15 * Math.max(0, m.x - p.x);
      if (oreMemory.some((q) => q !== m && dist(q, m) < 0.85)) cost -= 0.62;
      cost += 0.12 * Math.max(0, Math.abs(m.y - lane) - 1.3);
      if (allies.some((a) => dist(a, m) < 1.1 && dist(a, m) < d - 0.25)) cost += 1.35;
      if (oreTarget && dist(oreTarget, m) < 0.4) cost -= 0.5;
      if (cost < bestCost) {
        bestCost = cost;
        best = m;
      }
    }
    return best;
  }

  function clearsAnvil(api, p, dx, dy, shot) {
    const a = api.field.anvil;
    const d = Math.hypot(dx, dy);
    if (d < 0.05) return true;
    const th = shot.hoodDeg * Math.PI / 180;
    const horizontal = shot.speed * Math.cos(th);
    if (horizontal <= 0.05) return false;
    for (let r = 0.08; r < d; r += 0.08) {
      const x = p.x + dx / d * r;
      const y = p.y + dy / d * r;
      if (Math.abs(x - a.x) <= a.halfX + 0.16 && Math.abs(y - a.y) <= a.halfY + 0.16) {
        const z = api.robot.shooter.exitHeight + r * Math.tan(th)
          - 9.81 * r * r / (2 * horizontal * horizontal);
        if (z < a.h + 0.16) return false;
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

    // This larger dual-wheel package can use a high arc over the ANVIL,
    // while near-side shots select flatter solutions to preserve feed speed.
    for (const hood of [null, 62, 68, 72, 76]) {
      const opts = hood == null ? {} : { hoodDeg: hood };
      let shot = api.solveShot(rawDistance, opts);
      if (!shot) continue;
      let dx = rawX, dy = rawY;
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
      api.shooter(s.ore > 0 ? 2100 : 0);
      return { valid: false, needsTurn: false, available: false };
    }

    const { shot, dx, dy } = solution;
    const bearing = Math.atan2(dy, dx);
    const half = api.robot.shooter.turretRange / 2 - 0.08;
    const rawTurret = wrap(bearing - p.heading);
    const turret = clamp(rawTurret, -half, half);
    api.shooter(shot.rpm, shot.hoodDeg, turret);

    const turretCanReach = Math.abs(rawTurret) < half - 0.04;
    if (!turretCanReach && s.ore > 0) {
      // The 300-degree turret leaves a 60-degree rear sector. Use the
      // swerve chassis to bring that last sector into the turret's working arc.
      const desiredHeading = wrap(bearing - Math.sign(rawTurret) * (half - 0.13));
      const headingError = wrap(desiredHeading - p.heading);
      api.drive(0, 0, clamp(headingError * 3.2, -api.robot.maxOmega, api.robot.maxOmega));
      return { valid: false, needsTurn: true, available: true };
    }

    const inLaunchZone = p.x < 5.42;
    const goodRange = rawDistance > 1.25 && rawDistance < 5.7;
    const pathValid = inLaunchZone && goodRange && turretCanReach;
    const velocity = Math.hypot(v.vx, v.vy);
    const stable = velocity < (rawDistance > 4.2 ? 1.2 : 2.1) && Math.abs(v.omega) < 1.8;
    const rpmReady = Math.abs(s.rpm - shot.rpm) < Math.max(70, shot.rpm * 0.035);
    const hoodReady = Math.abs(s.hoodDeg - shot.hoodDeg) < 1.5;
    const turretReady = Math.abs(wrap(turret - s.turret)) < 0.05;

    if (s.ore > 0 && api.time() >= nextFeedAt && pathValid
        && stable && rpmReady && hoodReady && turretReady) {
      api.feed();
      nextFeedAt = api.time() + 0.14;
      if (api.time() - lastShotLog > 0.8) {
        lastShotLog = api.time();
        api.log(`FIRE x=${p.x.toFixed(2)} d=${rawDistance.toFixed(2)} hood=${shot.hoodDeg.toFixed(1)} rpm=${Math.round(shot.rpm)} turret=${turret.toFixed(2)}`);
      }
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
    if (dist(p, lastPosition) > 0.11 || Math.hypot(v.vx, v.vy) > 0.25) {
      lastPosition = p;
      lastProgressTime = now;
    }
    if (now - lastProgressTime > 0.95) {
      if (target) failedTargets.push({ x: target.x, y: target.y, t: now });
      const away = target ? Math.atan2(p.y - target.y, p.x - target.x) : api.random() * Math.PI * 2;
      escapeVector = { x: Math.cos(away) * 1.0, y: Math.sin(away) * 1.0 };
      escapeUntil = now + 0.38;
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

    // The divider's upper and lower walls leave only narrow gate approaches
    // once the chassis bumper radius is included. Cross from the alliance
    // side at a clear outer lane, then pursue the piece on the far side.
    if (target.x > 6.2 && p.x < 6.2) {
      let gate;
      if (target.y > 5.1) gate = { x: 6.35, y: 7.15 };
      else if (target.y < 2.85) gate = { x: 6.35, y: 0.99 };
      else gate = { x: 6.35, y: clamp(target.y, 3.1, 5.0) };
      if (dist(p, gate) > 0.34) {
        api.navigate(gate.x, gate.y, null, {
          maxSpeed: 2.8,
          tolerance: 0.14,
          headingTolerance: 0.14
        });
        return;
      }
    }

    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const face = Math.atan2(dy, dx);
    const approachX = target.x - Math.cos(face) * 0.5;
    const approachY = target.y - Math.sin(face) * 0.5;
    if (d > 1.0) {
      api.navigate(approachX, approachY, face, {
        maxSpeed: 2.8,
        tolerance: 0.13,
        headingTolerance: 0.14
      });
    } else {
      const err = wrap(face - p.heading);
      api.drive(Math.cos(face) * 0.98, Math.sin(face) * 0.98,
        clamp(err * 3.8, -api.robot.maxOmega, api.robot.maxOmega));
    }
  }

  function collectOre(api) {
    const p = api.pose();
    const target = chooseOre(api);
    if (target && dist(target, p) < 7.5) {
      oreTarget = target;
      collectAt(api, target);
      return;
    }
    oreTarget = null;
    const route = SWEEP[Math.min(2, Math.max(0, api.slot))];
    const point = route[sweepIndex % route.length];
    if (unstuck(api)) return;
    if (api.navigate(point.x, point.y, null, { maxSpeed: 2.8, tolerance: 0.24 })) {
      sweepIndex++;
    } else if (dist(point, p) < 0.65) {
      api.drive(0, 0, 0.7);
    }
  }

  function returnToShotSpot(api) {
    api.intake(api.sensors().ore < api.robot.oreCapacity);
    const p = api.pose();
    const arrived = api.navigate(SHOT_SPOT.x, SHOT_SPOT.y, SHOT_SPOT.heading, {
      maxSpeed: 2.8,
      tolerance: 0.12,
      headingTolerance: 0.10
    });
    if (arrived || dist(p, SHOT_SPOT) < 0.18) api.drive(0, 0, 0);
  }

  function cycle(api) {
    const s = api.sensors();
    const p = api.pose();
    api.limitAccel(Math.min(5.5, s.safeAccel));
    updateOreMemory(api);
    api.intake(s.ore < api.robot.oreCapacity);

    const shot = aim(api);
    if (s.ore > 0 && shot.needsTurn) return;

    const target = chooseOre(api);
    const targetDistance = target ? dist(target, p) : Infinity;
    const shouldReturn = s.ore > 0 && (
      s.ore >= Math.min(4, api.robot.oreCapacity) ||
      (!target || targetDistance > 2.35) && p.x > 5.15 ||
      !shot.valid && p.x < 5.42 && (!target || targetDistance > 1.8)
    );

    if (shouldReturn) {
      returnToShotSpot(api);
      return;
    }

    if (s.ore < api.robot.oreCapacity) {
      collectOre(api);
      return;
    }
    returnToShotSpot(api);
  }

  function endgame(api) {
    const s = api.sensors();
    const rig = api.field.rig;
    api.intake(false);
    api.shooter(0);
    if (s.climbing) {
      api.climb(2);
      return;
    }
    const offset = [0.45, 0, -0.45][api.slot];
    const arrived = api.navigate(rig.x + 0.1, rig.y + offset, 0, {
      maxSpeed: 2.1,
      tolerance: 0.14,
      headingTolerance: 0.14
    });
    const v = api.velocity();
    if ((arrived || s.inRigZone) && s.inRigZone && Math.hypot(v.vx, v.vy) < 0.36) {
      api.climb(2);
    }
  }

  return {
    *auto(api) {
      const stationDeadline = api.time() + 3.4;
      while (api.time() < stationDeadline && api.sensors().ore > 0) {
        api.intake(false);
        const arrived = api.navigate(SHOT_SPOT.x, SHOT_SPOT.y, SHOT_SPOT.heading, {
          maxSpeed: 2.4,
          tolerance: 0.12,
          headingTolerance: 0.10
        });
        api.shooter(2600);
        if (arrived) {
          aim(api);
          api.drive(0, 0, 0);
        }
        yield;
      }

      const staged = AUTO_ORE[Math.min(2, Math.max(0, api.slot))];
      const pickupDeadline = Math.min(10.2, api.time() + 3.2);
      while (api.time() < pickupDeadline && api.sensors().ore < 3) {
        updateOreMemory(api);
        collectAt(api, staged);
        aim(api);
        yield;
      }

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
      if (api.remaining() < 14) {
        endgame(api);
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
