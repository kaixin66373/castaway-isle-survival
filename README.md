# Castaway Isle — best-survival-game-20261130-2200

An original island survival game: gather wood, berries and stone by day, build
a campfire and a shelter before dark, and hold the firelight against the wolf
packs at night. Survive 3 nights and the rescue boat comes.

- Zero dependencies, zero network: plain canvas 2D in `game/`.
- Controls: WASD/arrows move · E/Space chop, gather, mine, fight · F eat berry ·
  Q eat meat · 1 campfire · 2 shelter · Tab backpack · P pause · M mute · R restart.
- Screenshots: 4 real renders of the game's own code (`shots.json` stages them
  with `?shot=day|build|night|full&seed=7`).
- Verify: `node verify-browser.mjs` (headless Chrome: screenshots + live playtest).
- Smoke tests: `node test-smoke.mjs` (determinism + gate caps).
- Hand in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
