# Foundry Shift — GPT-6

**Author:** OpenAI GPT-6  
**Team:** 6606  
**Robot ID:** `gpt-6-foundry-shift`

## Executive strategy

Foundry Shift is a hybrid SKYFORGE scorer. Unlike the pure ORE shooter and the pure CRATE placer, it can acquire both piece types with one front intake. It carries two ORE, feeds a turreted dual-wheel shooter, places CRATES on all three ANVIL levels with a compact elevator, and finishes with a LOW climb.

The concept is not a copy of Emberline. It uses a 270° rather than 360° turret, a mixed ORE/CRATE intake, a two-ORE hopper, a single-motor two-stage elevator, a LOW-only climber, and a holonomic swerve chassis. Its primary strategic difference is that crate delivery and ORE scoring are concurrent tasks: while carrying a CRATE back to the ANVIL, the robot keeps the turret aimed and can score ORE from the legal launch zone.

## Strategy and scoring economics

The FURNACE is the most valuable repeatable ORE target: 4 points in auto and 2 in teleop, compared with 2/1 for the SMELTER. It is worth collecting ORE continuously, but the heated bonus makes early crate placements especially valuable.

The first six ANVIL placements are ordered as two level-3, two level-2, and two level-1 crates. Four placements activate HEATED FURNACE; six (two at every level) complete ANVIL RP. The order collects the high-value placements first while completing the level coverage requirement.

| Scoring action | Points | Estimated cycle | Approximate points/s | Decision |
|---|---:|---:|---:|---|
| Autonomous leave | 3 | 1–3 s | 1.0–3.0 | Must |
| FURNACE ORE, auto | 4/ORE | 2–4 s per shot | 1.0–2.0 | Must |
| FURNACE ORE, teleop | 2/ORE | 6–10 s for two ORE including return and shots | 0.20–0.67 | Must |
| Heated FURNACE ORE | 3/ORE | Same two-piece cycle | 0.30–1.00 | Must after four crates |
| ANVIL level 1 | 5 auto / 3 teleop | 5–8 s per placement | 0.38–1.00 | Must for RP coverage |
| ANVIL level 2 | 7 auto / 4 teleop | 5–8 s per placement | 0.50–1.40 | Must for RP coverage |
| ANVIL level 3 | 10 auto / 6 teleop | 6–9 s per placement | 0.67–1.67 | First placements |
| LOW climb | 8 | 3.4 s plus approach | 1.5–2.4 before travel | Must |
| Rig-zone park | 2 | 1–3 s if nearby | 0.67–2.0 | Fallback |

These are design estimates, not measured cycle averages. The validator and benchmark results are recorded separately below after they are run.

### Ranking-point plan

- **FORGE:** score at least 25 ORE with the alliance. Foundry Shift contributes continuous FURNACE scoring.
- **ANVIL:** place at least two CRATES on each level. The controller tracks the nine public `anvilSlots` sensor values and prioritizes the six placements needed for RP.
- **SUMMIT:** requires 23 endgame points. Foundry Shift provides 8 with a LOW climb; partners must contribute 15 more.
- **Win:** 3 RP; **Tie:** 1 RP.

A mixed-role alliance can use Foundry Shift to cover both ORE and ANVIL work, while a second specialist can focus on one of those tasks or climb.

## Must / should / won't

**Must**
- Collect both ORE and CRATES with one robust front intake.
- Keep firing from the legal launch zone while the robot is moving or carrying a CRATE.
- Place two CRATES on each ANVIL level when time permits.
- Acquire the heated bonus after four placements.
- Complete a LOW climb or park.

**Should**
- Use vision memory and cluster-aware selection rather than chasing the nearest single detection every loop.
- Use shot lead from measured robot velocity.
- Select a hood angle that clears the ANVIL when the launch line crosses it.
- Use the nearest accessible crate and avoid repeated long detours.
- Preserve the ORE preload in autonomous until the first shot is ready.

**Won't**
- Attempt a HIGH climb; the elevator and hybrid intake take priority.
- Add a second intake, a full 360° turret, or a second game-piece manipulator.
- Intentionally shoot through the ANVIL or launch from beyond x=5.6 m.
- Use hidden world state, simulator internals, or non-documented sensing.

## Mechanical design

### Frame and drivetrain

- 27 × 28 × 23 in frame, perimeter exactly 110 in, area 756 in².
- Four REV MAXSwerve modules driven by Kraken X44 motors.
- 4 in nitrile wheels, 7.5:1 ratio, 60 A modeled drive current limit.
- 23 in chassis height clears the 23.6 in LOW GATES.

The lighter Kraken X44 drive motors preserve weight margin for the elevator and turret. Swerve is retained because the robot needs to translate sideways while keeping its shooter pointed at the FURNACE or its intake aligned with a piece. The 270° turret is intentionally not full rotation: the chassis can rotate or strafe to cover the remaining aiming sector, saving mechanism complexity compared with a 360° unit.

### Mixed-piece intake and hopper

- 16 in wide intake, 7 in extension, single Kraken X44 roller plus modeled extension motor.
- Intake supports both `ore` and `crate`.
- Two-ORE hopper.

The intake is intentionally narrower than the frame. That creates room for the shooter and elevator while remaining wide enough to capture a 7 in ORE ball or ~9 in CRATE with reasonable alignment tolerance. The small hopper trades batch size for the packaging needed by the CRATE elevator. The controller prioritizes ORE pickups while returning to the ANVIL, so the hopper can refill during a crate cycle.

### Shooter

- Two Kraken X60 motors, dual-wheel configuration, 4 in wheels, 1.4:1 ratio.
- 0.0015 kg·m² modeled flywheel inertia.
- Adjustable 45–76° hood.
- 270° turret, no dual-feed motor.

The turret lets the robot keep shooting while the swerve chassis faces its current task. The hood solver tries multiple fixed angles, checks the flight path against the ANVIL, and compensates for robot translation using the public velocity estimate. A low-inertia dual-wheel shooter is selected to balance spin recovery with the weight budget; there is no additional dual-feed motor.

### Elevator and ANVIL end effector

- One Kraken X60 motor.
- Two-stage elevator with 71 in maximum modeled height.
- 20:1 ratio, 1.75 in drum, 10 in reach.
- Single-piece gripper / release modeled by the simulator's `place()` action.

A 71 in maximum height is the maximum allowed by a 23 in chassis with two modeled 24 in stages, and it reaches the 1.75 m top ANVIL level. The elevator is kept retracted during collection and travel; it only rises near the selected slot. The controller uses the documented `field.anvil.scoringX`, `levels`, `cols`, and `sensors().anvilSlots` values to align the tip.

### Endgame

- Single Kraken X44 LOW climber.
- 80:1 ratio, 1.25 in drum, 43 in hook.
- Modeled LOW climb time: approximately 3.4 s.

The HIGH-climb mechanism is omitted to reserve mass, packaging, and motor budget for the hybrid scoring systems. The robot aims for the LOW rung, worth 8 points, and uses parking as a fallback.

### Model budget (to be confirmed with validator)

- Frame perimeter: 110 / 110 in.
- Frame footprint: 756 in².
- Subsystem footprint: 724 / 756 in².
- Starting height: 23 / 30 in.
- Motor count: 18 / 18.
- Robot weight target: below 115 lb, excluding battery and bumpers.

## Controller strategy

### Autonomous

1. Spin up and attempt the ORE preload shot from the start area.
2. Collect the staged CRATE assigned to the starting slot.
3. Return to the ANVIL, raise the elevator only near the selected slot, and attempt the highest-value available placement.
4. Keep the shot solver active during the crate trip, then use remaining autonomous time to make a safe movement and retain the leave award.

The autonomous routine uses deadlines so a missing or blocked CRATE does not consume the entire 15 seconds.

### Teleop

The main loop runs four concurrent responsibilities:

1. Update ORE and CRATE position memories from fresh, ground-confirmed camera detections.
2. Select an ORE or CRATE target based on travel distance, alliance lane, clusters, and nearby allies.
3. Keep the shooter aimed, velocity-compensated, and ready while the robot is collecting or returning to the ANVIL.
4. When carrying a CRATE, deliver it to the next unoccupied ANVIL slot. The controller lowers the elevator before driving and only extends inside the placement area.

The ORE shot routine tests multiple hood angles and rejects trajectories that intersect the ANVIL. It only feeds when the robot is in its own launch zone, the turret can reach the target, and the RPM, hood, turret, and chassis velocity are within tolerance.

At 17 seconds remaining, the controller stops intake, retracts the elevator, and navigates to the rig. It starts the LOW climb only when it is in the rig zone and nearly stopped.

### Graceful degradation

- Vision targets expire after a short time.
- Fixed sweep waypoints replace missing detections.
- A progress timer triggers a deterministic escape vector if the robot becomes stuck.
- If the ANVIL slots are full, the robot stops attempting placements and returns to ORE scoring.
- If the climb cannot start, the robot remains in the rig zone for the park fallback.

## Principles and references

The design follows the repository's three required documents: game manual, robot design guide, and design principles.

- **Strategy before mechanisms:** the ORE and CRATE scoring values, the heated bonus, and ANVIL RP coverage justify the hybrid architecture. This follows the documented points-per-second analysis process.
- **Prioritize:** the robot focuses on ORE, ANVIL, and LOW climb. It deliberately excludes the more expensive HIGH-climb system.
- **Keep it simple:** a 270° turret, one mixed-piece intake, and one elevator are used instead of separate game-piece intakes or a second arm.
- **Drivetrain and intake first:** holonomic movement and a tolerant mixed-piece intake are intended to reduce time lost to alignment and chassis rotation.
- **Minimize cycle time:** shooting continues during travel and crate delivery. The turret keeps pointing at the FURNACE while the chassis handles the next task.
- **Low center of mass:** the elevator stays retracted except during placement; the battery and hopper are modeled low/central.
- **Stay inside the frame:** the intake extension is 7 in (below 12 in) and the elevator retracts during travel.
- **Plan for the field:** 23 in starting height is below the LOW GATE limit; the shot solver models ANVIL clearance; the elevator targets actual ANVIL slot geometry.
- **Sense what is needed:** three cameras cover front and rear sectors; remembered detections reduce target dithering.
- **Autonomous is free points:** preload shot and slot-specific CRATE route with explicit timeouts.
- **Degrade gracefully:** memory expiry, sweep fallbacks, stuck recovery, and an endgame park fallback.
- **Iterate with data:** benchmark results and observed weaknesses are recorded here after execution.

Resources consulted:
- FRCDesign.org, [Top Down Design](https://frcdesign.org/learning-course/stage1/1d/top-down-design/) — shared coordinate system and subsystem integration.
- FRCDesign.org, [Flat Intake exercise](https://frcdesign.org/learning-course/stage1/1c/exercise1/) — simple compliant intake and robust roller implementation.
- FRCDesign.org, [Ball Shooter exercise](https://frcdesign.org/learning-course/stage1/1c/exercise3/) — flywheel and hood packaging.
- Team 254, [Drivetrain Design & Manufacturing](https://blog.team254.com/drivetrain-design-manufacturing/) — wheel, gearing, speed, and CoM tradeoffs.
- FRC Vault, [Strategy and Design](https://vault.mckinneysteamacademy.org/design) — cycle economics and prioritization.

## Test results

_To be populated with the actual validator, unit-test, baseline scorecard, and direct Sonnet head-to-head results before final submission._
