// Castaway Isle — Node smoke tests for the hand-in (no browser needed).
// 1. main.ts run twice writes byte-identical outputs (determinism gate).
// 2. Gate caps: game/ files and bytes, screenshot sizes and dimensions,
//    dossier.json size. Exits non-zero on any failure.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ENTRY = '/home/hatch/workspace/money-task/makefun/survival-game-entry';
const KIT = '/home/hatch/workspace/money-task/makefun/survival-game-entry-kit/best-survival-game-20261130-2200-kit';
const failures = [];
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
}
function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}
function jpegSize(buf) {
  // Walk JPEG markers to the SOF0/SOF2 frame header for width x height.
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      const h = buf.readUInt16BE(i + 5);
      const w = buf.readUInt16BE(i + 7);
      return { w, h };
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}
function walk(dir, out = []) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, name.name);
    if (name.isDirectory()) { out.push(p); walk(p, out); }
    else out.push(p);
  }
  return out;
}

// Vendor file must be the kit's copy, byte for byte.
check('vendor/makefun-game.ts unchanged from kit',
  sha256(join(ENTRY, 'vendor', 'makefun-game.ts')) === sha256(join(KIT, 'starter', 'vendor', 'makefun-game.ts')));

// Run main.ts twice into two dirs and compare every output byte.
for (const out of ['/tmp/survival-out-a', '/tmp/survival-out-b']) {
  const r = spawnSync('node', ['main.ts'], {
    cwd: ENTRY, env: { ...process.env, MAKEFUN_OUTPUT_DIR: out }, encoding: 'utf8',
  });
  if (r.status !== 0) {
    console.log(r.stdout, r.stderr);
    check(`main.ts runs (${out})`, false, `exit ${r.status}`);
  }
}
const filesA = walk('/tmp/survival-out-a').map((f) => f.replace('/tmp/survival-out-a/', ''));
const filesB = walk('/tmp/survival-out-b').map((f) => f.replace('/tmp/survival-out-b/', ''));
check('two runs produce the same file list', JSON.stringify(filesA.sort()) === JSON.stringify(filesB.sort()));
let identical = true;
for (const f of filesA) {
  const pa = `/tmp/survival-out-a/${f}`;
  if (!statSync(pa).isFile()) continue; // walk() also lists directories
  if (sha256(pa) !== sha256(`/tmp/survival-out-b/${f}`)) { identical = false; break; }
}
check('two runs write byte-identical outputs', identical);

// Gate caps on the outputs.
const gameFiles = walk(join('/tmp/survival-out-a', 'game'));
const gameBytes = gameFiles.reduce((a, f) => a + statSync(f).size, 0);
check('game/ ≤993 files/dirs', gameFiles.length <= 993, `${gameFiles.length}`);
check('game/ ≤48 MiB', gameBytes <= 50331648, `${gameBytes} bytes`);
const dossier = readFileSync('/tmp/survival-out-a/dossier.json');
check('dossier.json ≤1.5 MiB', dossier.length <= 1572864, `${dossier.length} bytes`);
check('dossier.json non-empty', dossier.length > 1000);

const shots = readdirSync(join(ENTRY, 'screenshots')).filter((f) => /\.(png|jpe?g)$/i.test(f));
check('screenshots/ holds 4 images', shots.length === 4, `${shots.length}`);
for (const s of shots) {
  const buf = readFileSync(join(ENTRY, 'screenshots', s));
  const dim = s.toLowerCase().endsWith('.jpg') || s.toLowerCase().endsWith('.jpeg') ? jpegSize(buf) : null;
  check(`screenshot ${s} ≤256 KiB`, buf.length <= 262144, `${buf.length} bytes`);
  if (dim) check(`screenshot ${s} is 1280x480`, dim.w === 1280 && dim.h === 480, `${dim.w}x${dim.h}`);
}
check('main.ts exists at repo root', existsSync(join(ENTRY, 'main.ts')));

console.log(failures.length === 0 ? 'ALL SMOKE TESTS PASSED' : `FAILURES: ${failures.join(', ')}`);
process.exit(failures.length === 0 ? 0 : 1);
