export default function createController() {
  let target = null, slot = -1, sweep = 0;

  function place(api) {
    const F = api.field, A = F.anvil, s = api.sensors(), p = api.pose(), R = api.robot;
    if (slot < 0 || s.anvilSlots[slot]) slot = [7, 6, 8, 4, 3, 5, 1, 0, 2].find((i) => !s.anvilSlots[i]) ?? -1;
    if (slot < 0) return false;
    const level = A.levels[Math.floor(slot / 3)], y = A.y + A.cols[slot % 3];
    const x = A.scoringX - R.length / 2 - R.elevator.reach;
    const dist = Math.hypot(x - p.x, y - p.y);
    if (p.x > x + 0.15 || Math.abs(p.y - y) > 0.6) api.navigate(x - 0.45, y, 0);
    else api.driveTo(x, y, 0, { maxSpeed: s.elevatorHeight > 0.6 ? 1.0 : 2.0, tolerance: 0.05 });
    api.elevator(dist < 1.0 ? level : 0.3);
    const v = api.velocity();
    if (dist < 0.09 && Math.hypot(v.vx, v.vy) < 0.3 && Math.abs(p.heading) < 0.1 && Math.abs(s.elevatorHeight - level) < 0.07) api.place();
    return true;
  }

  function getCrate(api) {
    api.intake(true); api.elevator(0.3);
    const p = api.pose(), F = api.field;
    if (api.sensors().elevatorHeight > 0.7) { api.driveTo(Math.min(p.x, 2.7), p.y, 0, { maxSpeed: 1 }); return; }
    const seen = api.vision.detections('crate').filter((d) => d.onGround && d.x < F.length * 0.62 && d.x > 4.4);
    if (seen.length) target = { x: seen[0].x, y: seen[0].y, t: api.time() };
    if (target && api.time() - target.t < 1.0) {
      const face = Math.atan2(target.y - p.y, target.x - p.x);
      if (Math.hypot(target.x - p.x, target.y - p.y) > 1.3) api.navigate(target.x, target.y, face);
      else api.driveTo(target.x + Math.cos(face) * 0.3, target.y + Math.sin(face) * 0.3, face, { maxSpeed: 1.8 });
    } else {
      // nothing in sight: patrol the staging area and the supply chute
      const spots = [{ x: 6.4, y: 2.8, h: -0.6 }, { x: F.chute.x - 0.4, y: F.chute.y + 0.9, h: -1.0 }, { x: 6.4, y: 5.0, h: 0.6 }];
      const g = spots[sweep % spots.length];
      if (api.navigate(g.x, g.y, g.h, { tolerance: 0.3, headingTolerance: 0.3 })) sweep++;
    }
  }

  function step(api) {
    if (api.sensors().hasCrate) { api.intake(false); if (!place(api)) api.driveRobot(0, 0, 0); }
    else getCrate(api);
  }

  return {
    auto: step,
    teleop(api) {
      const F = api.field, s = api.sensors();
      if (api.remaining() < 16) {
        api.intake(false); api.elevator(0.3);
        if (s.elevatorHeight > 0.7) return;
        const arrived = api.navigate(F.rig.x + 0.1, F.rig.y - 0.45, 0, { tolerance: 0.2, headingTolerance: 0.4 });
        if (arrived || s.inRigZone && api.remaining() < 8) api.climb(1);
        return;
      }
      step(api);
    },
  };
}
