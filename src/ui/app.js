import * as THREE from 'three';
import { OrbitControls } from '../../vendor/OrbitControls.js';
import { FIELD, MATCH, DT, TAGS } from '../sim/constants.js';
import { createMatch } from '../sim/match.js';
import { IMG_W, IMG_H } from '../sim/vision.js';
import { buildField, buildPieceMeshes } from '../render/field.js';
import { buildRobot } from '../render/robotModel.js';
import { label } from '../render/util.js';
import { createInput } from './input.js';
import { createDriver } from './driver.js';
import { loadBundled, importFiles } from './robots.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111216);
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
camera.up.set(0, 0, 1);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x333844, 2.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(4, -6, 10); scene.add(sun);
const fieldMesh = buildField(); scene.add(fieldMesh);
const updatePieces = buildPieceMeshes(scene);
const pathGroup = new THREE.Group(); scene.add(pathGroup);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---------- state ----------
let robots = [], mode = 'practice', match = null, models = [], paused = false, accumulator = 0;
let driverIndex = -1, watched = 0, inspect = null, camMode = 'broadcast';
const input = createInput();
const driver = createDriver(() => input.read(), { assist: () => $('assist').checked });

const HELP = {
  practice: 'Drive one robot alone on the field. Autonomous runs the robot’s own code, then you take over.',
  alliance: 'You drive the first blue robot; every other robot runs its AI code.',
  ai: 'Every robot runs its own code. 1v1 up to 3v3. The same robot can fill several slots.',
  inspect: 'Look over a robot in 3D with its weight budget and derived performance.',
};
const DEFAULTS = { blue: ['gunner', 'stacker', 'kitbot'], red: ['gunner', 'stacker', 'kitbot'] };
let picks = { blue: [...DEFAULTS.blue], red: [...DEFAULTS.red] };
let preloads = { blue: ['', '', ''], red: ['', '', ''] };

function lineupHtml() {
  const options = (sel, allowNone) => (allowNone ? '<option value="">(empty)</option>' : '')
    + robots.map((r) => `<option value="${esc(r.id)}" ${r.id === sel ? 'selected' : ''}>${esc(r.design.name)}${r.spec.ok ? '' : ' (ILLEGAL)'}</option>`).join('');
  const row = (a, i, who, allowNone) => `<div class="slot"><span class="who">${who}</span>
    <select class="robot" data-a="${a}" data-i="${i}">${options(picks[a][i], allowNone)}</select>
    ${mode === 'inspect' ? '' : `<select class="preload" data-a="${a}" data-i="${i}" title="Preload"><option value="">Default preload</option><option value="ore" ${preloads[a][i] === 'ore' ? 'selected' : ''}>Ore</option><option value="crate" ${preloads[a][i] === 'crate' ? 'selected' : ''}>Crate</option></select>`}</div>`;
  if (mode === 'inspect') return row('blue', 0, 'Robot');
  if (mode === 'practice') return row('blue', 0, 'You');
  return ['blue', 'red'].map((a) => `<div class="alliance ${a}">${[0, 1, 2].map((i) => row(a, i, mode === 'alliance' && a === 'blue' && i === 0 ? 'YOU' : `${a} ${i + 1}`, !(mode === 'alliance' && a === 'blue' && i === 0))).join('')}</div>`).join('');
}
function renderMenu() {
  $('modeHelp').textContent = HELP[mode];
  $('lineup').innerHTML = lineupHtml();
  $('matchOpts').hidden = mode === 'inspect';
  $('assistWrap').hidden = mode === 'ai';
  $('btnStart').textContent = mode === 'inspect' ? 'Inspect' : 'Start match';
}
$('modes').addEventListener('click', (e) => {
  const m = e.target.dataset.mode; if (!m) return;
  mode = m; [...$('modes').children].forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  renderMenu();
});
$('lineup').addEventListener('change', (e) => {
  const { a, i } = e.target.dataset;
  (e.target.classList.contains('robot') ? picks : preloads)[a][i] = e.target.value;
});
$('files').addEventListener('change', async (e) => {
  try {
    const r = await importFiles([...e.target.files]);
    robots = robots.filter((q) => q.id !== r.id).concat(r);
    picks.blue[0] = r.id;
    $('importMsg').textContent = `Imported "${r.design.name}" into blue slot 1.${r.spec.ok ? '' : ` ILLEGAL: ${r.spec.errors.join(' | ')}`}${r.factory ? '' : ' (no controller: it will sit still in AI modes)'}`;
    renderMenu();
  } catch (err) { $('importMsg').textContent = `Import failed: ${err.message}`; }
});

// ---------- match ----------
function disposeModels() {
  for (const m of models) {
    scene.remove(m.root);
    // free per-match GPU resources (labels, outlines); shared box/cylinder geometry is kept
    m.root.traverse((o) => {
      if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); }
      if (o.isLineSegments || o.isLine) { o.geometry.dispose(); o.material.dispose(); }
    });
  }
  models = [];
  pathGroup.clear();
}
function showUi(state) {
  $('menu').hidden = state !== 'menu';
  $('inspector').hidden = state !== 'inspect';
  const playing = state === 'match';
  for (const id of ['scoreboard', 'controls', 'vision', 'feed']) $(id).hidden = !playing;
  $('keys').hidden = !playing || driverIndex < 0;
  $('result').hidden = true;
}
function toMenu() {
  match = null; inspect = null; disposeModels(); fieldMesh.visible = true; paused = false;
  showUi('menu'); renderMenu(); setCamera('broadcast');
}

function buildEntries() {
  const byId = (id) => robots.find((r) => r.id === id);
  const entry = (a, i, slot) => { const r = byId(picks[a][i]); return r && { design: r.design, factory: r.factory, alliance: a, slot, preload: preloads[a][i] || undefined }; };
  if (mode === 'practice') return [entry('blue', 0, 1)];
  return ['blue', 'red'].flatMap((a) => [0, 1, 2].map((i) => entry(a, i, i))).filter(Boolean);
}

function start() {
  if (mode === 'inspect') return startInspect();
  const entries = buildEntries().filter(Boolean);
  if (!entries.length) return;
  driverIndex = mode === 'ai' ? -1 : 0;
  if (driverIndex === 0) entries[0].user = (r, api) => driver.update(r, api);
  try { match = createMatch({ entries, seed: +$('seed').value || 0, practice: false }); }
  catch (err) { $('loadErrors').textContent = err.message; return; }
  $('loadErrors').textContent = '';
  disposeModels();
  models = match.world.robots.map((r, i) => {
    const m = buildRobot(r.spec, r.alliance, String(r.spec.design.team || i + 1));
    const name = new THREE.Sprite(new THREE.SpriteMaterial({ map: label(`${i === driverIndex ? '★ ' : ''}${r.spec.name}`, { w: 384, size: 34, color: r.alliance === 'blue' ? '#9cc2ff' : '#ff9ea3' }), depthTest: false }));
    name.scale.set(1.5, 0.25, 1); name.position.z = 1.35; m.root.add(name); m.nameTag = name;
    scene.add(m.root); return m;
  });
  Object.assign(driver.state, { climb: false, level: 2, drop: false, input: null });
  input.clear();
  watched = 0; accumulator = 0; paused = false;
  $('btnPause').textContent = 'Pause';
  setupVision();
  showUi('match');
  $('keys').innerHTML = '<b>Drive</b> <kbd>WASD</kbd> · turn <kbd>J</kbd><kbd>L</kbd> · slow <kbd>E</kbd><br><b>Intake</b> hold <kbd>Shift</kbd> · shoot hold <kbd>Space</kbd>/<kbd>K</kbd> · outtake <kbd>O</kbd><br><b>Crate</b> level <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> · stow <kbd>Q</kbd> · hold <kbd>F</kbd> raise + place · <kbd>X</kbd> release (while holding F)<br><b>Climb</b> <kbd>C</kbd> · field/robot drive <kbd>R</kbd> · view <kbd>V</kbd> · pause <kbd>P</kbd><br>Gamepad: LT intake, RT shoot, sticks drive and turn.';
  setCamera(driverIndex >= 0 ? 'station' : 'broadcast');
  $('btnStart').blur(); document.activeElement?.blur();
}

// ---------- cameras ----------
function setCamera(m) {
  camMode = m; $('camMode').value = m;
  orbit.enabled = m === 'broadcast' || m === 'inspect';
  const cx = FIELD.L / 2, cy = FIELD.W / 2;
  const fit = Math.max(1, 1.7 / camera.aspect);
  camera.fov = 45; camera.updateProjectionMatrix();
  if (m === 'broadcast') { camera.position.set(cx, cy - 11.5 * fit, 9.5 * fit); orbit.target.set(cx, cy - 0.4, 0); }
  if (m === 'top') { camera.position.set(cx, cy - 0.01, 16 * fit); camera.lookAt(cx, cy, 0); }
  orbit.update();
}
function followCamera(dt) {
  if (!match || (camMode !== 'chase' && camMode !== 'station')) return;
  const r = match.world.robots[driverIndex >= 0 ? driverIndex : watched];
  const dir = r.alliance === 'blue' ? 1 : -1;
  if (camMode === 'station') {
    camera.position.set(r.alliance === 'blue' ? -4.2 : FIELD.L + 4.2, FIELD.W / 2, 5.4);
    camera.lookAt(FIELD.L / 2 - dir * 2.6, FIELD.W / 2, 0);
  } else {
    const h = match.agents[r.index].user ? (r.alliance === 'blue' ? 0 : Math.PI) : r.th;
    const want = new THREE.Vector3(r.x - Math.cos(h) * 2.8, r.y - Math.sin(h) * 2.8, 2.3);
    camera.position.lerp(want, Math.min(1, dt * 6));
    camera.lookAt(r.x + Math.cos(h), r.y + Math.sin(h), 0.3);
  }
}
$('camMode').addEventListener('change', (e) => { setCamera(e.target.value); e.target.blur(); });
$('speed').addEventListener('change', (e) => e.target.blur());
const togglePause = () => { paused = !paused; $('btnPause').textContent = paused ? 'Resume' : 'Pause'; };
$('btnPause').addEventListener('click', (e) => { togglePause(); e.target.blur(); });
$('btnMenu').addEventListener('click', toMenu);
$('btnStart').addEventListener('click', start);

// ---------- vision panel ----------
let visCanvases = [], visTime = -1;
function setupVision() {
  const agent = match.agents[watched];
  $('visName').textContent = `${agent.robot.spec.name} cameras`;
  $('visCams').innerHTML = '';
  visCanvases = agent.cameras.map((cam) => {
    const c = document.createElement('canvas'); c.width = IMG_W; c.height = IMG_H; c.title = cam.cam.name; $('visCams').append(c);
    const g = c.getContext('2d'); return { g, img: g.createImageData(IMG_W, IMG_H), cam };
  });
  visTime = -1;
}
function drawVision() {
  const w = match.world;
  if (w.t - visTime < 0.1) return;
  visTime = w.t;
  for (const v of visCanvases) {
    const src = v.cam.rgb, dst = v.img.data;
    for (let i = 0, j = 0; i < IMG_W * IMG_H * 3; i += 3, j += 4) { dst[j] = src[i]; dst[j + 1] = src[i + 1]; dst[j + 2] = src[i + 2]; dst[j + 3] = 255; }
    v.g.putImageData(v.img, 0, 0);
    v.g.lineWidth = 1; v.g.font = '8px monospace';
    for (const d of v.cam.detections) {
      v.g.strokeStyle = v.g.fillStyle = '#4dff88';
      v.g.strokeRect(d.box[0] - 0.5, d.box[1] - 0.5, d.box[2] - d.box[0] + 1, d.box[3] - d.box[1] + 1);
      if (d.area > 30) v.g.fillText(`${d.type} ${d.distance.toFixed(1)}`, d.box[0], Math.max(7, d.box[1] - 2));
    }
    v.g.fillStyle = '#fff'; v.g.fillText(`${v.cam.cam.name}${v.cam.tags.length ? ` · tags ${v.cam.tags.map((t) => t.id).join(',')}` : ''}`, 3, IMG_H - 4);
  }
  const a = match.agents[watched], r = a.robot;
  $('telemetry').textContent = `ore ${r.ore}/${r.spec.capacity}  crate ${r.crate}  rpm ${r.rpm.toFixed(0)}  elev ${r.elevH.toFixed(2)} m\nbattery ${r.battery.toFixed(1)} V  speed ${Math.hypot(r.vx, r.vy).toFixed(1)} m/s${r.tipped ? '  TIPPED!' : ''}${r.climb ? `  climb L${r.climbLevel}` : ''}`
    + (watched === driverIndex ? `\nintake ${driver.state.input?.intake ? 'ON' : 'off (hold Shift)'}  level ${driver.state.level >= 0 ? driver.state.level + 1 : 'stow'}  ${driver.state.fieldOriented ? 'field' : 'robot'}-oriented` : '')
    + (a.error ? `\nCODE ERROR ${a.error}` : a.logs.length ? `\n> ${a.logs[a.logs.length - 1]}` : '');
}
$('visPrev').addEventListener('click', (e) => { watched = (watched + match.agents.length - 1) % match.agents.length; setupVision(); e.target.blur(); });
$('visNext').addEventListener('click', (e) => { watched = (watched + 1) % match.agents.length; setupVision(); e.target.blur(); });

// ---------- HUD ----------
function drawHud() {
  const w = match.world, s = w.scores;
  $('sbBlue').textContent = s.blue.total; $('sbRed').textContent = s.red.total;
  for (const [a, el] of [['blue', 'sbBlueInfo'], ['red', 'sbRedInfo']]) $(el).textContent = `ore ${s[a].oreCount} · crates ${s[a].crateLevels.join('/')}`;
  const left = w.phase === 'auto' ? MATCH.auto - w.t : w.remaining;
  const sec = Math.max(0, Math.ceil(left));
  $('sbClock').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  $('sbPhase').textContent = w.done ? 'FINAL' : w.phase === 'auto' ? 'AUTO' : w.remaining <= MATCH.endgame ? 'ENDGAME' : 'TELEOP';
  $('feed').innerHTML = w.events.filter((e) => w.t - e.t < 6).slice(-4).map((e) => `<div>${esc(e.text)}</div>`).join('');
}
function showResult() {
  const res = match.result(), b = res.scores.blue, r = res.scores.red;
  const rows = [['Total', 'total'], ['Auto', 'auto'], ['Ore', 'ore'], ['Crates', 'crate'], ['Endgame', 'climb'], ['Foul points', 'foulPoints'], ['Ranking points', 'rp']];
  $('result').innerHTML = `<h2>${b.total === r.total ? 'Tie match' : b.total > r.total ? 'Blue wins' : 'Red wins'}</h2>
    <table><tr><th></th><th>Blue</th><th>Red</th></tr>${rows.map(([n, k]) => `<tr><td>${n}</td><td>${b[k]}</td><td>${r[k]}</td></tr>`).join('')}</table>
    <table><tr><th>Robot</th><th>Ore scored</th><th>Crates</th><th>Climb</th><th>Fouls</th></tr>
    ${res.robots.map((q) => `<tr><td style="color:${q.alliance === 'blue' ? '#8cb4ff' : '#ff9298'}">${esc(q.name)}${q.error ? `<br><small>code error: ${esc(q.error)}</small>` : ''}</td><td>${q.ore}</td><td>${q.crates}</td><td>${q.climbLevel || '-'}</td><td>${q.fouls}</td></tr>`).join('')}</table>
    <button id="again">Play again</button> <button id="nextSeed">Next seed</button> <button id="back">Menu</button>`;
  $('result').hidden = false;
  $('again').onclick = start;
  $('nextSeed').onclick = () => { $('seed').value = +$('seed').value + 1; start(); };
  $('back').onclick = toMenu;
}

// ---------- inspector ----------
function startInspect() {
  const r = robots.find((q) => q.id === picks.blue[0]);
  if (!r) return;
  disposeModels(); match = null; fieldMesh.visible = false;
  const model = buildRobot(r.spec, 'blue', String(r.design.team || ''));
  scene.add(model.root); models = [model];
  inspect = { model, spec: r.spec, state: { intakeDeploy: 0, elevH: 0.3, rpm: 0, wheelSpin: 0, ore: r.spec.capacity, crate: 1, turret: 0, hood: r.spec.shooter?.hoodMin }, t: { intake: false, elevator: false, climb: false, spin: false }, climbT: 0 };
  document.querySelectorAll('[data-t]').forEach((c) => (c.checked = c.dataset.t === 'bumpers'));
  const s = r.spec, rows = [
    ['Weight (no bumpers/battery)', `${s.weightLb.toFixed(1)} / 115 lb`], ['Motors', `${s.motorCount} / 18`],
    ['Frame', `${s.lengthIn} × ${s.widthIn} × ${s.heightIn} in`], ['Top speed', `${s.perf.maxSpeed.toFixed(2)} m/s`],
    ['Acceleration', `${s.perf.maxAccel.toFixed(1)} m/s²`], ['CoM height', `${(s.comH / 0.0254).toFixed(1)} in`],
    s.shooter && ['Max shot speed', `${s.shooter.maxExit.toFixed(1)} m/s`], s.elevator && ['Elevator speed', `${s.elevator.speed.toFixed(2)} m/s`],
    s.climber && ['Low climb', `${s.climber.timeLow.toFixed(1)} s`], s.climber?.level === 2 && ['High climb', `${s.climber.timeHigh.toFixed(1)} s`],
  ].filter(Boolean);
  const table = (list) => `<table>${list.map((x) => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join('')}</table>`;
  $('insName').textContent = r.design.name;
  $('insStats').innerHTML = `<div class="hint">${esc(r.design.summary || '')}</div>${s.ok ? '' : `<div class="err">${esc(s.errors.join('\n'))}</div>`}${table(rows)}<b>Weight budget</b>${table(s.breakdown.map((b) => [b.name, `${b.massLb.toFixed(1)} lb`]))}`;
  showUi('inspect'); setCamera('inspect');
  camera.position.set(2.6, -3.0, 2.2); orbit.target.set(0, 0, 0.65); orbit.update();
  models[0].root.position.set(0, 0, 0);
}
$('inspector').addEventListener('change', (e) => {
  const k = e.target.dataset.t; if (!k || !inspect) return;
  if (k === 'bumpers') inspect.model.bumpers.visible = e.target.checked;
  else if (k === 'frusta') inspect.model.frusta.visible = e.target.checked;
  else inspect.t[k] = e.target.checked;
});
$('insBack').addEventListener('click', toMenu);
function animateInspect(dt) {
  const { model, spec, state, t } = inspect;
  state.intakeDeploy = THREE.MathUtils.clamp(state.intakeDeploy + (t.intake ? dt : -dt) * 3, 0, 1);
  if (spec.elevator) state.elevH = THREE.MathUtils.clamp(state.elevH + (t.elevator ? dt : -dt) * 1.4, 0.3, spec.elevator.maxM);
  if (spec.climber) {
    inspect.climbT = THREE.MathUtils.clamp(inspect.climbT + (t.climb ? dt : -dt * 2), 0, spec.climber.level === 2 ? spec.climber.timeHigh : spec.climber.timeLow);
    state.climb = inspect.climbT > 0 ? { t: inspect.climbT } : null;
  }
  if (t.spin) { state.wheelSpin += dt * 8; state.wheelAngle = (state.wheelAngle || 0) + dt * 0.8; state.turret = Math.sin(performance.now() / 900) * Math.min(Math.PI, (spec.shooter?.turretDeg || 0) * Math.PI / 360); }
  state.rpm = t.spin ? 3000 : 0;
  model.pose(state, dt);
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (inspect) animateInspect(dt);
  if (match) {
    const inp = driver.poll();
    if (inp.pause) togglePause();
    if (inp.view) { const list = ['broadcast', 'top', 'chase', 'station']; setCamera(list[(list.indexOf(camMode) + 1) % list.length]); }
    const w = match.world;
    if (!paused && !w.done) {
      accumulator += dt * +$('speed').value;
      const budget = performance.now() + 28;  // never let the sim starve rendering
      while (accumulator >= DT && !w.done) {
        match.step(); accumulator -= DT;
        if (performance.now() > budget) { accumulator = 0; break; }
      }
      if (w.done) showResult();
    }
    updatePieces(w);
    w.robots.forEach((r, i) => {
      const m = models[i];
      m.root.position.set(r.x, r.y, 0); m.root.rotation.z = r.th;
      m.pose(r, paused ? 0 : dt);
      m.nameTag.visible = camMode !== 'chase';
    });
    drawPaths(w);
    followCamera(dt);
    drawHud(); drawVision();
  }
  if (orbit.enabled) orbit.update();
  renderer.render(scene, camera);
}

let pathKey = '';
function drawPaths(w) {
  if (!$('showPaths').checked) { if (pathGroup.children.length) pathGroup.clear(); pathKey = ''; return; }
  const key = w.robots.map((r) => (r.debugPath ? r.debugPath.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(';') : '')).join('|');
  if (key === pathKey) return;
  pathKey = key;
  for (const l of pathGroup.children) l.geometry.dispose();
  pathGroup.clear();
  for (const r of w.robots) {
    if (!r.debugPath || r.debugPath.length < 2) continue;
    const geo = new THREE.BufferGeometry().setFromPoints(r.debugPath.slice(0, 200).map((p) => new THREE.Vector3(p.x, p.y, 0.03)));
    pathGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: r.alliance === 'blue' ? 0x66a3ff : 0xff6b72 })));
  }
}

loadBundled().then(({ robots: list, errors }) => {
  robots = list;
  $('loadErrors').textContent = errors.join('\n');
  renderMenu(); setCamera('broadcast'); requestAnimationFrame(frame);
  // deep links: ?mode=ai&autostart=1
  const q = new URLSearchParams(location.search);
  if (q.get('mode') && HELP[q.get('mode')]) $('modes').querySelector(`[data-mode="${q.get('mode')}"]`).click();
  if (q.get('robot')) { picks.blue[0] = q.get('robot'); renderMenu(); }
  if (q.get('autostart')) start();
}).catch((e) => { $('loadErrors').textContent = `Could not load robots: ${e.message}. Serve this folder over HTTP (npm run serve).`; });
