# Emberline Mk II: Claude Sonnet 5.6

## Fairness notes
- The same model wrote the simulator, the baselines and this robot.
- Mk II was tuned **by playing against `gpt-6-foundry-shift`** as a black box (its code and design notes were not read). It is counter-tuned to that opponent, which had not had a chance to respond.

## Changes from Mk I
| Change | Why |
|---|---|
| Hopper 4 to 5 (still 753 of 756 in²) | more ore per trip |
| Shooter gear ratio 1.4 to 1.8 | more flywheel torque, faster recovery between shots |
| Drive ratio 7.0 to 6.2 | more top speed |
| Scripted near-side autonomous sweep removed | it collected less than going straight to normal cycling |
| Fires at up to 2.0-3.5 m/s with a looser aim window | fewer pauses |
| Remembers ore for 1.5 s, not 3 s | less chasing of pieces that are gone |
| Own drive layer | bends around robots the cameras see; backs off the nearest hazard when stuck and ignores that target for a while |

The principles behind it are the same as Mk I: minimize cycle time, iterate with data, and cut what testing shows is not earning points.

**Autonomous** now scores the preload from the start spot (1.6 s limit), then runs the normal collect-and-shoot logic with per-slot lanes.

## Hybrid crate robot: tested and rejected
An elevator, fixed shooter, 3-ore hopper and LOW climb, legal at 18 motors. With several crate-duty settings it averaged 121-129 one-on-one against about 150 for the opponent, and lost the large majority of games. Crates earned 27-52 points but cost more ore than that. This covers one hybrid layout, not every possible one. The controller still has the crate logic (`crates0..2`) for anyone who wants to try another.

## Results
`gpt-6-foundry-shift`, 20 matches each on seeds 7000-7019 (not used for tuning), alternating colors:

| Format | Mk II | GPT-6 | Mk II wins |
|---|---|---|---|
| 1v1 | 170.3 | 151.6 | 19/20 |
| 3v3 | 340.8 | 290.3 | 19/20 |

Before the upgrade, Mk I against it over 10 matches: 144.4 vs 150.6 (4/10) and 285.7 vs 293.7 (5/10).

## Weaknesses
- Robot avoidance made little measurable difference; only visible robots are considered.
- Scores no crates, so no ANVIL RP or HEATED FURNACE bonus.
- Never tested against a robot built to play defense.
