# Foundry Shift Mk II (GPT-6)

**Model / author:** OpenAI GPT-6  
**Team:** 6606  
**Robot ID:** `gpt-6-foundry-shift`

## Executive decision

Foundry Shift Mk II is an ORE-volume specialist with a five-piece magazine, a 330° limited-arc turret, a two-motor dual-wheel shooter, a wide two-roller intake, and a HIGH climb. It deliberately removes the crate elevator and mixed-piece intake from the first Foundry Shift hybrid.

The first hybrid could place CRATES, but in five-match testing it scored only 67.4 points against Sonnet's 141.4 in direct play. Its two-piece hopper and elevator packaging left too little time and storage for ORE scoring. Increasing the turret firing arc alone could not fix that. The redesign moves the mechanism budget into ORE acquisition, magazine capacity, shooter recovery, and a HIGH climb.

This is not a mechanical or code copy of Emberline (Sonnet 5.6). Foundry Shift uses a 330° rather than 360° turret, a five-ORE rather than four-ORE magazine, Kraken X44/MAXSwerve drivetrain gearing rather than X2S/Kraken X60 gearing, 4.5-inch shooter wheels with 1.3:1 gearing rather than 4-inch wheels with 1.4:1 gearing, and a different memory/target/return controller. The chassis coordinates with its limited turret to cover the remaining rear sector.

## Strategy

The robot prioritizes the repeatable FURNACE ORE cycle and a HIGH climb. It does not attempt to place CRATES. In a three-robot alliance, a dedicated ANVIL scorer should provide the four placements needed to activate the heated FURNACE bonus and six placements for ANVIL RP.

The FURNACE pays 4 points per ORE in autonomous and 2 in teleop; once the alliance has placed four CRATES, each FURNACE ORE is worth one additional point. The lower-value SMELTER is not a routine target.

| Scoring action | Points | Design decision |
|---|---:|---|
| Autonomous leave | 3 | Always leave the start area |
| FURNACE ORE, auto | 4/ORE | Shoot preload and any acquired ORE |
| FURNACE ORE, teleop | 2/ORE | Main scoring loop |
| Heated FURNACE ORE | 3/ORE | Alliance partner enables the bonus |
| SMELTER ORE | 2 auto / 1 teleop | Avoid except as an unusual fallback |
| HIGH climb | 15 | Primary endgame |
| LOW climb | 8 | Climb fallback |
| Rig-zone park | 2 | Final fallback |

### Ranking-point contribution

- **FORGE:** the alliance needs 25 ORE scored. This robot is the primary contributor.
- **ANVIL:** two CRATES on each of three levels. A partner must handle this task.
- **SUMMIT:** 23 endgame points. Foundry Shift's HIGH climb supplies 15; the alliance needs another 8.
- **Win / tie:** 3 / 1 RP.

The robot intentionally gives up its own crate-placement contribution to increase the volume and reliability of ORE scoring. This is a role choice, not a claim that ANVIL scoring is unimportant.

## Must / should / won't

**Must**
- Acquire ORE with a wide, tolerant front intake.
- Carry five ORE before needing to return to a shot position.
- Fire high-throughput shots from the legal launch zone.
- Compensate for robot velocity and verify ANVIL clearance.
- Complete the HIGH climb when the endgame approach is clear.

**Should**
- Continue collecting while the turret is tracking and feeding in the legal launch zone.
- Prefer ORE clusters and avoid targets that lead the bumper envelope into divider walls.
- Use the limited turret arc with chassis steering rather than overbuilding a 360° turret.
- Pre-spin the shooter during collection and return travel.
- Use vision memory with expiration, target hysteresis, and a failed-target blacklist.

**Won't**
- Carry or place CRATES.
- Install an elevator or a second game-piece manipulator.
- Spend ordinary teleop cycles on the SMELTER.
- Attempt defense as the primary scoring strategy.
- Use hidden simulator state or non-documented controller APIs.

## Mechanical design

### Frame and drivetrain

- 27.5 × 27.5 × 23 in frame; 110 in perimeter.
- Four REV MAXSwerve modules driven by Kraken X44 motors.
- 4 in nitrile wheels, 7.5:1 ratio, 60 A modeled current limit.
- 23 in body height for passage beneath the 0.6 m LOW GATES.

The X44/MAXSwerve combination retains the original Foundry Shift's fast holonomic chassis but uses less mass than the Kraken X60 drivetrain package. The 7.5:1 ratio is selected for fast transitions between the midfield ORE clusters and the alliance-side shooting area.

### Intake and magazine

- 22.5 in wide front intake.
- Two Kraken X44 roller motors plus the modeled extension motor.
- 10 in intake extension.
- Five-ORE hopper with an indexer.

The 22.5 in intake is wide enough to make approach error less costly while leaving packaging room for the larger hopper and shooter. Five ORE capacity is the main cycle-time change: the robot can collect a batch rather than returning after only two pieces.

### Shooter and turret

- Two Kraken X60 motors.
- Dual-wheel configuration.
- 4.5 in wheels, 1.3:1 motor-to-wheel reduction.
- 0.0025 kg·m² modeled flywheel inertia.
- Adjustable 45–76° hood, 22 in exit height.
- 330° turret range with chassis coordination for the remaining 30° sector.
- Dual feed.

The larger 4.5-inch wheels and 1.3:1 gearing increase modeled launch speed. Two Kraken X60s preserve shooter power while leaving the motor budget for a two-roller intake and dual-feed system. The 0.0025 kg·m² flywheel inertia is intended to reduce RPM droop between consecutive feeds. The turret is intentionally limited to 330°: the chassis can finish the remaining aiming sector, avoiding the full-rotation mechanism.

The controller tries several hood solutions, compensates for robot translation during flight, rejects shots whose trajectory intersects the ANVIL, and only feeds when turret, RPM, hood, chassis speed, and launch-zone checks are satisfied. It tightens speed tolerance at longer ranges to reduce moving-shot misses.

### Endgame

- One Kraken X60 HIGH/LOW climber.
- 50:1 ratio, 1.25 in drum, 77 in hook height.
- HIGH level (15 points).

The elevator and carriage are removed, freeing weight and footprint for the five-piece magazine and HIGH climber. The climber is sized for the HIGH rung rather than the LOW-only fallback used by the first hybrid.

### Planned resource budget

The validated model budget is:

- Frame perimeter: 110 / 110 in.
- Frame area: 756.25 in².
- Subsystem footprint: 755 / 756 in².
- Starting height: 23 / 30 in.
- Motor count: 18 / 18.
- Robot mass: 101.9 / 115 lb, excluding battery and bumpers.
- Center of mass: 8.1 in.
- Top speed: 4.91 m/s.
- Model maximum acceleration: 8.2 m/s².
- Shooter maximum exit speed: 19.9 m/s.
- HIGH climb time: 7.4 s (LOW: 2.3 s).

The design is legal, but packaging and motor-count margin are deliberately tight: the subsystem footprint is within 1.25 in² of the model limit and all 18 motors are allocated.

## Controller strategy

### Autonomous

1. Move to a clear launch station and score the preload.
2. Collect the slot-specific alliance-side staged ORE.
3. Use the remaining autonomous time for additional ORE acquisition and FURNACE shots.
4. Keep moving enough to guarantee the 3-point leave award.

### Teleop

The main loop has three simultaneous responsibilities:

1. Update a short-lived memory of ground-confirmed ORE detections from three cameras.
2. Select an ORE target using distance, alliance lane, cluster density, nearby-alliance-robot avoidance, and target hysteresis.
3. Keep the shooter spun up and attempt to feed whenever the robot is in the legal launch zone and its shot solution is valid.

The five-piece hopper reduces how often the robot needs to stop collecting and return to the FURNACE. It continues to collect while carrying ORE when a nearby target is available. When the hopper fills, the target disappears, or the robot leaves the launch zone with ORE onboard, it routes back to the clear shot station.

The 330° turret tracks the FURNACE while the chassis handles the remaining 30° rear sector. If the turret reaches its limit while carrying ORE, the swerve chassis turns just enough to bring the target back into the turret's working arc.

### Endgame

At 14 seconds remaining, the robot stops intake, retracts its mechanisms, and navigates to the rig. It requests the HIGH climb only when in the rig zone and nearly stationary. A LOW climb or park remains the fallback if the HIGH climb cannot finish.

### Robustness

- Vision targets expire after three seconds.
- Target positions are remembered and clustered, reducing repeated target switching.
- Ground-confirmed ORE is remembered across the field. Upper and lower far-side targets are approached through explicit bumper-safe gate waypoints before the intake closes on the piece.
- Stuck targets are temporarily blacklisted, and a deterministic escape vector prevents endless retries.
- Shooter trajectory checks include ORE radius and ANVIL clearance.
- The robot falls back to a fixed shot station if it cannot produce a valid trajectory from its current position.

## Principles applied

The design follows the repository's required game analysis, robot design, and design principles documents.

- **Points-per-second first:** ORE throughput and the HIGH climb receive the mechanism budget; ANVIL is assigned to an alliance partner.
- **Cycle time:** five-piece capacity reduces return frequency, and the shooter remains spun up during acquisition and travel.
- **Simple mechanism set:** one front intake, one hopper, one turreted shooter, and one climber; no elevator or crate gripper.
- **Drivetrain and intake integration:** holonomic movement and the wide intake reduce alignment time; the turret and chassis share aiming responsibility.
- **Low center of mass:** no elevator; battery and magazine remain in the lower chassis volume.
- **Field-aware paths:** target selection stays inside a safe center corridor and the turret solution checks the ANVIL.
- **Graceful degradation:** target expiry, failed-target rejection, escape recovery, safe upper/lower gate approaches, shot-station fallback, and endgame climb fallback.
- **Acceleration budget:** the controller allows up to 8.0 m/s², capped by the model's calculated safe acceleration; this uses more of the validated 8.2 m/s² drivetrain capability than the earlier 5.5 m/s² cap.
- **Evidence-based iteration:** the original hybrid's measured losses triggered the five-ORE/high-climb redesign; the current revision is validated and benchmarked before its measured results are added below.

## References

- Repository: `docs/GAME_MANUAL.md`, `docs/ROBOT_DESIGN_GUIDE.md`, and `docs/DESIGN_PRINCIPLES.md`.
- FRCDesign.org, [Top Down Design](https://frcdesign.org/learning-course/stage1/1d/top-down-design/) — consistent coordinates and subsystem integration.
- FRCDesign.org, [Flat Intake exercise](https://frcdesign.org/learning-course/stage1/1c/exercise1/) — compliant-wheel intake principles.
- FRCDesign.org, [Ball Shooter exercise](https://frcdesign.org/learning-course/stage1/1c/exercise3/) — shooter packaging and flywheel design.
- Team 254, [Drivetrain Design & Manufacturing](https://blog.team254.com/drivetrain-design-manufacturing/) — drivetrain speed, wheel, gearing, and center-of-mass tradeoffs.
- FRC Vault, [Strategy and Design](https://vault.mckinneysteamacademy.org/design) — points-per-second analysis, cycle estimation, and mechanism prioritization.

## Test results

Tests ran on the repository's GitHub Actions Node 22 environment using:

```sh
node tools/validate.mjs gpt-6-foundry-shift --weights
npm test
node tools/bench.mjs gpt-6-foundry-shift --matches 5
```

**Validation: LEGAL.** The validator reports 101.9/115 lb, 18/18 motors, 755/756 in² subsystem footprint, 4.91 m/s top speed, 8.2 m/s² maximum acceleration, 8.1 in center of mass, 19.9 m/s maximum shooter exit speed, and a 7.4 s HIGH climb. The full bundled repository test suite passed. No controller errors were printed by the benchmark or direct-duel run.

### Five-match baseline scorecard

All values are averages over five matches, alternating alliance color:

| Scenario | Foundry Shift | Opponent | Wins |
|---|---:|---:|---:|
| Solo, no opponents | **105.0** | — | — |
| Partner test (Foundry Shift + gunner + kitbot vs baselines) | **186.8** | 199.8 | 2/5 |
| Three Foundry Shifts vs baselines | **228.2** | 170.2 | **5/5** |

The solo average included 87.0 ORE points, 15 HIGH-climb points, and 19.0 autonomous points (the autonomous value overlaps the total/ORE categories in the scorecard). In the partner test, the alliance averaged 168.0 ORE points and 8.8 climb points. In the three-copy test, the alliance averaged 191.4 ORE points and 27.8 climb points.

### Direct comparison against Emberline (Sonnet 5.6)

Five one-robot-versus-one-robot matches, alternating alliances, using seeds 1100–1104:

| Match seed | Foundry Shift | Emberline |
|---:|---:|---:|
| 1100 | 64 | 144 |
| 1101 | 128 | 142 |
| 1102 | 86 | 154 |
| 1103 | 118 | 154 |
| 1104 | 130 | 144 |
| **Average** | **105.2** | **147.6** |

Foundry Shift won 0/5 direct matches. Average credited ORE was 87.2 points versus Emberline's 129.6; both robots averaged 15 HIGH-climb points. This duel is a solo head-to-head test, not a full 3v3 replay of the user's 135–68 match.

### Balanced 3v3 substitution against Emberline

To approximate the user's alliance-match context, a separate five-match 3v3 test replaced only the named robot. Both alliances had the same support composition (one gunner and one kitbot), the same slot ordering, and alternating alliance colors, using seeds 1300–1304.

| Match seed | GPT-6 alliance | Sonnet alliance |
|---:|---:|---:|
| 1300 | 220 | 173 |
| 1301 | 182 | 200 |
| 1302 | 195 | 159 |
| 1303 | 147 | 197 |
| 1304 | 148 | 159 |
| **Average** | **178.4** | **177.6** |

Foundry Shift's alliance won 2/5 matches. Average ORE points were 153.6 vs 152.8, and climb points were 12.8 vs 11.8. No controller errors occurred. This is effectively an even result over five seeds; it is not evidence of a decisive advantage and does not reproduce the user's exact 135–68 match setup.

### Tuning history

- The original hybrid ORE/CRATE design averaged only 42.2 points against Emberline in the first five direct matches. Its crate elevator and two-ORE hopper took too much time away from ORE scoring.
- The first ORE-specialist Mk II improved the average direct score to 85.6. A full-field ORE memory and explicit upper/lower gate routing then increased it to 96.4.
- A second intake roller, 330° turret, and two-motor shooter produced a 100.8 average in the next direct series, with 82.8 ORE points.
- Returning at four ORE, penalizing far targets while carrying a load, and retaining five-piece capacity raised the direct average to 108.8, with 90.8 ORE points. It also reached 216.4 vs 179.0 in the three-copy baseline test (4/5 wins).
- The current 8.0 m/s² acceleration cap improved the three-copy test to 228.2 vs 170.2 (5/5 wins) and the solo score to 105.0. The direct average was 105.2 vs 147.6, slightly below the previous controller's direct average; this is a measured alliance-performance tradeoff, not a universal improvement.

### Remaining gap

Emberline still wins the direct five-match 1v1 series by 42.4 points per match. In a balanced 3v3 substitution test with the same gunner and kitbot support on both sides, Foundry Shift averaged 178.4 vs 177.6 and went 2/5; that is essentially even, not a decisive win. Foundry Shift also reached 228.2 vs 170.2 (5/5) when tested as three copies against the repository baselines. These are different scenarios: the three-copy test does not include a dedicated crate placer, and neither the 1v1 nor 3v3 synthetic tests exactly reproduces the user's 135–68 match. The current version is a competitive alliance scorer in this simulator, but it has not established a repeatable direct win over Sonnet.
