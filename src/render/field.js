import * as THREE from 'three';
import { FIELD, ELEMENTS, TAGS, START_SLOTS, PIECE, flip, buildObstacles } from '../sim/constants.js';
import { mat, box, cyl, label } from './util.js';

const TEAM = { blue: 0x1d5fd6, red: 0xd1262f };

export function buildField() {
  const g = new THREE.Group();
  box(g, FIELD.L, FIELD.W, 0.05, FIELD.L / 2, FIELD.W / 2, -0.026, 0x3a3d45);
  box(g, FIELD.L + 6, FIELD.W + 6, 0.02, FIELD.L / 2, FIELD.W / 2, -0.07, 0x17181c);
  // perimeter
  const glass = mat(0x9fc4ff, { transparent: true, opacity: 0.12, depthWrite: false });
  for (const y of [-0.03, FIELD.W + 0.03]) { box(g, FIELD.L, 0.04, 0.5, FIELD.L / 2, y, 0.25, glass); box(g, FIELD.L, 0.06, 0.05, FIELD.L / 2, y, 0.52, 0xb8bec8); }
  for (const [x, c] of [[-0.05, TEAM.blue], [FIELD.L + 0.05, TEAM.red]]) box(g, 0.08, FIELD.W, 0.5, x, FIELD.W / 2, 0.25, c);
  box(g, 0.05, FIELD.W, 0.005, FIELD.L / 2, FIELD.W / 2, 0.001, 0xeeeeee);

  for (const side of ['blue', 'red']) {
    const col = TEAM[side];
    const q = (p) => (side === 'blue' ? p : flip(p));
    const dir = side === 'blue' ? 1 : -1;
    // furnace: tower plus open hexagonal funnel
    const F = ELEMENTS.furnace, f = q(F), b = F.base;
    const c = q({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
    box(g, b.x1 - b.x0, b.y1 - b.y0, b.h, c.x, c.y, b.h / 2, 0x4b4f59);
    box(g, b.x1 - b.x0 + 0.02, b.y1 - b.y0 + 0.02, 0.12, c.x, c.y, 1.5, col);
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(F.radius, F.radius * 0.6, 0.4, 6, 1, true), mat(col, { side: THREE.DoubleSide, transparent: true, opacity: 0.75 }));
    funnel.rotation.x = Math.PI / 2; funnel.position.set(f.x, f.y, F.rimZ - 0.2); g.add(funnel);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(F.radius, 0.025, 6, 6), mat(0xffa53a, { emissive: 0x552200 }));
    rim.position.set(f.x, f.y, F.rimZ); rim.rotation.z = Math.PI / 2; g.add(rim);
    // smelter trough
    const S = ELEMENTS.smelter, s = q(S);
    box(g, S.halfX * 2, S.halfY * 2, 0.05, s.x, s.y, 0.025, 0x555a66);
    for (const dy of [-S.halfY, S.halfY]) box(g, S.halfX * 2, 0.04, S.rimZ, s.x, s.y + dy, S.rimZ / 2, col);
    for (const dx of [-S.halfX, S.halfX]) box(g, 0.03, S.halfY * 2, S.rimZ, s.x + dx, s.y, S.rimZ / 2, mat(col, { transparent: true, opacity: 0.55 }));
    // anvil rack with shelves on the face toward the owner's wall
    const A = ELEMENTS.anvil, a = q(A);
    for (const dy of [-A.halfY, -0.33, 0.33, A.halfY]) box(g, 0.1, 0.05, A.h, a.x + dir * 0.08, a.y + dy, A.h / 2, 0x9aa0ab);
    for (const lv of A.levels) {
      box(g, A.halfX * 2, A.halfY * 2 + 0.05, 0.02, a.x, a.y, lv - PIECE.crate.size / 2 - 0.02, 0x6d727d);
      for (const cl of A.cols) box(g, 0.02, 0.3, 0.02, a.x - dir * A.halfX, a.y + dir * cl, lv - PIECE.crate.size / 2, col);
    }
    // bellows rig: posts and two rungs
    const R = ELEMENTS.rig, r = q(R);
    for (const dy of [-R.halfY, R.halfY]) box(g, 0.12, 0.12, R.highZ + 0.1, r.x, r.y + dy, (R.highZ + 0.1) / 2, col);
    for (const z of [R.lowZ, R.highZ]) cyl(g, 0.025, R.halfY * 2, r.x, r.y, z, 0xd8dce3, 'y');
    const zone = new THREE.Mesh(new THREE.PlaneGeometry(R.zoneX * 2, R.zoneY * 2), mat(col, { transparent: true, opacity: 0.18, depthWrite: false }));
    zone.position.set(r.x, r.y, 0.003); g.add(zone);
    const ch = q(ELEMENTS.chute);
    box(g, 0.6, 0.12, 0.9, ch.x, side === 'blue' ? 0.02 : FIELD.W - 0.02, 0.45, col);
    for (const sl of START_SLOTS) { const p = q(sl); box(g, 0.04, 0.9, 0.004, p.x - dir * 0.55, p.y, 0.002, col); }
  }
  // divider walls and low gates
  for (const o of buildObstacles()) {
    const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2, sx = o.x1 - o.x0, sy = o.y1 - o.y0;
    if (o.kind === 'wall') box(g, sx, sy, o.h, cx, cy, o.h / 2, 0x747a87);
    if (o.kind === 'gate') {
      box(g, sx, sy, o.h - o.beam, cx, cy, (o.h + o.beam) / 2, mat(0xe6b800, { transparent: true, opacity: 0.8 }));
      for (const y of [o.y0 + 0.02, o.y1 - 0.02]) box(g, 0.06, 0.04, o.beam, cx, y, o.beam / 2, 0x747a87);
    }
  }
  // AprilTags
  for (const t of TAGS) {
    const tex = label(String(t.id), { color: '#000', bg: '#fff', w: 64, h: 64, size: 34 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(t.x + Math.cos(t.yaw) * 0.012, t.y + Math.sin(t.yaw) * 0.012, t.z);
    m.up.set(0, 0, 1);
    m.lookAt(t.x + Math.cos(t.yaw), t.y + Math.sin(t.yaw), t.z);
    g.add(m);
  }
  g.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  return g;
}

export function buildPieceMeshes(scene) {
  const ore = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(PIECE.ore.radius, 1), mat(0xff7d19), 90);
  const crate = new THREE.InstancedMesh(new THREE.BoxGeometry(PIECE.crate.size, PIECE.crate.size, PIECE.crate.size), mat(0x9137d7), 90);
  for (const m of [ore, crate]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; scene.add(m); }
  const d = new THREE.Object3D();
  return function update(world) {
    let no = 0, nc = 0;
    const put = (mesh, i, x, y, z, rz) => { d.position.set(x, y, z); d.rotation.set(0, 0, rz); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); };
    for (const p of world.pieces) {
      if (p.type === 'ore') { if (no < 90) put(ore, no++, p.x, p.y, p.z, 0); }
      else if (nc < 90) put(crate, nc++, p.x, p.y, p.z, p.id * 0.3);
    }
    // crates sitting on the anvils
    const A = ELEMENTS.anvil;
    for (const side of ['blue', 'red']) world.slots[side].forEach((full, i) => {
      if (!full || nc >= 90) return;
      const local = { x: A.x - A.halfX + 0.06, y: A.y + A.cols[i % 3] };
      const q = side === 'blue' ? local : flip(local);
      put(crate, nc++, q.x, q.y, A.levels[Math.floor(i / 3)], 0);
    });
    ore.count = no; crate.count = nc;
    ore.instanceMatrix.needsUpdate = crate.instanceMatrix.needsUpdate = true;
  };
}
