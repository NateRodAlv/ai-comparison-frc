const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
};
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export default function createController() {
  const SHOT = { x: 5.02, y: 4.05, heading: Math.PI };
  const AUTO_TARGETS = [
    [{ x: 3.0, y: 5.0 }, { x: 3.0, y: 3.0 }],
    [{ x: 3.0, y: 3.0 }, { x: 3.0, y: 5.0 }],
    [{ x: 3.0, y: 1.6 }, { x: 3.0, y: 3.0 }]
  ];
  const LOCAL_TARGETS = [
    [{ x: 3.0, y: 5.0 }, { x: 3.0, y: 3.0 }, { x: 3.0, y: 1.6 }],
    [{ x: 3.0, y: 3.0 }, { x: 3.0, y: 5.0 }, { x: 3.0, y: 1.6 }],
    [{ x: 3.0, y: 1.6 }, { x: 3.0, y: 3.0 }, { x: 3.0, y: 5.0 }]
  ];
  const MIDFIELD_TARGETS = [
    [{ x: 7.75, y: 5.3 }, { x: 8.25, y: 4.5 }, { x: 8.75, y: 5.3 }, { x: 7.75, y: 4.5 }, { x: 8.25, y: 6.1 }, { x: 8.75, y: 4.5 }],
    [{ x: 7.75, y: 3.7 }, { x: 8.25, y: 4.5 }, { x: 8.75, y: 3.7 }, { x: 7.75, y: 4.5 }, { x: 8.25, y: 2.9 }, { x: 8.75, y: 4.5 }],
    [{ x: 7.75, y: 2.9 }, { x: 8.25, y: 3.7 }, { x: 8.75, y: 2.9 }, { x: 7.75, y: 2.1 }, { x: 8.25, y: 3.7 }, { x: 8.75, y: 2.1 }]
  ];

  let mode = 'collect';
  let target = null;
  let targetSince = 0;
  let fallbackIndex = 0;
  let lastOre = -1;
  let lastPickupTime = 0;
  let nextFeedAt = 0;
  let teleopInitialized = false;

  function updateOre(api) {
    const count = api.sensors().ore;
    if (lastOre < 0) {
      lastOre = count;
      return count;
    }
    if (count > lastOre) {
      lastPickupTime = api.time();
      target = null;
      fallbackIndex++;
    }
    lastOre = count;
    return count;
  }

  function visibleOre(api) {
    const seen = api.vision.detections('ore');
    for (const d of seen) {
      if (!d.onGround || d.age > 0.3 || d.distance < 0.25 || d.distance > 6) continue;
      if (d.x < 1.0 || d.x > 10.5 || d.y < 0.35 || d.y > 7.75) continue;
      return { x: d.x, y: d.y, vision: true };
    }
    return null;
  }

  function nextFallback(api) {
    const slot = Math.min(2, Math.max(0, api.slot));
    const all = LOCAL_TARGETS[slot].concat(MIDFIELD_TARGETS[slot]);
    return all[fallbackIndex % all.length];
  }

  function aimAndFeed(api) {
    const s = api.sensors();
    if (s.ore <= 0) {
      api.shooter(0);
      api.drive(0, 0, 0);
      return false;
    }

    const p = api.pose();
    const goal = api.field.furnace;
    const dx = goal.x - p.x;
    const dy = goal.y - p.y;
    const range = Math.hypot(dx, dy);
    const sol = api.solveShot(range, { hoodDeg: 69 });
    if (!sol || p.x >= 5.6) {
      api.shooter(0);
      api.navigate(SHOT.x, SHOT.y, SHOT.heading, { maxSpeed: 2.5, tolerance: 0.12 });
      return false;
    }

    api.shooter(sol.rpm, sol.hoodDeg);
    const desired = Math.atan2(dy, dx);
    const err = wrap(desired - p.heading);
    const v = api.velocity();
    api.drive(0, 0, clamp(err * 4.5, -api.robot.maxOmega, api.robot.maxOmega));

    const stopped = Math.hypot(v.vx, v.vy) < 0.24 && Math.abs(v.omega) < 0.25;
    const aligned = Math.abs(err) < 0.065;
    const spunUp = Math.abs(s.rpm - sol.rpm) < Math.max(70, sol.rpm * 0.04);
    if (stopped && aligned && spunUp && api.time() >= nextFeedAt) {
      api.feed();
      api.log(`feed x=${p.x.toFixed(2)} y=${p.y.toFixed(2)} hood=${sol.hoodDeg.toFixed(1)} rpm=${Math.round(sol.rpm)}`);
      nextFeedAt = api.time() + 0.23;
      return true;
    }
    return false;
  }

  function* shootAtCurrent(api, deadline, maxShots = 5) {
    let shots = 0;
    while (api.time() < deadline && api.sensors().ore > 0 && shots < maxShots) {
      if (aimAndFeed(api)) shots++;
      yield;
    }
    api.drive(0, 0, 0);
    if (api.sensors().ore === 0) api.shooter(0);
  }

  function* collectSpecific(api, piece, deadline, approach = null) {
    const startCount = api.sensors().ore;
    while (api.time() < deadline && api.sensors().ore === startCount && !api.sensors().tipped) {
      api.intake(true);
      const p = api.pose();
      const dx = piece.x - p.x;
      const dy = piece.y - p.y;
      const angle = Math.atan2(dy, dx);
      const ax = approach ? approach.x : piece.x - Math.cos(angle) * 0.55;
      const ay = approach ? approach.y : piece.y - Math.sin(angle) * 0.55;
      const toApproach = Math.hypot(ax - p.x, ay - p.y);
      const headingError = wrap(angle - p.heading);

      if (toApproach > 0.15) {
        api.navigate(ax, ay, approach ? 0 : angle, {
          maxSpeed: 2.35,
          tolerance: 0.13,
          headingTolerance: 0.15
        });
      } else if (Math.abs(headingError) > 0.12) {
        api.drive(0, 0, clamp(headingError * 4, -api.robot.maxOmega, api.robot.maxOmega));
      } else {
        api.driveRobot(0.75, 0, 0);
      }
      yield;
    }
    api.intake(false);
    updateOre(api);
    return api.sensors().ore > startCount;
  }

  function* collectTeleop(api) {
    const slot = Math.min(2, Math.max(0, api.slot));
    const fallback = nextFallback(api);
    const startCount = api.sensors().ore;
    if (!target) {
      target = visibleOre(api) || { x: fallback.x, y: fallback.y, vision: false };
      targetSince = api.time();
    }

    while (api.time() - targetSince < 5.2 && api.sensors().ore === startCount && !api.sensors().tipped) {
      api.intake(true);
      const p = api.pose();
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const angle = Math.atan2(dy, dx);
      const ax = target.x - Math.cos(angle) * 0.55;
      const ay = target.y - Math.sin(angle) * 0.55;
      const toApproach = Math.hypot(ax - p.x, ay - p.y);
      const headingError = wrap(angle - p.heading);

      if (toApproach > 0.15) {
        api.navigate(ax, ay, angle, { maxSpeed: 2.6, tolerance: 0.13, headingTolerance: 0.16 });
      } else if (Math.abs(headingError) > 0.12) {
        api.drive(0, 0, clamp(headingError * 4, -api.robot.maxOmega, api.robot.maxOmega));
      } else {
        api.driveRobot(0.8, 0, 0);
      }
      yield;
    }

    api.intake(false);
    const count = api.sensors().ore;
    if (count > startCount) {
      updateOre(api);
    } else {
      target = null;
      targetSince = api.time();
      fallbackIndex++;
    }
  }

  function endgame(api) {
    const s = api.sensors();
    api.intake(false);
    api.shooter(0);

    if (s.climbing) {
      api.climb(2);
      return;
    }
    const rig = api.field.rig;
    const atRig = api.navigate(rig.x, rig.y, 0, { maxSpeed: 2.0, tolerance: 0.12, headingTolerance: 0.12 });
    const v = api.velocity();
    if (atRig && s.inRigZone && Math.hypot(v.vx, v.vy) < 0.28) api.climb(2);
  }

  return {
    *auto(api) {
      lastOre = api.sensors().ore;
      lastPickupTime = api.time();
      api.log(`auto start slot=${api.slot} ore=${lastOre}`);
      const end = 14.75;

      // Secure the preload before spending time on the floor.
      yield* shootAtCurrent(api, Math.min(end, api.time() + 2.8), 1);
      api.log(`auto preload phase done t=${api.time().toFixed(1)} ore=${api.sensors().ore}`);

      // Each start slot has a clear, unique alliance-side pickup lane.
      const lane = AUTO_TARGETS[Math.min(2, Math.max(0, api.slot))];
      for (let i = 0; i < lane.length && api.time() < 9.3 && api.sensors().ore < 3; i++) {
        const piece = lane[i];
        const approach = { x: 2.55, y: piece.y - 0.15 };
        const got = yield* collectSpecific(api, piece, Math.min(9.3, api.time() + 3.25), approach);
        api.log(`auto pickup ${piece.x.toFixed(1)},${piece.y.toFixed(1)} got=${got} ore=${api.sensors().ore} t=${api.time().toFixed(1)}`);
      }

      // All remaining cargo is fired from inside the legal launch zone.
      if (api.sensors().ore > 0) yield* shootAtCurrent(api, end, 5);
      api.intake(false);
      api.shooter(0);
      api.log(`auto end t=${api.time().toFixed(1)} ore=${api.sensors().ore}`);
    },

    teleop(api) {
      const s = api.sensors();
      const now = api.time();
      if (!teleopInitialized) {
        teleopInitialized = true;
        lastOre = s.ore;
        lastPickupTime = now;
        mode = s.ore > 0 ? 'score' : 'collect';
        api.log(`teleop start mode=${mode} ore=${s.ore}`);
      }

      if (s.ore > lastOre) {
        lastPickupTime = now;
        target = null;
        fallbackIndex++;
        api.log(`teleop pickup ore=${s.ore} t=${now.toFixed(1)}`);
      }
      lastOre = s.ore;

      // Start the return early enough to reach the rig and finish the 10.2 s high climb.
      if (api.remaining() < 20) {
        endgame(api);
        return;
      }

      const heated = s.score.crateLevels.reduce((sum, n) => sum + n, 0) >= 4;
      const loadTarget = heated ? 3 : 4;
      if (mode === 'collect' && s.ore > 0 &&
          (s.ore >= loadTarget || now - lastPickupTime > 7.5 || api.remaining() < 34)) {
        mode = 'score';
        target = null;
      }

      if (mode === 'score') {
        api.intake(false);
        const atStation = api.navigate(SHOT.x, SHOT.y, SHOT.heading, {
          maxSpeed: 2.8,
          tolerance: 0.12,
          headingTolerance: 0.10
        });
        if (atStation) aimAndFeed(api);
        if (api.sensors().ore === 0) {
          mode = 'collect';
          target = null;
          api.shooter(0);
        }
        return;
      }

      if (api.sensors().ore < api.robot.oreCapacity) {
        // Perception is preferred; the fixed sweep is a deterministic fallback.
        if (!target) {
          const seen = visibleOre(api);
          const f = nextFallback(api);
          target = seen || { x: f.x, y: f.y, vision: false };
          targetSince = now;
          api.log(`target ${target.vision ? 'vision' : 'fallback'} ${target.x.toFixed(1)},${target.y.toFixed(1)}`);
        }
        const slot = Math.min(2, Math.max(0, api.slot));
        const fallback = nextFallback(api);
        if (target && !target.vision && distance(target, fallback) > 0.01) {
          target = { x: fallback.x, y: fallback.y, vision: false };
        }
        // Run the pickup as a short-lived child task so teleop keeps updating every 20 ms.
        const p = api.pose();
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const angle = Math.atan2(dy, dx);
        const ax = target.x - Math.cos(angle) * 0.55;
        const ay = target.y - Math.sin(angle) * 0.55;
        const toApproach = Math.hypot(ax - p.x, ay - p.y);
        const headingError = wrap(angle - p.heading);
        api.intake(true);
        if (now - targetSince > 5.2) {
          target = null;
          targetSince = now;
          fallbackIndex++;
          api.log(`pickup timeout t=${now.toFixed(1)} ore=${s.ore}`);
          api.drive(0, 0, 0);
        } else if (toApproach > 0.15) {
          api.navigate(ax, ay, angle, { maxSpeed: 2.6, tolerance: 0.13, headingTolerance: 0.16 });
        } else if (Math.abs(headingError) > 0.12) {
          api.drive(0, 0, clamp(headingError * 4, -api.robot.maxOmega, api.robot.maxOmega));
        } else {
          api.driveRobot(0.8, 0, 0);
        }
        updateOre(api);
      } else {
        mode = 'score';
      }
    }
  };
}
