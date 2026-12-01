// Castaway Isle — boot, game loop, camera and the day/night state machine.
// One day is 75 seconds: gather and build by day, hold the firelight at night.
// Survive three nights and the rescue boat comes.
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createWorld, updateWorld, renderWorld, daylight } from './world.js';
import { createPlayer, updatePlayer, drawPlayer, drawGhost, drawConstructing, nearestTarget } from './player.js';
import { updateWolves, drawWolves, spawnWolves, makeNightRng } from './wolves.js';
import { drawHUD, drawToasts, drawPanel, drawTitle, drawPaused, drawGameOver, drawVictory } from './hud.js';
import { applyShot, SHOT_NAMES } from './shots.js';
import { SPAWN } from './world.js';

const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || 7);
const SHOT = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

let viewW = 0;
let viewH = 0;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  canvas.style.width = `${viewW}px`;
  canvas.style.height = `${viewH}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const input = createInput(canvas);
const audio = createAudio();
let world = createWorld(SEED);
let nightRng = makeNightRng(SEED);

function freshState() {
  return {
    mode: SHOT ? 'playing' : 'title',
    day: 1,
    time: 0.15,
    player: createPlayer(SPAWN.x, SPAWN.y),
    inv: { wood: 0, stone: 0, berries: 2, meat: 0 },
    buildings: [],
    wolves: [],
    stats: { chopped: 0, gathered: 0, mined: 0, built: 0, wolvesDefeated: 0, eaten: 0 },
    toasts: [],
    buildSel: null,
    ghost: null,
    constructing: null,
    panelOpen: false,
    hint: '',
    frozen: false,
    rested: false,
    spawnedTonight: false,
  };
}

let state = freshState();
if (SHOT && SHOT_NAMES.includes(SHOT)) {
  applyShot(state, world, SHOT);
}

function camera() {
  const p = state.player;
  const viewWorldW = 960;
  const viewWorldH = (viewWorldW * viewH) / viewW;
  const scale = viewW / viewWorldW;
  return {
    x: Math.max(0, Math.min(1600 - viewWorldW, p.x - viewWorldW / 2)),
    y: Math.max(0, Math.min(1000 - viewWorldH, p.y - viewWorldH / 2)),
    w: viewWorldW,
    h: viewWorldH,
    scale,
  };
}

function computeHint() {
  if (state.constructing) {
    state.hint = 'BUILDING…';
    return;
  }
  if (state.buildSel) {
    state.hint = 'CLICK or E — PLACE IT   ·   ESC cancels';
    return;
  }
  const target = nearestTarget(state, world);
  if (target) {
    state.hint = target.kind === 'tree' ? 'E — CHOP TREE'
      : target.kind === 'bush' ? 'E — GATHER BERRIES'
        : target.kind === 'rock' ? 'E — MINE ROCK'
          : 'E — ATTACK THE WOLF!';
    return;
  }
  if (state.player.hunger < 40 && state.inv.berries > 0) {
    state.hint = 'F — EAT A BERRY';
    return;
  }
  state.hint = state.buildings.length === 0
    ? 'Chop trees and mine rocks — build a campfire before dark'
    : 'Explore, gather, and hold the firelight at night';
}

function restart() {
  world = createWorld(SEED);
  nightRng = makeNightRng(SEED);
  state = freshState();
  state.mode = 'playing';
  if (SHOT && SHOT_NAMES.includes(SHOT)) applyShot(state, world, SHOT);
}

let last = performance.now();
let firstFrame = true;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (input.wasPressed('KeyM')) {
    const muted = audio.toggleMute();
    state.toasts.push({ text: muted ? 'SOUND OFF' : 'SOUND ON', x: state.player.x, y: state.player.y - 40, t: 0 });
  }

  if (state.mode === 'title') {
    if (input.wasPressed('Enter') || input.mouse.clicked) {
      audio.unlock();
      state.mode = 'playing';
    }
  } else if (state.mode === 'playing') {
    if (input.wasPressed('KeyP') && !state.frozen) {
      state.mode = 'paused';
    } else if ((input.wasPressed('Tab') || input.wasPressed('KeyI')) && !state.frozen) {
      state.panelOpen = !state.panelOpen;
    }
    if (!state.frozen) {
      const prevTime = state.time;
      state.time += dt / 75;
      if (state.time >= 1) {
        state.time -= 1;
        state.day += 1;
        state.spawnedTonight = false;
        if (state.day > 3) {
          state.mode = 'win';
          audio.win();
        }
      }
      // Dusk: the wolves come. More of them every night.
      if (!state.spawnedTonight && prevTime < 0.5 && state.time >= 0.5) {
        state.spawnedTonight = true;
        const n = Math.min(2 + state.day, 5);
        spawnWolves(state, world, n, nightRng);
        audio.howl();
        state.toasts.push({ text: `NIGHT ${state.day} — WOLVES!`, x: state.player.x, y: state.player.y - 44, t: 0 });
      }
      updateWorld(world, dt);
      updatePlayer(state, world, input, audio, dt);
      updateWolves(state, world, audio, dt);
      for (const t of state.toasts) t.t += dt;
      state.toasts = state.toasts.filter((t) => t.t < 1.8);
      computeHint();
      const fireNear = state.buildings.some((b) => b.kind === 'campfire' && b.lit);
      audio.crackle(fireNear);
      if (state.player.dead) {
        state.mode = 'over';
        audio.lose();
      }
      statusEl.textContent = `Day ${state.day}, ${state.time < 0.5 ? 'daytime' : 'night'}. Health ${Math.ceil(state.player.hp)}, food ${Math.ceil(state.player.hunger)}. Wood ${state.inv.wood}, berries ${state.inv.berries}, stone ${state.inv.stone}, meat ${state.inv.meat}.`;
    }
  } else if (state.mode === 'paused') {
    if (input.wasPressed('KeyP')) state.mode = 'playing';
  } else if (state.mode === 'over' || state.mode === 'win') {
    if (input.wasPressed('KeyR')) restart();
  }

  // Render.
  const cam = camera();
  ctx.clearRect(0, 0, viewW, viewH);
  ctx.save();
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  renderWorld(ctx, world, cam, state);
  drawWolves(ctx, state.wolves, world.elapsed);
  drawPlayer(ctx, state.player, world.elapsed);
  drawGhost(ctx, state);
  drawConstructing(ctx, state);
  ctx.restore();
  drawToasts(ctx, state, cam);
  drawHUD(ctx, state, cam, viewW, viewH);
  drawPanel(ctx, state, viewW, viewH);
  if (state.mode === 'title') drawTitle(ctx, state, viewW, viewH);
  else if (state.mode === 'paused') drawPaused(ctx, viewW, viewH);
  else if (state.mode === 'over') drawGameOver(ctx, state, viewW, viewH);
  else if (state.mode === 'win') drawVictory(ctx, state, viewW, viewH);

  input.endFrame();
  if (firstFrame) {
    firstFrame = false;
    window.__game.ready = true;
  }
  requestAnimationFrame(frame);
}

// Debug/test handle: getters, not a snapshot — restart() rebinds the module
// `state`/`world` variables, so a plain object would keep pointing at the
// pre-restart game and report a stale mode after R restarts.
window.__game = {
  get state() { return state; },
  get world() { return world; },
  ready: false,
};
requestAnimationFrame(frame);
