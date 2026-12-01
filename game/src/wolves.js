// Castaway Isle — the night wolves.
// Wolves arrive at dusk, run for the survivor, and pace outside campfire light:
// fire keeps them off, hunger and darkness do not. Two axe hits kill one;
// a kill drops meat straight into the pack.
import { clamp, dist, angleTo, makeRng } from './random.js';

export const WOLF_SPEED = 58;
export const FIRE_KEEPOUT = 225;
export const BITE_RANGE = 42;
export const BITE_DAMAGE = 12;

export function spawnWolves(state, world, count, rng) {
  const placed = [];
  let guard = 0;
  while (placed.length < count && guard < 200) {
    guard += 1;
    const a = rng.next() * Math.PI * 2;
    const r = 430 + rng.next() * 120;
    const x = 800 + Math.cos(a) * r;
    const y = 500 + Math.sin(a) * r * 0.85;
    if (x < 80 || x > 1520 || y < 80 || y > 920) continue;
    placed.push({ x, y, hp: 2, angle: 0, state: 'hunt', attackCd: 0, flash: 0, dead: false, phase: rng.next() * 6.28 });
  }
  state.wolves.push(...placed);
  return placed.length;
}

function nearestFire(state, x, y) {
  let best = Infinity;
  for (const b of state.buildings) {
    if (b.kind === 'campfire' && b.lit) best = Math.min(best, dist(x, y, b.x, b.y));
  }
  return best;
}

export function updateWolves(state, world, audio, dt) {
  const p = state.player;
  const night = state.time >= 0.5 && state.time < 0.94;
  for (const w of state.wolves) {
    if (w.dead) continue;
    if (w.flash > 0) w.flash -= dt;
    if (w.attackCd > 0) w.attackCd -= dt;
    if (p.dead) {
      w.state = 'leave';
    } else if (!night && state.time < 0.5) {
      // Dawn: wolves run for the treeline and vanish.
      w.state = 'leave';
    }
    const d = dist(w.x, w.y, p.x, p.y);
    if (w.state === 'leave') {
      const a = angleTo(800, 500, w.x, w.y);
      w.x += Math.cos(a) * WOLF_SPEED * 1.4 * dt;
      w.y += Math.sin(a) * WOLF_SPEED * 1.4 * dt;
      w.angle = a;
      if (dist(w.x, w.y, 800, 500) > 640) w.dead = true;
      continue;
    }
    const fireD = nearestFire(state, w.x, w.y);
    const playerLit = nearestFire(state, p.x, p.y) < FIRE_KEEPOUT;
    if (d < BITE_RANGE && !playerLit && w.attackCd <= 0) {
      w.state = 'attack';
      w.attackCd = 1.0;
      p.hp = clamp(p.hp - BITE_DAMAGE, 0, 100);
      p.hurtFlash = 0.35;
      p.x += Math.cos(angleTo(w.x, w.y, p.x, p.y)) * 18;
      p.y += Math.sin(angleTo(w.x, w.y, p.x, p.y)) * 18;
      audio.hurt();
      if (p.hp <= 0) {
        p.hp = 0;
        p.dead = true;
      }
      continue;
    }
    if (fireD < FIRE_KEEPOUT) {
      // Pace the edge of the light, circling for an opening.
      w.state = 'circle';
      const a = angleTo(w.x, w.y, p.x, p.y);
      w.angle = a;
      const orbit = angleTo(800, 500, w.x, w.y) + dt * 0.5;
      const tx = p.x + Math.cos(orbit) * (FIRE_KEEPOUT + 12);
      const ty = p.y + Math.sin(orbit) * (FIRE_KEEPOUT + 12);
      const step = WOLF_SPEED * 0.7 * dt;
      const dd = dist(w.x, w.y, tx, ty);
      if (dd > 1) {
        w.x += ((tx - w.x) / dd) * Math.min(step, dd);
        w.y += ((ty - w.y) / dd) * Math.min(step, dd);
      }
      continue;
    }
    w.state = 'hunt';
    const a = angleTo(w.x, w.y, p.x, p.y);
    w.angle = a;
    w.x += Math.cos(a) * WOLF_SPEED * dt;
    w.y += Math.sin(a) * WOLF_SPEED * dt;
  }
  state.wolves = state.wolves.filter((w) => !w.dead);
}

export function drawWolves(ctx, wolves, now) {
  for (const w of wolves) {
    if (w.dead) continue;
    const bob = Math.sin(now * 8 + w.phase) * 1.5;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(w.x, w.y + 12, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body: dark grey, low and long, tail up.
    ctx.fillStyle = w.flash > 0 ? '#ff8a80' : '#546e7a';
    ctx.beginPath();
    ctx.ellipse(w.x, w.y + bob * 0.3, 20, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    const fx = Math.cos(w.angle);
    const fy = Math.sin(w.angle);
    // Head with snout and ears, turned toward the player.
    ctx.fillStyle = w.flash > 0 ? '#ff8a80' : '#455a64';
    ctx.beginPath();
    ctx.arc(w.x + fx * 20, w.y + fy * 20, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w.x + fx * 20 - fy * 6, w.y + fy * 20 - fx * 6 - 6);
    ctx.lineTo(w.x + fx * 20 - fy * 3, w.y + fy * 20 - fx * 3 - 14);
    ctx.lineTo(w.x + fx * 20 + fy * 2, w.y + fy * 20 + fx * 2 - 7);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w.x - fx * 18, w.y - fy * 18);
    ctx.lineTo(w.x - fx * 30, w.y - fy * 30 - 8);
    ctx.lineTo(w.x - fx * 26, w.y - fy * 26 + 4);
    ctx.closePath();
    ctx.fill();
    // Glowing eyes — the threat reads even in the dark.
    ctx.fillStyle = '#ffea00';
    ctx.beginPath();
    ctx.arc(w.x + fx * 24 - fy * 3.5, w.y + fy * 24 + fx * 3.5 - 2, 2.2, 0, Math.PI * 2);
    ctx.arc(w.x + fx * 24 + fy * 3.5, w.y + fy * 24 - fx * 3.5 - 2, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // Legs.
    ctx.strokeStyle = '#37474f';
    ctx.lineWidth = 3;
    const step = Math.sin(now * 10 + w.phase) * 4;
    ctx.beginPath();
    ctx.moveTo(w.x - 10, w.y + 6);
    ctx.lineTo(w.x - 10 + step, w.y + 13);
    ctx.moveTo(w.x + 10, w.y + 6);
    ctx.lineTo(w.x + 10 - step, w.y + 13);
    ctx.stroke();
    if (w.hp < 2) {
      ctx.fillStyle = '#222';
      ctx.fillRect(w.x - 16, w.y - 26, 32, 6);
      ctx.fillStyle = '#ff5252';
      ctx.fillRect(w.x - 15, w.y - 25, 30 * (w.hp / 2), 4);
    }
  }
}

export function makeNightRng(seed) {
  return makeRng(seed * 7919 + 13);
}
