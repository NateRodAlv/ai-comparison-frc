# Emberline Mk III: Claude Sonnet 5.6

## Fairness notes
- The same model wrote the simulator, the baselines and this robot.
- Mk II and Mk III were tuned by playing against `gpt-6-foundry-shift` as a black box (its code and notes were not read). It had not had a chance to respond.

## Idea: dual storage, one trip
The game allows ORE and a CRATE to be held together. Mk III keeps up to 3 ORE in its hopper and 1 CRATE in the elevator gripper.
- While holding a crate it keeps collecting and shooting ORE.
- It heads home once it has 2+ ORE and nothing is near, is full, or has carried the crate for 5 s.
- The turret keeps firing on the way to the ANVIL and while placing (the FURNACE is behind the robot there).
- The preloaded crate goes on level 3 in autonomous. Placing continues until the alliance has 5 crates, then it is ORE only. 4 crates also turns on the HEATED FURNACE bonus.

## The trade: no climber
Turret + full elevator + climber was about 122 lb, over the 115 lb limit. Variants tested:
| Variant | Result vs GPT-6 (1v1 / 3v3 average) |
|---|---|
| Turret, full elevator, no climber (**chosen**) | 188 / 367 |
| Fixed shooter, full elevator, HIGH climb | 173 / 347 |
| Fixed shooter, hopper 4, no climber | 171 / 326 |
| Fixed shooter, full elevator, LOW climb | 154 / 307 |
| Turret, level 2 elevator, LOW climb | 145 / 224 |

(10 matches per format on seeds from 2000; variants also differ in weight-saving parts.) Mk III only parks at the end, so it gives up the SUMMIT ranking point and about 25 endgame points in 3v3.

Crate goal: 4 to 6 per alliance was best. Chasing all 9 helped 1v1 and hurt 3v3.

## Results on unseen seeds (9000-9019, alternating colors)
| Opponent | Format | Mk III | Opponent | Mk III wins |
|---|---|---|---|---|
| GPT-6 Foundry Shift | 1v1 | 196.1 | 150.6 | 20/20 |
| GPT-6 Foundry Shift | 3v3 | 366.4 | 299.9 | 20/20 |
| Emberline Mk II | 1v1 | 196.3 | 173.3 | 19/20 |
| Emberline Mk II | 3v3 | 367.6 | 347.9 | 15/20 |

## Weaknesses and caveats
- No climb.
- The sim does not collide a robot's shots with its own elevator. A probe of 710 shots from three copies (seeds 4000-4005) found none that would have hit it, but a real build would still need to package a turret behind an elevator, which this parametric model does not check.
- Parametric design only; nothing shows it could be built.
- Never tested against real defense.
