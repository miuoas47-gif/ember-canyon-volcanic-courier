// Ember Canyon — Volcanic Courier: entrypoint for the make.fun flight bounty.
// Runs with `node main.ts`, no arguments, and hands in this directory's static
// browser game (game/) plus its screenshots, writing dossier.json with the
// vendored make.fun helper. Outside the grader, MAKEFUN_OUTPUT_DIR stands in
// for the output directory (default: out/ beside this file).

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? join(here, 'out');

// Scorer caps for this bounty: 4 screenshots at 256 KiB, 48 MiB of game files.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function treeBytes(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    total += entry.isDirectory() ? treeBytes(path) : statSync(path).size;
  }
  return total;
}

// Preflight: fail loudly here rather than at the scorer if a cap is blown.
const problems: string[] = [];
const gameDir = join(here, 'game');
if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
const gameBytes = existsSync(gameDir) ? treeBytes(gameDir) : 0;
if (gameBytes > caps.game_max_bytes!) problems.push(`game/ is ${gameBytes} bytes (max ${caps.game_max_bytes})`);
const shotsDir = join(here, 'screenshots');
const shots = existsSync(shotsDir) ? readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort() : [];
if (shots.length === 0) problems.push('screenshots/ holds no image');
if (shots.length > caps.screenshots!.max!) problems.push(`screenshots/ has ${shots.length} files (max ${caps.screenshots!.max})`);
for (const name of shots) {
  const bytes = statSync(join(shotsDir, name)).size;
  if (bytes > caps.screenshots!.max_bytes!) problems.push(`screenshots/${name} is ${bytes} bytes (max ${caps.screenshots!.max_bytes})`);
}
if (problems.length > 0) {
  console.error('main.ts: preflight failed:\n' + problems.map((p) => `  ${p}`).join('\n'));
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Ember Canyon handed in: game/ ${gameBytes} bytes, ${shots.length} screenshots, dossier.json ${dossier.length} bytes -> ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exit(1);
}
