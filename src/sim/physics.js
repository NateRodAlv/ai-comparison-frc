// 2D oriented-box collision helpers for robots and field structures.
export function boxCorners(b) {
  const c = Math.cos(b.th), s = Math.sin(b.th), hl = b.hl, hw = b.hw;
  return [[hl, hw], [-hl, hw], [-hl, -hw], [hl, -hw]].map(([x, y]) => [b.x + x * c - y * s, b.y + x * s + y * c]);
}
// Separating-axis test. Returns {nx, ny (from b to a), depth, px, py} or null.
export function collideBoxes(a, b) {
  const ca = boxCorners(a), cb = boxCorners(b);
  let best = Infinity, nx = 0, ny = 0;
  for (const th of [a.th, a.th + Math.PI / 2, b.th, b.th + Math.PI / 2]) {
    const ax = Math.cos(th), ay = Math.sin(th);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of ca) { const v = p[0] * ax + p[1] * ay; if (v < a0) a0 = v; if (v > a1) a1 = v; }
    for (const p of cb) { const v = p[0] * ax + p[1] * ay; if (v < b0) b0 = v; if (v > b1) b1 = v; }
    const overlap = Math.min(a1, b1) - Math.max(a0, b0);
    if (overlap <= 0) return null;
    if (overlap < best) {
      best = overlap;
      const sign = (a.x - b.x) * ax + (a.y - b.y) * ay >= 0 ? 1 : -1;
      nx = ax * sign; ny = ay * sign;
    }
  }
  // contact point: average of corners of each box that are inside the other
  let px = 0, py = 0, n = 0;
  const inside = (p, box) => {
    const c = Math.cos(box.th), s = Math.sin(box.th), dx = p[0] - box.x, dy = p[1] - box.y;
    return Math.abs(dx * c + dy * s) <= box.hl + 0.005 && Math.abs(-dx * s + dy * c) <= box.hw + 0.005;
  };
  for (const p of ca) if (inside(p, b)) { px += p[0]; py += p[1]; n++; }
  for (const p of cb) if (inside(p, a)) { px += p[0]; py += p[1]; n++; }
  if (n) { px /= n; py /= n; } else { px = (a.x + b.x) / 2; py = (a.y + b.y) / 2; }
  return { nx, ny, depth: best, px, py };
}
