export default function createController() {
  const TUNE = {
    fireZone: 5.45, safeShotX: 3.45, maxShotRange: 5.7, minShotRange: 1.3,
    oreMemory: 2.5, crateMemory: 4.0, targetTimeout: 1.2,
    crateBias: 1.55, climbAt: 18, parkAt: 8, maxCollectSpeed: 2.45
  };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const LANES = [5.45, 4.05, 2.65];
  const SHOT_LANES = [5.0, 4.05, 3.1];
  const STAGED_ORE = [5.0, 3.0, 1.6];
  const STAGED_CRATE = [5.5, 4.05, 2.6];

  let oreMemory = [], crateMemory = [], robotMemory = [], failedTargets = [];
  let currentTarget = null, currentTargetType = '', targetStarted = 0, targetProgressAt = 0, lastProgressPose = null;
  let escapeUntil = 0, escapeTurn = 1.5, oreFallbackIndex = 0, crateFallbackIndex = 0;
  let mode = 'collect', modeStarted = 0, crateSince = -1, hadCrate = false;
  let lastOre = -1, lastCrateLevels = '', slotTarget = null, lastLogAt = -10;

  function upsert(list, detection, radius, now) {
    const found = list.find((m) => dist(m, detection) < radius);
    if (found) {
      found.x = detection.x; found.y = detection.y; found.t = now - detection.age;
      found.area = detection.area || found.area || 0;
    } else list.push({ x: detection.x, y: detection.y, t: now - detection.age, area: detection.area || 0 });
  }

  function remember(api) {
    const now = api.time(), p = api.pose(), F = api.field;
    for (const d of api.vision.detections()) {
      if (d.type === 'robot') {
        if (d.team === 'ally' && d.age < 0.65) upsert(robotMemory, d, 0.8, now);
        continue;
      }
      if (!d.onGround || d.age > 0.7 || d.distance > 6.2) continue;
      if (d.x < 0.35 || d.x > F.length * 0.62 || d.y < 0.3 || d.y > F.width - 0.3) continue;
      if (d.type === 'ore') {
        if (d.x < 1.1 && Math.abs(d.y - F.furnace.y) < 0.7) continue;
        upsert(oreMemory, d, 0.32, now);
      } else if (d.type === 'crate') upsert(crateMemory, d, 0.38, now);
    }
    oreMemory = oreMemory.filter((m) => now - m.t < TUNE.oreMemory && dist(m, p) > 0.38 &&
      !failedTargets.some((f) => f.type === 'ore' && now < f.until && dist(f, m) < 0.5));
    crateMemory = crateMemory.filter((m) => now - m.t < TUNE.crateMemory && dist(m, p) > 0.42 &&
      !failedTargets.some((f) => f.type === 'crate' && now < f.until && dist(f, m) < 0.55));
    robotMemory = robotMemory.filter((m) => now - m.t < 0.8);
    failedTargets = failedTargets.filter((f) => now < f.until);
    if (oreMemory.length > 50) oreMemory = oreMemory.slice(-50);
    if (crateMemory.length > 30) crateMemory = crateMemory.slice(-30);
  }

  function clearTarget() {
    currentTarget = null; currentTargetType = ''; targetStarted = 0;
    targetProgressAt = 0; lastProgressPose = null;
  }

  function scoreTarget(api, item, type) {
    const p = api.pose(), lane = LANES[api.slot] || LANES[1], d = dist(item, p);
    let cost = d + 0.22 * Math.abs(item.y - lane) + 0.35 * Math.max(0, item.x - TUNE.fireZone);
    if (type === 'ore') {
      const nearby = oreMemory.filter((q) => q !== item && dist(q, item) < 0.9).length;
      cost -= Math.min(0.8, nearby * 0.27);
      if (api.sensors().ore > 0) cost += 0.12 * Math.max(0, item.x - p.x);
    } else cost += 0.12 * Math.max(0, item.x - p.x) - TUNE.crateBias;
    for (const ally of robotMemory) if (dist(ally, item) < 1.0 && dist(ally, item) < d - 0.2) cost += 1.8;
    if (currentTarget && currentTargetType === type && dist(currentTarget, item) < 0.4) cost -= 0.3;
    return cost;
  }

  function chooseVisible(api, type) {
    const list = type === 'ore' ? oreMemory : crateMemory;
    let best = null, bestCost = Infinity;
    for (const item of list) {
      const cost = scoreTarget(api, item, type);
      if (cost < bestCost) { best = item; bestCost = cost; }
    }
    if (currentTarget && currentTargetType === type) {
      const old = list.find((m) => dist(m, currentTarget) < 0.48);
      if (old && (!best || scoreTarget(api, old, type) <= bestCost + 0.55)) return old;
    }
    return best;
  }

  function fallbackTarget(api, type) {
    const p = api.pose(), slot = Math.min(2, Math.max(0, api.slot));
    const candidates = type === 'ore'
      ? [{ x: 3.0, y: STAGED_ORE[slot] }, { x: 7.75, y: LANES[slot] + 0.8 },
         { x: 8.25, y: LANES[slot] }, { x: 8.55, y: LANES[slot] - 0.7 }, { x: 6.9, y: LANES[slot] }]
      : [{ x: 6.6, y: STAGED_CRATE[slot] }, { x: 7.0, y: 1.15 },
         { x: 6.6, y: STAGED_CRATE[(slot + 1) % 3] }];
    const index = type === 'ore' ? oreFallbackIndex : crateFallbackIndex;
    for (let k = 0; k < candidates.length; k++) {
      const item = candidates[(index + k) % candidates.length];
      if (failedTargets.some((f) => f.type === type && dist(f, item) < 0.5)) continue;
      if (dist(item, p) < 0.55) continue;
      return { x: item.x, y: item.y, fallback: true };
    }
    return null;
  }

  function installTarget(api, item, type) {
    if (!item) { clearTarget(); return; }
    if (!currentTarget || currentTargetType !== type || dist(currentTarget, item) > 0.42) {
      currentTarget = { x: item.x, y: item.y, fallback: !!item.fallback };
      currentTargetType = type; targetStarted = api.time(); targetProgressAt = api.time();
      lastProgressPose = api.pose();
    } else {
      currentTarget.x = item.x; currentTarget.y = item.y; currentTarget.fallback = !!item.fallback;
    }
  }

  function recoverIfStuck(api) {
    const now = api.time();
    if (now < escapeUntil) { api.driveRobot(-1.1, 0, escapeTurn); return true; }
    if (!currentTarget) return false;
    const p = api.pose(), v = api.velocity(), d = dist(p, currentTarget);
    if (!lastProgressPose) lastProgressPose = p;
    if (dist(p, lastProgressPose) > 0.08) { lastProgressPose = p; targetProgressAt = now; }
    const face = Math.atan2(currentTarget.y - p.y, currentTarget.x - p.x);
    const aligned = Math.abs(wrap(face - p.heading)) < 0.42;
    const stalled = aligned && d > 1.0 && Math.hypot(v.vx, v.vy) < 0.14 && now - targetProgressAt > TUNE.targetTimeout;
    const missed = d < 0.55 && now - targetStarted > 2.8 && now - targetProgressAt > 0.65;
    if (stalled || missed) {
      failedTargets.push({ x: currentTarget.x, y: currentTarget.y, type: currentTargetType, until: now + 3.2 });
      if (currentTarget.fallback) {
        if (currentTargetType === 'ore') oreFallbackIndex++;
        else crateFallbackIndex++;
      }
      escapeTurn = (api.random() < 0.5 ? -1 : 1) * 1.5;
      escapeUntil = now + 0.28; clearTarget(); api.log('target recovery'); return true;
    }
    return false;
  }

  function collectAt(api, item, type) {
    const p = api.pose(), d = dist(item, p), face = Math.atan2(item.y - p.y, item.x - p.x);
    installTarget(api, item, type);
    if (recoverIfStuck(api)) return;
    api.intake(true);
    if (d > 0.95) {
      api.navigate(item.x - Math.cos(face) * 0.48, item.y - Math.sin(face) * 0.48, face, {
        maxSpeed: TUNE.maxCollectSpeed, tolerance: 0.13, headingTolerance: 0.14
      });
    } else {
      api.driveTo(item.x + Math.cos(face) * 0.30, item.y + Math.sin(face) * 0.30, face, {
        maxSpeed: type === 'crate' ? 1.35 : 1.7, tolerance: 0.08, headingTolerance: 0.10
      });
    }
  }

  function needCrate(api) {
    const s = api.sensors();
    return s.score.crateLevels.some((n) => n < 2) && s.anvilSlots.some((filled) => !filled);
  }

  function chooseSlot(api) {
    const s = api.sensors(), A = api.field.anvil;
    const levels = s.score.crateLevels;
    const preferredCol = [2, 1, 0][Math.min(2, Math.max(0, api.slot))];
    const levelOrder = api.phase() === 'auto'
      ? [[2, 1, 0][Math.min(2, Math.max(0, api.slot))], 2, 1, 0]
      : [0, 1, 2].sort((a, b) => (levels[a] - levels[b]) || (b - a));
    const unique = [];
    for (const lv of levelOrder) {
      if (!unique.includes(lv) && levels[lv] < 2 && A.levels[lv] <= api.robot.elevator.max + 0.02) unique.push(lv);
    }
    for (const lv of unique) {
      const cols = [preferredCol, (preferredCol + 1) % 3, (preferredCol + 2) % 3];
      for (const col of cols) {
        const index = lv * 3 + col;
        if (!s.anvilSlots[index]) return { level: lv, col, index, height: A.levels[lv], y: A.y + A.cols[col] };
      }
    }
    return null;
  }

  function placeCrate(api) {
    const s = api.sensors(), p = api.pose(), v = api.velocity(), R = api.robot, A = api.field.anvil;
    api.intake(false); api.shooter(0);
    if (!slotTarget || s.anvilSlots[slotTarget.index]) slotTarget = chooseSlot(api);
    if (!slotTarget) { api.elevator(0.3); return; }

    const x = A.scoringX - R.length / 2 - R.elevator.reach;
    const y = slotTarget.y, d = Math.hypot(x - p.x, y - p.y);
    api.limitAccel(Math.min(5.5, s.safeAccel * 0.9));
    api.elevator(d < 1.25 ? slotTarget.height : 0.3);
    const arrived = api.navigate(x, y, 0, {
      maxSpeed: d < 1.2 ? 0.9 : 1.7, tolerance: 0.075, headingTolerance: 0.055
    });
    if (arrived && d < 0.11 && Math.hypot(v.vx, v.vy) < 0.34 &&
        Math.abs(v.omega) < 0.25 && Math.abs(wrap(p.heading)) < 0.09 &&
        Math.abs(s.elevatorHeight - slotTarget.height) < 0.075) {
      api.driveRobot(0, 0, 0);
      api.place();
    }
  }

  function shotPose(api) {
    const F = api.field.furnace, slot = Math.min(2, Math.max(0, api.slot));
    const x = 2.72, y = SHOT_LANES[slot];
    return { x, y, heading: Math.atan2(F.y - y, F.x - x) };
  }

  function solveAim(api) {
    const p = api.pose(), v = api.velocity(), s = api.sensors(), F = api.field.furnace;
    const dx0 = F.x - p.x, dy0 = F.y - p.y;
    let best = null;
    for (const hood of [null, 58, 62, 66, 70, 74]) {
      const options = hood == null ? {} : { hoodDeg: hood };
      let dx = dx0, dy = dy0;
      let shot = api.solveShot(Math.hypot(dx, dy), options);
      if (!shot) continue;
      for (let k = 0; k < 2; k++) {
        dx = dx0 - v.vx * shot.timeOfFlight;
        dy = dy0 - v.vy * shot.timeOfFlight;
        shot = api.solveShot(Math.hypot(dx, dy), options);
        if (!shot) break;
      }
      if (shot && shot.descending && (!best || Math.abs(shot.hoodDeg - 62) < Math.abs(best.shot.hoodDeg - 62))) {
        best = { shot, dx, dy };
      }
    }
    if (!best) { api.shooter(s.ore > 0 ? 1800 : 0); return null; }
    const heading = Math.atan2(best.dy, best.dx);
    api.shooter(s.ore > 0 ? best.shot.rpm : 0, best.shot.hoodDeg);
    return { ...best, heading, distance: Math.hypot(best.dx, best.dy) };
  }

  function scoreOre(api) {
    const p = api.pose(), v = api.velocity(), s = api.sensors(), pose = shotPose(api);
    const aim = solveAim(api);
    const arrived = api.navigate(pose.x, pose.y, pose.heading, {
      maxSpeed: 2.2, tolerance: 0.10, headingTolerance: 0.045
    });
    if (!aim) return;
    const headingError = Math.abs(wrap(pose.heading - p.heading));
    const speed = Math.hypot(v.vx, v.vy);
    const valid = p.x < TUNE.safeShotX && p.x < TUNE.fireZone &&
      aim.distance > TUNE.minShotRange && aim.distance < TUNE.maxShotRange &&
      arrived && headingError < 0.055 && speed < 0.32 && Math.abs(v.omega) < 0.25 &&
      Math.abs(s.rpm - aim.shot.rpm) < Math.max(65, aim.shot.rpm * 0.035) &&
      Math.abs(s.hoodDeg - aim.shot.hoodDeg) < 1.5;
    if (valid && s.ore > 0) api.feed();
  }

  function startMode(next, api) {
    if (mode !== next) {
      mode = next; modeStarted = api.time(); clearTarget();
      if (next === 'place') slotTarget = null;
    }
  }

  function collectCycle(api) {
    const s = api.sensors(), p = api.pose(), now = api.time();
    remember(api);
    api.limitAccel(Math.min(7.2, s.safeAccel * 0.93));
    api.elevator(0.3);
    const oreTarget = chooseVisible(api, 'ore');
    const crateNeeded = !s.hasCrate && needCrate(api);
    const crateTarget = crateNeeded ? chooseVisible(api, 'crate') : null;
    const oreDistance = oreTarget ? dist(oreTarget, p) : Infinity;
    const crateDistance = crateTarget ? dist(crateTarget, p) : Infinity;

    if (s.ore >= api.robot.oreCapacity) { startMode('shoot', api); return; }
    if (s.hasCrate && s.ore > 0 &&
        ((s.ore >= 2 && (!oreTarget || oreDistance > 2.35)) || now - crateSince > 7.5)) {
      startMode('shoot', api); return;
    }
    if (!s.hasCrate && s.ore > 0 && !crateNeeded && (!oreTarget || oreDistance > 2.5)) {
      startMode('shoot', api); return;
    }
    if (s.hasCrate && s.ore === 0 && now - crateSince > 9.0) { startMode('place', api); return; }
    if (!oreTarget && s.ore > 0 && (s.hasCrate || !crateNeeded || crateDistance > 2.5)) {
      startMode('shoot', api); return;
    }

    let selected = null, selectedType = '';
    if (crateTarget && (!oreTarget || crateDistance < oreDistance + 0.9 || s.ore === api.robot.oreCapacity - 1)) {
      selected = crateTarget; selectedType = 'crate';
    } else if (oreTarget) {
      selected = oreTarget; selectedType = 'ore';
    } else if (crateNeeded) {
      selected = fallbackTarget(api, 'crate'); selectedType = 'crate';
    } else {
      selected = fallbackTarget(api, 'ore'); selectedType = 'ore';
    }

    if (selected) collectAt(api, selected, selectedType);
    else if (s.ore > 0) startMode('shoot', api);
    else { api.intake(false); api.driveRobot(0, 0, 0.7); }
  }

  function runMode(api) {
    const s = api.sensors(), now = api.time();
    if (s.hasCrate && !hadCrate) {
      crateSince = now; slotTarget = null; clearTarget();
    } else if (!s.hasCrate && hadCrate) {
      crateSince = -1; slotTarget = null;
      if (mode === 'place') startMode('collect', api);
    }
    hadCrate = s.hasCrate;
    if (s.ore > lastOre) clearTarget();
    lastOre = s.ore;
    const levelKey = s.score.crateLevels.join(',');
    if (levelKey !== lastCrateLevels) {
      lastCrateLevels = levelKey;
      if (!s.hasCrate && mode === 'place') startMode('collect', api);
    }
    if (mode === 'shoot' && s.ore === 0) {
      if (s.hasCrate) startMode('place', api);
      else startMode('collect', api);
    }

    if (mode === 'collect') collectCycle(api);
    else if (mode === 'shoot') {
      api.intake(false); api.elevator(0.3);
      api.limitAccel(Math.min(7.2, s.safeAccel * 0.93));
      scoreOre(api);
      if (now - modeStarted > 8.0 && s.ore > 0 && !s.hasCrate) {
        api.log('shot cycle timeout; resuming acquisition');
        startMode('collect', api);
      } else if (now - modeStarted > 10.0 && s.ore > 0 && s.hasCrate) startMode('place', api);
    } else if (mode === 'place') {
      placeCrate(api);
      if (!s.hasCrate) startMode('collect', api);
    }
  }

  function endgame(api) {
    const s = api.sensors(), rig = api.field.rig, p = api.pose(), v = api.velocity();
    api.intake(false); api.shooter(0); api.elevator(0.3); clearTarget();
    if (s.climbing) { api.climb(2); return; }
    if (api.slot === 2) {
      const arrived = api.navigate(0.78, rig.y, 0, { maxSpeed: 1.8, tolerance: 0.13, headingTolerance: 0.12 });
      if (arrived) api.driveRobot(0, 0, 0);
      return;
    }
    const yOffset = api.slot === 0 ? 0.48 : -0.48;
    const arrived = api.navigate(1.92, rig.y + yOffset, 0, {
      maxSpeed: 2.0, tolerance: 0.12, headingTolerance: 0.10
    });
    if (s.inRigZone && arrived && Math.hypot(v.vx, v.vy) < 0.35 && Math.abs(p.heading) < 0.12) api.climb(2);
  }

  return {
    *auto(api) {
      const start = api.time();
      if (api.sensors().hasCrate) {
        startMode('place', api);
        while (api.sensors().hasCrate && api.time() - start < 8.5) { placeCrate(api); yield; }
        startMode('collect', api);
      }
      while (api.time() < 14.8) { runMode(api); yield; }
      api.intake(false); api.shooter(0);
    },
    teleop(api) {
      if (api.remaining() < TUNE.climbAt && api.slot !== 2) { endgame(api); return; }
      if (api.slot === 2 && api.remaining() < TUNE.parkAt) { endgame(api); return; }
      runMode(api);
      if (api.time() - lastLogAt > 20) {
        lastLogAt = api.time();
        const s = api.sensors();
        api.log('Mk IX ' + mode + ' ore=' + s.ore + ' crate=' + s.hasCrate);
      }
    }
  };
}