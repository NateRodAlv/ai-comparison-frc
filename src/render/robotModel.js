// Builds an articulated 3D model of any legal robot design.
import * as THREE from 'three';
import { IN, ELEMENTS, PIECE } from '../sim/constants.js';
import { mat, box, cyl, label } from './util.js';

const ALU = 0xc3c8d0, DARK = 0x23252b, PLATE = 0x555b66, ROLLER = 0x2f8f5b;

export function buildRobot(spec, alliance = 'blue', teamLabel = '') {
  const design = spec.design || {};
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const L = spec.length, W = spec.width, H = spec.height;
  const accent = new THREE.Color(design.color || '#d9a441').getHex();
  const railZ = 0.085;

  // frame: 2x1 tube rails and belly pan
  for (const s of [-1, 1]) {
    box(body, L, 0.025, 0.05, 0, s * (W / 2 - 0.0125), railZ, ALU);
    box(body, 0.025, W - 0.05, 0.05, s * (L / 2 - 0.0125), 0, railZ, ALU);
  }
  box(body, L - 0.05, W - 0.05, 0.004, 0, 0, 0.062, PLATE);

  // drivetrain
  const wheels = [], modules = [];
  const r = ((design.drivetrain?.wheel_diameter_in || 4) * IN) / 2;
  if (spec.perf.type === 'swerve') {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const m = new THREE.Group(); m.position.set(sx * (L / 2 - 0.075), sy * (W / 2 - 0.075), 0); body.add(m);
      box(m, 0.13, 0.13, 0.012, 0, 0, railZ + 0.032, DARK);
      cyl(m, 0.03, 0.09, 0.028, 0.02, railZ + 0.082, DARK);
      cyl(m, 0.03, 0.09, -0.032, -0.02, railZ + 0.082, DARK);
      cyl(m, 0.031, 0.012, 0.028, 0.02, railZ + 0.132, accent);
      const steer = new THREE.Group(); m.add(steer);
      const wheel = new THREE.Group(); wheel.position.z = r; steer.add(wheel);
      cyl(wheel, r, 0.038, 0, 0, 0, 0x1a1b1e, 'y');
      cyl(wheel, r * 0.55, 0.041, 0, 0, 0, ALU, 'y', 8);
      box(wheel, r * 1.5, 0.042, 0.008, 0, 0, 0, PLATE);
      modules.push(steer); wheels.push(wheel);
    }
  } else {
    const n = design.drivetrain?.motors > 4 ? 4 : 3;
    for (const sy of [-1, 1]) {
      box(body, L - 0.04, 0.02, 0.07, 0, sy * (W / 2 - 0.09), railZ, ALU);
      for (let i = 0; i < n; i++) {
        const wheel = new THREE.Group(); wheel.position.set(-L / 2 + r + 0.02 + (i * (L - 2 * r - 0.04)) / (n - 1), sy * (W / 2 - 0.055), r); body.add(wheel);
        cyl(wheel, r, 0.04, 0, 0, 0, 0x25262a, 'y'); cyl(wheel, r * 0.4, 0.044, 0, 0, 0, ALU, 'y', 6); box(wheel, r * 1.6, 0.045, 0.01, 0, 0, 0, PLATE);
        wheels.push(wheel);
      }
      for (const dx of [-0.06, 0.06]) cyl(body, 0.033, 0.1, dx, sy * (W / 2 - 0.16), railZ + 0.02, DARK, 'y');
    }
  }

  // electronics
  box(body, 0.18, 0.08, 0.16, -L / 2 + 0.17, 0, 0.145, 0x151515);                 // battery
  box(body, 0.19, 0.085, 0.02, -L / 2 + 0.17, 0, 0.23, 0xc9252d);
  box(body, 0.14, 0.14, 0.03, 0.05, W / 5, 0.08, 0x2c6cb0);                        // controller
  box(body, 0.19, 0.11, 0.035, 0.05, -W / 6, 0.082, 0x8a1f1f);                     // power distribution
  box(body, 0.09, 0.05, 0.02, -0.08, W / 4, 0.075, 0xeeeeee);                      // radio

  // bumpers
  const bumpers = new THREE.Group(); body.add(bumpers);
  const bw = 3.25 * IN, bcol = alliance === 'blue' ? 0x1b50c0 : 0xc0222b;
  for (const s of [-1, 1]) {
    box(bumpers, L + 2 * bw, bw, 0.127, 0, s * (W / 2 + bw / 2), 0.11, bcol);
    box(bumpers, bw, W, 0.127, s * (L / 2 + bw / 2), 0, 0.11, bcol);
    const tex = label(teamLabel, { color: '#fff', bg: alliance === 'blue' ? '#1b50c0' : '#c0222b' });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.085), new THREE.MeshBasicMaterial({ map: tex }));
    plate.position.set(0, s * (W / 2 + bw + 0.002), 0.11); plate.rotation.set(Math.PI / 2, s > 0 ? Math.PI : 0, 0);
    bumpers.add(plate);
  }

  // over-the-bumper intake: pivots down and out from the front rail
  let intake = null, intakeRollers = [];
  if (spec.intake) {
    intake = new THREE.Group(); intake.position.set(L / 2 - 0.04, 0, 0.25); body.add(intake);
    const reach = bw + spec.intake.extM + 0.03, len = Math.hypot(reach, 0.14);
    const arm = new THREE.Group(); intake.add(arm);
    for (const s of [-1, 1]) box(arm, len, 0.008, 0.06, len / 2, s * (spec.intake.widthM / 2), 0, accent);
    for (const [x, rr] of [[len, 0.028], [len * 0.62, 0.022]]) {
      const roll = new THREE.Group(); roll.position.x = x; arm.add(roll);
      cyl(roll, rr, spec.intake.widthM - 0.01, 0, 0, 0, ROLLER, 'y', 8);
      box(roll, rr * 2.3, spec.intake.widthM * 0.8, 0.006, 0, 0, 0, DARK);
      intakeRollers.push(roll);
    }
    cyl(arm, 0.028, 0.07, 0.04, spec.intake.widthM / 2 + 0.03, 0, DARK, 'y');
    intake.userData = { arm, down: Math.atan2(0.14, reach) };
  }

  // hopper walls and stored ore
  const storedOre = [];
  if (spec.capacity > 0) {
    const poly = mat(0xbfd8ee, { transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const top = Math.min(H - 0.03, 0.42);
    if (spec.capacity > 1) for (const s of [-1, 1]) box(body, L * 0.5, 0.004, top - 0.1, 0.03, s * (W / 2 - 0.11), (top + 0.1) / 2, poly);
    for (let i = 0; i < spec.capacity; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(PIECE.ore.radius, 1), mat(0xff7d19));
      m.position.set(0.12 - Math.floor(i / 2) * 0.16, (i % 2 ? 1 : -1) * 0.09, 0.19 + (i === 4 ? 0.14 : 0));
      body.add(m); storedOre.push(m);
    }
  }

  // shooter (on a turret if it has one)
  let turret = null, hood = null, flywheel = null;
  const sh = spec.shooter;
  if (sh) {
    turret = new THREE.Group(); turret.position.set(spec.elevator ? -L * 0.22 : -L * 0.06, 0, sh.exitM - 0.09); body.add(turret);
    if (sh.turretDeg > 0) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 6, 28), mat(accent)); ring.position.z = -0.08; turret.add(ring); }
    for (const s of [-1, 1]) {
      box(turret, 0.17, 0.008, 0.16, 0, s * 0.11, -0.01, PLATE);
      cyl(turret, 0.03, 0.07, -0.01, s * 0.15, 0, DARK, 'y');
    }
    flywheel = new THREE.Group(); turret.add(flywheel);
    cyl(flywheel, sh.wheelM / 2, 0.17, 0, 0, 0, 0x2a2c31, 'y'); box(flywheel, sh.wheelM * 0.9, 0.18, 0.008, 0, 0, 0, accent);
    hood = new THREE.Group(); turret.add(hood);
    const rad = sh.wheelM / 2 + 0.11;
    for (let i = 0; i < 5; i++) { const a = 1.75 + i * 0.26; const seg = box(hood, 0.006, 0.21, rad * 0.28, Math.cos(a) * rad, 0, Math.sin(a) * rad, mat(accent)); seg.rotation.y = Math.PI / 2 - a + Math.PI / 2; }
    for (const s of [-1, 1]) box(body, 0.03, 0.02, Math.max(0.02, sh.exitM - 0.19), turret.position.x, s * 0.11, (sh.exitM - 0.19) / 2 + 0.09, ALU);
  }

  // elevator: nested stages plus carriage and gripper
  const stages = []; let carriage = null, heldCrate = null;
  const el = spec.elevator;
  if (el) {
    const baseX = 0.02, stageH = H - 0.1;
    for (let i = 0; i <= el.stages; i++) {
      const g = new THREE.Group(); body.add(g);
      const half = 0.2 - i * 0.028;
      g.userData.rails = [-1, 1].map((s) => box(g, 0.05 - i * 0.006, 0.025, stageH, baseX - i * 0.012, s * half, 0.08 + stageH / 2, i ? (i % 2 ? PLATE : ALU) : ALU));
      box(g, 0.02, half * 2, 0.025, baseX - i * 0.012, 0, 0.08 + stageH - 0.012, ALU);
      stages.push(g);
    }
    for (const s of [-1, 1]) cyl(body, 0.03, 0.08, baseX - 0.08, s * 0.2, 0.13, DARK, 'y');
    carriage = new THREE.Group(); body.add(carriage);
    const front = L / 2 + el.reachM;
    box(carriage, 0.02, 0.24, 0.12, baseX + 0.05, 0, 0, accent);
    const arm = front - baseX - 0.06;
    for (const s of [-1, 1]) { box(carriage, arm, 0.012, 0.04, baseX + 0.05 + arm / 2, s * 0.135, 0.02, PLATE); box(carriage, 0.14, 0.015, 0.09, front, s * 0.128, 0, mat(accent)); cyl(carriage, 0.022, 0.1, front - 0.05, s * 0.128, 0, ROLLER); }
    heldCrate = box(carriage, PIECE.crate.size, PIECE.crate.size, PIECE.crate.size, front, 0, 0, 0x9137d7);
  } else if (spec.intake?.pieces.includes('crate')) {
    heldCrate = box(body, PIECE.crate.size, PIECE.crate.size, PIECE.crate.size, L / 4, 0, 0.21, 0x9137d7);
  }

  // climber: telescoping hook
  let hookTube = null, hook = null;
  if (spec.climber) {
    const x = -L / 2 + 0.06, y = W / 2 - 0.19;
    hookTube = []; hook = [];
    for (const s of [-1, 1]) {
      box(body, 0.045, 0.045, H - 0.14, x, s * y, 0.08 + (H - 0.14) / 2, DARK);
      hookTube.push(box(body, 0.03, 0.03, 0.2, x, s * y, H - 0.1, ALU));
      const h = new THREE.Group(); h.position.set(x, s * y, H - 0.06); body.add(h); hook.push(h);
      box(h, 0.09, 0.014, 0.02, 0.03, 0, 0.03, accent); box(h, 0.014, 0.014, 0.06, 0.075, 0, 0.005, accent);
    }
  }

  // cameras
  const frusta = new THREE.Group(); frusta.visible = false; body.add(frusta);
  for (const c of spec.cameras) {
    const g = new THREE.Group(); g.position.set(c.x, c.y, c.z); g.rotation.order = 'ZYX'; g.rotation.set(0, -c.pitch, c.yaw); body.add(g);
    box(g, 0.035, 0.07, 0.045, 0, 0, 0, 0x101012); cyl(g, 0.012, 0.012, 0.022, 0, 0, 0x3355aa, 'x');
    if (c.z > 0.14) box(body, 0.012, 0.012, c.z - 0.1, c.x - 0.02, c.y, (c.z + 0.1) / 2, ALU);
    const d = 1.4, hw = Math.tan(c.hfov / 2) * d, hh = hw * 0.75;
    const pts = [[hw, hh], [-hw, hh], [-hw, -hh], [hw, -hh]].map(([y, z]) => new THREE.Vector3(d, y, z)), o = new THREE.Vector3();
    const seg = []; pts.forEach((p, i) => seg.push(o, p, p, pts[(i + 1) % 4]));
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), new THREE.LineBasicMaterial({ color: 0x66ddff }));
    lines.position.copy(g.position); lines.rotation.copy(g.rotation); frusta.add(lines);
  }

  // optional custom detail parts from robot.json
  for (const p of (design.visual_parts || []).slice(0, 400)) {
    const [x = 0, y = 0, z = 0] = (p.pos_in || []).map((v) => v * IN);
    const size = (p.size_in || [1, 1, 1]).map((v) => Math.min(60, Math.abs(v)) * IN);
    const color = new THREE.Color(p.color || '#999999').getHex();
    const m = p.shape === 'cylinder' ? cyl(body, size[0] / 2, size[1] ?? size[0], x, y, z, color, p.axis || 'z') : box(body, size[0], size[1], size[2], x, y, z, color);
    if (p.rot_deg) { m.rotation.x += p.rot_deg[0] * Math.PI / 180; m.rotation.y += p.rot_deg[1] * Math.PI / 180; m.rotation.z += p.rot_deg[2] * Math.PI / 180; }
  }

  // state: robot-like object {intakeDeploy, wheelSpin, wheelAngle, elevH, rpm, turret, hood, ore, crate, climb, ...}
  function pose(s, dt = 0) {
    modules.forEach((m) => (m.rotation.z = s.wheelAngle || 0));
    wheels.forEach((w) => (w.rotation.y = s.wheelSpin || 0));
    if (intake) {
      const { arm, down } = intake.userData, k = s.intakeDeploy || 0;
      arm.rotation.y = -1.45 * (1 - k) + down * k;
      intakeRollers.forEach((q) => (q.rotation.y += dt * 30 * (k > 0.5 ? 1 : 0)));
    }
    storedOre.forEach((m, i) => (m.visible = i < (s.ore || 0)));
    if (turret) {
      turret.rotation.z = s.turret || 0;
      hood.rotation.y = (((s.hood || 60) - 60) * Math.PI) / 180;
      flywheel.rotation.y += dt * Math.min(45, (s.rpm || 0) / 80);
    }
    if (el) {
      const h = Math.max(0.3, s.elevH || 0.3);
      carriage.position.z = h;
      const lift = Math.max(0, h + 0.12 - H);
      // each moving stage stretches downward far enough to stay overlapped with the one below
      const step = lift / el.stages, baseH = H - 0.1;
      stages.forEach((g, i) => {
        g.position.z = step * i;
        const len = i ? Math.max(baseH, step + 0.08) : baseH;
        g.userData.rails.forEach((rail) => { rail.scale.z = len; rail.position.z = 0.08 + baseH - len / 2; });
      });
    }
    if (heldCrate) heldCrate.visible = !!s.crate;
    if (hookTube) {
      let top = H - 0.06, lift = 0;
      if (s.climb) {
        const c = spec.climber, low = Math.min(1, s.climb.t / c.timeLow);
        const reach = Math.min(1, s.climb.t / 0.5);
        lift = Math.max(0, (s.climb.t - 0.5) / (c.timeLow - 0.5)) * 0.3;
        if (s.climb.t > c.timeLow && c.level === 2) lift = 0.3 + Math.min(1, (s.climb.t - c.timeLow) / (c.timeHigh - c.timeLow)) * 0.9;
        const rung = (s.climb.t > c.timeLow && c.level === 2 ? ELEMENTS.rig.highZ : ELEMENTS.rig.lowZ);
        top = low < 1 || c.level === 1 ? (H - 0.06) + (rung - H + 0.06) * reach : rung;
        lift = Math.min(lift, rung - 0.3);
      } else if (s.extendHook) top = spec.climber.hookM;
      body.position.z = lift;
      const localTop = Math.max(H - 0.06, top - lift);
      hook.forEach((h) => (h.position.z = localTop));
      hookTube.forEach((t) => { t.scale.z = localTop - (H - 0.16); t.position.z = (localTop + H - 0.16) / 2; });
    }
  }
  pose({});
  return { root, pose, bumpers, frusta };
}
