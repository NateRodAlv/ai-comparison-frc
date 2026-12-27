function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function shortestAngleDiff(target, current) {
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

export function createController(ctx) {
  const spec = ctx?.robot ?? {};
  const maxSpeed = spec?.drive?.maxSpeedMps ?? 5.25;
  const maxAccel = spec?.drive?.maxAccelMps2 ?? 13.5;
  const maxTurnRate = spec?.drive?.maxTurnRateRps ?? 7.0;
  const scoreRange = spec?.subsystems?.scorer?.rangeM ?? 3.6;

  let prevVx = 0;
  let prevVy = 0;

  function steerToward(dt, self, tx, ty, desiredSpeed, desiredHeading) {
    const dx = tx - self.x;
    const dy = ty - self.y;
    const d = Math.hypot(dx, dy);

    let targetVx = 0;
    let targetVy = 0;
    if (d > 0.04) {
      const speed = Math.min(desiredSpeed, d / Math.max(dt, 0.01));
      targetVx = (dx / d) * speed;
      targetVy = (dy / d) * speed;
    }

    const maxDeltaV = maxAccel * Math.max(dt, 0.01);
    const vx = clamp(
      prevVx + clamp(targetVx - prevVx, -maxDeltaV, maxDeltaV),
      -maxSpeed,
      maxSpeed
    );
    const vy = clamp(
      prevVy + clamp(targetVy - prevVy, -maxDeltaV, maxDeltaV),
      -maxSpeed,
      maxSpeed
    );

    prevVx = vx;
    prevVy = vy;

    const headingTarget =
      desiredHeading !== undefined
        ? desiredHeading
        : d > 0.15
          ? Math.atan2(dy, dx)
          : self.heading;
    const omega = clamp(
      shortestAngleDiff(headingTarget, self.heading) * 5.0,
      -maxTurnRate,
      maxTurnRate
    );

    return { vx, vy, omega };
  }

  function pickBestPickup(self, pickups, teammates) {
    if (!Array.isArray(pickups) || pickups.length === 0) return null;

    let best = null;
    let bestScore = Infinity;

    for (const p of pickups) {
      const dSelf = dist(self.x, self.y, p.x, p.y);
      let teammatePenalty = 0;

      for (const tm of teammates ?? []) {
        const dTm = dist(tm.x, tm.y, p.x, p.y);
        if (dTm < dSelf * 0.85 && dTm < 3.5) {
          teammatePenalty += 2.2;
        }
      }

      const kindBonus = p.kind === 'frame' ? -0.4 : p.kind === 'ore' ? -0.2 : 0;
      const cost = dSelf + teammatePenalty + kindBonus;
      if (cost < bestScore) {
        bestScore = cost;
        best = p;
      }
    }

    return best;
  }

  function pickScoringTarget(self, field) {
    const candidates = [];

    if (field?.furnace) {
      candidates.push({
        mode: 'furnace',
        x: field.furnace.x,
        y: field.furnace.y,
        radius: field.furnace.radius ?? 1.2,
        canScoreNow: Boolean(self.canScoreFurnace)
      });
    }

    if (field?.smelter) {
      candidates.push({
        mode: 'smelter',
        x: field.smelter.x,
        y: field.smelter.y,
        radius: field.smelter.radius ?? 1.2,
        canScoreNow: Boolean(self.canScoreSmelter)
      });
    }

    for (const crate of field?.crates ?? []) {
      if (!crate.scored) {
        candidates.push({
          mode: 'crate',
          x: crate.x,
          y: crate.y,
          radius: 1.0,
          canScoreNow: Boolean(self.canScoreCrate)
        });
      }
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      const da = dist(self.x, self.y, a.x, a.y) - (a.canScoreNow ? 1.0 : 0);
      const db = dist(self.x, self.y, b.x, b.y) - (b.canScoreNow ? 1.0 : 0);
      return da - db;
    });

    return candidates[0];
  }

  function step(dt, obs) {
    const self = obs.self;
    const field = obs.field ?? {};
    const remaining = obs.remaining ?? 150;

    // 1. Endgame climb priority
    if (remaining <= 22 && Array.isArray(field.climbZones) && field.climbZones.length > 0) {
      let nearestZone = field.climbZones[0];
      let bestD = dist(self.x, self.y, nearestZone.x, nearestZone.y);
      for (const z of field.climbZones) {
        const d = dist(self.x, self.y, z.x, z.y);
        if (d < bestD) {
          bestD = d;
          nearestZone = z;
        }
      }

      const driveCmd = steerToward(dt, self, nearestZone.x, nearestZone.y, maxSpeed);
      const readyToClimb = bestD <= Math.max(0.8, (nearestZone.radius ?? 1.0) * 0.9);
      return {
        ...driveCmd,
        intake: false,
        score: false,
        mode: 'furnace',
        climb: readyToClimb || Boolean(self.climbing)
      };
    }

    // 2. Score when full, near a scoring target with cargo, or late in match with cargo
    const shouldScore =
      self.cargo >= self.maxCargo ||
      (self.cargo > 0 && remaining <= 28) ||
      (self.cargo >= 2 && (self.canScoreFurnace || self.canScoreSmelter || self.canScoreCrate));

    if (shouldScore) {
      const target = pickScoringTarget(self, field);
      if (target) {
        const d = dist(self.x, self.y, target.x, target.y);
        const standOff = Math.max(0.4, Math.min(scoreRange * 0.75, target.radius + 0.4));
        const driveCmd = steerToward(dt, self, target.x, target.y, maxSpeed);
        const inRange = d <= scoreRange + target.radius || target.canScoreNow;
        const vx = d <= standOff && inRange ? driveCmd.vx * 0.25 : driveCmd.vx;
        const vy = d <= standOff && inRange ? driveCmd.vy * 0.25 : driveCmd.vy;

        return {
          vx,
          vy,
          omega: driveCmd.omega,
          intake: self.cargo < self.maxCargo,
          score: inRange,
          mode: target.mode,
          climb: false
        };
      }
    }
