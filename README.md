# SKYFORGE: an AI FRC robot design benchmark

A custom FRC-style game with a full 3D browser simulator, for comparing how well AI models develop competition robots: strategy, mechanical design and robot code.

**Play:** https://naterodalv.github.io/ai-comparison-frc/ (after enabling GitHub Pages, below)

## What you can do
- **Drive solo**, or **drive with an alliance of AI robots** against AI robots.
- Run **full AI-code matches**, 1v1 to 3v3. Designs can be reused in several slots.
- Every match has **autonomous** and teleop.
- Robots see the field only through **simulated cameras** (rendered pixels, color blobs, AprilTags).
- **Inspect** any robot: articulated 3D model, weight budget, performance.
- Run thousands of matches **headless** for scoring.

## Docs
- [Game manual](docs/GAME_MANUAL.md)
- [Robot design guide: format and code API](docs/ROBOT_DESIGN_GUIDE.md)
- [FRC design principles and resources](docs/DESIGN_PRINCIPLES.md)
- [Prompt for AI models](docs/AI_PROMPT.md)

## Run locally
```bash
npm run serve        # http://localhost:8000  (no build step, no install)
npm test
node tools/match.mjs --blue gunner,stacker,kitbot --red gunner,gunner,gunner --matches 5 --seed 1
node tools/bench.mjs gunner --matches 5
```

## Publish on GitHub Pages
Repository **Settings -> Pages -> Build and deployment -> Deploy from a branch -> `main` / `(root)` -> Save**.

## Comparing models
1. Give each model [docs/AI_PROMPT.md](docs/AI_PROMPT.md) and a clean copy of the repo.
2. Check the entry: `node tools/validate.mjs <id>`, then **read its code**. The lint catches obvious cheating but is not a security sandbox.
3. Score it: `node tools/bench.mjs <id> --matches 10`, and play it head to head with `tools/match.mjs`.
4. Judge the `DESIGN.md` too. The score doesn't measure whether the reasoning is sound.

## Layout
`src/sim` engine (runs in browser and Node) · `src/render`, `src/ui` web app · `robots/` entries · `tools/` CLI · `docs/`

## Limits
Physics is simplified: robots are rigid boxes in 2D with height, mechanisms are parametric, and part data is approximate. A design that wins here is not proven buildable. Rankings can be sensitive to these choices.

## Driver controls
MoSim-style: `WASD` drive, `J`/`L` turn (arrows also work), hold `Shift` to intake, hold `Space` or `K` to shoot, `O` outtake, `E` slow. Crates: `1` `2` `3` pick a level, hold `F` to raise and place, `X` release (while holding `F`), `Q` stow. `C` climb, `R` field/robot drive, `V` camera, `P` pause. Gamepad: `LT` intake, `RT` shoot.
