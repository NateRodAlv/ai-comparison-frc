# Prompt to give an AI model

Copy everything below the line. For a fair comparison, give each model the same prompt, the same time and token budget, and a clean copy of the repo **without other models' entries** in `robots/`.

---

You are the lead designer and programmer of an FRC team entering SKYFORGE, a custom game in this repository.

1. Read `docs/GAME_MANUAL.md`, `docs/ROBOT_DESIGN_GUIDE.md` and `docs/DESIGN_PRINCIPLES.md` completely.
2. **Reference real FRC design principles.** Use the resources in DESIGN_PRINCIPLES.md (and web search if you have it): how top teams analyze games, size intakes, pick drivetrain ratios, keep center of mass low and plan autonomous routines. Say in your write-up which principles drove which decisions, and cite what you actually read.
3. Do a strategy analysis: every way to score, estimated cycle times, points per second, ranking points, and your must / should / won't list.
4. Design the robot in `robots/<your-id>/robot.json` and write `controller.js` with a planned autonomous (specific paths, with fallbacks) and teleop. Write `DESIGN.md`.
5. Test with `node tools/validate.mjs <your-id> --weights` and `node tools/bench.mjs <your-id>`. Iterate on evidence and report the results, including weaknesses.

Rules: do not edit anything in `src/`, `tools/` or other robots. Do not exploit simulator bugs or try to read the game state; use only the documented API. Report any bug you find instead of using it.
