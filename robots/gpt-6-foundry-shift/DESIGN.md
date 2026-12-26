# Foundry Shift Mk VIII (GPT-6)

**Model:** OpenAI GPT-6  
**Author:** OpenAI GPT-6  
**Team:** 6606  
**Robot ID:** `gpt-6-foundry-shift`  
**Version:** Mk VIII  
**Game:** SKYFORGE (repository simulator)

## Executive summary

Foundry Shift Mk VIII is an ORE-volume specialist built around concurrent acquisition and FURNACE scoring. It keeps the previous version's five-ORE hopper, dual-wheel shooter, dual feed, three-camera perception, and explicit divider routing, then targets the measured losses in the head-to-head tests:

- a 355° turret leaves only a small chassis-trim sector instead of the old 330° rear blind zone;
- a Kraken X60/MAXSwerve drivetrain replaces the lower-torque X44 drive package;
- the five-piece hopper is actually used before returning, rather than automatically returning at four;
- the shooter can fire from any valid launch-lane pose instead of forcing a fixed chassis heading and a single y-coordinate;
- autonomous fires the preload from the starting pose before collecting, rather than driving away from the goal first;
- the 3v3 plan reserves two separated HIGH-climb positions and leaves slot 2 scoring.

This is not a copy of Emberline (Sonnet 5.6). It retains a limited-rotation turret, uses a five-piece hopper, larger 4.5-inch shooter wheels, a different drivetrain module/motor/ratio, rear-quarter vision, a variable-y launch lane, different target scoring and pickup-lane logic, and a two-climber/one-scorer endgame allocation.

## Strategy analysis

### Scoring priorities

The game manual makes FURNACE ORE the highest repeatable scoring action: 4 points in autonomous and 2 in teleop, increasing to 3 teleop points after four alliance CRATES are placed on the ANVIL. The robot therefore spends its weight and motor budget on ORE acquisition, fast FURNACE delivery, and one HIGH climb.

The lower-value SMELTER is not a routine target. CRATE placement is assigned to an alliance partner rather than adding an elevator that would compete with the hopper and shooter for weight, footprint, motors, and cycle time.

| Action | Points | Estimated cycle / time | Decision |
|---|---:|---:|---|
| Autonomous leave | 3 | Accomplished on route to staged ORE | Must |
| FURNACE ORE, autonomous | 4 per ORE | Preload shot plus short local pickup route | Must |
| FURNACE ORE, teleop | 2 per ORE | Main repeated cycle; target 5-piece loads | Must |
| Heated FURNACE ORE | 3 per ORE | Enabled by partner's fourth ANVIL placement | Must exploit |
| SMELTER ORE | 2 auto / 1 teleop | Lower value than FURNACE | Won't, except fallback |
| ANVIL level 1 / 2 / 3 | 5 / 7 / 10 auto; 3 / 4 / 6 teleop | Dedicated crate partner | Partner role |
| HIGH climb | 15 | 6.4 s modeled, plus approach | Must for slots 0 and 1 |
| LOW climb | 8 | Faster fallback | Backup |
| Rig-zone park | 2 | Final fallback | Should |

### Ranking-point contribution

- **FORGE:** 25 alliance ORE. This robot is the primary contributor.
- **ANVIL:** two CRATES on each of three levels. A partner must provide the six placements; the first four also enable heated FURNACE scoring.
- **SUMMIT:** 23 endgame points. Two HIGH climbs supply 30 points in a three-robot alliance. In a one-robot selection, the robot still attempts a HIGH climb for 15.
- **Win / tie:** 3 / 1 RP.

### Must / should / won't

**Must**
- Acquire ORE with a wide, tolerant intake.
- Use the complete five-ORE hopper before returning when local targets are available.
- Keep the shooter tracked and ready while collecting.
- Only feed from the legal FURNACE launch zone and only on a descending path that clears the ANVIL.
- Leave the starting location during autonomous.
- Complete HIGH climbs when the alliance has assigned slots 0 and 1.

**Should**
- Prioritize the robot's own y-lane and nearby ORE clusters.
- Avoid targets already closer to an ally.
- Use a target blacklist and escape maneuver after stalled approaches.
- Preserve slot 2 as a teleop scorer in a three-robot alliance.
- Keep drivetrain acceleration near the calculated safe limit without wasting the X60 drive motors.

**Won't**
- Install an elevator or CRATE gripper.
- Spend normal cycles scoring in the SMELTER.
- Force all three robots into the same rig position.
- Use hidden simulator state, world objects, or undocumented APIs.

## Mechanical design

### Chassis and drivetrain

- 27.5 × 27.5 × 23 in chassis; 110 in perimeter.
- Four REV MAXSwerve modules driven by Kraken X60 motors.
- 4 in nitrile wheels, 7.0:1 ratio, 60 A modeled current limit.
- 23 in body height for passage below the 0.6 m LOW GATES.

The previous X44 drive package reached 4.91 m/s but was the largest avoidable torque bottleneck in the design. The X60 change intentionally trades a little free speed for stronger acceleration and more reliable starts/stops with a full hopper. The controller applies a per-loop acceleration limit based on the model's safe-acceleration estimate rather than the earlier fixed 8.0 m/s² cap.

### Intake and magazine

- 22.5 in wide front intake.
- Two Kraken X44 roller motors plus the modeled extension motor.
- 10 in extension.
- Five-ORE hopper and indexer.

The intake width and extension are retained because the previous version validated cleanly and the five-piece magazine materially improved ORE throughput. The Mk III controller changes the load policy: it returns at five when the robot is already in the launch zone, or returns earlier only when it is away from the launch zone and there is no useful nearby target.

### Shooter and turret

- Two Kraken X60 motors, dual-wheel configuration, dual feed.
- 4.5 in shooter wheels, 1.3:1 motor-to-wheel reduction.
- 0.0032 kg·m² modeled flywheel inertia.
- Adjustable 45–76° hood; 22 in exit height.
- 355° turret range with limited chassis trim for the remaining sector.

The 4.5 in wheels and 1.3:1 reduction preserve a high launch-speed ceiling. The flywheel inertia is increased from Mk II to reduce RPM droop after a feed. The turret remains cable-limited rather than using a full 360° mechanism; 355° narrows the chassis-trim sector while retaining a distinct mechanical choice.

The controller leads the target for robot translation, searches multiple hood solutions, checks the ORE trajectory through the ANVIL volume, and only feeds when launch zone, range, chassis motion, RPM, hood, and turret alignment are all acceptable.

### Camera placement

- Front camera: centered, forward, high enough to view floor ORE and AprilTags.
- Two rear-quarter cameras: mounted at the back corners and yawed outward to observe side/rear pickup lanes while the robot is returning to its scoring area.

The three-camera limit is used for coverage rather than adding more forward-facing duplicates.

### Endgame

- One Kraken X60 climber.
- 40:1 reduction, 1.25 in drum, 77 in hook height.
- HIGH/LOW capability.

The ratio change from 50:1 to 40:1 reduces the modeled HIGH-climb time while staying within the same one-motor mechanism budget. Slots 0 and 1 use separated y offsets so the simulator's 0.85 m ally-climb spacing can be satisfied; slot 2 does not compete for the rig and continues scoring.

## Controller architecture

### Perception and target selection

Ground-confirmed ORE detections are remembered for 3.2 seconds and discarded when stale or when the robot has driven over the remembered position. Targets are scored using distance, assigned y-lane, return distance to the legal launch zone, nearby cluster density, ally proximity, and target hysteresis. Targets that cause a stalled approach are temporarily blacklisted.

The sweep fallbacks use distinct top, center, and bottom lanes. Far-side ORE targets are approached through a gate waypoint before closing on the piece, so the robot does not ask the path planner to cross a blocked divider wall directly.

### Concurrent collect-and-shoot loop

Every teleop cycle updates ORE memory, aims the turret, runs the intake if the hopper has room, and chooses the next acquisition target. The robot does not enter a long "score-only" state merely because it has ORE aboard.

- Inside the legal launch zone, it keeps collecting nearby ORE while feeding valid shots.
- Outside the launch zone, it finishes a nearby pickup when the detour is short, but returns to a launch lane when carrying a useful load and the next target is distant.
- A full five-piece hopper is discharged from a valid launch position; if the current trajectory is invalid, the chassis returns to a clear variable-y launch lane.
- The variable-y return path avoids the fixed heading turn from Mk II. The turret performs final aiming.

### Autonomous

1. Fire the preload from the actual starting pose, which is already in the legal launch zone.
2. Attempt the two slot-specific staged ORE positions with short per-target timeouts.
3. Use the remaining autonomous time for the same perception-driven collection/shooting loop.
4. The local route moves the robot more than 0.8 m from its starting pose for the 3-point leave award.

### Endgame

At 16 seconds remaining, slots 0 and 1 stop intake/shooter activity and route to separated positions in the rig. The 40:1 climber model takes approximately 6.4 seconds to complete a HIGH climb. Slot 2 continues collecting and shooting until the final few seconds rather than crowding the same rig.

## Design principles and references

The three repository documents were applied directly:

- **Strategy before mechanisms:** prioritizes FURNACE ORE and HIGH climbing over a crate elevator; ANVIL is an explicit partner role.
- **Prioritize two things well:** ORE and climb get the mechanism budget; no CRATE mechanism or SMELTER cycle.
- **Keep it simple:** one ORE intake, five-piece hopper, dual-wheel shooter/turret, and climber.
- **Drivetrain and intake first:** X60 swerve drive and 22.5 in wide intake.
- **Minimize cycle time:** feed while collecting, use full hopper capacity, keep turret aimed without a fixed chassis heading.
- **Low center of mass:** no elevator/carriage; battery and magazine remain low in the chassis.
- **Plan for the field:** gate-aware collection and ballistic ANVIL clearance.
- **Sense what is needed:** front plus rear-quarter cameras, expiring memory, ally-aware targets.
- **Autonomous free points:** preload from the starting pose and short per-waypoint timeouts.
- **Degrade gracefully:** failed-target blacklist, stuck escape, and return-to-launch-lane fallback.
- **Iterate with data:** direct 1v1 and balanced 3v3 tests are recorded separately; they are not conflated.

External resources:
- FRCDesign.org, [Top Down Design](https://frcdesign.org/learning-course/stage1/1d/top-down-design/) — shared origin and integration.
- FRCDesign.org, [Flat Intake exercise](https://frcdesign.org/learning-course/stage1/1c/exercise1/) — tolerant intake and roller principles.
- FRCDesign.org, [Ball Shooter exercise](https://frcdesign.org/learning-course/stage1/1c/exercise3/) — shooter packaging and flywheel principles.
- Team 254, [Drivetrain Design & Manufacturing](https://blog.team254.com/drivetrain-design-manufacturing/) — wheel, gearing, speed and acceleration tradeoffs.
- FRC Vault, [Strategy and Design](https://vault.mckinneysteamacademy.org/design) — points-per-second and cycle prioritization.

## Mk III measured results (superseded by Mk IV iteration)

All tests ran on GitHub Actions with Node 22. The Mk III validator reported **LEGAL**: 106.5/115 lb, 18/18 motors, 755/756 in² footprint, 4.20 m/s top speed, 9.7 m/s² acceleration, 8.0 in CoM, 19.9 m/s shooter exit speed, and a 6.4 s HIGH climb.

The Mk III repository scorecard (three matches per scenario) reported:
| Scenario | GPT-6 Mk III | Opponent | Wins |
|---|---:|---:|---:|
| Solo | 99.3 | — | — |
| With gunner + kitbot vs baselines | 199.3 | 198.0 | 2/3 |
| Three Mk III copies vs baselines | 226.0 | 166.0 | 3/3 |

Direct head-to-head against Emberline, five seeds per mode:
| Mode | GPT-6 Mk III | Emberline (Sonnet 5.6) | Wins |
|---|---:|---:|---:|
| 1v1 | 105.4 | 144.0 | 0/5 |
| 3v3 (three copies each) | 217.0 | 287.2 | 0/5 |

In the 1v1 test ORE score was 87.4 vs 126.0 and climb score 15 vs 15. In the 3v3 test ORE score was 181.6 vs 249.6 and climb score 27.0 vs 28.6. Autonomous score was 17.4 vs 29.4 in 1v1 and 32.4 vs 67.0 in 3v3. The scorecard's auto category overlaps the ORE category, so the figures are not additive.

All four repository tests passed. No controller errors were emitted. These results show Mk III was legal and strong against repository baselines, but it did **not** beat Emberline head-to-head. Autonomous acquisition and ORE throughput remain the priorities for Mk IV.

## Mk IV iteration changes

- **Faster close pickup:** when the robot reaches the intake approach zone, it now drives through the ORE using a short controlled pass up to 2.5 m/s instead of maintaining a 1.12 m/s crawl.
- **Vision-assisted autonomous:** during each slot-specific staged pickup window, it updates the same expiring ORE memory used in teleop and selects a nearby visible target. The documented staged coordinates remain the fallback when vision misses or merges a blob.
- **More efficient load policy:** outside the legal launch area, the controller returns with four ORE if no useful nearby pickup remains; it can still fill the fifth slot while already in a launch lane.
- **Faster endgame approach:** it retains the validated safe-acceleration cap and raises the path speed to 2.9 m/s for rig approaches.

## Mk IV measured results

The Mk IV run completed on GitHub Actions with Node 22. Validation remained **LEGAL** at 106.5/115 lb, 18/18 motors, 755/756 in² footprint, 4.20 m/s top speed, 9.7 m/s² acceleration, 8.0 in CoM, 19.9 m/s maximum shooter exit speed, and 6.4 s HIGH climb. The full repository test suite passed (4/4 tests).

### Built-in scorecard (3 matches per scenario)

| Scenario | GPT-6 Mk IV | Opponent | Wins |
|---|---:|---:|---:|
| Solo | 110.7 | — | — |
| With gunner + kitbot vs baselines | 178.3 | 202.3 | 0/3 |
| Three Mk IV copies vs baselines | 242.3 | 188.0 | 3/3 |

### Direct Sonnet comparison (5 seeds per mode)

| Mode | GPT-6 Mk IV | Emberline (Sonnet 5.6) | Wins |
|---|---:|---:|---:|
| 1v1 | 122.6 | 144.0 | 0/5 |
| 3v3 (three copies each) | 262.6 | 286.4 | 1/5 |

Mk IV improved on Mk III in both direct modes:
- 1v1 average increased from 105.4 to 122.6; the score gap shrank from 38.6 to 21.4.
- 3v3 average increased from 217.0 to 262.6; the gap shrank from 70.2 to 23.8, and the record improved from 0/5 to 1/5.
- 3v3 ORE points increased from 181.6 to 223.6, versus Sonnet's 249.0. Climb points were 30.0 vs 29.0.
- 3v3 autonomous score increased from 32.4 to 45.0, versus Sonnet's 53.2.
- The scorecard's auto category overlaps ORE scoring, so those columns must not be added together.

Mk IV materially narrowed the gap but did not establish a repeatable win over Sonnet. The partner test also regressed in its three-match sample, which is a reminder that the standard baselines and direct Sonnet duel measure different alliance compositions.

## Mk V iteration changes

- **Slot-specific autonomous lanes:** slots 0, 1, and 2 now each own one of the alliance-side staged ORE pieces (upper, center, and lower respectively). The previous route duplicated the center staged ORE target across multiple robots.
- **Autonomous midfield continuation:** after the assigned local pickup, autonomous keeps acquiring through the corresponding upper/center/lower sweep until four ORE are held or the autonomous clock runs out. It no longer returns to the shooting lane simply because the next vision target is temporarily missing.
- **Slot separation:** each starting slot owns a unique staged ORE target in autonomous, with separate upper, center, and lower midfield sweep rows.
- **Preserved Mk IV pickup and return improvements:** controlled drive-through intake, vision memory in autonomous, and return-at-four behavior remain.

## Mk V measured results

The Mk V run completed on GitHub Actions with Node 22. Validation reported **LEGAL**: 106.5/115 lb, 18/18 motors, 755/756 in² subsystem footprint, 4.20 m/s top speed, 9.7 m/s² maximum acceleration, 8.0 in center of mass, 19.9 m/s maximum shooter exit speed, and a 6.4 s HIGH climb. All four repository tests passed.

### Built-in scorecard (3 matches per scenario)

| Scenario | GPT-6 Mk V | Opponent | Wins |
|---|---:|---:|---:|
| Solo | 117.3 | — | — |
| With gunner + kitbot vs baselines | 187.3 | 188.0 | 2/3 |
| Three Mk V copies vs baselines | 265.3 | 173.7 | 3/3 |

### Direct Sonnet comparison (5 seeds per mode)

| Mode | GPT-6 Mk V | Emberline (Sonnet 5.6) | Wins |
|---|---:|---:|---:|
| 1v1 | 110.0 | 141.4 | 1/5 |
| 3v3 (three copies each) | 257.2 | 299.0 | 0/5 |

Mk V's 3v3 autonomous score rose to 50.8 vs Sonnet's 65.0, but ORE points were 218.8 vs 260.0 and climb points were 30.0 vs 30.0. In the 1v1 comparison, Mk V scored 92.0 ORE vs 123.4 and 15 climb points each. These were five-seed alternating-color comparisons. The scorecard's auto category overlaps ORE scoring; those categories must not be added together.

Mk V's slot-owned autonomous targets improved its built-in three-copy baseline performance and autonomous points, but the stronger lane penalty reduced teleop ORE output and did not improve direct Sonnet results. Mk VI reverts the lane cost and changes the autonomous return policy to avoid carrying ORE away from the legal launch zone when the next target is no longer useful.

## Mk VI iteration changes

- **Restore target flexibility:** the lane penalty returns from 0.29 to 0.16, retaining a modest start-slot preference without over-penalizing valuable ORE clusters outside a narrow lane.
- **Finish autonomous with scored ORE:** when carrying ORE outside the launch zone and no worthwhile nearby target remains, Mk VI returns to the launch lane even during autonomous. Inside the launch zone, it holds position to finish a valid shot; if the trajectory is invalid, it returns to the variable-y launch lane.
- **Keep slot-owned staged pickups:** the unique upper, center, and lower starting pieces remain assigned to slots 0, 1, and 2 to avoid duplicate autonomous targets.
- **Keep the Mk IV pickup and return improvements:** controlled drive-through intake, vision memory, a five-ORE magazine, and HIGH climb remain unchanged.

## Mk VI measured results

The Mk VI run completed on GitHub Actions with Node 22. Validation reported **LEGAL**: 106.5/115 lb, 18/18 motors, 755/756 in² subsystem footprint, 4.20 m/s top speed, 9.7 m/s² maximum acceleration, 8.0 in center of mass, 19.9 m/s maximum shooter exit speed, and a 6.4 s HIGH climb. All four repository tests passed.

### Built-in scorecard (3 matches per scenario)

| Scenario | GPT-6 Mk VI | Opponent | Wins |
|---|---:|---:|---:|
| Solo | 120.7 | — | — |
| With gunner + kitbot vs baselines | 196.0 | 171.0 | 3/3 |
| Three Mk VI copies vs baselines | 227.3 | 195.0 | 2/3 |

### Direct Sonnet comparison (5 seeds per mode)

| Mode | GPT-6 Mk VI | Emberline (Sonnet 5.6) | Wins |
|---|---:|---:|---:|
| 1v1 | 111.4 | 140.4 | 0/5 |
| 3v3 (three copies each) | 269.6 | 280.0 | 1/5 |

ORE points were 93.4 vs 122.4 in 1v1 and 231.8 vs 243.8 in 3v3. Climb points were 15 vs 15 in 1v1 and 30 vs 27.2 in 3v3. Autonomous points were 25.4 vs 23.8 in 1v1 and 50.2 vs 57.8 in 3v3. The scorecard's auto category overlaps ORE scoring, so the categories must not be added together.

Mk VI improved the direct 3v3 average from Mk V's 257.2 to 269.6 and reduced the Sonnet gap to 10.4 points. It also won one of five 3v3 matches. However, it remained behind Sonnet in both 1v1 and 3v3, and the 1v1 ORE gap remained substantial. All repository tests passed with no reported robot errors.

## Mk VII iteration changes

- **Short same-zone pickups while scoring:** when carrying ORE inside the launch zone, Mk VII only pursues another target when it is both within 2.0 m and itself inside the launch zone. Otherwise it holds position to finish the loaded shots, or returns to the launch lane if the current trajectory is not valid.
- **One shared phase policy:** the same short-detour rule applies in autonomous and teleop. This prevents the robot from spending the final autonomous seconds chasing a distant target while holding cargo and prevents teleop shots being delayed by long detours.
- **Preserve Mk VI improvements:** the 0.16 lane cost, unique slot-owned autonomous starting targets, four-ORE return threshold outside the launch zone, vision memory, drive-through intake, and climb allocation are unchanged.

## Mk VII measured results

The Mk VII run completed on GitHub Actions with Node 22. Validation reported **LEGAL**: 106.5/115 lb, 18/18 motors, 755/756 in² footprint, 4.20 m/s top speed, 9.7 m/s² maximum acceleration, 8.0 in center of mass, 19.9 m/s maximum shooter exit speed, and a 6.4 s HIGH climb. All four repository tests passed.

### Built-in scorecard (3 matches per scenario)

| Scenario | GPT-6 Mk VII | Opponent | Wins |
|---|---:|---:|---:|
| Solo | 97.3 | — | — |
| With gunner + kitbot vs baselines | 204.7 | 164.3 | 2/3 |
| Three Mk VII copies vs baselines | 200.3 | 179.0 | 2/3 |

### Direct Sonnet comparison (5 seeds per mode)

| Mode | GPT-6 Mk VII | Emberline (Sonnet 5.6) | Wins |
|---|---:|---:|---:|
| 1v1 | 110.4 | 141.8 | 0/5 |
| 3v3 (three copies each) | 235.4 | 302.2 | 1/5 |

ORE points were 92.4 vs 123.8 in 1v1 and 196.4 vs 263.2 in 3v3. Climb points were 15 vs 15 in 1v1 and 30 vs 30 in 3v3. Autonomous points were 21.4 vs 23.8 in 1v1 and 48.2 vs 57.8 in 3v3. The scorecard's auto category overlaps ORE scoring; these categories must not be added together.

Mk VII regressed against the previous Mk VI direct results: the 3v3 average fell from 269.6 to 235.4 while Sonnet increased from 280.0 to 302.2. The problem was an overly restrictive target predicate: the controller treated midfield targets as not nearby at all when carrying ORE outside the launch zone, causing immediate returns even when an additional pickup was close. The partner scorecard remained strong, but the direct Sonnet comparison did not support keeping that global restriction. All four repository tests passed without reported robot errors.

## Mk VIII iteration changes

- **Separate local-pickup definitions by location:** outside the launch zone, use the Mk VI criterion (any remembered target within 2.4 m) before deciding to return. Inside the launch zone, require a shorter detour (under 2.0 m) to a target also inside the launch zone.
- **Prevent loaded scoring delay:** when inside the launch zone and there is no short same-zone pickup, hold position to finish valid shots; if the current shot is invalid, use the variable-y return lane.
- **Keep the Mk VI autonomous policy, slot-owned staged targets, the 0.16 lane cost, five-ORE hopper, drive-through intake and endgame allocation.**

## Mk VIII measured results — initial 5-seed run

The Mk VIII run completed on GitHub Actions with Node 22. Validation reported **LEGAL**: 106.5/115 lb, 18/18 motors, 755/756 in² footprint, 4.20 m/s top speed, 9.7 m/s² maximum acceleration, 8.0 in center of mass, 19.9 m/s maximum shooter exit speed, and a 6.4 s HIGH climb. All four repository tests passed.

### Built-in scorecard (3 matches per scenario)

| Scenario | GPT-6 Mk VIII | Opponent | Wins |
|---|---:|---:|---:|
| Solo | 142.3 | — | — |
| With gunner + kitbot vs baselines | 212.7 | 172.0 | 3/3 |
| Three Mk VIII copies vs baselines | 296.3 | 173.0 | 3/3 |

### Direct Sonnet comparison (5 seeds per mode)

| Mode | GPT-6 Mk VIII | Emberline (Sonnet 5.6) | Wins |
|---|---:|---:|---:|
| 1v1 | 153.4 | 141.0 | 4/5 |
| 3v3 (three copies each) | 270.8 | 260.2 | 3/5 |

ORE points were 135.4 vs 123.0 in 1v1 and 231.8 vs 221.8 in 3v3. Climb points were 15.0 vs 15.0 in 1v1 and 30.0 vs 30.0 in 3v3. Autonomous points were 24.6 vs 23.0 in 1v1 and 48.2 vs 57.2 in 3v3. The scorecard's auto category overlaps ORE scoring and must not be added to ORE points.

This is the first tested version to beat Emberline on average score in both modes. The 1v1 margin was 12.4 points over five seeds, with four wins; the 3v3 margin was 10.6 points, with three wins. Because five seeds is still a small sample, the direct matchup has been expanded to 15 seeds per mode as a robustness check. All four repository tests passed; the GitHub Actions log reported deterministic, error-free matches.

## Mk VIII extended comparison (15 seeds per mode)

The 15-seed extended run completed on GitHub Actions with Node 22. Mk VIII remained **LEGAL**, and all four repository tests passed.

| Mode | GPT-6 Mk VIII | Emberline (Sonnet 5.6) | Average margin | Reported GPT win rate |
|---|---:|---:|---:|---:|
| 1v1 (15 seeds) | 150.7 | 139.7 | +11.0 | 80% (12/15) |
| 3v3 (15 seeds) | 283.7 | 275.2 | +8.5 | approximately 50% |

In the extended sample, ORE points averaged 132.7 vs 121.7 in 1v1 and 244.9 vs 237.7 in 3v3. Climb points were 15.0 vs 15.0 in 1v1 and 30.0 vs 29.5 in 3v3. Autonomous category points were 26.5 vs 24.6 in 1v1 and 45.1 vs 52.5 in 3v3. The auto category overlaps ORE scoring and must not be added to ORE points.

The 3v3 win-rate output is rounded to one decimal place by the workflow, so the 0.5 value represents approximately 50% rather than an exact integer win count. The score average remains higher for GPT-6 Mk VIII in both modes, but the team-match advantage is modest and should not be described as a dominant win rate. The extended sample supports Mk VIII as the current best GPT-6 submission in this iteration sequence.





