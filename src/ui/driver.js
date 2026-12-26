// Turns driver input into robot commands (the "teleop code" for a human driver).
// With assist on: auto-aim + auto-fire on Space, auto-align + place on F.
import { wrap } from '../sim/constants.js';

export function createDriver(getInput, opts) {
  const st = { level: 2, fieldOriented: true, climb: false, input: null };
  return {
    state: st,
    // called once per rendered frame: edge-triggered buttons
    poll() {
      const i = (st.input = getInput());
      if (i.climb) st.climb = !st.climb;
      if (i.fieldToggle) st.fieldOriented = !st.fieldOriented;
      if (i.level != null) st.level = i.level;
      if (i.drop) st.drop = true;
      return i;
    },
    // called at 50 Hz by the match loop
    update(robot, api) {
      const i = st.input;
      if (!i) return;
      const R = api.robot, s = api.sensors(), p = api.pose(), F = api.field;
      const scale = i.slow ? 0.35 : 1;
      const vx = i.forward * R.maxSpeed * scale, vy = i.left * R.maxSpeed * scale, om = i.turn * R.maxOmega * 0.75 * scale;
      api.limitAccel(opts.assist() ? s.safeAccel : Infinity);
      if (R.drivetrain === 'swerve' && st.fieldOriented) api.drive(vx, vy, om);
      else api.driveRobot(vx, vy, om);
      api.intake(i.intake);
      // elevator stays down while carrying (safe to drive fast); it rises while place (F) is held
      let elev = st.level >= 0 && s.hasCrate && i.place ? F.anvil.levels[st.level] : 0.3;
      if (i.eject) api.outtake();
      if (i.shoot && R.shooter) {
        const dx = F.furnace.x - p.x, dy = F.furnace.y - p.y, v = api.velocity();
        const first = api.solveShot(Math.hypot(dx, dy));
        const t = first?.timeOfFlight || 0.7;
        const ax = dx - v.vx * t, ay = dy - v.vy * t;             // lead the shot while moving
        const shot = api.solveShot(Math.hypot(ax, ay));
        const heading = Math.atan2(ay, ax);
        if (shot) {
          const turret = R.shooter.turretRange > 0 ? wrap(heading - p.heading) : null;
          api.shooter(shot.rpm, shot.hoodDeg, turret);
          let aimed = true;
          if (opts.assist()) {
            if (R.shooter.turretRange >= 6.2) aimed = Math.abs(wrap(turret - s.turret)) < 0.06;
            else {
              const err = wrap(heading - p.heading - (R.shooter.turretRange > 0 ? s.turret : 0));
              aimed = Math.abs(err) < 0.05;
              if (R.drivetrain === 'swerve') api.drive(vx * 0.6, vy * 0.6, err * 6);
              else api.driveRobot(vx * 0.3, 0, err * 5);
            }
          }
          if (aimed && Math.abs(s.rpm - shot.rpm) < 90 && Math.abs(s.hoodDeg - shot.hoodDeg) < 2) api.feed();
        }
      } else if (i.shoot) api.eject();
      else if (R.shooter) api.shooter(s.ore ? 1800 : 0);

      if (i.place && R.elevator && s.hasCrate) {
        const lv = Math.max(0, st.level);
        elev = F.anvil.levels[lv];
        const free = [0, 1, 2].map((c) => ({ c, y: F.anvil.y + F.anvil.cols[c] })).filter((q) => !s.anvilSlots[lv * 3 + q.c]).sort((a, b) => Math.abs(a.y - p.y) - Math.abs(b.y - p.y))[0];
        if (free) {
          const x = F.anvil.scoringX - R.length / 2 - R.elevator.reach;
          const near = Math.hypot(x - p.x, free.y - p.y);
          if (opts.assist() && near < 1.6 && p.x < x + 0.12) {
            api.driveTo(x, free.y, 0, { maxSpeed: 1.2, tolerance: 0.05 });
            const v = api.velocity();
            if (near < 0.09 && Math.hypot(v.vx, v.vy) < 0.3 && Math.abs(p.heading) < 0.12 && Math.abs(s.elevatorHeight - elev) < 0.08) api.place();
          }
        }
      }
      if (st.drop) { api.place(); st.drop = false; }
      api.elevator(elev);
      if (st.climb) api.climb(R.climber?.maxLevel || 1);
    },
  };
}
