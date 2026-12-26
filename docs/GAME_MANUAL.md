# SKYFORGE game manual

An original, FRC-style game made for this simulator. It is not an official FIRST game.

## Overview
Two alliances of 1 to 3 robots. A match is **15 s autonomous** then **135 s teleop**; the last **20 s** are endgame.

| Game piece | Description | Where from |
|---|---|---|
| **ORE** | 7 in foam ball | 24 at midfield, 3 near each alliance, returns from the side walls 3 s after being scored |
| **CRATE** | ~9 in soft cube | 3 staged per alliance, plus your SUPPLY CHUTE (14 more) |

## Field
16.5 m x 8.1 m. All coordinates below are in **your alliance frame**: your wall is x = 0, +x is downfield, +y is left. The field has 180 degree rotational symmetry, so the same code works for red and blue.

| Element | Position (m) | Notes |
|---|---|---|
| FURNACE (high goal) | x 0.55, y 4.05 | open funnel, rim 2.1 m high, radius 0.55 m |
| SMELTER (low goal) | x 0 to 0.5, y 1.0 to 2.2 | trough with a 0.48 m rim |
| ANVIL (crate rack) | x 4.0, y 3.05 to 5.05, 1.95 m tall | 3 levels (0.45 / 1.10 / 1.75 m) x 3 columns (y 3.40 / 4.05 / 4.70), loaded from your side |
| BELLOWS rig (climb) | x 1.3, y 5.75 to 7.75 | LOW rung 1.0 m, HIGH rung 1.9 m |
| SUPPLY CHUTE | x 7.2, y 0.35 | drops a CRATE 1.5 s after the last one is taken |
| Divider | x 5.6 (and x 10.9) | walls at y 1.5 to 2.6 and 5.5 to 6.6; open middle |
| LOW GATES | y 0 to 1.5 and 6.6 to 8.1 | only robots no taller than **0.6 m (23.6 in)** fit under |

AprilTags: 1 (furnace), 2 (smelter), 3 and 4 (anvil face), 5 and 6 (divider walls), 7 (wall behind rig). Your opponent's are the same numbers + 10. Exact poses are in `api.field.tags`.

## Scoring

| Action | Auto | Teleop |
|---|---|---|
| Leave your start spot (moved over 0.8 m) | 3 | |
| ORE in FURNACE | 4 | 2 |
| ORE in SMELTER | 2 | 1 |
| CRATE on ANVIL level 1 / 2 / 3 | 5 / 7 / 10 | 3 / 4 / 6 |
| Park in your rig zone at match end | | 2 |
| LOW climb | | 8 |
| HIGH climb | | 15 |

**HEATED FURNACE:** once your ANVIL holds 4 or more crates, each FURNACE ore is worth +1.

### Ranking points
Win 3, tie 1, plus one each for:
- **FORGE:** 25 or more ore scored by the alliance.
- **ANVIL:** at least 2 crates on every level.
- **SUMMIT:** 23 or more endgame points.

## Game rules
- **G1 Capacity:** at most 5 ORE and 1 CRATE (your design may hold fewer).
- **G2 Pinning:** pushing an opponent that is trying to move and can't, for more than 3 s, gives the victim 5 points (repeats).
- **G3 Rig protection:** in endgame, touching an opponent who is in their rig zone (while you are not in yours) gives them 10 points.
- **G4 Climbing:** teleop only, inside your rig zone, nearly stopped. Climbing robots can't be pushed. Two allies need 0.85 m between them.
- **G5 Placing:** face downfield (heading 0), move slower than 0.5 m/s, gripper within about 0.17 m of the slot and 0.12 m in height. A miss drops the crate.
- **G6 Launch zone:** ORE shot into the FURNACE counts only if launched from your own zone (robot center at x < 5.6 m, behind the divider).
- Defense is legal otherwise.

## Robot rules

| Rule | Limit |
|---|---|
| R1 Weight (without bumpers and battery) | 115 lb |
| R2 Frame perimeter | 110 in |
| R3 Starting height | 30 in |
| R4 Maximum extended height | 78 in |
| R5 Extension past the frame | 12 in |
| R6 Motors | 18 |
| R7 Cameras | 3 |
| R8 Packaging | subsystem footprints must fit inside the frame (see design guide) |
| R9 Sensing | robot code may use only its own sensors and camera detections |

## Tipping and power
Accelerating harder than your center of mass allows (worse with the elevator up) for about 0.16 s **tips the robot and disables it for 6 s**. Heavy current draw sags the battery, which lowers speed and force.
