// Castaway Isle — this entry's game, not the starter's Block Dodger: an island
// survival game. By day the survivor chops trees, gathers berries and mines
// stone; before dark they build a campfire and a shelter. At night wolves hunt,
// and only firelight holds them off. Three nights survived is a rescue.
//
// The game is this directory's game/ folder: plain static files a desktop
// browser loads offline (game/index.html and its ES modules, no library and no
// network request), and this program hands it in. It copies game/ and
// screenshots/ from beside this file to /output and writes /output/dossier.json,
// the summary the judge reads, with the vendored make.fun library. The judge
// scores from the screenshot contact sheet plus the source outline in that
// dossier, so the screenshots are real play and the code comments say what the
// game is.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { readdirSync, statSync } from 'node:fs';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const MAX_SHOT_BYTES = 262144; // 256 KiB per screenshot, competition cap
const MAX_GAME_FILES = 993;
const MAX_GAME_BYTES = 50331648; // 48 MiB of game files, competition cap
const MAX_DOSSIER_BYTES = 1572864; // 1.5 MiB dossier, competition cap

function fail(message: string): never {
  throw new Error(`Castaway Isle entrypoint: ${message}`);
}

if (!existsSync(join(here, 'game', 'index.html'))) {
  fail('missing game/index.html, the game cannot start');
}

// Screenshots: 3-4 real-play captures, sorted so the run is deterministic,
// each inside the size cap — checked here so a bad capture fails loudly
// instead of being refused silently by the dossier builder.
const shotDir = join(here, 'screenshots');
const shotFiles = existsSync(shotDir)
  ? readdirSync(shotDir).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort()
  : [];
if (shotFiles.length < 3 || shotFiles.length > 4) {
  fail(`screenshots/ must hold 3-4 PNG/JPG files, found ${shotFiles.length}`);
}
for (const f of shotFiles) {
  const bytes = statSync(join(shotDir, f)).size;
  if (bytes > MAX_SHOT_BYTES) fail(`screenshot ${f} is ${bytes} bytes, over the ${MAX_SHOT_BYTES} byte cap`);
}

// Game tree: count files and bytes up front, same caps the dossier enforces.
let gameFiles = 0;
let gameBytes = 0;
(function walk(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (entry.isFile()) {
      gameFiles += 1;
      gameBytes += statSync(p).size;
    }
  }
})(join(here, 'game'));
if (gameFiles > MAX_GAME_FILES) fail(`game/ holds ${gameFiles} files, over the ${MAX_GAME_FILES} cap`);
if (gameBytes > MAX_GAME_BYTES) fail(`game/ is ${gameBytes} bytes, over the ${MAX_GAME_BYTES} byte cap`);

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotDir, join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (competition.yaml): only text_max_bytes shapes the
// bytes; the others refuse an entry the scorer would refuse (more than 4
// screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of
// game files, in all, or a path under game/ over 1000 bytes).
const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: MAX_SHOT_BYTES },
  game_max_files: MAX_GAME_FILES,
  game_max_bytes: MAX_GAME_BYTES,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
if (dossier.length > MAX_DOSSIER_BYTES) {
  fail(`dossier.json is ${dossier.length} bytes, over the ${MAX_DOSSIER_BYTES} byte cap`);
}
