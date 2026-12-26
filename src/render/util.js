import * as THREE from 'three';
// Sim space is x/y on the floor, z up. The whole scene uses z-up so no conversions are needed.
const mats = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) mats.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
  return mats.get(key);
}
const boxes = new THREE.BoxGeometry(1, 1, 1);
export function box(parent, sx, sy, sz, x, y, z, material) {
  const m = new THREE.Mesh(boxes, typeof material === 'object' ? material : mat(material));
  m.scale.set(sx, sy, sz); m.position.set(x, y, z); parent.add(m); return m;
}
const cyls = new Map();
// cylinder whose axis is 'x' | 'y' | 'z'
export function cyl(parent, radius, len, x, y, z, material, axis = 'z', seg = 16) {
  if (!cyls.has(seg)) cyls.set(seg, new THREE.CylinderGeometry(1, 1, 1, seg));
  const m = new THREE.Mesh(cyls.get(seg), typeof material === 'object' ? material : mat(material));
  m.scale.set(radius, len, radius); m.position.set(x, y, z);
  if (axis === 'z') m.rotation.x = Math.PI / 2; else if (axis === 'x') m.rotation.z = Math.PI / 2;
  parent.add(m); return m;
}
export function label(text, { color = '#fff', bg = null, w = 256, h = 64, size = 44 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = color; g.font = `bold ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2, w - 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
