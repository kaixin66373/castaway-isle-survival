// Castaway Isle — the island: seeded terrain, flora, buildings and day/night.
// The world is a round island (grass heart, sand ring, open water) with one pond.
// Flora regrows on timers; night is a darkness overlay cut by campfire light.
import { makeRng, clamp, lerp, dist } from './random.js';

export const WORLD_W = 1600;
export const WORLD_H = 1000;
export const ISLAND = { x: 800, y: 500, grass: 500, sand: 615 };
export const POND = { x: 1080, y: 300, rx: 115, ry: 78 };
export const DAY_LENGTH = 75; // seconds per full day
export const SPAWN = { x: 700, y: 520 };

const TREE_SPOTS = 26;
const BUSH_SPOTS = 14;
const ROCK_SPOTS = 10;

export function createWorld(seed) {
  const rng = makeRng(seed);
  const trees = [];
  const bushes = [];
  const rocks = [];
  const clouds = [];
  const stars = [];

  function farFromOthers(x, y, list, min) {
    return list.every((o) => dist(x, y, o.x, o.y) > min);
  }
  function onLand(x, y) {
    if (dist(x, y, ISLAND.x, ISLAND.y) > ISLAND.grass - 30) return false;
    const px = (x - POND.x) / POND.rx;
    const py = (y - POND.y) / POND.ry;
    if (px * px + py * py < 1.25) return false;
    if (dist(x, y, SPAWN.x, SPAWN.y) < 130) return false;
    return true;
  }
  function scatter(list, count, minGap, make) {
    let guard = 0;
    while (list.length < count && guard < 600) {
      guard += 1;
      const x = rng.range(ISLAND.x - 460, ISLAND.x + 460);
      const y = rng.range(ISLAND.y - 460, ISLAND.y + 460);
      if (!onLand(x, y)) continue;
      if (!farFromOthers(x, y, list, minGap)) continue;
      list.push(make(x, y));
    }
  }
  scatter(trees, TREE_SPOTS, 70, (x, y) => ({
    x, y, hp: 3, maxHp: 3, shake: 0, fallen: 0, regrow: 0, sway: rng.range(0, 6.28),
  }));
  scatter(bushes, BUSH_SPOTS, 80, (x, y) => ({
    x, y, berries: 3, regrow: 0, sway: rng.range(0, 6.28),
  }));
  scatter(rocks, ROCK_SPOTS, 90, (x, y) => ({
    x, y, hp: 3, maxHp: 3, shake: 0, gone: 0, regrow: 0, rot: rng.range(0, 6.28),
  }));
  for (let i = 0; i < 7; i += 1) {
    clouds.push({
      x: rng.range(0, WORLD_W), y: rng.range(60, 420),
      rx: rng.range(70, 130), ry: rng.range(18, 30), speed: rng.range(4, 10),
    });
  }
  for (let i = 0; i < 70; i += 1) {
    stars.push({ x: rng.range(0, WORLD_W), y: rng.range(0, WORLD_H), r: rng.range(0.8, 2.2), tw: rng.range(0, 6.28) });
  }
  return { seed, trees, bushes, rocks, clouds, stars, elapsed: 0 };
}

// What the ground is at a point: water, sand, grass or pond.
export function groundAt(x, y) {
  const d = dist(x, y, ISLAND.x, ISLAND.y);
  const px = (x - POND.x) / POND.rx;
  const py = (y - POND.y) / POND.ry;
  if (px * px + py * py < 1) return 'pond';
  if (d > ISLAND.sand) return 'water';
  if (d > ISLAND.grass) return 'sand';
  return 'grass';
}

// Daylight 0..1 for a time-of-day t in [0,1): 1 in full day, 0 at deep night.
export function daylight(t) {
  if (t < 0.5) return 1;
  if (t < 0.56) return lerp(1, 0.25, (t - 0.5) / 0.06);
  if (t < 0.94) return 0.12;
  return lerp(0.12, 1, (t - 0.94) / 0.06);
}

export function clockText(t) {
  const minutes = Math.floor(6 * 60 + t * 24 * 60) % (24 * 60);
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function phaseName(t) {
  if (t < 0.5) return 'DAY';
  if (t < 0.56) return 'DUSK';
  if (t < 0.94) return 'NIGHT';
  return 'DAWN';
}

// Regrow timers and drifting clouds.
export function updateWorld(world, dt) {
  world.elapsed += dt;
  for (const tree of world.trees) {
    if (tree.fallen > 0) {
      tree.regrow -= dt;
      if (tree.regrow <= 0) {
        tree.fallen = 0;
        tree.hp = tree.maxHp;
      }
    }
    if (tree.shake > 0) tree.shake = Math.max(0, tree.shake - dt * 3);
  }
  for (const bush of world.bushes) {
    if (bush.berries < 3) {
      bush.regrow -= dt;
      if (bush.regrow <= 0) bush.berries = 3;
    }
  }
  for (const rock of world.rocks) {
    if (rock.gone > 0) {
      rock.regrow -= dt;
      if (rock.regrow <= 0) {
        rock.gone = 0;
        rock.hp = rock.maxHp;
      }
    }
    if (rock.shake > 0) rock.shake = Math.max(0, rock.shake - dt * 3);
  }
  for (const cloud of world.clouds) {
    cloud.x += cloud.speed * dt;
    if (cloud.x - cloud.rx > WORLD_W) cloud.x = -cloud.rx;
  }
}

// --- drawing ---------------------------------------------------------------

function drawTree(ctx, tree, now) {
  if (tree.fallen > 0) {
    // A stump where the tree stood.
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c89b6a';
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, 8, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const sway = Math.sin(now * 1.2 + tree.sway) * 2;
  const shakeX = tree.shake > 0 ? Math.sin(now * 40) * tree.shake * 5 : 0;
  const x = tree.x + shakeX;
  const y = tree.y;
  ctx.fillStyle = '#7a4a21';
  ctx.fillRect(x - 5, y - 6, 10, 26);
  ctx.fillStyle = '#2f7d32';
  ctx.beginPath();
  ctx.arc(x + sway, y - 26, 22, 0, Math.PI * 2);
  ctx.arc(x - 14 + sway, y - 12, 16, 0, Math.PI * 2);
  ctx.arc(x + 14 + sway, y - 12, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#43a047';
  ctx.beginPath();
  ctx.arc(x - 4 + sway, y - 30, 13, 0, Math.PI * 2);
  ctx.fill();
  // Health pips while being chopped.
  if (tree.hp < tree.maxHp) {
    ctx.fillStyle = '#222';
    ctx.fillRect(x - 16, y - 62, 32, 6);
    ctx.fillStyle = '#ff5252';
    ctx.fillRect(x - 15, y - 61, 30 * (tree.hp / tree.maxHp), 4);
  }
}

function drawBush(ctx, bush, now) {
  const sway = Math.sin(now * 1.4 + bush.sway) * 1.5;
  ctx.fillStyle = '#2e7d32';
  ctx.beginPath();
  ctx.arc(bush.x - 10 + sway, bush.y, 13, 0, Math.PI * 2);
  ctx.arc(bush.x + 10 + sway, bush.y - 4, 13, 0, Math.PI * 2);
  ctx.arc(bush.x + sway, bush.y - 12, 12, 0, Math.PI * 2);
  ctx.fill();
  if (bush.berries > 0) {
    ctx.fillStyle = '#e23b3b';
    const spots = [[-12, -4], [4, -14], [12, -2], [-2, 2], [8, 6]];
    for (let i = 0; i < bush.berries; i += 1) {
      ctx.beginPath();
      ctx.arc(bush.x + spots[i][0], bush.y + spots[i][1], 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRock(ctx, rock) {
  if (rock.gone > 0) return;
  const shakeX = rock.shake > 0 ? Math.sin(rock.shake * 40) * 2 : 0;
  ctx.save();
  ctx.translate(rock.x + shakeX, rock.y);
  ctx.rotate(rock.rot);
  ctx.fillStyle = '#9aa0a6';
  ctx.beginPath();
  ctx.moveTo(-18, 8);
  ctx.lineTo(-10, -14);
  ctx.lineTo(8, -16);
  ctx.lineTo(18, 4);
  ctx.lineTo(10, 12);
  ctx.lineTo(-12, 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c3c9cf';
  ctx.beginPath();
  ctx.moveTo(-10, -14);
  ctx.lineTo(8, -16);
  ctx.lineTo(2, -2);
  ctx.lineTo(-8, -4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (rock.hp < rock.maxHp) {
    ctx.fillStyle = '#222';
    ctx.fillRect(rock.x - 16, rock.y - 26, 32, 6);
    ctx.fillStyle = '#ff5252';
    ctx.fillRect(rock.x - 15, rock.y - 25, 30 * (rock.hp / rock.maxHp), 4);
  }
}

function drawCampfire(ctx, fire, now) {
  const flick = Math.sin(now * 9 + fire.x) * 2 + Math.sin(now * 13) * 1.5;
  ctx.fillStyle = '#8d99ae';
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(fire.x + Math.cos(a) * 20, fire.y + Math.sin(a) * 12, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#6d4c41';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(fire.x - 13, fire.y + 6);
  ctx.lineTo(fire.x + 13, fire.y - 6);
  ctx.moveTo(fire.x + 13, fire.y + 6);
  ctx.lineTo(fire.x - 13, fire.y - 6);
  ctx.stroke();
  if (fire.lit) {
    ctx.fillStyle = '#ff6d00';
    ctx.beginPath();
    ctx.ellipse(fire.x, fire.y - 8 + flick * 0.4, 9, 15 + flick, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffca28';
    ctx.beginPath();
    ctx.ellipse(fire.x, fire.y - 4 + flick * 0.4, 5, 9 + flick * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Smoke wisps.
    ctx.fillStyle = 'rgba(200,200,200,0.35)';
    for (let i = 0; i < 3; i += 1) {
      const s = ((now * 0.4 + i * 0.33) % 1);
      ctx.beginPath();
      ctx.arc(fire.x + Math.sin(s * 9 + i) * 6, fire.y - 26 - s * 42, 4 + s * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawShelter(ctx, hut) {
  ctx.fillStyle = '#8d6e63';
  ctx.beginPath();
  ctx.moveTo(hut.x - 52, hut.y + 26);
  ctx.lineTo(hut.x, hut.y - 44);
  ctx.lineTo(hut.x + 52, hut.y + 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a1887f';
  ctx.beginPath();
  ctx.moveTo(hut.x - 40, hut.y + 26);
  ctx.lineTo(hut.x, hut.y - 28);
  ctx.lineTo(hut.x + 40, hut.y + 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#4e342e';
  ctx.beginPath();
  ctx.moveTo(hut.x - 13, hut.y + 26);
  ctx.lineTo(hut.x, hut.y - 6);
  ctx.lineTo(hut.x + 13, hut.y + 26);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#5d4037';
  ctx.lineWidth = 3;
  for (let i = 1; i <= 3; i += 1) {
    const y = hut.y + 26 - i * 20;
    const half = 44 * (i / 4);
    ctx.beginPath();
    ctx.moveTo(hut.x - half, y);
    ctx.lineTo(hut.x + half, y);
    ctx.stroke();
  }
}

// Full scene: terrain, flora, buildings, then the day/night lighting pass.
export function renderWorld(ctx, world, cam, state) {
  const now = world.elapsed;
  const t = state.time;
  const light = daylight(t);
  const vx = cam.x;
  const vy = cam.y;
  const vw = cam.w;
  const vh = cam.h;

  // Water base.
  const waterGrad = ctx.createLinearGradient(0, vy, 0, vy + vh);
  waterGrad.addColorStop(0, light > 0.6 ? '#2f7fc4' : '#16365e');
  waterGrad.addColorStop(1, light > 0.6 ? '#1f5fa8' : '#0e2447');
  ctx.fillStyle = waterGrad;
  ctx.fillRect(vx, vy, vw, vh);

  // Animated wave arcs on the water.
  ctx.strokeStyle = light > 0.6 ? 'rgba(255,255,255,0.25)' : 'rgba(160,190,255,0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i += 1) {
    const wx = ((i * 173 + now * 12) % (WORLD_W + 240)) - 120;
    const wy = 60 + ((i * 97) % (WORLD_H - 120));
    if (wx < vx - 60 || wx > vx + vw + 60 || wy < vy - 20 || wy > vy + vh + 20) continue;
    if (dist(wx, wy, ISLAND.x, ISLAND.y) < ISLAND.sand + 20) continue;
    ctx.beginPath();
    ctx.arc(wx, wy, 14 + (i % 3) * 5, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  // Sand ring, then grass heart.
  ctx.fillStyle = light > 0.6 ? '#f2d492' : '#8a7a52';
  ctx.beginPath();
  ctx.arc(ISLAND.x, ISLAND.y, ISLAND.sand, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = light > 0.6 ? '#58b368' : '#2c5233';
  ctx.beginPath();
  ctx.arc(ISLAND.x, ISLAND.y, ISLAND.grass, 0, Math.PI * 2);
  ctx.fill();
  // Grass patches.
  ctx.fillStyle = light > 0.6 ? '#4da85e' : '#27492c';
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    const r = 120 + ((i * 53) % 340);
    const px = ISLAND.x + Math.cos(a) * r;
    const py = ISLAND.y + Math.sin(a) * r * 0.9;
    ctx.beginPath();
    ctx.ellipse(px, py, 46, 26, a, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pond.
  ctx.fillStyle = light > 0.6 ? '#4db2e8' : '#173a5e';
  ctx.beginPath();
  ctx.ellipse(POND.x, POND.y, POND.rx, POND.ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(POND.x, POND.y, POND.rx - 12, POND.ry - 9, 0, 0.3, 2.4);
  ctx.stroke();

  // Clouds (day and dusk only).
  if (light > 0.3) {
    ctx.fillStyle = light > 0.6 ? 'rgba(255,255,255,0.75)' : 'rgba(255,190,140,0.55)';
    for (const c of world.clouds) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - c.rx * 0.5, c.y + 8, c.rx * 0.6, c.ry * 0.7, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + c.rx * 0.5, c.y + 6, c.rx * 0.55, c.ry * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Flora and rocks, sorted so nearer things draw over farther ones.
  const drawables = [];
  for (const tree of world.trees) drawables.push({ y: tree.y, draw: () => drawTree(ctx, tree, now) });
  for (const bush of world.bushes) drawables.push({ y: bush.y, draw: () => drawBush(ctx, bush, now) });
  for (const rock of world.rocks) drawables.push({ y: rock.y, draw: () => drawRock(ctx, rock) });
  for (const b of state.buildings) {
    if (b.kind === 'campfire') drawables.push({ y: b.y, draw: () => drawCampfire(ctx, b, now) });
    else drawables.push({ y: b.y, draw: () => drawShelter(ctx, b) });
  }
  drawables.sort((a, b2) => a.y - b2.y);
  for (const d of drawables) d.draw();

  // Night: stars, then the darkness overlay, then warm light pools.
  if (light < 0.95) {
    const dark = clamp(1 - light, 0, 1);
    if (dark > 0.35) {
      for (const s of world.stars) {
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(now * 1.5 + s.tw));
        ctx.fillStyle = `rgba(255,255,255,${(dark - 0.3) * tw})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = `rgba(8,14,52,${(dark * 0.55).toFixed(3)})`;
    ctx.fillRect(vx, vy, vw, vh);
    if (t >= 0.5 && t < 0.56) {
      ctx.fillStyle = 'rgba(255,120,40,0.10)';
      ctx.fillRect(vx, vy, vw, vh);
    }
    // Warm light pools: campfires and a small ring around the player.
    ctx.globalCompositeOperation = 'lighter';
    const lights = [];
    for (const b of state.buildings) {
      if (b.kind === 'campfire' && b.lit) lights.push({ x: b.x, y: b.y, r: 240 });
    }
    lights.push({ x: state.player.x, y: state.player.y, r: 95 });
    for (const l of lights) {
      const g = ctx.createRadialGradient(l.x, l.y, 10, l.x, l.y, l.r);
      g.addColorStop(0, 'rgba(255,170,60,0.34)');
      g.addColorStop(0.6, 'rgba(255,140,40,0.14)');
      g.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
