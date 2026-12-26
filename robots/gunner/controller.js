export default function createController() {
  let target = null, state = 'collect', stateT = 0;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // Drive to a shooting spot, face the furnace, fire when aligned and at speed.
  function score(api) {
    const F = api.field, p = api.pose(), v = api.velocity();
    const spot = { x: 2.7, y: F.furnace.y + [1.0, -0.2, -1.0][api.slot] };
    let dx = F.furnace.x - p.x, dy = F.furnace.y - p.y;
    const shot = api.solveShot(Math.hypot(dx, dy));
    const heading = Math.atan2(dy, dx);
    api.navigate(spot.x, spot.y, heading, { tolerance: 0.15 });
    if (!shot) return;
    api.shooter(shot.rpm, shot.hoodDeg);
    const s = api.sensors();
    const near = Math.hypot(spot.x - p.x, spot.y - p.y) < 0.45;
    if (near && Math.hypot(v.vx, v.vy) < 0.35 && Math.abs(wrap(heading - p.heading)) < 0.05 && Math.abs(s.rpm - shot.rpm) < 80 && Math.abs(s.hoodDeg - shot.hoodDeg) < 1.5) api.feed();
  }

  function collect(api) {
    api.intake(true); api.shooter(2000);
    const ore = api.vision.detections('ore').filter((d) => d.onGround && d.x < api.field.length * 0.62 && d.x > 1.2);
    const p = api.pose();
    if (ore.length) {
      // prefer the closest, but stick with the current target to avoid dithering
      const keep = target && ore.find((o) => Math.hypot(o.x - target.x, o.y - target.y) < 0.4);
      const pick = keep && keep.distance < ore[0].distance + 0.8 ? keep : ore[0];
      target = { x: pick.x, y: pick.y, t: api.time() };
    }
    if (target && api.time() - target.t < 1.0) {
      const face = Math.atan2(target.y - p.y, target.x - p.x);
      const d = Math.hypot(target.x - p.x, target.y - p.y);
      if (d > 1.3) api.navigate(target.x, target.y, face);
      else api.driveTo(target.x + Math.cos(face) * 0.3, target.y + Math.sin(face) * 0.3, face, { maxSpeed: 2.2 });
    } else if (Math.hypot(p.x - 7.0, p.y - 4.05) > 1.0) api.navigate(7.0, 4.05, 0);
    else api.driveRobot(0, 0, 3);
  }

  return {
    *auto(api) {
      const t0 = api.time();
      while (api.sensors().ore > 0 && api.time() - t0 < 4) { score(api); yield; }
      const y = [5.0, 3.0, 1.6][api.slot];
      api.intake(true);
      while (api.time() < 9 && api.sensors().ore === 0) { api.navigate(3.05, y, 0, { maxSpeed: 2 }); yield; }
      while (api.time() < 14.5 && api.sensors().ore > 0) { score(api); yield; }
      while (true) { collect(api); yield; }
    },
    teleop(api) {
      const s = api.sensors(), F = api.field;
      if (api.remaining() < 16) {
        api.intake(false); api.shooter(0);
        const arrived = api.navigate(F.rig.x + 0.1, F.rig.y + (api.slot === 2 ? -0.5 : 0.4), 0, { tolerance: 0.2, headingTolerance: 0.4 });
        if (arrived || s.inRigZone && api.remaining() < 8) api.climb(1);
        return;
      }
      if (state === 'collect' && (s.ore >= api.robot.oreCapacity || (s.ore > 0 && api.time() - stateT > 9))) { state = 'score'; stateT = api.time(); }
      if (state === 'score' && (s.ore === 0 || api.time() - stateT > 9)) { state = 'collect'; stateT = api.time(); target = null; }
      if (state === 'score') { api.intake(false); score(api); } else collect(api);
    },
  };
}
