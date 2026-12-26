// SKYFORGE field and game constants. SI units (m, kg, s). Blue wall at x = 0.
export const IN = 0.0254;
export const LB = 0.453592;
export const G = 9.81;

export const FIELD = { L: 16.5, W: 8.1 };
export const MATCH = { auto: 15, teleop: 135, endgame: 20 };
export const DT = 0.01;            // physics step
export const CONTROL_EVERY = 2;    // robot code runs at 50 Hz

export const PIECE = {
  ore: { radius: 0.089, mass: 0.2 },                // 7 in foam ball
  crate: { radius: 0.125, size: 0.23, mass: 0.45 }, // ~9 in soft cube
};

export const LIMITS = {
  weightLb: 115, perimeterIn: 110, startHeightIn: 30, maxHeightIn: 78,
  extensionIn: 12, motors: 18, cameras: 3, oreCapacity: 5, crateCapacity: 1,
  bumperIn: 3.25, bumperLb: 14, batteryLb: 13,
};

// Elements for the BLUE alliance. Red is the 180 degree rotation: (L - x, W - y).
export const ELEMENTS = {
  furnace: { x: 0.55, y: 4.05, rimZ: 2.1, radius: 0.55, base: { x0: 0, x1: 0.95, y0: 3.55, y1: 4.55, h: 1.7 } },
  smelter: { x: 0.25, y: 1.6, halfX: 0.25, halfY: 0.6, rimZ: 0.48 },
  anvil: { x: 4.0, y: 4.05, halfX: 0.18, halfY: 1.0, h: 1.95, levels: [0.45, 1.1, 1.75], cols: [-0.65, 0, 0.65], slotOffset: 0.08 },
  rig: { x: 1.3, y: 6.75, halfY: 1.0, lowZ: 1.0, highZ: 1.9, zoneX: 0.75, zoneY: 0.95 },
  chute: { x: 7.2, y: 0.35 },
  divider: { x: 5.6, clearance: 0.6, walls: [[1.5, 2.6], [5.5, 6.6]], gates: [[0, 1.5], [6.6, 8.1]] },
};

export const START_SLOTS = [ { x: 2.1, y: 5.55 }, { x: 2.1, y: 4.05 }, { x: 2.1, y: 2.45 } ];

export const POINTS = {
  leave: 3,
  oreFurnace: { auto: 4, teleop: 2 }, oreSmelter: { auto: 2, teleop: 1 },
  crate: { auto: [5, 7, 10], teleop: [3, 4, 6] },
  heatedBonus: 1, heatedCrates: 4,
  park: 2, climbLow: 8, climbHigh: 15,
  pinFoul: 5, climbFoul: 10,
  win: 3, tie: 1,
};
export const RP = { forgeOre: 25, anvilPerLevel: 2, summitPoints: 23 };

export const flip = (p) => ({ x: FIELD.L - p.x, y: FIELD.W - p.y });
export const toAlliance = (alliance, x, y) => (alliance === 'blue' ? { x, y } : { x: FIELD.L - x, y: FIELD.W - y });
export const headingToAlliance = (alliance, h) => wrap(alliance === 'blue' ? h : h + Math.PI);
export function wrap(a) { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; }
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Deterministic RNG (mulberry32)
export function makeRng(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.gauss = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
  return r;
}

// Static obstacles as axis-aligned boxes. `beam` = only blocks robots taller than clearance.
export function buildObstacles() {
  const blue = [];
  const E = ELEMENTS;
  const add = (kind, x0, x1, y0, y1, h, extra = {}) => blue.push({ kind, x0, x1, y0, y1, h, ...extra });
  const b = E.furnace.base; add('furnace', b.x0, b.x1, b.y0, b.y1, b.h);
  add('smelter', 0, E.smelter.halfX * 2, E.smelter.y - E.smelter.halfY, E.smelter.y + E.smelter.halfY, E.smelter.rimZ);
  const a = E.anvil; add('anvil', a.x - a.halfX, a.x + a.halfX, a.y - a.halfY, a.y + a.halfY, a.h);
  const r = E.rig;
  for (const s of [-1, 1]) add('rigpost', r.x - 0.07, r.x + 0.07, r.y + s * r.halfY - 0.07, r.y + s * r.halfY + 0.07, r.highZ + 0.1);
  const d = E.divider;
  for (const [y0, y1] of d.walls) add('wall', d.x - 0.1, d.x + 0.1, y0, y1, 0.9);
  for (const [y0, y1] of d.gates) add('gate', d.x - 0.12, d.x + 0.12, y0, y1, d.clearance + 0.2, { beam: d.clearance });
  const red = blue.map((o) => ({ ...o, x0: FIELD.L - o.x1, x1: FIELD.L - o.x0, y0: FIELD.W - o.y1, y1: FIELD.W - o.y0, alliance: 'red' }));
  blue.forEach((o) => (o.alliance = 'blue'));
  return blue.concat(red);
}

// AprilTags: id, position, facing yaw (blue frame; red mirrored with id + 10)
export const TAGS = (() => {
  const blue = [
    { id: 1, x: 0.96, y: 4.05, z: 1.2, yaw: 0 },
    { id: 2, x: 0.51, y: 1.6, z: 0.3, yaw: 0 },
    { id: 3, x: 3.81, y: 3.72, z: 0.8, yaw: Math.PI },
    { id: 4, x: 3.81, y: 4.38, z: 0.8, yaw: Math.PI },
    { id: 5, x: 5.49, y: 2.05, z: 0.6, yaw: Math.PI },
    { id: 6, x: 5.71, y: 6.05, z: 0.6, yaw: 0 },
    { id: 7, x: 0.02, y: 6.75, z: 1.3, yaw: 0 },
  ];
  return blue.concat(blue.map((t) => ({ id: t.id + 10, x: FIELD.L - t.x, y: FIELD.W - t.y, z: t.z, yaw: wrap(t.yaw + Math.PI) })));
})();
