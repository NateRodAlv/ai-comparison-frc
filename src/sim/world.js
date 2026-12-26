// Match state: field, game pieces, collisions, scoring and fouls. Deterministic for a given seed.
import { FIELD, MATCH, PIECE, ELEMENTS, POINTS, RP, START_SLOTS, G, clamp, wrap, flip, toAlliance, makeRng, buildObstacles } from './constants.js';
import { Robot } from './robot.js';
import { collideBoxes, boxCorners } from './physics.js';

const other = (a) => (a === 'blue' ? 'red' : 'blue');
const blankScore = () => ({ total: 0, auto: 0, leave: 0, ore: 0, crate: 0, climb: 0, foulPoints: 0,
  oreCount: 0, crateLevels: [0, 0, 0], climbPoints: 0, rp: 0 });

export class World {
  constructor({ robots, seed = 1, practice = false }) {
    this.rng = makeRng(seed); this.seed = seed; this.practice = practice;
    this.t = 0; this.phase = 'auto'; this.done = false; this.enabled = true;
    this.obstacles = buildObstacles();
    this.scores = { blue: blankScore(), red: blankScore() };
    this.slots = { blue: new Array(9).fill(false), red: new Array(9).fill(false) };
    this.chute = { blue: { supply: 14, wait: 0 }, red: { supply: 14, wait: 0 } };
    this.recycle = []; this.events = []; this.pieces = []; this.foulCool = new Map(); this.pinT = new Map();
    this.nextId = 1;
    this.robots = robots.map((r, i) => {
      const s = START_SLOTS[r.slot];
      const start = r.alliance === 'blue' ? s : flip(s);
      return new Robot(r.spec, { alliance: r.alliance, slot: r.slot, index: i, rng: makeRng(seed * 7919 + i * 131 + 17), preload: r.preload || 'ore', start });
    });
    this.setupPieces();
  }

  addPiece(type, x, y, z = PIECE[type].radius, vx = 0, vy = 0, vz = 0) {
    const p = { id: this.nextId++, type, x, y, z, vx, vy, vz, r: PIECE[type].radius, owner: -1, ownerT: 0, dead: false, shotFrom: null };
    this.pieces.push(p); return p;
  }

  setupPieces() {
    const j = () => (this.rng() - 0.5) * 0.04;
    for (let i = 0; i < 8; i++) for (let k = -1; k <= 1; k++) this.addPiece('ore', 8.25 + k * 0.5 + j(), 1.3 + i * 0.8 + j());
    for (const a of ['blue', 'red']) {
      const add = (t, x, y) => { const q = a === 'blue' ? { x, y } : flip({ x, y }); this.addPiece(t, q.x + j(), q.y + j()); };
      for (const y of [1.6, 3.0, 5.0]) add('ore', 3.0, y);
      for (const y of [2.6, 4.05, 5.5]) add('crate', 6.6, y);
    }
  }

  event(text, alliance) { this.events.push({ t: this.t, text, alliance }); if (this.events.length > 60) this.events.shift(); }

  award(alliance, pts, key) {
    const s = this.scores[alliance];
    s.total += pts; s[key] += pts;
    if (this.phase === 'auto' && key !== 'foulPoints') s.auto += pts;
  }

  get matchTime() { return this.t; }
  get remaining() { return Math.max(0, MATCH.auto + MATCH.teleop - this.t); }

  underGate(r) {
    return this.obstacles.some((o) => o.beam && r.x + r.hl > o.x0 && r.x - r.hl < o.x1 && r.y + r.hw > o.y0 && r.y - r.hw < o.y1);
  }
  rigBlocked(r) {
    return this.robots.some((q) => q !== r && q.alliance === r.alliance && q.climb && Math.hypot(q.x - r.x, q.y - r.y) < 0.85);
  }

  step(dt) {
    if (this.done) return;
    this.t += dt;
    if (!this.practice) {
      if (this.phase === 'auto' && this.t >= MATCH.auto) this.endAuto();
      if (this.t >= MATCH.auto + MATCH.teleop) return this.finish();
    } else if (this.phase === 'auto' && this.t >= MATCH.auto) this.endAuto();
    for (const r of this.robots) { r.update(dt, this); r.integrate(dt); }
    this.collideRobots(dt);
    for (const r of this.robots) this.mechanisms(r, dt);
    this.stepPieces(dt);
    this.refill(dt);
  }

  endAuto() {
    for (const r of this.robots) {
      if (Math.hypot(r.x - r.startX, r.y - r.startY) > 0.8) this.award(r.alliance, POINTS.leave, 'leave');
      r.cmd.rpm = 0; r.cmd.intake = false;
    }
    this.phase = 'teleop';
    this.event('Teleop begins', null);
  }

  finish() {
    for (const r of this.robots) {
      let pts = 0;
      if (r.climbLevel === 2) pts = POINTS.climbHigh;
      else if (r.climbLevel === 1) pts = POINTS.climbLow;
      else if (r.inRigZone()) pts = POINTS.park;
      if (pts) { this.award(r.alliance, pts, 'climb'); this.scores[r.alliance].climbPoints += pts; }
    }
    const b = this.scores.blue, red = this.scores.red;
    for (const [s, o] of [[b, red], [red, b]]) {
      s.rp = (s.total > o.total ? POINTS.win : s.total === o.total ? POINTS.tie : 0)
        + (s.oreCount >= RP.forgeOre ? 1 : 0)
        + (s.crateLevels.every((n) => n >= RP.anvilPerLevel) ? 1 : 0)
        + (s.climbPoints >= RP.summitPoints ? 1 : 0);
    }
    this.done = true; this.enabled = false; this.phase = 'done';
    this.event(b.total === red.total ? `Tie ${b.total}-${red.total}` : `${b.total > red.total ? 'BLUE' : 'RED'} wins ${Math.max(b.total, red.total)}-${Math.min(b.total, red.total)}`, null);
  }

  // ---------- robot collisions ----------
  collideRobots(dt) {
    const rs = this.robots;
    const touching = new Set();
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < rs.length; i++) {
        const a = rs[i];
        for (let j = i + 1; j < rs.length; j++) {
          const b = rs[j];
          if (Math.hypot(a.x - b.x, a.y - b.y) > a.hl + b.hl + 0.4) continue;
          const c = collideBoxes(a, b);
          if (c) { this.resolve(a, b, c); if (a.alliance !== b.alliance) touching.add(`${i},${j}`); }
        }
        for (const o of this.obstacles) {
          if (o.beam && a.height <= o.beam) continue;
          if (a.climb && o.kind === 'rigpost') continue;
          if (a.x + 0.8 < o.x0 || a.x - 0.8 > o.x1 || a.y + 0.8 < o.y0 || a.y - 0.8 > o.y1) continue;
          const box = o.box || (o.box = { x: (o.x0 + o.x1) / 2, y: (o.y0 + o.y1) / 2, th: 0, hl: (o.x1 - o.x0) / 2, hw: (o.y1 - o.y0) / 2 });
          const c = collideBoxes(a, box);
          if (c) this.resolve(a, null, c);
        }
        // field perimeter
        for (const [px, py] of boxCorners(a)) {
          let nx = 0, ny = 0, depth = 0;
          if (px < 0) { nx = 1; depth = -px; } else if (px > FIELD.L) { nx = -1; depth = px - FIELD.L; }
          if (depth) this.resolve(a, null, { nx, ny: 0, depth, px, py });
          depth = 0; nx = 0;
          if (py < 0) { ny = 1; depth = -py; } else if (py > FIELD.W) { ny = -1; depth = py - FIELD.W; }
          if (depth) this.resolve(a, null, { nx: 0, ny, depth, px, py });
        }
      }
    }
    this.fouls(dt, touching);
  }

  resolve(a, b, c) {
    const am = a.climb ? 0 : 1 / a.mass, bm = b && !b.climb ? 1 / b.mass : 0;
    const ai = a.climb ? 0 : 1 / a.inertia, bi = b && !b.climb ? 1 / b.inertia : 0;
    if (am + bm === 0) return;
    const { nx, ny, depth, px, py } = c;
    const corr = (depth * 0.8) / (am + bm);
    a.x += nx * corr * am; a.y += ny * corr * am;
    if (b) { b.x -= nx * corr * bm; b.y -= ny * corr * bm; }
    const rax = px - a.x, ray = py - a.y, rbx = b ? px - b.x : 0, rby = b ? py - b.y : 0;
    const vax = a.vx - a.w * ray, vay = a.vy + a.w * rax;
    const vbx = b ? b.vx - b.w * rby : 0, vby = b ? b.vy + b.w * rbx : 0;
    const vn = (vax - vbx) * nx + (vay - vby) * ny;
    if (vn >= 0) return;
    const impulse = (jx, jy) => {
      a.vx += jx * am; a.vy += jy * am; a.w += (rax * jy - ray * jx) * ai;
      if (b) { b.vx -= jx * bm; b.vy -= jy * bm; b.w -= (rbx * jy - rby * jx) * bi; }
    };
    const can = rax * ny - ray * nx, cbn = rbx * ny - rby * nx;
    const jn = -(1.1 * vn) / (am + bm + can * can * ai + cbn * cbn * bi);
    impulse(jn * nx, jn * ny);
    const tx = -ny, ty = nx;
    const vt = (vax - vbx) * tx + (vay - vby) * ty;
    const jt = clamp(-vt / (am + bm), -0.3 * jn, 0.3 * jn);
    impulse(jt * tx, jt * ty);
    if (jn > 15) { a.odom.x += (this.rng() - 0.5) * jn * 0.0006; a.odom.y += (this.rng() - 0.5) * jn * 0.0006; }
  }

  foul(offender, victim, pts, text) {
    this.award(victim.alliance, pts, 'foulPoints'); offender.stats.fouls++;
    this.event(`FOUL ${offender.alliance.toUpperCase()} ${offender.spec.name}: ${text} (+${pts} ${victim.alliance})`, offender.alliance);
  }

  fouls(dt, touching) {
    if (this.practice) return;
    const rs = this.robots;
    for (const [k, v] of this.foulCool) this.foulCool.set(k, v - dt);
    const seen = new Set();
    for (const key of touching) {
      const [i, j] = key.split(',').map(Number);
      for (const [a, b] of [[rs[i], rs[j]], [rs[j], rs[i]]]) {
        const k = `${a.index}>${b.index}`;
        if (this.remaining <= MATCH.endgame && b.inRigZone() && !a.inRigZone() && !((this.foulCool.get('c' + k) || 0) > 0)) {
          this.foulCool.set('c' + k, 5); this.foul(a, b, POINTS.climbFoul, 'contact with robot in its rig zone');
        }
        // pinning: opponent pushing toward a victim that cannot move
        const toward = ((a.cmd.vx * Math.cos(a.th) - a.cmd.vy * Math.sin(a.th)) * (b.x - a.x)
          + (a.cmd.vx * Math.sin(a.th) + a.cmd.vy * Math.cos(a.th)) * (b.y - a.y)) > 0.2;
        const trying = Math.hypot(b.cmd.vx, b.cmd.vy) > 0.6 && Math.hypot(b.vx, b.vy) < 0.3;
        if (toward && trying) {
          seen.add(k);
          const t = (this.pinT.get(k) || 0) + dt;
          this.pinT.set(k, t);
          if (t > 3) { this.pinT.set(k, 0); this.foul(a, b, POINTS.pinFoul, 'pinning'); }
        }
      }
    }
    for (const [k, v] of this.pinT) if (!seen.has(k)) this.pinT.set(k, Math.max(0, v - dt * 2));
  }

  // ---------- mechanisms that interact with pieces ----------
  tip(r) {
    const d = r.spec.length / 2 + (r.spec.elevator ? r.spec.elevator.reachM : 0.05);
    return { x: r.x + Math.cos(r.th) * d, y: r.y + Math.sin(r.th) * d, z: r.elevH };
  }

  mechanisms(r, dt) {
    const s = r.spec, c = r.cmd;
    if (!this.enabled || r.disabledT > 0) return;
    const cos = Math.cos(r.th), sin = Math.sin(r.th);

    // intake
    if (s.intake && c.intake && !c.outtake && r.intakeDeploy > 0.8 && !r.climb) {
      let found = null;
      for (const p of this.pieces) {
        if (p.dead || p.z > 0.35 || !s.intake.pieces.includes(p.type)) continue;
        if (p.type === 'ore' ? r.ore >= s.capacity : r.crate >= 1) continue;
        const dx = p.x - r.x, dy = p.y - r.y;
        const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
        if (lx > r.hl - 0.12 && lx < r.hl + s.intake.extM + p.r + 0.04 && Math.abs(ly) < s.intake.widthM / 2 + 0.03) {
          if (!found || (r.acquire && r.acquire.id === p.id)) found = p;
        }
      }
      if (found) {
        if (!r.acquire || r.acquire.id !== found.id) r.acquire = { id: found.id, t: 0 };
        r.acquire.t += dt;
        // pull the piece toward the robot while the rollers have it
        found.vx = r.vx + (r.x - found.x) * 2.5; found.vy = r.vy + (r.y - found.y) * 2.5;
        if (r.acquire.t >= s.intake.acquireS) {
          found.dead = true; r.acquire = null;
          if (found.type === 'ore') r.ore++; else r.crate++;
        }
      } else r.acquire = null;
    } else r.acquire = null;

    // eject / dump from the front
    if ((c.eject || c.outtake) && r.feedCool <= 0 && !r.climb) {
      const front = r.spec.length / 2 + 0.02;
      if (r.ore > 0) {
        r.ore--; r.feedCool = 0.25;
        const p = this.addPiece('ore', r.x + cos * front, r.y + sin * front, s.dumpHeight + 0.1, r.vx + cos * 1.6, r.vy + sin * 1.6, 0.4);
        p.owner = r.index; p.ownerT = 0.4; p.shooter = r.index;
      } else if (r.crate && c.outtake) {
        r.crate = 0; r.feedCool = 0.4;
        const d = r.hl + 0.2;
        this.addPiece('crate', r.x + cos * d, r.y + sin * d, 0.2, r.vx, r.vy, 0);
      }
    }

    // shoot
    const sh = s.shooter;
    if (sh && c.feed && r.ore > 0 && r.feedCool <= 0 && r.rpm > 600 && !r.climb) {
      r.ore--; r.feedCool = sh.feedS; r.stats.shots++;
      const moving = Math.hypot(r.vx, r.vy);
      const sig = (sh.sigmaDeg * 2 * Math.PI) / 180 * (1 + moving * 0.12);
      const az = r.th + r.turret + r.rng.gauss() * sig;
      const el = (r.hood * Math.PI) / 180 + r.rng.gauss() * sig * 0.7;
      const v = (r.rpm / 60) * Math.PI * sh.wheelM * sh.grip * (1 + r.rng.gauss() * 0.02);
      const p = this.addPiece('ore', r.x, r.y, sh.exitM, r.vx + Math.cos(az) * Math.cos(el) * v, r.vy + Math.sin(az) * Math.cos(el) * v, Math.sin(el) * v);
      p.owner = r.index; p.ownerT = 0.3; p.shooter = r.index;
      p.shotFrom = { x: r.x, y: r.y };
      const w = (r.rpm * 2 * Math.PI) / 60;
      r.rpm = (Math.sqrt(Math.max(0, w * w - (1.6 * 0.2 * v * v) / sh.inertia)) * 60) / (2 * Math.PI);
    }

    // place crate on the anvil
    if (c.place && r.crate && r.placeCool <= 0 && s.elevator) {
      r.placeCool = 0.5;
      const tip = this.tip(r);
      const local = toAlliance(r.alliance, tip.x, tip.y);
      const a = ELEMENTS.anvil, fx = a.x - a.halfX - a.slotOffset;
      const facing = Math.abs(wrap(r.th - (r.alliance === 'blue' ? 0 : Math.PI))) < 0.35;
      let slot = -1;
      if (facing && Math.hypot(r.vx, r.vy) < 0.5) {
        for (let lv = 0; lv < 3; lv++) for (let col = 0; col < 3; col++) {
          const idx = lv * 3 + col;
          if (!this.slots[r.alliance][idx] && Math.abs(local.x - fx) < 0.17 && Math.abs(local.y - (a.y + a.cols[col])) < 0.17 && Math.abs(tip.z - a.levels[lv]) < 0.12) slot = idx;
        }
      }
      if (slot >= 0) {
        this.slots[r.alliance][slot] = true; r.crate = 0; r.stats.crates++;
        const lv = Math.floor(slot / 3);
        this.scores[r.alliance].crateLevels[lv]++;
        this.award(r.alliance, POINTS.crate[this.phase === 'auto' ? 'auto' : 'teleop'][lv], 'crate');
      } else {
        r.crate = 0;
        this.addPiece('crate', tip.x, tip.y, Math.max(0.15, tip.z));
      }
    }
  }

  // ---------- pieces ----------
  scorePiece(p, alliance, kind) {
    p.dead = true;
    const s = this.scores[alliance];
    let pts = POINTS[kind][this.phase === 'auto' ? 'auto' : 'teleop'];
    if (kind === 'oreFurnace' && s.crateLevels.reduce((x, y) => x + y, 0) >= POINTS.heatedCrates) pts += POINTS.heatedBonus;
    s.oreCount++;
    this.award(alliance, pts, 'ore');
    const shooter = this.robots[p.shooter];
    if (shooter && shooter.alliance === alliance) shooter.stats.ore++;
    this.recycle.push({ t: this.t + 3, side: this.nextId % 2 });
  }

  stepPieces(dt) {
    const ps = this.pieces, F = ELEMENTS.furnace, S = ELEMENTS.smelter;
    for (const p of ps) {
      if (p.dead) continue;
      if (p.ownerT > 0) p.ownerT -= dt;
      const grounded = p.z <= p.r + 1e-4;
      if (grounded && !p.vx && !p.vy && !p.vz) { /* resting */ } else {
        const z0 = p.z;
        if (!grounded || p.vz > 0) p.vz -= G * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.vz < 0 && p.type === 'ore') {
          for (const a of ['blue', 'red']) {
            const q = toAlliance(a, p.x, p.y);
            if (z0 >= F.rimZ && p.z < F.rimZ && Math.hypot(q.x - F.x, q.y - F.y) < F.radius - p.r * 0.4
              && (!p.shotFrom || toAlliance(a, p.shotFrom.x, p.shotFrom.y).x < ELEMENTS.divider.x)) this.scorePiece(p, a, 'oreFurnace');
            else if (z0 >= S.rimZ + p.r && p.z < S.rimZ + p.r && q.x < S.halfX * 2 && Math.abs(q.y - S.y) < S.halfY) this.scorePiece(p, a, 'oreSmelter');
            if (p.dead) break;
          }
          if (p.dead) continue;
        }
        if (p.z < p.r) {
          p.z = p.r;
          p.vz = p.vz < -0.8 ? -p.vz * (p.type === 'ore' ? 0.55 : 0.2) : 0;
        }
        if (p.z <= p.r + 0.01) {
          const k = Math.max(0, 1 - (p.type === 'ore' ? 1.1 : 6) * dt);
          p.vx *= k; p.vy *= k;
          if (Math.hypot(p.vx, p.vy) < 0.03 && p.vz === 0) { p.vx = p.vy = 0; }
        }
      }
      // field walls
      if (p.x < p.r) { p.x = p.r; p.vx = Math.abs(p.vx) * 0.5; }
      if (p.x > FIELD.L - p.r) { p.x = FIELD.L - p.r; p.vx = -Math.abs(p.vx) * 0.5; }
      if (p.y < p.r) { p.y = p.r; p.vy = Math.abs(p.vy) * 0.5; }
      if (p.y > FIELD.W - p.r) { p.y = FIELD.W - p.r; p.vy = -Math.abs(p.vy) * 0.5; }
      for (const o of this.obstacles) {
        if (o.beam && (p.z + p.r < o.beam || p.z - p.r > o.h)) continue;
        if (p.z - p.r > o.h || p.x < o.x0 - p.r || p.x > o.x1 + p.r || p.y < o.y0 - p.r || p.y > o.y1 + p.r || o.kind === 'rigpost' && p.z > 2) continue;
        const dl = p.x - (o.x0 - p.r), dr = o.x1 + p.r - p.x, db = p.y - (o.y0 - p.r), dtp = o.y1 + p.r - p.y, dz = o.h + p.r - p.z;
        const m = Math.min(dl, dr, db, dtp, dz);
        if (m === dz) { p.z += dz; p.vz = Math.abs(p.vz) * 0.3; p.vx += (p.x > (o.x0 + o.x1) / 2 ? 1 : -1) * 2 * dt; }
        else if (m === dl) { p.x = o.x0 - p.r; p.vx = -Math.abs(p.vx) * 0.4; }
        else if (m === dr) { p.x = o.x1 + p.r; p.vx = Math.abs(p.vx) * 0.4; }
        else if (m === db) { p.y = o.y0 - p.r; p.vy = -Math.abs(p.vy) * 0.4; }
        else { p.y = o.y1 + p.r; p.vy = Math.abs(p.vy) * 0.4; }
      }
      // robot bodies
      for (const r of this.robots) {
        if (p.owner === r.index && p.ownerT > 0) continue;
        if (p.z - p.r > r.spec.height) continue;
        const dx = p.x - r.x, dy = p.y - r.y;
        if (dx * dx + dy * dy > 1) continue;
        const cos = Math.cos(r.th), sin = Math.sin(r.th);
        let lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
        const ex = r.hl + p.r - Math.abs(lx), ey = r.hw + p.r - Math.abs(ly);
        if (ex <= 0 || ey <= 0) continue;
        let nx = 0, ny = 0;
        if (ex < ey) { nx = Math.sign(lx) || 1; lx = nx * (r.hl + p.r); } else { ny = Math.sign(ly) || 1; ly = ny * (r.hw + p.r); }
        p.x = r.x + lx * cos - ly * sin; p.y = r.y + lx * sin + ly * cos;
        const wx = nx * cos - ny * sin, wy = nx * sin + ny * cos;
        const rel = (p.vx - r.vx) * wx + (p.vy - r.vy) * wy;
        if (rel < 0) { p.vx -= 1.3 * rel * wx; p.vy -= 1.3 * rel * wy; }
      }
    }
    // piece-piece contacts
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]; if (a.dead) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        const dx = a.x - b.x; if (dx > 0.26 || dx < -0.26 || b.dead) continue;
        const dy = a.y - b.y; if (dy > 0.26 || dy < -0.26) continue;
        const dz = a.z - b.z, min = a.r + b.r, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= min * min || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), push = (min - d) / 2 / d;
        a.x += dx * push; a.y += dy * push; b.x -= dx * push; b.y -= dy * push;
        const rel = ((a.vx - b.vx) * dx + (a.vy - b.vy) * dy) / (d2);
        if (rel < 0) { const k = rel * 0.8; a.vx -= k * dx; a.vy -= k * dy; b.vx += k * dx; b.vy += k * dy; }
      }
    }
    if (ps.some((p) => p.dead)) this.pieces = ps.filter((p) => !p.dead);
  }

  refill(dt) {
    // scored ore re-enters from the side walls at midfield
    while (this.recycle.length && this.recycle[0].t <= this.t) {
      const { side } = this.recycle.shift();
      const x = FIELD.L / 2 + (this.rng() - 0.5) * 3;
      this.addPiece('ore', x, side ? 0.15 : FIELD.W - 0.15, 0.6, (this.rng() - 0.5), (side ? 1 : -1) * (1.5 + this.rng() * 2.5), 0);
    }
    for (const a of ['blue', 'red']) {
      const c = this.chute[a], q = a === 'blue' ? ELEMENTS.chute : flip(ELEMENTS.chute);
      if (c.supply <= 0) continue;
      if (this.pieces.some((p) => p.type === 'crate' && Math.hypot(p.x - q.x, p.y - q.y) < 0.55)) { c.wait = 0; continue; }
      c.wait += dt;
      if (c.wait > 1.5) { c.wait = 0; c.supply--; this.addPiece('crate', q.x, q.y, 0.7); }
    }
  }
}
