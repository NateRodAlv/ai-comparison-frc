// Ties the world, cameras and robot code together. Same code runs in the browser and in Node.
import { DT, CONTROL_EVERY, clamp, wrap } from './constants.js';
import { World } from './world.js';
import { blankCmd } from './robot.js';
import { analyzeDesign } from './robotSpec.js';
import { Camera } from './vision.js';
import { createApi } from './api.js';

const isGen = (f) => f && f.constructor && f.constructor.name === 'GeneratorFunction';

/**
 * entries: [{ design, factory, alliance:'blue'|'red', slot:0..2, preload:'ore'|'crate', user:fn(robot,api) }]
 */
export function createMatch({ entries, seed = 1, practice = false }) {
  const specs = entries.map((e) => {
    const spec = analyzeDesign(e.design);
    if (!spec.ok) throw new Error(`${e.design.name || 'robot'} is illegal:\n- ${spec.errors.join('\n- ')}`);
    spec.name = e.design.name; spec.design = e.design;
    return spec;
  });
  const world = new World({ robots: entries.map((e, i) => ({ spec: specs[i], alliance: e.alliance, slot: e.slot, preload: e.preload || e.design.preload })), seed, practice });
  let steps = 0;

  const agents = entries.map((e, i) => {
    const robot = world.robots[i];
    const cameras = specs[i].cameras.map((c) => {
      const cam = new Camera(c); cam.published = []; cam.publishedTags = []; cam.pending = false; return cam;
    });
    const agent = { robot, cameras, user: e.user || null, logs: [], error: null, controller: null, gen: null, cpu: 0 };
    agent.api = createApi(world, robot, cameras, (m) => { agent.logs.push(`${world.t.toFixed(1)} ${String(m).slice(0, 200)}`); if (agent.logs.length > 100) agent.logs.shift(); });
    if (e.factory) {
      try { agent.controller = e.factory(); } catch (err) { agent.error = `create: ${err.message}`; }
    }
    return agent;
  });

  function publish(agent) {
    for (const cam of agent.cameras) {
      if (!cam.pending) continue;
      cam.pending = false;
      const r = agent.robot, o = cam.odomAtCapture;
      const cos = Math.cos(o.th), sin = Math.sin(o.th);
      cam.published = cam.detections.map((d) => ({ ...d, wx: o.x + d.relX * cos - d.relY * sin, wy: o.y + d.relX * sin + d.relY * cos, time: cam.time }));
      cam.publishedTags = cam.tags;
      // AprilTag pose fusion: better when close
      for (const t of cam.tags) {
        if (t.distance > 6) continue;
        const sig = 0.01 + 0.004 * t.distance ** 2, k = 0.3 / (1 + t.distance * t.distance * 0.1);
        r.odom.x += (r.x + r.rng.gauss() * sig - r.odom.x) * k;
        r.odom.y += (r.y + r.rng.gauss() * sig - r.odom.y) * k;
        r.odom.th = wrap(r.odom.th + wrap(r.th + r.rng.gauss() * sig * 0.3 - r.odom.th) * k);
      }
    }
  }

  function vision(cycle) {
    for (const agent of agents) {
      for (let c = 0; c < agent.cameras.length; c++) {
        // ~16 Hz per camera, staggered so the cost is spread out
        if ((cycle + agent.robot.index + c) % 3 !== 0) continue;
        const cam = agent.cameras[c];
        cam.odomAtCapture = { ...agent.robot.odom };
        cam.process(world, agent.robot, agent.robot.rng);
        cam.pending = true;
      }
    }
  }

  function control() {
    for (const agent of agents) {
      const r = agent.robot, prev = r.cmd;
      r.cmd = blankCmd();
      // setpoints persist, one-shot and drive commands must be re-sent every loop
      r.cmd.rpm = prev.rpm; r.cmd.hood = prev.hood; r.cmd.turret = prev.turret; r.cmd.elevator = prev.elevator;
      r.cmd.intake = prev.intake; r.cmd.climb = prev.climb;
      if (agent.user && (world.phase === 'teleop' || !agent.controller)) { agent.user(r, agent.api); continue; }
      const ctl = agent.controller;
      if (!ctl || agent.error || world.phase === 'done') continue;
      const mode = world.phase === 'auto' ? 'auto' : 'teleop';
      try {
        const fn = ctl[mode];
        if (!fn) continue;
        if (isGen(fn)) {
          if (agent.genMode !== mode) { agent.genMode = mode; agent.gen = fn.call(ctl, agent.api); }
          agent.gen.next();
        } else fn.call(ctl, agent.api);
      } catch (err) {
        agent.error = `${mode}: ${err.message}`;
        agent.logs.push(`ERROR ${agent.error}`);
        r.cmd = blankCmd();
      }
    }
  }

  return {
    world, agents,
    step() {
      if (world.done) return;
      if (steps % CONTROL_EVERY === 0) {
        const cycle = steps / CONTROL_EVERY;
        for (const a of agents) publish(a);
        vision(cycle);
        control();
      }
      steps++;
      world.step(DT);
    },
    run() { while (!world.done) this.step(); return this.result(); },
    result() {
      return {
        seed, scores: JSON.parse(JSON.stringify(world.scores)),
        robots: agents.map((a) => ({ name: a.robot.spec.name, alliance: a.robot.alliance, ...a.robot.stats, climbLevel: a.robot.climbLevel, error: a.error })),
      };
    },
  };
}
