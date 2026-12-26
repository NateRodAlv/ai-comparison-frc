// One robot instance: drivetrain dynamics and mechanisms. Commands come from robot.cmd.
import { G, IN, FIELD, ELEMENTS, clamp, wrap, toAlliance } from './constants.js';

export const blankCmd = () => ({ vx: 0, vy: 0, omega: 0, accelLimit: Infinity, intake: false, outtake: false,
  rpm: 0, hood: null, turret: null, elevator: null, climb: 0, feed: false, eject: false, place: false });

export class Robot {
  constructor(spec, { alliance, slot, index, rng, preload = 'ore', start }) {
    this.spec = spec; this.alliance = alliance; this.slot = slot; this.index = index; this.rng = rng;
    this.x = start.x; this.y = start.y; this.th = alliance === 'blue' ? 0 : Math.PI;
    this.startX = this.x; this.startY = this.y;
    this.vx = 0; this.vy = 0; this.w = 0;
    this.cmd = blankCmd();
    this.ore = preload === 'ore' ? Math.min(spec.capacity, Math.max(spec.shooter || spec.intake?.pieces.includes('ore') ? 1 : 0, 0)) : 0;
    this.crate = preload === 'crate' && (spec.elevator || spec.intake?.pieces.includes('crate')) ? 1 : 0;
    this.intakeDeploy = 0; this.acquire = null;
    this.elevH = 0.3; this.elevTarget = 0.3; this.elevV = 0;
    this.rpm = 0; this.rpmTarget = 0;
    this.hood = spec.shooter ? spec.shooter.hoodMin : 0; this.turret = 0;
    this.feedCool = 0; this.placeCool = 0;
    this.climb = null; this.climbLevel = 0;
    this.tipT = 0; this.disabledT = 0; this.tipped = false;
    this.battery = 12.6; this.current = 0; this.accel = 0;
    this.wheelAngle = 0; this.wheelSpin = 0;
    this.odom = { x: this.x, y: this.y, th: this.th };
    this.odomScale = 1 + rng.gauss() * 0.012; this.gyroDrift = rng.gauss() * 0.0015;
    const L = spec.length + 0.17, W = spec.width + 0.17;
    this.mass = spec.mass; this.inertia = spec.mass * (L * L + W * W) / 12;
    this.stats = { ore: 0, shots: 0, crates: 0, fouls: 0, tips: 0 };
  }

  get hl() { return this.spec.halfL; }
  get hw() { return this.spec.halfW; }
  get height() {
    let h = this.spec.height;
    if (this.spec.elevator && this.elevH > 0.45) h = Math.max(h, this.elevH + 0.2);
    if (this.climb) h = Math.max(h, this.spec.climber.hookM);
    return h;
  }
  get comNow() { return this.spec.comH + Math.max(0, this.elevH - 0.5) * 0.22; }
  get safeAccel() { return 0.92 * G * (Math.min(this.spec.length, this.spec.width) / 2 - 0.06) / this.comNow; }
  inRigZone() {
    const p = toAlliance(this.alliance, this.x, this.y), r = ELEMENTS.rig;
    return Math.abs(p.x - r.x) < r.zoneX && Math.abs(p.y - r.y) < r.zoneY;
  }

  // Mechanisms + drive velocity update. `world` supplies gate/climb checks.
  update(dt, world) {
    const s = this.spec, c = this.cmd;
    if (this.disabledT > 0) { this.disabledT -= dt; if (this.disabledT <= 0) this.tipped = false; }
    const enabled = world.enabled && this.disabledT <= 0;

    // --- climbing ---
    if (enabled && c.climb > 0 && !this.climb && s.climber && world.phase === 'teleop' && this.inRigZone()
        && Math.hypot(this.vx, this.vy) < 0.4 && !world.rigBlocked(this)) {
      this.climb = { t: 0, target: Math.min(c.climb, s.climber.level) };
    }
    if (this.climb) {
      this.vx = this.vy = this.w = 0;
      if (world.enabled) {
        const max = this.climb.target === 2 ? s.climber.timeHigh : s.climber.timeLow;
        this.climb.t = Math.min(max, this.climb.t + dt * clamp((this.battery - 7) / 5, 0.3, 1));
        this.climbLevel = this.climb.t >= s.climber.timeHigh - 1e-6 ? 2 : this.climb.t >= s.climber.timeLow - 1e-6 ? 1 : 0;
      }
      this.rpm = Math.max(0, this.rpm - 2000 * dt); this.current = 60;
      return;
    }

    // --- intake ---
    const wantIntake = enabled && s.intake && (c.intake || c.outtake);
    this.intakeDeploy = clamp(this.intakeDeploy + (wantIntake ? dt / 0.25 : -dt / 0.3), 0, 1);

    // --- elevator ---
    if (s.elevator) {
      if (enabled && c.elevator != null) this.elevTarget = clamp(c.elevator, 0.3, s.elevator.maxM);
      let target = enabled ? this.elevTarget : this.elevH;
      if (world.underGate(this)) target = Math.min(target, Math.max(0.3, ELEMENTS.divider.clearance - 0.22));
      const want = clamp((target - this.elevH) * 9, -s.elevator.speed, s.elevator.speed);
      this.elevV += clamp(want - this.elevV, -s.elevator.accel * dt, s.elevator.accel * dt);
      this.elevH = clamp(this.elevH + this.elevV * dt, 0.3, s.elevator.maxM);
    }

    // --- shooter ---
    let shooterA = 0;
    if (s.shooter) {
      const sh = s.shooter;
      this.rpmTarget = enabled ? clamp(c.rpm || 0, 0, sh.maxRpm) : 0;
      const motorRpm = this.rpm * sh.gear;
      if (this.rpm < this.rpmTarget) {
        const amps = 45;
        const t = Math.max(0, Math.min(sh.motor.stallNm * (1 - motorRpm / sh.motor.freeRpm), sh.motor.stallNm * amps / sh.motor.stallA));
        const dw = (sh.motors * t * sh.gear / sh.inertia) * dt;
        this.rpm = Math.min(this.rpmTarget, this.rpm + (dw * 60) / (2 * Math.PI));
        shooterA = sh.motors * amps * 0.7;
      } else {
        this.rpm = Math.max(this.rpmTarget, this.rpm - 900 * dt);
        shooterA = this.rpm > 100 ? sh.motors * 8 : 0;
      }
      if (enabled && c.hood != null) this.hood += clamp(clamp(c.hood, sh.hoodMin, sh.hoodMax) - this.hood, -90 * dt, 90 * dt);
      if (enabled && c.turret != null && sh.turretDeg > 0) {
        const half = (sh.turretDeg / 2) * Math.PI / 180;
        const tgt = clamp(wrap(c.turret), -half, half);
        const d = sh.turretDeg >= 360 ? wrap(tgt - this.turret) : tgt - this.turret;
        this.turret = wrap(this.turret + clamp(d, -4.2 * dt, 4.2 * dt));
      }
    }
    this.feedCool -= dt; this.placeCool -= dt;
    this.drive(dt, enabled, shooterA);
  }

  drive(dt, enabled, otherA) {
    const s = this.spec, c = this.cmd, p = s.perf;
    const cos = Math.cos(this.th), sin = Math.sin(this.th);
    let vf = this.vx * cos + this.vy * sin, vl = -this.vx * sin + this.vy * cos;
    // Battery sag limits both top speed and force.
    const volt = clamp(this.battery / 12.3, 0.4, 1);
    let dvx = enabled ? c.vx : 0, dvy = enabled && p.type === 'swerve' ? c.vy : 0, dw = enabled ? c.omega : 0;
    if (![dvx, dvy, dw].every(Number.isFinite)) dvx = dvy = dw = 0;
    const vmax = p.maxSpeed * volt;
    // wheel speed saturation: translation + rotation share the same motors
    const need = Math.hypot(dvx, dvy) + Math.abs(dw) * p.moduleR;
    if (need > vmax) { const k = vmax / need; dvx *= k; dvy *= k; dw *= k; }
    // back-EMF: available force falls off near top speed
    const speed = Math.hypot(vf, vl);
    const emf = clamp((p.freeSpeed * volt - speed) / (p.freeSpeed * 0.45), 0.08, 1);
    const aMax = Math.min(p.motorForce * emf * volt / this.mass, p.mu * G, Math.max(0.5, c.accelLimit || Infinity));
    let ax = (dvx - vf) / 0.09, ay = 0;
    if (p.type === 'swerve') {
      ay = (dvy - vl) / 0.11;
      const m = Math.hypot(ax, ay);
      if (m > aMax) { ax *= aMax / m; ay *= aMax / m; }
    } else {
      ax = clamp(ax, -aMax, aMax);
      ay = clamp(-vl / dt, -p.mu * G, p.mu * G); // wheels resist sliding sideways
    }
    const alphaMax = (Math.min(p.motorForce / this.mass, p.mu * G) * this.mass * p.moduleR / this.inertia) * (p.type === 'tank' ? 0.6 : 1);
    const alpha = clamp((dw - this.w) / 0.07, -alphaMax, alphaMax);
    vf += ax * dt; vl += ay * dt; this.w += alpha * dt;
    this.vx = vf * cos - vl * sin; this.vy = vf * sin + vl * cos;
    this.accel = Math.hypot(ax, p.type === 'swerve' ? ay : this.w * vf);
    // tipping
    if (this.accel > G * (Math.min(s.length, s.width) / 2 - 0.06) / this.comNow) this.tipT += dt;
    else this.tipT = Math.max(0, this.tipT - dt * 2);
    if (this.tipT > 0.16 && this.disabledT <= 0) { this.disabledT = 6; this.tipped = true; this.tipT = 0; this.stats.tips++; this.elevTarget = 0.3; }
    // power model
    const effort = clamp(Math.hypot(ax, ay) * this.mass / Math.max(p.motorForce, 1) + Math.abs(alpha) / Math.max(alphaMax, 1) * 0.5, 0, 1);
    this.current = p.driveMotors * (p.driveA * 0.75 * effort + (speed / p.freeSpeed) * 6) + otherA
      + (this.intakeDeploy > 0.5 ? 20 : 0) + Math.abs(this.elevV) * 30 + 3;
    this.battery += ((12.6 - this.current * 0.014) - this.battery) * Math.min(1, dt / 0.08);
    this.wheelSpin += (vf / 0.05) * dt;
    if (p.type === 'swerve' && speed > 0.15) this.wheelAngle = Math.atan2(vl, vf);
  }

  integrate(dt) {
    const dx = this.vx * dt, dy = this.vy * dt, dth = this.w * dt;
    this.x = clamp(this.x + dx, 0.2, FIELD.L - 0.2); this.y = clamp(this.y + dy, 0.2, FIELD.W - 0.2);
    this.th = wrap(this.th + dth);
    const o = this.odom, moving = Math.abs(dx) + Math.abs(dy) > 1e-5;
    const err = wrap(o.th - this.th), c = Math.cos(err), s = Math.sin(err);
    o.x += (dx * c - dy * s) * this.odomScale; o.y += (dx * s + dy * c) * this.odomScale;
    o.th = wrap(o.th + dth + (moving ? this.gyroDrift * dt : 0));
  }
}
