// Grid A* over STATIC field obstacles (like PathPlanner's pathfinder). It knows nothing about robots.
const CELL = 0.15;

export function makePlanner(field, radius, height) {
  const W = Math.ceil(field.length / CELL), H = Math.ceil(field.width / CELL);
  const blocked = new Uint8Array(W * H);
  const obs = field.obstacles.filter((o) => !(o.clearance && height <= o.clearance));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
    if (x < radius * 0.8 || y < radius * 0.8 || x > field.length - radius * 0.8 || y > field.width - radius * 0.8) blocked[j * W + i] = 1;
    for (const o of obs) {
      if (Math.hypot(Math.max(o.x0 - x, 0, x - o.x1), Math.max(o.y0 - y, 0, y - o.y1)) < radius) blocked[j * W + i] = 1;
    }
  }
  const idx = (x, y) => Math.min(H - 1, Math.max(0, Math.floor(y / CELL))) * W + Math.min(W - 1, Math.max(0, Math.floor(x / CELL)));
  const center = (k) => ({ x: (k % W + 0.5) * CELL, y: (Math.floor(k / W) + 0.5) * CELL });
  const nearestFree = (k) => {
    if (!blocked[k]) return k;
    for (let r = 1; r < 14; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const i = k % W + di, j = Math.floor(k / W) + dj;
      if (i >= 0 && j >= 0 && i < W && j < H && !blocked[j * W + i]) return j * W + i;
    }
    return k;
  };
  const clearLine = (a, b) => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (CELL / 2));
    for (let s = 1; s < n; s++) if (blocked[idx(a.x + (b.x - a.x) * s / n, a.y + (b.y - a.y) * s / n)]) return false;
    return true;
  };

  return function findPath(from, to) {
    if (clearLine(from, to)) return [{ x: to.x, y: to.y }];
    const start = nearestFree(idx(from.x, from.y)), goal = nearestFree(idx(to.x, to.y));
    const g = new Float32Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), closed = new Uint8Array(W * H);
    const heap = [];
    const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
      return top;
    };
    g[start] = 0; push(0, start);
    const gx = goal % W, gy = Math.floor(goal / W);
    while (heap.length) {
      const [, k] = pop();
      if (k === goal) break;
      if (closed[k]) continue;
      closed[k] = 1;
      const i = k % W, j = Math.floor(k / W);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if ((!di && !dj) || a < 0 || b < 0 || a >= W || b >= H) continue;
        const n = b * W + a;
        if (blocked[n] || closed[n]) continue;
        const cost = g[k] + (di && dj ? 1.4142 : 1);
        if (cost < g[n]) { g[n] = cost; prev[n] = k; push(cost + Math.hypot(a - gx, b - gy), n); }
      }
    }
    if (prev[goal] < 0) return [{ x: to.x, y: to.y }];
    const cells = [];
    for (let k = goal; k !== start && k >= 0; k = prev[k]) cells.push(center(k));
    cells.reverse();
    if (clearLine(cells[cells.length - 1], to)) cells.push({ x: to.x, y: to.y });
    // string-pull: keep only the corners
    const out = [];
    let anchor = from, i = 0;
    while (i < cells.length) {
      let far = i;
      while (far + 1 < cells.length && clearLine(anchor, cells[far + 1])) far++;
      out.push(cells[far]); anchor = cells[far]; i = far + 1;
    }
    return out;
  };
}
