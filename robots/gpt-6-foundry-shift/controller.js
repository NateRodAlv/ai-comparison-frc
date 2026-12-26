const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export default function createController() {
  const SHOT_SPOT = { x: 3.18, y: 4.05, heading: Math.PI };
  const SLOT_ORDER = [6, 7, 3, 4, 0, 1, 8, 5, 2];
  const CRATE_FALLBACK = [
    { x: 6.6, y: 4.05 },
    { x: 6.6, y: 2.6 },
    { x: 6.6, y: 5.5 },
    { x: 7.2, y: 0.55 }
  ];
  const ORE_SWEEPS = [
    [{ x: 7.6, y: 5.3 }, { x: 8.35, y: 4.5 }, { x: 8.6, y: 6.2 }, { x: 6.8, y: 5.0 }],
    [{ x: 7.6, y: 3.7 }, { x: 8.35, y: 4.5 }, { x: 8.6, y: 2.4 }, { x: 6.8, y: 3.2 }],
    [{ x: 7.6, y: 2.7 }, { x: 8.35, y: 3.5 }, { x: 8.6, y: 1.7 }, { x: 6.8, y: 2.4 }]
  ];

  let oreMemory = [];
  let crateMemory = [];
  let oreTarget = null;
  let crateTarget = null;
  let oreSweep = 0;
  let crateSweep = 0;
  let targetSince = 0;
  let lastOre = -1;
  let nextFeedAt = 0;
  let stuckTime = 0;
  let escapeUntil = 0;
  let escapeVector = { x: 0, y: 0 };
  let lastPosition = null;
  let lastProgressTime = 0;
  let lastPlacedCount = 0;
  let lastHasCrate = false;
  let lastNoShotLog = -100;
  let lastShotLog = -100;
  let lastSnapshot = -1;
  let activeTask = '';
  let autoCrateAttempted = false;

  function logTask(api, label) {
    if (activeTask !== label) {
      activeTask = label;
      api.log(`TASK ${label} t=${api.time().toFixed(1)}`);
    }
  }

  function updateMemory(api, type) {
    const now = api.time();
    const p = api.pose();
    let memory = type === 'ore' ? oreMemory : crateMemory;
    const detections = api.vision.detections(type);
    for (const d of detections) {
      if (!d.onGround || d.age > 0.45 || d.distance > 7.5) continue;
      // Stay in the central divider corridor. Edge-lane targets tempt the
      // bumper envelope into the adjacent divider walls and cost more time
      // in stuck recovery than they are worth for this compact hybrid robot.
      if (type === 'ore' && (d.x < 0.8 || d.x > 10.2 || d.y < 2.9 || d.y > 5.2)) continue;
      if (type === 'crate' && (d.x < 5.7 || d.x > 8.6 || d.y < 0.05 || d.y > 6.0)) continue;
      const old = memory.find((m) => dist(m, d) < 0.34);
      if (old) {
        old.x = d.x;
        old.y = d.y;
        old.t = now - d.age;
        old.area = d.area;
      } else {
        memory.push({ x: d.x, y: d.y, t: now - d.age, area: d.area });
      }
    }
    memory = memory.filter((m) => now - m.t < 3.2 && dist(m, p) > 0.42);
    if (memory.length > 48) memory = memory.slice(memory.length - 48);
    if (type === 'ore') oreMemory = memory;
    else crateMemory = memory;
  }

  function chooseMemoryTarget(api, type) {
    const p = api.pose();
    const slotLane = [5.6, 4.05, 2.5][api.slot];
    const allies = api.vision.detections('robot').filter((r) => r.team === 'ally' && r.age < 0.4);
    const memory = type === 'ore' ? oreMemory : crateMemory;
    let best = null;
    let bestCost = Infinity;
    for (const m of memory) {
      const d = dist(p, m);
      let cost = d + 0.22 * Math.abs(m.y - slotLane);
      if (type === 'ore') {
        cost += 0.34 * Math.max(0, m.x - 4.2);
        if (oreMemory.some((q) => q !== m && dist(q, m) < 0.85)) cost -= 0.42;
      } else {
        cost += 0.12 * Math.max(0, m.x - 6.7);
      }
      if (allies.some((a) => dist(a, m) < 1.1 && dist(a, m) < d - 0.25)) cost += 1.5;
      const keep = type === 'ore' ? oreTarget : crateTarget;
      if (keep && dist(keep, m) < 0.4) cost -= 0.45;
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
      if (Math.abs(x - a.x) <= a.halfX + 0.12 && Math.abs(y - a.y) <= a.halfY + 0.12) {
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

    // Test multiple trajectories. Near-side launches can use a flatter shot;
    // launches from midfield must clear the ANVIL, including the ORE radius.
    for (const hood of [50, 56, 62, 67, 71, 75]) {
      const opts = { hoodDeg: hood };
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
      api.shooter(s.ore > 0 ? 2400 : 0);
      if (api.time() - lastNoShotLog > 3) {
        lastNoShotLog = api.time();
        api.log(`NO_SOLUTION x=${p.x.toFixed(2)} y=${p.y.toFixed(2)} d=${rawDistance.toFixed(2)} ore=${s.ore}`);
      }
      return false;
    }

    const { shot, dx, dy } = solution;
    const bearing = Math.atan2(dy, dx);
    const turretHalf = api.robot.shooter.turretRange / 2 - 0.07;
    const rawTurret = wrap(bearing - p.heading);
    const turret = clamp(rawTurret, -turretHalf, turretHalf);
    api.shooter(s.ore > 0 ? shot.rpm : 2300, shot.hoodDeg, turret);

    const velocity = Math.hypot(v.vx, v.vy);
    const inLaunchZone = p.x < 5.42;
    const goodRange = rawDistance > 1.3 && rawDistance < 5.6;
    const turretCanReach = Math.abs(rawTurret) < turretHalf - 0.02;
    const stableEnough = velocity < (rawDistance > 4 ? 1.2 : 2.2) && Math.abs(v.omega) < 2.0;
    const rpmReady = Math.abs(s.rpm - shot.rpm) < Math.max(65, shot.rpm * 0.035);
    const hoodReady = Math.abs(s.hoodDeg - shot.hoodDeg) < 1.5;
    const turretReady = Math.abs(wrap(turret - s.turret)) < 0.045;

    const shotPathValid = inLaunchZone && goodRange && turretCanReach;
    if (s.ore > 0 && api.time() >= nextFeedAt && shotPathValid
        && stableEnough && rpmReady && hoodReady && turretReady) {
      api.feed();
      nextFeedAt = api.time() + 0.24;
      if (api.time() - lastShotLog > 0.9) {
        lastShotLog = api.time();
        api.log(`FIRE x=${p.x.toFixed(2)} d=${rawDistance.toFixed(2)} hood=${shot.hoodDeg.toFixed(1)} rpm=${Math.round(shot.rpm)} turret=${turret.toFixed(2)}`);
      }
    }
    return shotPathValid;
  }

  function nextOpenSlot(api) {
    const slots = api.sensors().anvilSlots;
    for (const i of SLOT_ORDER) if (!slots[i]) return i;
    return -1;
  }

  function deliverCrate(api) {
    const s = api.sensors();
    const p = api.pose();
    const a = api.field.anvil;
    const R = api.robot;
    const slot = nextOpenSlot(api);
    if (slot < 0) {
      api.elevator(0.3);
      api.intake(false);
      api.drive(0, 0, 0);
      return false;
    }

    const levelIndex = Math.floor(slot / 3);
    const colIndex = slot % 3;
    const level = a.levels[levelIndex];
    const y = a.y + a.cols[colIndex];
    const x = a.scoringX - R.length / 2 - R.elevator.reach;
    const d = Math.hypot(x - p.x, y - p.y);
    api.intake(s.ore < R.oreCapacity);

    if (d > 1.0) {
      api.elevator(0.3);
      api.navigate(x, y, Math.PI, { maxSpeed: 2.4, tolerance: 0.12, headingTolerance: 0.12 });
      return false;
    }

    api.elevator(level);
    const arrived = api.navigate(x, y, 0, {
      maxSpeed: 1.25,
      tolerance: 0.075,
      headingTolerance: 0.055
    });
    const v = api.velocity();
    const aligned = Math.abs(x - p.x) < 0.09 && Math.abs(y - p.y) < 0.09
      && Math.abs(p.heading) < 0.07;
    const stopped = Math.hypot(v.vx, v.vy) < 0.24 && Math.abs(v.omega) < 0.2;
    const liftReady = Math.abs(s.elevatorHeight - level) < 0.065;

    if ((arrived || aligned) && aligned && stopped && liftReady) {
      api.log(`PLACE_REQUEST slot=${slot} level=${level.toFixed(2)} x=${p.x.toFixed(2)} y=${p.y.toFixed(2)}`);
      api.place();
      return true;
    }
    return false;
  }

  function unstuck(api, wantsToMove) {
    const p = api.pose();
    const v = api.velocity();
    const now = api.time();
    if (now < escapeUntil) {
      api.drive(escapeVector.x, escapeVector.y, 0);
      return true;
    }
    if (!wantsToMove) {
      stuckTime = 0;
      lastPosition = p;
      lastProgressTime = now;
      return false;
    }
    if (!lastPosition) {
      lastPosition = p;
      lastProgressTime = now;
    }
    if (dist(p, lastPosition) > 0.12 || Math.hypot(v.vx, v.vy) > 0.25) {
      lastPosition = p;
      lastProgressTime = now;
      stuckTime = 0;
    } else {
      stuckTime = now - lastProgressTime;
    }
    if (stuckTime > 1.15) {
      const angle = api.random() * Math.PI * 2;
      escapeVector = { x: Math.cos(angle) * 1.1, y: Math.sin(angle) * 1.1 };
      escapeUntil = now + 0.42;
      stuckTime = 0;
      lastPosition = null;
      oreTarget = null;
      crateTarget = null;
      api.log('stuck recovery');
      return true;
    }
    return false;
  }

  function collectPiece(api, piece, kind) {
    const s = api.sensors();
    const p = api.pose();
    const beforeOre = s.ore;
    const beforeCrate = s.hasCrate;
    const dx = piece.x - p.x;
    const dy = piece.y - p.y;
    const d = Math.hypot(dx, dy);
    const face = Math.atan2(dy, dx);
    const approachX = piece.x - Math.cos(face) * 0.48;
    const approachY = piece.y - Math.sin(face) * 0.48;

    api.intake(true);
    if (d > 0.72) {
      if (unstuck(api, true)) return false;
      api.navigate(approachX, approachY, face, {
        maxSpeed: kind === 'crate' ? 2.1 : 2.6,
        tolerance: 0.13,
        headingTolerance: 0.12
      });
    } else {
      const err = wrap(face - p.heading);
      if (unstuck(api, d > 0.28)) return false;
      api.drive(Math.cos(face) * 0.72, Math.sin(face) * 0.72,
        clamp(err * 3.8, -api.robot.maxOmega, api.robot.maxOmega));
    }

    const after = api.sensors();
    if (after.ore > beforeOre || (!beforeCrate && after.hasCrate)) {
      if (kind === 'ore') oreTarget = null;
      else crateTarget = null;
      lastPosition = null;
      return true;
    }
    return false;
  }

  function collectOre(api) {
    const p = api.pose();
    updateMemory(api, 'ore');
    let target = oreTarget && api.time() - targetSince < 4
      ? oreMemory.find((m) => dist(m, oreTarget) < 0.42) || oreTarget
      : null;
    if (!target) {
      target = chooseMemoryTarget(api, 'ore');
      targetSince = api.time();
      oreTarget = target;
      if (target) api.log(`ORE_TARGET x=${target.x.toFixed(2)} y=${target.y.toFixed(2)} d=${dist(target,p).toFixed(2)}`);
    }

    if (target && dist(target, p) < 7) {
      collectPiece(api, target, 'ore');
      return;
    }

    oreTarget = null;
    const spots = ORE_SWEEPS[Math.min(2, Math.max(0, api.slot))];
    const g = spots[oreSweep % spots.length];
    if (api.navigate(g.x, g.y, null, { maxSpeed: 2.3, tolerance: 0.28 })) {
      oreSweep++;
    } else if (dist(g, p) < 0.7) {
      api.drive(0, 0, 0.65);
    }
  }

  function collectCrate(api) {
    const p = api.pose();
    updateMemory(api, 'crate');
    let target = crateTarget && api.time() - targetSince < 5
      ? crateMemory.find((m) => dist(m, crateTarget) < 0.45) || crateTarget
      : null;
    if (!target) {
      target = chooseMemoryTarget(api, 'crate');
      targetSince = api.time();
      crateTarget = target;
      if (target) api.log(`CRATE_TARGET x=${target.x.toFixed(2)} y=${target.y.toFixed(2)} d=${dist(target,p).toFixed(2)}`);
    }

    if (target && dist(target, p) < 7) {
      // The divider has a narrow opening. A robot approaching the SUPPLY
      // CHUTE from the alliance wall must first cross at the center opening;
      // otherwise its bumpers overlap the adjacent wall and it gets pinned.
      if (p.x < 6.22) {
        const laneY = clamp(target.y, 3.15, 4.95);
        if (!unstuck(api, true)) {
          api.intake(true);
          api.navigate(6.25, laneY, 0, {
            maxSpeed: 2.2,
            tolerance: 0.14,
            headingTolerance: 0.15
          });
        }
        return;
      }
      collectPiece(api, target, 'crate');
      return;
    }

    const g = CRATE_FALLBACK[crateSweep % CRATE_FALLBACK.length];
    if (p.x < 6.22) {
      const laneY = clamp(g.y, 3.15, 4.95);
      if (api.navigate(6.25, laneY, 0, { maxSpeed: 2.2, tolerance: 0.14, headingTolerance: 0.15 })) {
        crateTarget = null;
      }
    } else if (api.navigate(g.x - 0.42, g.y, 0, { maxSpeed: 2.0, tolerance: 0.22, headingTolerance: 0.2 })) {
      crateSweep++;
      crateTarget = null;
      targetSince = api.time();
    }
  }

  function returnToShotStation(api) {
    const p = api.pose();
    api.elevator(0.3);
    api.intake(api.sensors().ore < api.robot.oreCapacity);
    return api.navigate(SHOT_SPOT.x, SHOT_SPOT.y, SHOT_SPOT.heading, {
      maxSpeed: 2.7,
      tolerance: 0.13,
      headingTolerance: 0.10
    });
  }

  function endgame(api) {
    const s = api.sensors();
    const rig = api.field.rig;
    api.intake(false);
    api.elevator(0.3);
    if (s.climbing) {
      api.climb(1);
      return;
    }
    const offset = [0.48, 0, -0.48][api.slot];
    const arrived = api.navigate(rig.x + 0.12, rig.y + offset, 0, {
      maxSpeed: 2.0,
      tolerance: 0.14,
      headingTolerance: 0.16
    });
    const v = api.velocity();
    if ((arrived || s.inRigZone) && s.inRigZone && Math.hypot(v.vx, v.vy) < 0.36) {
      api.climb(1);
    }
  }

  function scoreAndChoose(api) {
    const s = api.sensors();
    const now = api.time();
    const remaining = api.remaining();
    const placed = s.score.crateLevels.reduce((n, v) => n + v, 0);
    const p = api.pose();

    if (s.hasCrate) {
      logTask(api, 'deliver-crate');
      api.elevator(0.3);
      deliverCrate(api);
      return;
    }

    // The first six placements cover every ANVIL level twice. This enables
    // HEATED FURNACE after four and the ANVIL ranking point after six.
    const needAnvil = placed < 4 && remaining > 34;
    if (needAnvil) {
      logTask(api, 'collect-crate');
      collectCrate(api);
      return;
    }

    const visibleOre = chooseMemoryTarget(api, 'ore');
    const shouldScore = s.ore >= api.robot.oreCapacity
      || (s.ore > 0 && remaining < 42)
      || (s.ore > 0 && p.x > 5.25 && (!visibleOre || dist(p, visibleOre) > 2.2));

    if (shouldScore) {
      logTask(api, 'score-ore');
      const arrived = returnToShotStation(api);
      if (arrived || dist(p, SHOT_SPOT) < 0.28) aim(api);
      return;
    }

    if (s.ore < api.robot.oreCapacity) {
      logTask(api, 'collect-ore');
      collectOre(api);
      return;
    }
    returnToShotStation(api);
  }

  return {
    *auto(api) {
      lastOre = api.sensors().ore;
      lastPlacedCount = 0;
      const preloadDeadline = api.time() + 2.4;
      while (api.time() < preloadDeadline && api.sensors().ore > 0) {
        api.intake(false);
        aim(api);
        api.drive(0, 0, 0);
        yield;
      }

      // Try the staged crate closest to the assigned starting lane, while
      // retaining the option to shoot the preload if it was not ready.
      const crateY = [5.5, 4.05, 2.6][api.slot];
      const crate = { x: 6.6, y: crateY };
      while (api.time() < 10.2 && !api.sensors().hasCrate) {
        aim(api);
        collectPiece(api, crate, 'crate');
        yield;
      }
      while (api.time() < 14.65 && api.sensors().hasCrate) {
        aim(api);
        deliverCrate(api);
        yield;
      }

      // A final safe movement guarantees the leave line if the crate cycle
      // had to be abandoned.
      while (api.time() < 14.7) {
        const p = api.pose();
        aim(api);
        api.intake(api.sensors().ore < api.robot.oreCapacity);
        if (p.x < 4.6) {
          api.navigate(4.8, p.y, Math.PI, { maxSpeed: 1.5 });
        } else {
          api.drive(0, 0, 0);
        }
        yield;
      }
      api.intake(false);
    },

    teleop(api) {
      const s = api.sensors();
      api.limitAccel(Math.min(4.8, s.safeAccel));
      if (s.ore > lastOre) api.log(`ORE_ACQUIRED count=${s.ore} t=${api.time().toFixed(1)}`);
      if (s.hasCrate !== lastHasCrate) api.log(`CRATE_STATE has=${s.hasCrate} t=${api.time().toFixed(1)}`);
      if (Math.floor(api.time() / 10) > lastSnapshot) {
        lastSnapshot = Math.floor(api.time() / 10);
        api.log(`STATE t=${api.time().toFixed(1)} ore=${s.ore} crate=${s.hasCrate} placed=${s.score.crateLevels.reduce((n,v)=>n+v,0)} x=${api.pose().x.toFixed(2)} y=${api.pose().y.toFixed(2)}`);
      }
      lastHasCrate = s.hasCrate;
      if (s.ore > lastOre) {
        oreTarget = null;
        targetSince = api.time();
      }
      lastOre = s.ore;

      if (api.remaining() < 17) {
        endgame(api);
        return;
      }

      updateMemory(api, 'ore');
      if (s.hasCrate) updateMemory(api, 'crate');
      const shotPathValid = aim(api);
      if (s.ore > 0 && !shotPathValid && api.remaining() > 24) {
        logTask(api, 'return-to-clear-shot');
        returnToShotStation(api);
        return;
      }
      scoreAndChoose(api);
    }
  };
}
