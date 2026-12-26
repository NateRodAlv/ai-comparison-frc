# ForgeRunner — SKYFORGE robot design

## Executive decision

ForgeRunner is an ORE-specialist with a high climb. It does not attempt crate placement. The alliance should pair it with a dedicated ANVIL robot; four placed crates activate the +1 heated-FURNACE bonus, and six total crates (two on each level) earn the ANVIL ranking point.

The robot prioritizes high-probability FURNACE shots from the legal launch zone, a wide intake, a five-ORE magazine, and an endgame high climb. It uses only the documented controller API and does not inspect simulator internals or hidden state.

## Strategy analysis

### Scoring actions and estimated cycle economics

These are planning estimates, not measured benchmark results. They include travel, alignment, mechanism time, and return/shot time; actual cycle length depends on traffic, vision quality, and whether the starting/target piece is still available.

| Action | Points | Planning cycle | Approx. points/s | Decision |
|---|---:|---:|---:|---|
| Leave starting area, auto | 3 | 1–3 s | 1.0–3.0 for the leave action | Must |
| FURNACE ORE, auto | 4 per ORE | 2–4 s for a preload shot | 1.0–2.0 | Must |
| FURNACE ORE, teleop | 2 per ORE | 17–22 s observed for a 4–5 ORE collect/return/shoot cycle | 0.36–0.63 | Must |
| Heated FURNACE ORE, teleop | 3 per ORE after 4 alliance crates | Estimate 17–22 s for a 3–5 ORE cycle | 0.41–0.88 | Must exploit when partner enables it |
| SMELTER ORE, auto / teleop | 2 / 1 per ORE | 5–8 s for a short dump cycle | 0.13–0.40 | Fallback only |
| ANVIL level 1 crate | 5 auto / 3 teleop | 5–8 s per placed crate | 0.38–1.0 | Partner specialist |
| ANVIL level 2 crate | 7 auto / 4 teleop | 7–10 s per placed crate | 0.40–1.0 | Partner specialist |
| ANVIL level 3 crate | 10 auto / 6 teleop | 10–14 s per placed crate | 0.43–1.0 | Partner specialist; highest individual crate value |
| Park in rig zone | 2 | 1.5–3 s if already nearby | 0.67–1.33 | Climb fallback |
| LOW climb | 8 | 4–7 s after reaching rig | 1.14–2.0 | Fallback rung |
| HIGH climb | 15 | 10.2 s in the design model, plus travel | 1.47 before approach travel | Must attempt |

The ORE ranking point, FORGE, requires 25 ORE scored by the alliance. The ANVIL ranking point requires at least two crates on each of the three levels (six placements). The SUMMIT ranking point requires at least 23 endgame points. ForgeRunner contributes 15 with a HIGH climb; it needs at least 8 more endgame points from partners (for example one LOW climb) to reach SUMMIT. A win is worth 3 ranking points, a tie 1.

The FURNACE is the default target because it is worth twice the SMELTER in both phases. FURNACE shots are legal only with the robot center at x < 5.6 m. ForgeRunner keeps its shooting station at x = 5.02 m and uses `solveShot(range, { hoodDeg: 69 })` for a high arc over the 1.95 m ANVIL. A default 50° trajectory intersects the ANVIL when fired from the far-side station; the 69° arc clears the structure while remaining below the flywheel's modeled RPM limit. If four alliance crates have been scored, the controller lowers its collection threshold from four ORE to three so it converts the heated bonus into points sooner.

### Alliance plan

1. ForgeRunner handles ORE harvesting, legal FURNACE scoring, and the HIGH climb.
2. A partner should handle CRATE intake and ANVIL placement. Four placements turn on the heated FURNACE bonus; continue to six placements with two on each level for the ANVIL RP.
3. A second partner should contribute at least a LOW climb or another HIGH climb. ForgeRunner's HIGH climb plus a LOW climb reaches the 23-point SUMMIT threshold exactly.

## Must / should / won't

**Must**
- Acquire ORE from the floor with a tolerant, full-width front intake.
- Carry up to five ORE and shoot every piece at the FURNACE from x < 5.6 m.
- Leave the start location during autonomous for the 3-point leave award.
- Use deterministic paths, a vision-first pickup choice, and fixed fallback pickup points.
- Reach the rig and attempt the HIGH climb before match end.

**Should**
- Keep the shooter spinning while the robot is aligning.
- Prefer midfield ORE when local pieces are depleted.
- Use the heated-FURNACE bonus as soon as four alliance crates are scored.
- Park in the rig zone if the HIGH climb cannot complete.

**Won't**
- Intake or place CRATES.
- Add a turret, elevator, or second scoring mechanism.
- Spend cycles dumping ORE into the lower-value SMELTER.
- Chase opposing robots or use defense as the primary scoring plan.

## Mechanical design

### Drivetrain and frame

- 30 x 24 x 23 in frame; perimeter = 108 in (2 in below the 110 in game limit).
- Four x2s swerve modules with Kraken X60 drive motors.
- 4 in nitrile wheels, 6.75:1 ratio, 60 A modeled current limit.
- Computed free speed: (6000 rpm / 6.75) × wheel circumference × 0.92 = **4.35 m/s**.

The ratio is selected for a practical field-crossing speed while retaining substantial torque. The robot needs to cross between the alliance-side pickup lanes and the midfield ORE field, then align laterally without long tank-drive pivots. Swerve is heavier and uses more motors than tank, but its holonomic movement reduces the alignment and route penalty in this game. The 23 in frame height is intentional: it is below the 0.6 m LOW GATE clearance (23.62 in), allowing legal passage below those beams.

### Intake and storage

- 24 in wide ORE-only intake, 10 in extension, one Kraken X44 roller motor plus the extension motor counted by the simulator.
- Five-ORE hopper.

The intake is as wide as the frame, making the capture corridor forgiving without creating a second CRATE intake. A 10 in extension is below the 12 in limit and reaches pieces without requiring a tall pivot. Five ORE capacity converts each midfield trip into a useful batch and reduces the number of returns to the FURNACE.

### Shooter

- Fixed dual-wheel shooter; two Kraken X60s, 4 in wheels, 2:1 motor-to-wheel reduction, dual feed, adjustable 50–75 degree hood.
- 18 in exit height; modeled flywheel inertia 0.0012 kg·m².
- No turret: swerve rotates the chassis to face the FURNACE instead.

The simulator's dual-shooter model gives the higher grip factor and lower angular scatter. The reduced inertia is a deliberate compromise: it lowers mass and spin-up/recovery time, while the two motors and dual feed sustain rapid shots. The controller uses a fixed 69° hood solution to clear the ANVIL on its shot line, then waits for heading, chassis speed, and flywheel RPM to settle before feeding.

### Endgame and center of mass

- Single-motor HIGH/LOW climber, 80:1, 1.25 in drum, 76 in hook height.
- Modeled HIGH climb time: **10.2 s**.
- No elevator or high-mounted crate mechanism.

Battery/electronics sit low; the hopper is centered; the intake remains low; the shooter is the only significant elevated subsystem. The computed design-model center of mass is approximately **6.6 in** above the floor. The high hook is a deploy-only element and does not raise the robot's modeled body height during normal driving.

### Calculated legality and resource budget

Expected from the design model (to be confirmed by `validate.mjs`):

- Robot mass excluding bumpers and battery: **94.3 lb / 115 lb**.
- Motors: **16 / 18**.
- Subsystem footprint: **671 / 720 in²**.
- Frame perimeter: **108 / 110 in**.
- Starting height: **23 / 30 in**.
- LOW GATE clearance: **23 in / 23.62 in**.
- Computed center of mass: **6.6 in**.
- Modeled maximum acceleration: **10.3 m/s²**.
- Modeled top speed: **4.35 m/s**.

## Autonomous plan

1. **Preload shot:** start at the assigned slot, solve the FURNACE trajectory, rotate to face the goal, spin up, and fire the preload. The start is inside the legal launch zone.
2. **Alliance-side collection:** use the slot-specific staged ORE waypoint (slot 0: (3.0, 5.0), slot 1: (3.0, 3.0), slot 2: (3.0, 1.6)). Approach from the alliance side, keep the intake deployed, and time out if the piece is absent.
3. **Second pickup:** try the second local staged point if time remains. A missed/blocked target is abandoned after its timeout.
4. **Finish with shots:** fire all cargo from the current legal location. If the robot is ever outside x < 5.6 m or a shot solution is unavailable, navigate to the fixed fallback station (5.02, 4.05) before attempting another shot.
5. **Fallback:** if local pieces are missing, do not loop forever; stop the intake task at its deadline and shoot the ORE already held. The autonomous deadline is 14.75 s, leaving margin before the phase transition.

## Teleop plan

- Collect mode: use recent, ground-confirmed ORE detections first. If vision has no usable target, sweep deterministic alliance-side and midfield waypoints, indexed by starting slot. The A* navigator routes around the anvil and divider walls; the low chassis can pass under the side gates.
- Score mode: when carrying four ORE (three with the heated bonus), or after 7.5 s without a pickup, return to (5.02, 4.05), face the FURNACE on a 69° high arc, and fire until empty.
- Endgame: at 20 s remaining, stop intake/shooter, navigate to the rig center, and request the HIGH climb only when inside the rig zone and nearly stationary. If climbing cannot start, the robot remains in the zone for the 2-point park fallback.

## Measured simulation results and iteration

The exact requested commands were run on this branch in GitHub Actions with Node 22:

```sh
node tools/validate.mjs forge-runner --weights
node tools/bench.mjs forge-runner
```

Validation result: **LEGAL**. The model reports 94.3/115 lb, 16/18 motors, 671/720 in² subsystem footprint, 4.35 m/s top speed, 10.3 m/s² maximum acceleration, 6.6 in center of mass, 11.5 m/s maximum shooter exit speed, LOW climb 3.4 s, and HIGH climb 10.2 s. No design or controller lint errors were reported.

The first five-match-per-scenario scorecard exposed an ANVIL trajectory collision. The default `solveShot(range)` selected the 50° minimum hood at the far-side station; the ORE trajectory intersected the ANVIL's 1.95 m top. I changed the controller to use `solveShot(range, { hoodDeg: 69 })`. The 69° path clears the ANVIL with the ball radius included and stays under the modeled shooter RPM ceiling.

| Scenario (5 matches, alternating alliance) | Initial 50° solver | Revised 69° solver |
|---|---:|---:|
| Solo, score average | 24.4 | **70.0** |
| Solo, ORE score points | 6.4 | **52.0** |
| Partner test, our alliance | 126.0 vs 204.2; 0/5 wins | **128.8 vs 174.2; 1/5 wins** |
| Partner test, our alliance ORE points | 99.6 | **104.0** |
| Three ForgeRunners vs baselines | 34.4 vs 170.8; 0/5 wins | **98.0 vs 167.8; 0/5 wins** |
| Three ForgeRunners, ORE points | 17.6 | **72.0** |

A separate isolated match (seed 100, blue slot 1) recorded 72 total points: 7 auto, 54 ORE, 15 HIGH-climb, and 4 RP; leave contributed 3 of the 7 auto points. **The scorecard's auto and ORE categories overlap:** auto includes leave and autonomous ORE points, while ORE includes both autonomous and teleop ORE points, so those columns must not be added together. The robot-level result recorded 26 credited ORE, 30 shot/feed events, 0 fouls, 0 tips, and no controller error. The 30-to-26 gap indicates that feed events are not yet perfectly converting into scored ORE.

### What the evidence changed

- The 69° hood setting is a measured correction to the 50° ANVIL collision, not just a theoretical preference. Solo score rose by 45.6 points per match in the five-match comparison.
- The revised robot has a productive teleop ORE loop, but observed four-piece collection loads generally took about 17–22 seconds including acquisition and return. The initial 10–15 second estimate was too aggressive and has been replaced in the table above.
- Autonomous remains weak: solo auto averaged 7.8 points including the 3-point leave, equivalent to roughly 1.2 FURNACE ORE per match. The scripted auto pickup attempts need better timing/target reacquisition.
- A single ForgeRunner can score well without opponents, but the partner test still lost four of five matches. That lineup replaced the baseline stacker with ForgeRunner, so it did not include the ANVIL specialist this design expects.
- Three copies still lose all five matches to the baseline alliance. This is expected to expose the role gap: all three copies spend their mechanism budget on ORE and climbing, and none place CRATES. The shared FURNACE station and overlapping ORE routes also create likely congestion; the current scorecard does not isolate the contribution of each.
- The isolated seed records more feed events than credited ORE. Shot/feed confirmation and retry policy deserve further work before treating the 69° arc as fully tuned.

### Remaining weaknesses and next design priorities

1. Add a dedicated CRATE/ANVIL partner to the alliance. ForgeRunner cannot earn the ANVIL RP or enable heated FURNACE scoring alone.
2. Improve autonomous target acquisition and use a time-budgeted fallback that gives up on a missed pickup earlier.
3. Improve feed-to-score reliability and consider a shot-confirmation window before issuing another feed.
4. Deconflict pickup and firing lanes when more than one ORE specialist is on the field.
5. Re-test at a full event-like lineup, because the built-in partner scorecard here uses gunner and kitbot rather than a dedicated ANVIL partner.

## Principles applied and references read

The three SKYFORGE source documents were read in full: `docs/GAME_MANUAL.md`, `docs/ROBOT_DESIGN_GUIDE.md`, and `docs/DESIGN_PRINCIPLES.md`.

- **Strategy before mechanisms / points-per-second:** the manual's exact scoring and RP thresholds drove the ORE specialist + HIGH-climb strategy and the alliance ANVIL role split. This follows the game-analysis-first process in `DESIGN_PRINCIPLES.md`.
- **Simple mechanism set:** no crate elevator or turret; chassis rotation replaces the turret, leaving motor and weight margin. This reflects `DESIGN_PRINCIPLES.md`'s simplicity rule and FRCDesign's top-down system-integration approach.
- **Intake first / touch-it-own-it:** full-frame-width ORE intake and five-piece hopper are prioritized over a secondary game-piece manipulator. FRCDesign's flat-intake lesson shows a simple compliant-wheel intake and belt-driven roller architecture.
- **Drivetrain ratio from field demand:** the selected 6.75:1 ratio yields a modeled 4.35 m/s free speed with 4 in wheels; the wheel/ratio tradeoff is explicit rather than defaulted. Team 254's drivetrain design log records comparing wheel size, ground clearance, center of mass, gearing, and robot speed before selecting a configuration.
- **Low center of mass:** the compact 23 in chassis, low battery/electronics, centered hopper, and no elevator keep the model CoM around 6.9 in. The only elevated mechanism is the shooter, with a low-inertia flywheel.
- **Autonomous and graceful degradation:** timeouts, slot-specific collection routes, vision-first teleop, and a fixed shot-station fallback implement the guide's autonomous and resilience principles.
- **Iteration with evidence:** the validator and match scorecard are used as gates; benchmark numbers are reported separately from planning estimates.

External references:
- FRCDesign.org, [Top Down Design](https://frcdesign.org/learning-course/stage1/1d/top-down-design/) — shared layout, integration, and consistent robot origin.
- FRCDesign.org, [Flat Intake exercise](https://frcdesign.org/learning-course/stage1/1c/exercise1/) — simple compliant-wheel intake, belt reduction, and robust tube/plate connections.
- FRCDesign.org, [Ball Shooter exercise](https://frcdesign.org/learning-course/stage1/1c/exercise3/) — fixed-wheel shooter, belt/pulley layout, and motor mounting.
- FRCDesign.org, [Pivot design](https://frcdesign.org/learning-course/stage2/2c/pivot/) — practical mechanism reduction and cross-axle synchronization principles.
- Team 254, [Day 2: Drivetrain Design & Manufacturing](https://blog.team254.com/drivetrain-design-manufacturing/) — explicit wheel-size, ground-clearance, CoM, gearing, and speed tradeoffs.
- Team 254, [2020 Game Bot Design](https://www.frc-handbook.com/ref/20) — dual flywheel, adjustable hood, flexible goal-facing strategy, and mechanism/motor allocation example.
- FRC Vault, [Strategy and Design](https://vault.mckinneysteamacademy.org/design) — cycles-per-match, must/avoid requirements, weighted tradeoffs, simplifying concepts, and prototyping.
