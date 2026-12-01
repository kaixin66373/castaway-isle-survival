// Castaway Isle — real-browser verification: serves game/, drives headless
// Chrome over CDP (Node's built-in WebSocket, no puppeteer), captures the 4
// shots from shots.json, then plays the actual game with dispatched keys and
// records console errors + network hosts. Exits non-zero on any failure.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

// Headless Chrome on this VM refuses to start without a Hatch WebGL domain
// policy file (recreated here each run: /tmp is wiped on VM restarts). The
// contract: a "hatch-webgl-allowed-domains-v1" header line, then strictly
// sorted registrable domains, one per line, ending with a newline. The game
// uses plain canvas 2D, no WebGL; the file only lets Chrome start.
const POLICY_PATH = '/tmp/webgl-policy.txt';
const POLICY_TEXT = 'hatch-webgl-allowed-domains-v1\nexample.com\n';
if (!existsSync(POLICY_PATH) || readFileSync(POLICY_PATH, 'utf8') !== POLICY_TEXT) {
  writeFileSync(POLICY_PATH, POLICY_TEXT);
}
const POLICY_SHA256 = createHash('sha256').update(POLICY_TEXT).digest('hex');

const ENTRY = '/home/hatch/workspace/money-task/makefun/survival-game-entry';
const SHOTS = JSON.parse(readFileSync(`${ENTRY}/shots.json`, 'utf8'));
const OUT = `${ENTRY}/screenshots`;
mkdirSync(OUT, { recursive: true });

const failures = [];
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
}

const server = spawn('node', ['serve.ts', '--port', '8080'], { cwd: ENTRY, stdio: 'ignore' });
// Wait until the server really answers (a fixed sleep is unreliable after a
// cold VM restart: if Chrome's file:// redirect fires before the server is
// up, the page lands on chrome-error and later navigations are blocked by
// Local Network Access checks).
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch('http://localhost:8080/');
    if (r.ok) break;
  } catch { /* not up yet */ }
  await sleep(500);
  if (i === 39) throw new Error('server did not come up');
}
writeFileSync('/tmp/redirect-survival.html',
  `<!doctype html><meta charset="utf-8"><script>location.replace("http://localhost:8080/${SHOTS[0].query}");</script>\n`);

const chrome = spawn('/opt/meta-chromium/chrome', [
  '--headless=new', '--remote-debugging-port=9222', '--window-size=1280,480',
  '--no-sandbox', '--disable-gpu', '--user-data-dir=/tmp/chrome-survival',
  '--mute-audio', '--allow-file-access-from-files',
  // The VM sets an egress proxy in the environment; Chrome would send even
  // localhost through it and fail. The game is all local files: no proxy.
  '--no-proxy-server',
  '--hatch-webgl-allowed-domains-file=/tmp/webgl-policy.txt',
  `--hatch-webgl-allowed-domains-sha256=${POLICY_SHA256}`,
  // Startup URL is a file:// redirect page: Chrome 157's Local Network Access
  // checks block about:blank (public) -> localhost (private) navigations, but a
  // file:// (local) initiator may reach localhost, and localhost -> localhost
  // navigations are allowed after that.
  'file:///tmp/redirect-survival.html',
], { stdio: 'ignore' });
await sleep(4000);
process.on('uncaughtException', (err) => {
  console.error('FAILED:', err.message);
  try { chrome.kill('SIGKILL'); } catch { /* already gone */ }
  try { server.kill('SIGKILL'); } catch { /* already gone */ }
  process.exit(1);
});

const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

let nextId = 1;
const pending = new Map();
const consoleErrors = [];
const networkUrls = new Set();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(`EXCEPTION: ${JSON.stringify(msg.params.exceptionDetails).slice(0, 500)}`);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(`CONSOLE ERROR: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
  } else if (msg.method === 'Network.requestWillBeSent') {
    networkUrls.add(msg.params.request.url);
  }
};
function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return true;
    await sleep(200);
  }
  throw new Error(`timeout waiting for ${label}`);
}
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`evaluate failed: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
  return r.result?.value;
}
const KEYCODES = {
  Enter: 13, Space: 32, KeyW: 87, KeyA: 65, KeyS: 83, KeyD: 68,
  KeyE: 69, KeyF: 70, KeyQ: 81, KeyP: 80, KeyM: 77, KeyR: 82, KeyI: 73,
  Digit1: 49, Digit2: 50, Tab: 9, Escape: 27,
};
async function key(code, holdMs = 80) {
  const keyChar = code === 'Space' ? ' ' : code === 'Enter' ? 'Enter' : code.replace(/^(Key|Digit)/, '');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyChar, windowsVirtualKeyCode: KEYCODES[code] || 0 });
  if (holdMs > 0) await sleep(holdMs);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyChar, windowsVirtualKeyCode: KEYCODES[code] || 0 });
}
async function holdKey(code, ms) {
  const keyChar = code.replace(/^(Key|Digit)/, '');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyChar, windowsVirtualKeyCode: KEYCODES[code] || 0 });
  await sleep(ms);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyChar, windowsVirtualKeyCode: KEYCODES[code] || 0 });
}

await send('Runtime.enable');
await send('Page.enable');
await send('Network.enable');
// Force the layout viewport to exactly 1280x480. Headless Chrome's
// --window-size includes the browser toolbar, so the viewport comes out
// 1280x343 and screenshots would fail the competition's short-side >= 480
// rule. The game listens for resize and re-lays out.
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 480, deviceScaleFactor: 1, mobile: false });
await sleep(500);
const vp = await evalJs('({ w: window.innerWidth, h: window.innerHeight })');
check('viewport is 1280x480', vp.w === 1280 && vp.h === 480, `${vp.w}x${vp.h}`);

// Make sure the file:// redirect actually landed on localhost; if the page
// is still on the error page, go through the redirect again.
const here = await evalJs('location.href');
if (!here.startsWith('http://localhost:8080')) {
  await send('Page.navigate', { url: 'file:///tmp/redirect-survival.html' });
  await waitFor(async () => (await evalJs('location.href')).startsWith('http://localhost:8080'), 10000, 'redirect to localhost');
}

// --- 1. Capture the four staged screenshots ---------------------------------
for (const shot of SHOTS) {
  // Navigate in-page (location.href): CDP Page.navigate is treated as a
  // browser-UI (public) initiator and is blocked by Local Network Access
  // checks, but an in-page navigation from a localhost page to localhost is
  // allowed (same address space).
  await evalJs(`location.href = ${JSON.stringify(`http://localhost:8080/${shot.query}`)}`);
  await waitFor(async () => await evalJs('window.__game && window.__game.ready'), 10000, `ready for ${shot.name}`);
  await sleep(1200);
  const shot2 = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
  const buf = Buffer.from(shot2.data, 'base64');
  writeFileSync(`${OUT}/${shot.name}`, buf);
  const size = buf.length;
  check(`shot ${shot.name} ≤256 KiB`, size <= 262144, `${size} bytes`);
  const mode = await evalJs('window.__game.state.mode');
  check(`shot ${shot.name} playing`, mode === 'playing', `mode=${mode}`);
}

// --- 2. Play the real game ---------------------------------------------------
await evalJs(`location.href = 'http://localhost:8080/'`);
await waitFor(async () => await evalJs('window.__game && window.__game.ready'), 10000, 'ready for playtest');
await sleep(600);

check('title screen shows', (await evalJs('window.__game.state.mode')) === 'title');
await key('Enter');
await sleep(400);
check('Enter starts the game', (await evalJs('window.__game.state.mode')) === 'playing');

// Movement: hold W and the player must move up.
const y0 = await evalJs('window.__game.state.player.y');
await holdKey('KeyW', 500);
const y1 = await evalJs('window.__game.state.player.y');
check('WASD movement', y1 < y0 - 20, `y ${y0.toFixed(0)} -> ${y1.toFixed(0)}`);

// Chop a tree: teleport beside one, press E three times, wood must rise.
const treeBefore = await evalJs(`(() => { const g = window.__game; const t = g.world.trees.find(t => t.fallen === 0); g.state.player.x = t.x - 46; g.state.player.y = t.y; return { wood: g.state.inv.wood, hpSum: g.world.trees.reduce((a, x) => a + (x.fallen ? 0 : x.hp), 0) }; })()`);
await key('KeyE');
await sleep(450);
const hpSum1 = await evalJs('window.__game.world.trees.reduce((a, x) => a + (x.fallen ? 0 : x.hp), 0)');
check('one chop damages a tree', hpSum1 === treeBefore.hpSum - 1, `tree HP sum ${treeBefore.hpSum} -> ${hpSum1}`);
await key('KeyE');
await sleep(450);
await key('KeyE');
await sleep(450);
const woodAfter = await evalJs('window.__game.state.inv.wood');
check('three chops fell the tree (+3 wood)', woodAfter === treeBefore.wood + 3, `wood ${treeBefore.wood} -> ${woodAfter}`);

// Eat a berry: hunger must rise by ~25 (minus a little decay while eating).
await evalJs('window.__game.state.player.hunger = 50');
const hungerBefore = await evalJs('window.__game.state.player.hunger');
await key('KeyF');
await sleep(300);
const hungerAfter = await evalJs('window.__game.state.player.hunger');
check('F eats a berry', hungerAfter > hungerBefore + 20 && hungerAfter <= 75, `hunger ${hungerBefore.toFixed(1)} -> ${hungerAfter.toFixed(1)}`);

// Build a campfire: give resources, press 1 then E, wait for construction.
await evalJs('window.__game.state.inv.wood = 20; window.__game.state.inv.stone = 20;');
await key('Digit1');
await sleep(200);
check('1 selects campfire blueprint', (await evalJs('window.__game.state.buildSel')) === 'campfire');
await key('KeyE');
await sleep(1300);
const built = await evalJs('window.__game.state.buildings.length');
check('campfire builds', built === 1, `buildings=${built}`);

// Night falls: force dusk and wait for wolves.
await evalJs('window.__game.state.time = 0.49; window.__game.state.spawnedTonight = false;');
await sleep(2000);
const wolves = await evalJs('window.__game.state.wolves.length');
check('wolves spawn at night', wolves >= 3, `wolves=${wolves}`);
const isNight = await evalJs('window.__game.state.time >= 0.5');
check('night has fallen', isNight === true);

// Game over and restart. Move away from the campfire first: its night-time
// warmth heals +1.5 HP/s, which would outlast the -2 HP/s starvation drain.
await evalJs('window.__game.state.player.x = 120; window.__game.state.player.y = 120; window.__game.state.player.hp = 1; window.__game.state.player.hunger = 0;');
await sleep(2500);
check('starving at 1 HP ends the game', (await evalJs('window.__game.state.mode')) === 'over');
await key('KeyR');
await sleep(400);
check('R restarts', (await evalJs('window.__game.state.mode')) === 'playing'
  && (await evalJs('window.__game.state.player.hp')) === 100);

// --- 3. Console and network --------------------------------------------------
check('console has 0 errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
const external = [...networkUrls].filter((u) => !u.startsWith('http://localhost:8080') && !u.startsWith('data:') && u !== 'http://localhost:8080/');
check('zero external network requests', external.length === 0, external.slice(0, 3).join(', '));

try { ws.close(); } catch { /* already closed */ }
try { chrome.kill('SIGKILL'); } catch { /* already gone */ }
try { server.kill('SIGKILL'); } catch { /* already gone */ }
console.log(failures.length === 0 ? 'ALL CHECKS PASSED' : `FAILURES: ${failures.join(', ')}`);
process.exit(failures.length === 0 ? 0 : 1);
