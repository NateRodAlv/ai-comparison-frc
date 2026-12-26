// Emulated camera + color-blob / AprilTag pipeline. A small software rasterizer draws what each
// robot camera would see; detections come ONLY from those pixels (occlusion, range and noise included).
import { FIELD, PIECE, TAGS, IN, clamp, wrap } from './constants.js';

export const IMG_W = 160, IMG_H = 120;
const NEAR = 0.05;
export const COLORS = {
  ore: [255, 125, 25], crate: [145, 55, 215], red: [205, 25, 35], blue: [25, 70, 205],
  struct: [135, 140, 150], body: [85, 88, 95], floor: [72, 74, 80], wall: [160, 165, 175], tag: [235, 235, 235],
};
const CLASSES = ['', 'ore', 'crate', 'red', 'blue'];

export class Camera {
  constructor(cam) {
    this.cam = cam;
    this.fx = (IMG_W / 2) / Math.tan(cam.hfov / 2);
    this.rgb = new Uint8ClampedArray(IMG_W * IMG_H * 3);
    this.zbuf = new Float32Array(IMG_W * IMG_H);   // stores 1/z
    this.tagbuf = new Uint8Array(IMG_W * IMG_H);
    this.cls = new Uint8Array(IMG_W * IMG_H);
    this.stack = new Int32Array(IMG_W * IMG_H);
    this.detections = []; this.tags = []; this.time = -1;
  }

  setPose(x, y, th) {
    const c = this.cam, cos = Math.cos(th), sin = Math.sin(th);
    const px = x + c.x * cos - c.y * sin, py = y + c.x * sin + c.y * cos;
    const yaw = th + c.yaw, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    this.pos = [px, py, c.z];
    this.f = [cp * cy, cp * sy, sp]; this.r = [sy, -cy, 0]; this.u = [-sp * cy, -sp * sy, cp];
  }

  toCam(p) {
    const dx = p[0] - this.pos[0], dy = p[1] - this.pos[1], dz = p[2] - this.pos[2];
    return [dx * this.r[0] + dy * this.r[1], dx * this.u[0] + dy * this.u[1] + dz * this.u[2], dx * this.f[0] + dy * this.f[1] + dz * this.f[2]];
  }

  clear() {
    this.zbuf.fill(0);
    if (this.sawTag !== false) this.tagbuf.fill(0);
    this.sawTag = false;
    const horizon = clamp(Math.round(IMG_H / 2 + this.fx * Math.tan(this.cam.pitch)), 0, IMG_H);
    const fill = (from, to, col) => { for (let i = from * IMG_W * 3, e = to * IMG_W * 3; i < e; i += 3) { this.rgb[i] = col[0]; this.rgb[i + 1] = col[1]; this.rgb[i + 2] = col[2]; } };
    fill(0, horizon, COLORS.wall); fill(horizon, IMG_H, COLORS.floor);
  }

  polygon(world, color, shade = 1, tag = 0) {
    const pts = world.map((p) => this.toCam(p));
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (a[2] >= NEAR) out.push(a);
      if ((a[2] >= NEAR) !== (b[2] >= NEAR)) {
        const t = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
      }
    }
    if (out.length < 3) return;
    if (tag) this.sawTag = true;
    const s = out.map((p) => [IMG_W / 2 + (this.fx * p[0]) / p[2], IMG_H / 2 - (this.fx * p[1]) / p[2], 1 / p[2]]);
    for (let i = 1; i + 1 < s.length; i++) this.triangle(s[0], s[i], s[i + 1], color, shade, tag);
  }

  triangle(a, b, c, color, shade, tag) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-6) return;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(IMG_W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(IMG_H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const r = color[0] * shade, g = color[1] * shade, bl = color[2] * shade, inv = 1 / area;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const w0 = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) * inv;
        const w1 = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const iz = w0 * a[2] + w1 * b[2] + w2 * c[2], k = y * IMG_W + x;
        if (iz <= this.zbuf[k]) continue;
        this.zbuf[k] = iz; this.tagbuf[k] = tag;
        this.rgb[k * 3] = r; this.rgb[k * 3 + 1] = g; this.rgb[k * 3 + 2] = bl;
      }
    }
  }

  sphere(p, radius, color) {
    const c = this.toCam(p);
    if (c[2] < NEAR + radius) return;
    const u = IMG_W / 2 + (this.fx * c[0]) / c[2], v = IMG_H / 2 - (this.fx * c[1]) / c[2], rr = (this.fx * radius) / c[2];
    if (u + rr < 0 || u - rr > IMG_W || v + rr < 0 || v - rr > IMG_H) return;
    const iz = 1 / (c[2] - radius * 0.5);
    for (let y = Math.max(0, Math.floor(v - rr)); y <= Math.min(IMG_H - 1, Math.ceil(v + rr)); y++) {
      for (let x = Math.max(0, Math.floor(u - rr)); x <= Math.min(IMG_W - 1, Math.ceil(u + rr)); x++) {
        const d2 = ((x + 0.5 - u) ** 2 + (y + 0.5 - v) ** 2) / (rr * rr);
        if (d2 > 1) continue;
        const k = y * IMG_W + x;
        if (iz <= this.zbuf[k]) continue;
        const s = 1 - d2 * 0.35;
        this.zbuf[k] = iz; this.tagbuf[k] = 0;
        this.rgb[k * 3] = color[0] * s; this.rgb[k * 3 + 1] = color[1] * s; this.rgb[k * 3 + 2] = color[2] * s;
      }
    }
  }

  // Vertical prism/box with footprint center (x,y), heading th.
  box(x, y, th, hl, hw, z0, z1, color) {
    const cos = Math.cos(th), sin = Math.sin(th);
    const q = [[hl, hw], [-hl, hw], [-hl, -hw], [hl, -hw]].map(([a, b]) => [x + a * cos - b * sin, y + a * sin + b * cos]);
    const eye = this.pos;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      const nx = (a[0] + b[0]) / 2 - x, ny = (a[1] + b[1]) / 2 - y;
      if ((eye[0] - a[0]) * nx + (eye[1] - a[1]) * ny <= 0) continue; // back face
      const len = Math.hypot(nx, ny) || 1;
      this.polygon([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], color, 0.82 + 0.18 * Math.abs(nx / len));
    }
    if (eye[2] > z1) this.polygon(q.map((p) => [p[0], p[1], z1]), color, 1);
  }

  render(world, selfIndex) {
    this.clear();
    for (const o of world.obstacles) {
      const z0 = o.beam ? o.beam : 0;
      this.box((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, 0, (o.x1 - o.x0) / 2, (o.y1 - o.y0) / 2, z0, o.h, COLORS.struct);
    }
    for (const t of TAGS) {
      const nx = Math.cos(t.yaw), ny = Math.sin(t.yaw);
      const facing = (this.pos[0] - t.x) * nx + (this.pos[1] - t.y) * ny;
      if (facing <= 0 || facing / Math.hypot(this.pos[0] - t.x, this.pos[1] - t.y) < 0.4) continue;
      const h = 0.085, ox = t.x + nx * 0.012, oy = t.y + ny * 0.012;
      this.polygon([[ox - ny * h, oy + nx * h, t.z - h], [ox + ny * h, oy - nx * h, t.z - h], [ox + ny * h, oy - nx * h, t.z + h], [ox - ny * h, oy + nx * h, t.z + h]], COLORS.tag, 1, t.id);
    }
    for (const p of world.pieces) {
      if (p.type === 'ore') this.sphere([p.x, p.y, p.z], p.r, COLORS.ore);
      else this.box(p.x, p.y, 0.3 * p.id, PIECE.crate.size / 2, PIECE.crate.size / 2, p.z - PIECE.crate.radius, p.z + 0.1, COLORS.crate);
    }
    for (const r of world.robots) {
      if (r.index === selfIndex) continue;
      this.box(r.x, r.y, r.th, r.hl, r.hw, 0.04, 0.17, COLORS[r.alliance]);
      this.box(r.x, r.y, r.th, r.spec.length / 2 - 0.03, r.spec.width / 2 - 0.03, 0.17, r.spec.height * 0.85, COLORS.body);
      if (r.spec.elevator && r.elevH > 0.6) this.box(r.x, r.y, r.th, 0.08, 0.2, r.spec.height * 0.85, r.elevH + 0.15, COLORS.struct);
    }
  }

  // Color threshold + connected components.
  detect(rng, blur) {
    const { rgb, cls, stack } = this;
    const exposure = 1 + rng.gauss() * 0.07;
    let seed = (rng() * 0xffffffff) | 1;
    for (let k = 0; k < IMG_W * IMG_H; k++) {
      // gray pixels can never pass the saturation test, so skip the noisy HSV math for them
      const R = rgb[k * 3], Gr = rgb[k * 3 + 1], B = rgb[k * 3 + 2];
      const hi = R > Gr ? (R > B ? R : B) : (Gr > B ? Gr : B), lo = R < Gr ? (R < B ? R : B) : (Gr < B ? Gr : B);
      if (hi - lo < hi * 0.3) { cls[k] = 0; continue; }
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      const n = (seed & 31) - 16;
      const r = R * exposure + n, g = Gr * exposure + ((seed >> 8 & 31) - 16), b = B * exposure + ((seed >> 16 & 31) - 16);
      const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
      let c = 0;
      if (max > 70 && d > max * 0.45) {
        let h = max === r ? ((g - b) / d) * 60 : max === g ? 120 + ((b - r) / d) * 60 : 240 + ((r - g) / d) * 60;
        if (h < 0) h += 360;
        if (h > 14 && h < 45) c = 1;
        else if (h > 255 && h < 305) c = 2;
        else if (h >= 340 || h <= 9) c = 3;
        else if (h > 205 && h < 245) c = 4;
      }
      cls[k] = c;
    }
    const blobs = [];
    for (let k = 0; k < IMG_W * IMG_H; k++) {
      const c = cls[k];
      if (!c) continue;
      let top = 0, n = 0, sx = 0, sy = 0, x0 = IMG_W, x1 = 0, y0 = IMG_H, y1 = 0;
      stack[top++] = k; cls[k] = 0;
      while (top) {
        const i = stack[--top], x = i % IMG_W, y = (i / IMG_W) | 0;
        n++; sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && cls[i - 1] === c) { cls[i - 1] = 0; stack[top++] = i - 1; }
        if (x < IMG_W - 1 && cls[i + 1] === c) { cls[i + 1] = 0; stack[top++] = i + 1; }
        if (y > 0 && cls[i - IMG_W] === c) { cls[i - IMG_W] = 0; stack[top++] = i - IMG_W; }
        if (y < IMG_H - 1 && cls[i + IMG_W] === c) { cls[i + IMG_W] = 0; stack[top++] = i + IMG_W; }
      }
      if (n >= (blur ? 24 : 6)) blobs.push({ cls: CLASSES[c], area: n, u: sx / n + 0.5, v: sy / n + 0.5, box: [x0, y0, x1 + 1, y1 + 1] });
    }
    return blobs;
  }

  // Unit-less ray through pixel (u,v) in world coordinates.
  ray(u, v) {
    const a = (u - IMG_W / 2) / this.fx, b = (IMG_H / 2 - v) / this.fx;
    return [0, 1, 2].map((i) => this.f[i] + this.r[i] * a + this.u[i] * b);
  }

  process(world, robot, rng) {
    this.setPose(robot.x, robot.y, robot.th);
    this.render(world, robot.index);
    const blobs = this.detect(rng, Math.abs(robot.w) > 3);
    const cos = Math.cos(robot.th), sin = Math.sin(robot.th);
    const out = [];
    for (const b of blobs) {
      const isRobot = b.cls === 'red' || b.cls === 'blue';
      const planeZ = isRobot ? 0.05 : PIECE[b.cls].radius;
      const d = this.ray(b.u, isRobot ? b.box[3] : b.v);
      let t = d[2] < -0.03 ? (planeZ - this.pos[2]) / d[2] : -1;
      let onGround = true;
      if (t <= 0 || t > 20) { // ray never meets the floor: fall back to apparent size
        const size = isRobot ? 0.9 : PIECE[b.cls].radius * 2;
        t = (this.fx * size) / Math.max(1, b.box[2] - b.box[0]); onGround = false;
      }
      let wx = this.pos[0] + d[0] * t, wy = this.pos[1] + d[1] * t;
      if (isRobot && onGround) { // bumper face to robot center
        const hx = wx - this.pos[0], hy = wy - this.pos[1], h = Math.hypot(hx, hy) || 1;
        wx += (hx / h) * 0.35; wy += (hy / h) * 0.35;
      }
      const dx = wx - robot.x, dy = wy - robot.y;
      const rx = dx * cos + dy * sin, ry = -dx * sin + dy * cos;
      out.push({ type: isRobot ? 'robot' : b.cls, alliance: isRobot ? b.cls : null, camera: this.cam.name,
        relX: rx, relY: ry, distance: Math.hypot(rx, ry), bearing: Math.atan2(ry, rx), onGround, area: b.area, box: b.box });
    }
    // AprilTags: enough visible pixels of a given tag id
    const counts = this.counts || (this.counts = new Uint16Array(32));
    counts.fill(0);
    const tb = this.tagbuf;
    if (this.sawTag) for (let k = 0; k < tb.length; k++) if (tb[k]) counts[tb[k]]++;
    this.tags = [];
    for (let id = 1; id < 32; id++) {
      const n = counts[id];
      if (n < 14) continue;
      const t = TAGS.find((q) => q.id === id);
      this.tags.push({ id, pixels: n, distance: Math.hypot(t.x - robot.x, t.y - robot.y), camera: this.cam.name });
    }
    this.detections = out; this.time = world.t;
  }
}
