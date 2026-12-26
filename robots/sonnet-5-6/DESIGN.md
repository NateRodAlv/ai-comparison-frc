# Emberline: Claude Sonnet 5.6 entry

## Read this first: not a fair comparison
The same model (Claude Sonnet 5.6) **wrote the game, the simulator, the baseline robots and this entry**. It knows internals that other models would have to infer from the docs, and it tuned this robot against this physics. Treat it as a reference entry, not as a ranking result. For a real comparison, have a model that did not build the sim make its entry from a clean copy.

One rule changed during design: the analysis showed a turreted robot could score from midfield and barely drive, so **G6 (furnace shots count only from your own zone)** was added before this robot was built.

## Strategy
| Option | Value | Judgment |
|---|---|---|
| FURNACE ore | 4 auto / 2 teleop, supply recycles | Highest points per second. **Must** |
| HIGH climb | 15 pts, about 7 s | Two high climbs alone beat the SUMMIT RP (30 vs 23). **Must** |
| Shooting while intaking | removes aiming stops | **Should** (turret) |
| ANVIL crates | 3 to 10 each, supply runs out | **Won't**: an elevator does not fit beside a turret and hopper |
| SMELTER | half value | **Won't** |

## Design, and the principle behind each choice
- **Strategy first, do two things well:** ore and climb only.
- **Touch it, own it:** 22 in wide, two-motor over-bumper intake.
- **Stay light and low:** 23 in tall so it fits under the LOW GATES; 106.9 lb.
- **Cycle time:** 360 degree turret and dual-wheel shooter with dual feed, so it fires while driving.
- **Sense what you need:** front camera for pickup, two rear corner cameras for ore behind it and AprilTags.
- **Packaging:** 698 of 756 in². The turret forces capacity 4 instead of 5.
- **Motors:** 18 of 18.

## Code
- **Auto:** score the preload from the start spot, sweep the three staged ore on a per-slot path (each waypoint has a 1.8 s timeout), then cycle.
- **Teleop:** remember seen ore for 3 s; pick targets by distance, lane, clusters and whether an ally is closer; lead shots for robot motion; raise the hood until the path clears the ANVIL; recover when stuck.
- **Endgame:** slots 0 and 1 HIGH climb starting at 14 s left; slot 2 keeps scoring, since a third robot mostly has no room.

## What testing changed
8 solo matches per variant (tuning seeds 300+, three-copy seeds 500+):
| Change | Effect |
|---|---|
| Climb ratio 90 to 40 | LOW only became a consistent HIGH (11.2 s to 6.4 s) |
| Shooting limit x < 5.25 to x < 4.4 | the largest gain: longer shots missed too often |
| Drive ratio 6.0 to 7.0 | more acceleration, higher solo score |
| Shot range capped at 4.2 m | much worse (solo 85) |
| Fixed shooter, capacity 5 | not a valid test: the aim code assumes a turret |

## Results
`node tools/bench.mjs sonnet-5-6 --matches 10` (seeds 100+, not used for tuning):

| Scenario | Score | Wins |
|---|---|---|
| Solo | 136.9 | |
| With gunner + kitbot vs baselines | 218.3 vs 183.3 | 9/10 |
| Three copies vs baselines | 282.7 vs 166.3 | 10/10 |

Baseline solo scores over 8 matches: gunner 103, stacker 61, kitbot 23.

## Weaknesses
- **Never tested against real defense.** No baseline plays defense.
- No crates: cannot earn the ANVIL RP or the HEATED FURNACE bonus without a partner.
- Ally avoidance is weak and static planning ignores other robots; the mixed-partner test gave away 3.5 foul points per match.
- Accuracy depends on AprilTag localization.
- Parametric design only: no CAD, and nothing shows it could be built.
