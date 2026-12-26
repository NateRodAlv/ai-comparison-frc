export default function createController() {
  let target = null, state = 'collect', stateT = 0, dumpT = 0;

  function dump(api) {
    const F = api.field, p = api.pose(), y = F.smelter.y;
    const touchX = F.smelter.halfX * 2 + api.robot.bumperHalfLength;
    const aligned = Math.abs(p.y - y) < 0.35 && p.x < 1.7 && Math.abs(Math.abs(p.heading) - Math.PI) < 0.3;
    if (!aligned) { api.navigate(1.35, y, Math.PI); return; }
    if (p.x > touchX + 0.04 && dumpT === 0) {
      const err = Math.atan2(y - p.y, touchX - 0.4 - p.x) - p.heading;
      api.driveRobot(0.8, 0, Math.atan2(Math.sin(err), Math.cos(err)) * 3);
    } else { api.eject(); dumpT += api.dt; }
  }

  function collect(api) {
    api.intake(true);
    const ore = api.vision.detections('ore').filter((d) => d.onGround && d.x < api.field.length * 0.62);
    if (ore.length) target = { x: ore[0].x, y: ore[0].y, t: api.time() };
    const p = api.pose();
    if (target && api.time() - target.t < 1.2) {
      const d = Math.hypot(target.x - p.x, target.y - p.y);
      if (d > 1.2) api.navigate(target.x, target.y);
      else {
        const err = Math.atan2(target.y - p.y, target.x - p.x) - p.heading;
        const a = Math.atan2(Math.sin(err), Math.cos(err));
        api.driveRobot(Math.abs(a) < 0.4 ? 1.4 : 0, 0, a * 4);
      }
    } else if (Math.hypot(p.x - 7.2, p.y - 4.05) > 1.2) api.navigate(7.2, 4.05);
    else api.driveRobot(0, 0, 2);
  }

  return {
    *auto(api) {
      while (true) { dump(api); yield; if (api.sensors().ore === 0) break; }
      const start = api.time();
      while (api.time() - start < 1.0) { api.driveRobot(-1.2, 0, 0); yield; }
      while (true) { collect(api); yield; }
    },
    teleop(api) {
      const s = api.sensors(), p = api.pose();
      if (api.remaining() < 14) { api.intake(false); api.navigate(api.field.rig.x + 0.1, api.field.rig.y); return; }
      if (state === 'collect' && (s.ore >= api.robot.oreCapacity || (s.ore > 0 && api.time() - stateT > 16))) { state = 'dump'; stateT = api.time(); dumpT = 0; }
      if (state === 'dump' && (s.ore === 0 || api.time() - stateT > 14)) { state = 'collect'; stateT = api.time(); target = null; dumpT = 0; }
      if (state === 'dump') { api.intake(false); dump(api); } else collect(api);
    },
  };
}
