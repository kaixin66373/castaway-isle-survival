// Castaway Isle — the survivor: movement, chopping, gathering, eating, building.
// All numbers are tuned so one day (75 s) needs real decisions: hunger falls,
// wolves come at night, and a campfire plus a shelter take real gathering.
import { clamp, dist, angleTo } from './random.js';
import { groundAt } from './world.js';

export const PLAYER_SPEED = 135;
export const PLAYER_RADIUS = 16;
export const ACTION_RANGE = 78;
export const COSTS = {
  campfire: { wood: 5, stone: 3 },
  shelter: { wood: 10, stone: 4 },
};

export function createPlayer(x, y) {
  return {
    x, y, angle: -Math.PI / 2, hp: 100, hunger: 100,
    swing: 0, swingTarget: null, walkPhase: 0, moving: false,
    hurtFlash: 0, dead: false,
  };
}

function toast(state, text, x, y) {
  state.toasts.push({ text, x, y, t: 0 });
  if (state.toasts.length > 8) state.toasts.shift();
}

function canAfford(inv, cost) {
  return inv.wood >= cost.wood && inv.stone >= cost.stone;
}

function blockedAt(world, buildings, x, y) {
  const g = groundAt(x, y);
  if (g === 'water' || g === 'pond') return true;
  for (const tree of world.trees) {
    if (tree.fallen === 0 && dist(x, y, tree.x, tree.y) < PLAYER_RADIUS + 16) return true;
  }
  for (const rock of world.rocks) {
    if (rock.gone === 0 && dist(x, y, rock.x, rock.y) < PLAYER_RADIUS + 18) return true;
  }
  for (const b of buildings) {
    if (b.kind === 'campfire' && dist(x, y, b.x, b.y) < PLAYER_RADIUS + 20) return true;
    if (b.kind === 'shelter' && Math.abs(x - b.x) < 52 + PLAYER_RADIUS && Math.abs(y - b.y) < 26 + PLAYER_RADIUS) return true;
  }
  return false;
}

// Nearest thing the axe can hit: wolf first, then tree, rock, bush.
export function nearestTarget(state, world) {
  const p = state.player;
  let best = null;
  let bestD = ACTION_RANGE;
  for (const w of state.wolves) {
    if (w.hp <= 0) continue;
    const d = dist(p.x, p.y, w.x, w.y);
    if (d < bestD) { bestD = d; best = { kind: 'wolf', ref: w, d }; }
  }
  if (best) return best;
  for (const tree of world.trees) {
    if (tree.fallen > 0) continue;
    const d = dist(p.x, p.y, tree.x, tree.y);
    if (d < bestD + 10) { bestD = d; best = { kind: 'tree', ref: tree, d }; }
  }
  for (const rock of world.rocks) {
    if (rock.gone > 0) continue;
    const d = dist(p.x, p.y, rock.x, rock.y);
    if (d < bestD) { bestD = d; best = { kind: 'rock', ref: rock, d }; }
  }
  for (const bush of world.bushes) {
    if (bush.berries <= 0) continue;
    const d = dist(p.x, p.y, bush.x, bush.y);
    if (d < bestD) { bestD = d; best = { kind: 'bush', ref: bush, d }; }
  }
  return best;
}

function doAction(state, world, audio) {
  const p = state.player;
  const target = nearestTarget(state, world);
  p.swing = 0.32;
  if (!target) {
    p.swingTarget = null;
    return;
  }
  p.angle = angleTo(p.x, p.y, target.ref.x, target.ref.y);
  p.swingTarget = target;
  if (target.kind === 'wolf') {
    audio.chop();
    target.ref.hp -= 1;
    target.ref.flash = 0.15;
    target.ref.x += Math.cos(p.angle) * 14;
    target.ref.y += Math.sin(p.angle) * 14;
    if (target.ref.hp <= 0) {
      target.ref.dead = true;
      state.inv.meat += 1;
      state.stats.wolvesDefeated += 1;
      toast(state, '+1 MEAT', target.ref.x, target.ref.y - 20);
      audio.wolfDie();
    }
    return;
  }
  if (target.kind === 'tree') {
    audio.chop();
    const tree = target.ref;
    tree.hp -= 1;
    tree.shake = 1;
    if (tree.hp <= 0) {
      tree.fallen = 1;
      tree.regrow = 120;
      state.inv.wood += 3;
      state.stats.chopped += 1;
      toast(state, '+3 WOOD', tree.x, tree.y - 40);
      audio.pickup();
    }
    return;
  }
  if (target.kind === 'rock') {
    audio.chop();
    const rock = target.ref;
    rock.hp -= 1;
    rock.shake = 1;
    if (rock.hp <= 0) {
      rock.gone = 1;
      rock.regrow = 120;
      state.inv.stone += 3;
      state.stats.mined += 1;
      toast(state, '+3 STONE', rock.x, rock.y - 30);
      audio.pickup();
    }
    return;
  }
  if (target.kind === 'bush') {
    audio.pickup();
    const bush = target.ref;
    state.inv.berries += bush.berries;
    state.stats.gathered += bush.berries;
    toast(state, `+${bush.berries} BERRIES`, bush.x, bush.y - 30);
    bush.berries = 0;
    bush.regrow = 45;
  }
}

export function eatFood(state, audio, kind) {
  const p = state.player;
  if (kind === 'berry' && state.inv.berries > 0) {
    state.inv.berries -= 1;
    p.hunger = clamp(p.hunger + 25, 0, 100);
    state.stats.eaten += 1;
    toast(state, '+25 HUNGER', p.x, p.y - 34);
    audio.eat();
  } else if (kind === 'meat' && state.inv.meat > 0) {
    state.inv.meat -= 1;
    p.hunger = clamp(p.hunger + 40, 0, 100);
    p.hp = clamp(p.hp + 5, 0, 100);
    state.stats.eaten += 1;
    toast(state, '+40 HUNGER  +5 HP', p.x, p.y - 34);
    audio.eat();
  }
}

function ghostSpot(state) {
  const p = state.player;
  const gx = Math.round((p.x + Math.cos(p.angle) * 64) / 10) * 10;
  const gy = Math.round((p.y + Math.sin(p.angle) * 64) / 10) * 10;
  return { x: gx, y: gy };
}

function ghostValid(world, state, kind, spot) {
  const g = groundAt(spot.x, spot.y);
  if (g === 'water' || g === 'pond') return false;
  const r = kind === 'campfire' ? 26 : 58;
  for (const tree of world.trees) {
    if (tree.fallen === 0 && dist(spot.x, spot.y, tree.x, tree.y) < r + 16) return false;
  }
  for (const rock of world.rocks) {
    if (rock.gone === 0 && dist(spot.x, spot.y, rock.x, rock.y) < r + 16) return false;
  }
  for (const b of state.buildings) {
    if (dist(spot.x, spot.y, b.x, b.y) < r + 40) return false;
  }
  if (dist(spot.x, spot.y, state.player.x, state.player.y) < 60) return false;
  return true;
}

export function updatePlayer(state, world, input, audio, dt) {
  const p = state.player;
  if (p.dead) return;
  if (p.swing > 0) p.swing -= dt;
  if (p.hurtFlash > 0) p.hurtFlash -= dt;

  // Build mode: pick a blueprint, preview the ghost, confirm to construct.
  if (input.wasPressed('Digit1')) state.buildSel = state.buildSel === 'campfire' ? null : 'campfire';
  if (input.wasPressed('Digit2')) state.buildSel = state.buildSel === 'shelter' ? null : 'shelter';
  if (input.wasPressed('Escape')) state.buildSel = null;

  if (state.constructing) {
    const c = state.constructing;
    c.t += dt;
    if (c.t >= c.dur) {
      state.buildings.push({ kind: c.kind, x: c.x, y: c.y, lit: c.kind === 'campfire' });
      state.stats.built += 1;
      toast(state, c.kind === 'campfire' ? 'CAMPFIRE BUILT' : 'SHELTER BUILT', c.x, c.y - 40);
      audio.build();
      state.constructing = null;
    }
    return;
  }

  if (state.buildSel) {
    const spot = ghostSpot(state);
    state.ghost = { kind: state.buildSel, x: spot.x, y: spot.y, valid: ghostValid(world, state, state.buildSel, spot) };
    if ((input.wasPressed('KeyE') || input.wasPressed('Space') || input.mouse.clicked) && state.ghost.valid) {
      const cost = COSTS[state.buildSel];
      if (canAfford(state.inv, cost)) {
        state.inv.wood -= cost.wood;
        state.inv.stone -= cost.stone;
        state.constructing = { kind: state.buildSel, x: spot.x, y: spot.y, t: 0, dur: 0.9 };
        state.buildSel = null;
        state.ghost = null;
        audio.build();
      } else {
        toast(state, 'NOT ENOUGH WOOD + STONE', p.x, p.y - 34);
      }
    }
    return;
  }
  state.ghost = null;

  // Movement with axis-separated collision so the player slides along trees.
  const mv = input.moveVector();
  p.moving = mv.x !== 0 || mv.y !== 0;
  if (p.moving) {
    p.angle = Math.atan2(mv.y, mv.x);
    p.walkPhase += dt * 10;
    const nx = p.x + mv.x * PLAYER_SPEED * dt;
    if (!blockedAt(world, state.buildings, nx, p.y)) p.x = nx;
    const ny = p.y + mv.y * PLAYER_SPEED * dt;
    if (!blockedAt(world, state.buildings, p.x, ny)) p.y = ny;
    p.x = clamp(p.x, 60, 1540);
    p.y = clamp(p.y, 60, 940);
  }

  if ((input.wasPressed('KeyE') || input.wasPressed('Space')) && p.swing <= 0) {
    doAction(state, world, audio);
  }
  if (input.wasPressed('KeyF')) eatFood(state, audio, 'berry');
  if (input.wasPressed('KeyQ')) eatFood(state, audio, 'meat');

  // Hunger drains; starving drains health; fire and shelter restore it.
  p.hunger = clamp(p.hunger - dt * 1.0, 0, 100);
  if (p.hunger <= 0) p.hp = clamp(p.hp - 2 * dt, 0, 100);
  const night = state.time >= 0.5 && state.time < 0.94;
  let warm = false;
  for (const b of state.buildings) {
    if (b.kind === 'campfire' && b.lit && dist(p.x, p.y, b.x, b.y) < 200) warm = true;
    if (b.kind === 'shelter' && Math.abs(p.x - b.x) < 70 && Math.abs(p.y - b.y) < 50) {
      p.hp = clamp(p.hp + 2.5 * dt, 0, 100);
      state.rested = true;
    }
  }
  if (warm && night) p.hp = clamp(p.hp + 1.5 * dt, 0, 100);
  if (p.hp <= 0) {
    p.hp = 0;
    p.dead = true;
  }
}

// --- drawing ---------------------------------------------------------------

export function drawPlayer(ctx, p, now) {
  const bob = p.moving ? Math.sin(p.walkPhase) * 2 : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 14, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs (two feet stepping while walking).
  const step = p.moving ? Math.sin(p.walkPhase) * 5 : 0;
  ctx.fillStyle = '#1e4f9c';
  ctx.beginPath();
  ctx.arc(p.x - 6, p.y + 10 + step * 0.4, 4.5, 0, Math.PI * 2);
  ctx.arc(p.x + 6, p.y + 10 - step * 0.4, 4.5, 0, Math.PI * 2);
  ctx.fill();
  // Body: bright orange shirt so the hero reads at a glance.
  ctx.fillStyle = p.hurtFlash > 0 ? '#ff8a80' : '#ff7f2a';
  ctx.beginPath();
  ctx.arc(p.x, p.y + 2 + bob * 0.3, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e56a12';
  ctx.fillRect(p.x - 13, p.y + 2, 26, 7);
  // Head with hair and a face turned toward the facing angle.
  const fx = Math.cos(p.angle);
  const fy = Math.sin(p.angle);
  ctx.fillStyle = '#f2c29b';
  ctx.beginPath();
  ctx.arc(p.x + fx * 2, p.y - 13 + bob * 0.3, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5d4037';
  ctx.beginPath();
  ctx.arc(p.x + fx * 2 - fy * 1, p.y - 16 + bob * 0.3, 10, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(p.x + fx * 5 - fy * 3.5, p.y - 13 + fy * 5, 1.6, 0, Math.PI * 2);
  ctx.arc(p.x + fx * 5 + fy * 3.5, p.y - 13 - fy * 5, 1.6, 0, Math.PI * 2);
  ctx.fill();
  // Axe swing arc.
  if (p.swing > 0) {
    const swingA = p.angle + (1 - p.swing / 0.32) * 1.9 - 0.95;
    const ax = p.x + Math.cos(swingA) * 26;
    const ay = p.y + Math.sin(swingA) * 26;
    ctx.strokeStyle = '#8d6e63';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p.x + fx * 10, p.y + fy * 10);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.fillStyle = '#b0bec5';
    ctx.beginPath();
    ctx.arc(ax, ay, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawGhost(ctx, state) {
  const g = state.ghost;
  if (!g) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = g.valid ? '#69f0ae' : '#ff5252';
  ctx.lineWidth = 3;
  if (g.kind === 'campfire') {
    ctx.beginPath();
    ctx.arc(g.x, g.y, 22, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(g.x - 52, g.y + 26);
    ctx.lineTo(g.x, g.y - 44);
    ctx.lineTo(g.x + 52, g.y + 26);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
  const cost = COSTS[g.kind];
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = g.valid ? '#ffffff' : '#ff8a80';
  ctx.fillText(
    `${g.kind === 'campfire' ? 'CAMPFIRE' : 'SHELTER'}  ${cost.wood} WOOD + ${cost.stone} STONE — E to build`,
    g.x, g.y - 56,
  );
}

export function drawConstructing(ctx, state) {
  const c = state.constructing;
  if (!c) return;
  const pct = Math.min(1, c.t / c.dur);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(c.x - 46, c.y - 66, 92, 12);
  ctx.fillStyle = '#69f0ae';
  ctx.fillRect(c.x - 44, c.y - 64, 88 * pct, 8);
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.fillText(`BUILDING ${c.kind === 'campfire' ? 'CAMPFIRE' : 'SHELTER'}… ${Math.round(pct * 100)}%`, c.x, c.y - 72);
}
