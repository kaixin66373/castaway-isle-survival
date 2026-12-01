// Castaway Isle — screenshot presets.
// ?shot=day|build|night|full&seed=7 renders one staged moment of the real game:
// the same island, the same simulation state, frozen so the frame is exact.
// Every shot shows the full survival checklist at a glance: the hero, a world
// with day or night, health and hunger numbers, the pack, gathered and built
// things, and wolves on screen as the threat.
import { makeRng } from './random.js';

export const SHOT_NAMES = ['day', 'build', 'night', 'full'];

function wolf(x, y, angle, state) {
  return { x, y, hp: 2, angle, state: state || 'hunt', attackCd: 0, flash: 0, dead: false, phase: 1.3 };
}

function baseCamp(state) {
  state.buildings = [
    { kind: 'campfire', x: 782, y: 468, lit: true },
    { kind: 'shelter', x: 636, y: 448 },
  ];
}

export function applyShot(state, world, name) {
  const rng = makeRng(99);
  const p = state.player;
  state.frozen = true;
  state.panelOpen = false;
  state.buildSel = null;
  state.ghost = null;
  state.constructing = null;
  state.wolves = [];
  state.toasts = [];
  p.dead = false;
  p.swing = 0;
  p.hurtFlash = 0;

  if (name === 'day') {
    // Morning: chopping a tree, fire and shelter already built, wolves at the treeline.
    state.day = 1;
    state.time = 0.18;
    p.x = 716;
    p.y = 512;
    p.angle = -0.5;
    p.hp = 96;
    p.hunger = 88;
    p.swing = 0.2;
    // Put the nearest tree right in front of the axe so the chop reads.
    let nearestTree = null;
    let nearestD = Infinity;
    for (const tree of world.trees) {
      const d = Math.hypot(tree.x - p.x, tree.y - p.y);
      if (d < nearestD) { nearestD = d; nearestTree = tree; }
    }
    if (nearestTree) {
      nearestTree.x = 786;
      nearestTree.y = 478;
      nearestTree.hp = 3;
      nearestTree.fallen = 0;
      p.angle = Math.atan2(478 - p.y, 786 - p.x);
    }
    state.inv = { wood: 6, stone: 3, berries: 4, meat: 0 };
    baseCamp(state);
    state.wolves = [
      wolf(1010, 430, Math.PI, 'hunt'),
      wolf(420, 640, 0, 'hunt'),
    ];
    state.hint = 'E — CHOP THE TREE';
    state.stats = { chopped: 2, gathered: 3, mined: 1, built: 2, wolvesDefeated: 0, eaten: 1 };
  } else if (name === 'build') {
    // Dusk: the shelter is going up (65%), the fire is lit, a wolf closes in.
    state.day = 1;
    state.time = 0.5;
    p.x = 700;
    p.y = 500;
    p.angle = -0.9;
    p.hp = 90;
    p.hunger = 74;
    state.inv = { wood: 12, stone: 6, berries: 5, meat: 1 };
    state.buildings = [{ kind: 'campfire', x: 782, y: 468, lit: true }];
    state.constructing = { kind: 'shelter', x: 636, y: 448, t: 0.58, dur: 0.9 };
    state.wolves = [wolf(960, 560, Math.PI * 0.9, 'hunt')];
    state.hint = 'BUILDING SHELTER… 65%';
    state.stats = { chopped: 4, gathered: 5, mined: 2, built: 1, wolvesDefeated: 0, eaten: 2 };
  } else if (name === 'night') {
    // Night: firelight holds three wolves at the edge of the glow.
    state.day = 2;
    state.time = 0.72;
    p.x = 748;
    p.y = 500;
    p.angle = 0.4;
    p.hp = 82;
    p.hunger = 55;
    state.inv = { wood: 9, stone: 4, berries: 3, meat: 2 };
    baseCamp(state);
    const cx = 782;
    const cy = 468;
    state.wolves = [
      wolf(cx + 235, cy - 40, Math.PI, 'circle'),
      wolf(cx - 150, cy + 150, -Math.PI / 2, 'circle'),
      wolf(cx + 120, cy + 140, Math.PI * 0.8, 'circle'),
    ];
    state.hint = 'STAY IN THE FIRELIGHT — WOLVES!';
    state.stats = { chopped: 6, gathered: 9, mined: 3, built: 2, wolvesDefeated: 1, eaten: 4 };
  } else {
    // Full status: the pack open, day two, wolves still at the edge.
    state.day = 2;
    state.time = 0.3;
    p.x = 740;
    p.y = 505;
    p.angle = -0.3;
    p.hp = 100;
    p.hunger = 92;
    state.inv = { wood: 14, stone: 8, berries: 9, meat: 3 };
    baseCamp(state);
    state.wolves = [
      wolf(560, 420, Math.PI, 'hunt'),
      wolf(470, 610, 0, 'hunt'),
    ];
    state.panelOpen = true;
    state.hint = 'TAB — CLOSE PACK';
    state.stats = { chopped: 8, gathered: 12, mined: 4, built: 2, wolvesDefeated: 2, eaten: 5 };
  }
  // A little seeded jitter so staged wolves never sit in a perfect row.
  for (const w of state.wolves) {
    w.x += rng.range(-14, 14);
    w.y += rng.range(-10, 10);
  }
}
