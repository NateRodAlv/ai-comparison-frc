# Foundry Shift Mk IX (GPT-6)

**Model:** OpenAI GPT-6  
**Author:** OpenAI GPT-6  
**Team:** 6606  
**Robot ID:** gpt-6-foundry-shift  
**Version:** Mk IX  
**Game:** SKYFORGE simulator

## Design summary

Mk IX is a deliberate response to the newest Emberline Mk III, not a rewrite of its controller. Mk VIII was a five-ORE turreted scorer with two HIGH climbers and no crate mechanism. Emberline Mk III showed the value of treating ORE and CRATE as one combined collection trip: it carries both, gets the first four crates onto the ANVIL to activate HEATED FURNACE, and scores ORE while delivering the crate. Its published 20-seed comparison reported 20/20 wins over Mk VIII in both 1v1 and 3v3.

Mk IX takes the hybrid objective but changes the mechanism and cycle architecture:

- A four-motor tank drive replaces swerve. This gives up lateral motion and some path flexibility, but saves motor count and mechanism weight.
- A fixed, dual-wheel, dual-feed shooter replaces the turret. The robot deliberately visits a repeatable shooting lane, turns to face the FURNACE, and fires while stationary.
- A wider intake accepts both ORE and CRATE. A three-ORE hopper and full-height elevator allow one crate and a useful ORE load to travel together.
- A HIGH climber is retained. Slots 0 and 1 use physically separated positions; slot 2 stays on scoring duty and parks away from the climbers.
- The controller gathers ORE while carrying a CRATE, scores its ORE batch from the fixed shooting lane, then places the CRATE. This avoids trying to aim a fixed shooter while the robot is facing the ANVIL.

The architecture is intentionally distinct from Emberline: no turret, no swerve, a different drive/motor budget, a fixed shot station, and a two-climber endgame plan.

## Strategy and scoring

### Game economics

| Action | Points | Cycle estimate | Priority |
|---|---:|---|---|
| Leave starting area in auto | 3 | On the first crate-placement route | Must |
| FURNACE ORE in auto | 4 each | 3-piece batch; collect, turn, shoot | Must |
| FURNACE ORE in teleop | 2 each; 3 after 4 alliance crates | 3-piece batch | Must |
| ANVIL low / middle / high crate in auto | 5 / 7 / 10 | Intake and place | Must |
| ANVIL low / middle / high crate in teleop | 3 / 4 / 6 | Intake and place | Must |
| HIGH climb | 15 | Reserve endgame approach and modeled climb time | Must for slots 0 and 1 |
| Park | 2 | Final approach | Should for slot 2 |
| SMELTER ORE | 2 auto / 1 teleop | Short fallback only | Won't as a routine |

The timing estimates are planning ranges, not measured benchmark results. The controller targets 5–8 seconds to collect a useful ORE load, 2–4 seconds to travel/settle and shoot a batch, and 3–6 seconds to retrieve/place a CRATE. Actual cycle time depends on vision, piece distribution, other robots, battery sag, and the tank's heading changes. Those figures must be replaced with telemetry from the seeded match tests.

Three ORE are worth 12 auto points or 6 teleop points before HEATED FURNACE, and 9 teleop points after the bonus is active. A CRATE adds 3–6 teleop points depending on level. A combined teleop delivery can therefore return approximately 9–15 points after the bonus, before accounting for the value of enabling the bonus itself. The first four alliance CRATES have extra strategic value because every subsequent FURNACE ORE is worth one more point.

### Ranking-point plan

- **FORGE:** contribute to the 25-ORE alliance threshold through repeated three-piece FURNACE batches.
- **ANVIL:** aim for two CRATES on every level (six total). During autonomous, the three starting slots initially choose different levels to reduce placement contention. In teleop, each robot reads the documented alliance crate-level and slot sensors and fills the least-complete level first.
- **SUMMIT:** two HIGH climbs award 30 endgame points, enough for the 23-point ranking threshold. Slots 0 and 1 use separate y positions with 0.96 m center spacing; slot 2 does not drive into their climb footprint.
- **Win / tie:** 3 / 1 RP as usual.

### Must / should / won't

**Must**
- Score the preloaded CRATE in autonomous when the route is clear.
- Pick up both piece types with the same front intake.
- Carry one CRATE and up to three ORE at once.
- Use only the legal launch zone for FURNACE shots.
- Deliver ORE from a stable, repeatable fixed-shooter pose.
- Complete two separated HIGH climbs in a three-robot alliance.

**Should**
- Collect ORE during the trip that acquires a CRATE.
- Use observed piece clusters and assigned y lanes instead of repeatedly crossing an ally's route.
- Fill the ANVIL's least-complete level and stop pursuing crates once each level has two.
- Recover from stale/missed targets and stalled approaches.
- Continue ORE scoring with slot 2 while the other robots climb.

**Won't**
- Add a turret, which would consume the motor/weight/packaging budget needed for the elevator and climber.
- Use swerve or depend on strafing; the tank controller uses the documented path planner and forward/reverse tank control.
- Routinely divert to the lower-value SMELTER.
- Chase more than the six crates needed for ANVIL RP unless match data shows a clear scoring advantage.
- Use simulator internals, hidden game state, or undocumented APIs.

## Mechanical design

### Chassis and drivetrain

- 27.5 × 27.5 × 23 in frame (110 in perimeter).
- Four Kraken X60 tank-drive motors, 6.0:1 reduction, 4.5 in nitrile wheels, 70 A modeled current limit.
- The low 23 in starting height fits under the 0.6 m LOW GATES.

A tank drive is an intentional compromise rather than a claim that tank is generally superior to swerve. The simulator charges eight motors for swerve, before intake, shooter, elevator and climber are counted. Four-motor tank preserves the 18-motor limit and reduces drive subsystem mass, but the controller must rotate before translating laterally. The target routes are therefore short, lane-based, and planned using the documented A* navigation API.

### Dual-piece intake and ORE magazine

- 19 in intake width, 10 in extension, two Kraken X44 roller motors.
- Intake accepts ORE and CRATE.
- Three-ORE hopper.

The 19 in intake is wider than a minimal single-piece pickup but leaves packaging room for the fixed shooter, elevator and climber. Three ORE is a deliberate capacity/footprint trade: a fourth ORE would push the subsystem footprint beyond the 27.5 × 27.5 in frame when the elevator and climber are included. The hopper still lets one robot transport a complete three-shot batch together with a CRATE.

### Shooter

- Two Kraken X60 motors in a dual-wheel shooter.
- 4.5 in wheels, 1.2:1 motor-to-wheel reduction, 0.0018 kg·m² flywheel inertia.
- Dual feed and a 45–76° adjustable hood.
- Fixed bearing; no turret.

The fixed shooter avoids the turret's 200 in² packaging allocation and its additional motor. Instead of shooting during the ANVIL-facing placement maneuver, Mk IX goes to a slot-specific shooting pose at x = 2.72 m, turns toward the FURNACE, settles, and feeds the ORE batch. The shot is only released when the documented solveShot result is descending, the robot is inside the legal launch zone and behind the ANVIL, and chassis velocity, heading, flywheel speed and hood are within tolerances.

### Elevator and endgame

- Two-stage elevator, one Kraken X60 lift motor plus the modeled gripper motor.
- 71 in maximum height, 7:1 reduction, 1.75 in drum, 10 in reach.
- One-motor HIGH/LOW climber, 40:1 reduction, 1.25 in drum, 77 in hook height.

Slots 0 and 1 approach x = 1.92 m at y = rig center ±0.48 m. The centers are 0.96 m apart, above the simulator's 0.85 m ally-climb separation rule. Slot 2 parks at x = 0.78 m in the rig zone, away from the two HIGH-climb positions. The climbers begin their approach with 18 seconds remaining to leave time for alignment and the modeled HIGH climb.

### Camera coverage

- One forward camera for staged pieces, floor ORE and tags.
- Two rear-quarter cameras for side/rear lane observations and alliance awareness.
- Three-camera maximum is used; the controller stores only short-lived detections and expires stale positions.

## Controller architecture

### Perception and collection

The controller uses only documented camera detections, alliance-relative pose, velocity and sensor readings. ORE and CRATE detections are remembered briefly, merged when close, and discarded when stale or when the robot passes their location. Ally detections add a cost to a target that a teammate is already closer to. A short blacklist prevents repeated attempts at a missed piece.

The intake approach aims the front of the tank at the target, navigates to a point just before the piece, then makes a short controlled pass through it. A stalled approach triggers a brief reverse-and-turn recovery before selecting another target. If vision has no usable target, slot-specific staged locations and separate sweep waypoints provide a fallback; they are treated as guesses, not as hidden knowledge of where a piece remains.

### Combined ORE + CRATE cycle

1. Acquire a CRATE when one is needed for level coverage, while also taking nearby ORE.
2. While carrying the CRATE, keep collecting until the three-ORE magazine is full, local ORE is exhausted, or the crate has been carried for a bounded interval.
3. Travel to the slot-specific fixed-shooter lane, face the FURNACE, spin up, settle, and fire each ORE only when the shot and chassis are ready.
4. With the ORE batch cleared, navigate to an unoccupied ANVIL slot, raise the elevator only near the scoring position, and place while nearly stationary.
5. Repeat until two crates occupy each level; after that, the robot remains an ORE scorer.

The robot cannot shoot while facing downfield at the ANVIL; this is the main cost of removing the turret. It also cannot strafe around a defender. Those are explicit weaknesses to measure rather than hidden assumptions.

### Autonomous

- Place the preloaded CRATE on a slot selected by starting position, aiming to distribute the alliance's three preload crates across the three levels.
- The first placement moves the robot more than 0.8 m from its start, earning the leave points when placement succeeds.
- Use the remaining autonomous time for the combined acquisition and fixed-lane scoring loop. Every pickup is vision-driven when possible, with slot-specific staged ORE and midfield sweep points as time-bounded fallbacks.

### Teleop and endgame

- Continue the combined cycle until the alliance has two CRATES on each ANVIL level.
- Slots 0 and 1 stop normal cycling at 18 seconds remaining and approach separate HIGH-rung positions.
- Slot 2 continues ORE scoring until 8 seconds remain, then parks away from the climbers.

## Design principles and references

The design applies the repository's strategy-first and iteration principles as follows:

- **Strategy before mechanisms:** the game gives FURNACE ORE high repeatable value, CRATES unlock the +1 HEATED FURNACE bonus and ANVIL RP, and two HIGH climbs can earn SUMMIT. The mechanisms map directly to those tasks.
- **Task consolidation:** a single intake accepts both game pieces, while the hopper and elevator provide separate storage paths. The shared intake saves footprint and motors; separate storage avoids trying to lift ORE with the crate elevator.
- **Touch it, own it:** the wide front intake and controlled pass prioritize tolerant acquisition rather than requiring a pixel-perfect alignment.
- **Integration and packaging:** the tank drive is selected early to reserve the motor and weight budget for the elevator, dual-feed shooter and climber.
- **Cycle time:** three-piece batches, same-trip ORE/CRATE collection, fixed scoring poses and assigned lanes reduce unnecessary mechanism changes and route conflicts.
- **Low center of mass:** the heavy elevator is kept stowed at 0.3 m except during placement; the intake and magazine are kept within the frame.
- **Graceful degradation:** detections expire, failed targets are blacklisted, stuck approaches reverse/turn away, and staged pickup positions are fallback targets only.
- **Autonomous and endgame:** the preloaded CRATE is a specific first action; two separated HIGH climb positions are reserved before the endgame clock becomes critical.
- **Iterate with evidence:** the branch workflow runs legality, the repository scorecard, head-to-head seeded matches against Emberline Mk III, and the repository test suite.

References actually consulted:
- [FRCDesign.org — Top Down Design](https://star.frcdesign.org/learning-course/stage1/1d/top-down-design/): use a shared layout/origin and design from a high-level integrated robot layout.
- [FRCDesign.org — Intake Golden Rules](https://star.frcdesign.org/learning-course/stage2/2c/intake-golden-rules/): intake roller surface speed, compliance, grippiness, intake area and robustness.
- [The Compass Alliance / FIRST — Strategic Design](https://info.firstinspires.org/hubfs/web/program/frc/resources/design-101.pdf#page=2): map game tasks to mechanisms and favor simple, repeatable and accurate solutions.
- [Team 254 — 2020 Tech Binder, intake section](https://media.team254.com/2021/07/985307e1-Team_254_Tech_Binder_2020.pdf#page=19): the “Touch it, own it” philosophy, multi-roller acquisition and compliant intake elements.

The simulator uses approximate part data and simplified two-dimensional rigid-body physics. Passing this benchmark is not proof that a physical robot is manufacturable, safe, or competition-legal under a real year's rules.

## Mk IX validation and match results

Results are intentionally left pending until the branch's GitHub Actions run completes. The workflow records the exact seed set, validator output, scorecard output, errors, score averages, win counts, ORE, CRATE, climb and autonomous subtotals. The autonomous subtotal overlaps category scoring and must not be added to ORE/CRATE totals.
