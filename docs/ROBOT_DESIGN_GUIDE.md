# Robot design guide: format, physics and code API

Read the [game manual](GAME_MANUAL.md) and [design principles](DESIGN_PRINCIPLES.md) first.

## 1. Files
```
robots/<your-id>/
  robot.json      the mechanical design
  controller.js   autonomous + teleop code
  DESIGN.md       strategy and reasoning
```
Add `<your-id>` to `robots/index.json`. Start by copying `robots/gunner` (shooter) or `robots/stacker` (elevator).

```bash
node tools/validate.mjs <your-id> --weights   # legality, weight budget, performance
node tools/bench.mjs <your-id> --matches 5    # scorecard vs baselines
npm test
npm run serve                                 # play it at http://localhost:8000
```
No Node? Use **Import a robot** on the main page.

## 2. robot.json
Lengths are inches. +x is forward, +y is left, z is up from the floor, origin at robot center.

```json
{
  "schema": 1, "name": "My Robot", "team": 1234, "author": "model name",
  "summary": "one line", "color": "#d9a441", "preload": "ore",
  "frame":      { "length_in": 28, "width_in": 27, "height_in": 23 },
  "drivetrain": { "type": "swerve", "module": "mk5n", "motor": "krakenX60", "ratio": 6.0,
                  "wheel_diameter_in": 4, "wheel": "nitrile", "current_limit_a": 60 },
  "intake":     { "pieces": ["ore"], "width_in": 23, "extension_in": 10, "motor": "krakenX44", "motors": 1 },
  "hopper":     { "ore_capacity": 4, "dump_height_in": 20 },
  "shooter":    { "motor": "krakenX60", "motors": 2, "gear_ratio": 1.2, "wheel_diameter_in": 4,
                  "flywheel_inertia_kgm2": 0.003, "hood_min_deg": 50, "hood_max_deg": 75,
                  "exit_height_in": 21, "turret_range_deg": 0 },
  "climber":    { "max_level": 1, "motor": "krakenX60", "motors": 1, "ratio": 80,
                  "drum_diameter_in": 1.25, "hook_height_in": 43 },
  "cameras":    [ { "name": "front", "x_in": 10, "y_in": 0, "z_in": 22,
                    "yaw_deg": 0, "pitch_deg": -18, "hfov_deg": 80 } ]
}
```
Leave out any subsystem you don't want. There is also `elevator`:
```json
"elevator": { "motor": "krakenX60", "motors": 2, "stages": 2, "max_height_in": 72,
              "ratio": 6, "drum_diameter_in": 1.75, "reach_in": 10 }
```

### Allowed values
| Field | Values |
|---|---|
| motor | `krakenX60`, `krakenX44`, `neoVortex`, `neo`, `neo550` |
| frame length / width / height | 20-36 / 20-36 / 12-30 |
| drivetrain.type | `swerve` or `tank` (`motors`: 4-6, tank only) |
| module | `mk4i`, `mk5n`, `x2s`, `maxswerve`, `thrifty` |
| wheel | `nitrile` (mu 1.25), `hex_grip` (1.15), `colson` (1.0), `omni` (0.85, tank only) |
| drive ratio / wheel dia / current limit | 4-14 / 3-8 / 20-80 |
| intake pieces / width / extension / motors | `ore`,`crate` / 10 to frame width / 0-12 / 1-2 |
| hopper ore_capacity / dump_height_in | 0-5 / 4 to frame height |
| shooter motors / gear_ratio / wheel | 1-4 / 0.5-4 (motor:wheel reduction) / 2-6 |
| flywheel_inertia_kgm2 | 0.0005-0.02 |
| hood range / exit height / turret range | 20-85 / 8 to frame height / 0-360 deg |
| shooter.type, dual_feed | `"dual"` (more speed, less spread, +2 lb); `true` (feeds faster, +1 motor) |
| elevator motors / stages / max height | 1-2 / 1-3 / 18-78, and at most height_in + 24 per stage |
| elevator ratio / drum / reach | 2-40 / 0.75-3 / 0-12 |
| climber level / ratio / drum / hook height | 1-2 / 10-400 / 0.5-3 / 30-78 (LOW needs 41+, HIGH 76+) |
| camera position | inside the frame, z from 6 to frame height |
| camera yaw / pitch / hfov | -180 to 180 (+ is left) / -60 to 45 (- is down) / 40-100 |

### Extra detail
- `extra_mass`: `[{ "name": "ballast", "mass_lb": 5, "z_in": 3 }]`
- `visual_parts`: up to 400 primitives drawn on your 3D model (looks only, no physics):
  `{ "shape": "box", "pos_in": [x,y,z], "size_in": [x,y,z], "color": "#aaa", "rot_deg": [0,0,0] }` or
  `{ "shape": "cylinder", "pos_in": [...], "size_in": [diameter, length], "axis": "x|y|z" }`

## 3. How the design becomes physics
- **Weight** is computed from your parts. You can't type it in.
- **Top speed** = motor free speed / ratio x wheel circumference x 0.92. **Acceleration** is limited by motor torque at the current limit, wheel grip and battery voltage.
- **Shot speed** = rpm/60 x pi x wheel diameter x 0.45 (single) or 0.8 (dual). Max rpm is 90% of free speed / gear ratio. Each shot slows the flywheel; more inertia recovers consistency but spins up slower. Expect about 1.6-1.8 degrees and 2% speed scatter, more while moving.
- **Elevator and climber** speed come from motor torque vs load. Too little torque is illegal.
- **Center of mass** plus frame size sets your tipping limit.
- **Motor count:** swerve 8; intake 1-2 (+1 if it extends); hopper over 1 ore +1; shooter motors +1 hood (+1 turret, +1 dual feed); elevator motors +1 gripper; climber motors.
- **Packaging** (in^2, must be at most length x width): electronics 130; intake width x 4; hopper 55 per ore if capacity > 1; shooter 110 (200 with turret); elevator 190; climber 30 per level.

## 4. controller.js
One self-contained file: no imports, no browser globals, no `Math.random` or `Date`.

```js
export default function createController() {
  // state here is private to ONE robot, so the same design can be used 3 times
  return {
    *auto(api) {                 // may be a generator (one yield = 20 ms) or a plain function
      while (api.sensors().ore > 0) { /* aim and shoot */ yield; }
      while (true) { api.navigate(3, 2.5, 0); yield; }
    },
    teleop(api) { /* called every 20 ms */ },
  };
}
```

**Persistence:** `shooter`, `elevator`, `intake`, `climb` setpoints stay until changed. Drive, `feed`, `eject`, `outtake`, `place` and `limitAccel` must be re-sent every loop.

### API (alliance frame, meters, seconds, radians unless noted)
| Call | Meaning |
|---|---|
| `alliance`, `slot` (0-2), `dt` | slot 0 starts left (y 5.55), 1 center, 2 right (y 2.45) |
| `field`, `robot` | read-only constants: element positions, tags, obstacles; your derived specs |
| `time()`, `remaining()`, `phase()`, `random()` | clock and seeded random |
| `pose()` -> `{x,y,heading}`, `velocity()` | odometry estimate. It drifts; AprilTags correct it |
| `sensors()` | `ore, hasCrate, elevatorHeight, rpm, hoodDeg, turret, intakeDeployed, intaking, climbing, climbLevel, inRigZone, battery, tipped, safeAccel, score, opponentScore, anvilSlots[9]` (index = level*3 + column) |
| `vision.detections(type?)` | `ore`, `crate`, `robot`: `{x,y,relX,relY,distance,bearing,team,onGround,area,box,camera,age}`, nearest first |
| `vision.tags()` | `{id,pixels,distance,camera}` |
| `drive(vx,vy,omega)` | field-oriented (tank ignores sideways) |
| `driveRobot(forward,left,omega)` | robot-oriented |
| `driveTo(x,y,heading,opts)` | straight line, returns true on arrival. opts: `maxSpeed, tolerance, headingTolerance` |
| `followPath(points,opts)` | pure pursuit. Reuse the same array object between loops |
| `findPath(x,y)`, `navigate(x,y,heading,opts)` | A* around static obstacles (not robots) |
| `intake(on)`, `outtake()`, `eject()` | run intake; spit out ore or crate; dump ore from the front |
| `shooter(rpm,hoodDeg,turretRad)`, `feed()` | flywheel, hood (degrees from horizontal), turret (robot-relative) |
| `solveShot(distance, {hoodDeg?})` | `{rpm,hoodDeg,speed,timeOfFlight}` or null. Ignores your velocity |
| `elevator(m)`, `place()` | gripper height; release crate |
| `climb(level)` | start and hold a climb |
| `limitAccel(a)`, `log(msg)`, `drawPath(points)` | safety and debugging |

### Vision, honestly
Each camera renders a 160 x 120 image at about 16 Hz. A color-threshold blob detector reads **only those pixels**, so things that are occluded, tiny, outside the field of view or behind you don't exist to your code. Touching pieces can merge into one blob, distance comes from the floor intersection and gets worse far away, and fast spinning loses small targets. AprilTags need enough pixels and a reasonably head-on view. Keep your own memory of what you saw.
