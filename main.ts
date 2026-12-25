// EMBER DRIFT: hand-in program (Node 22, standard library only).
// Publishes the sky-lantern game in game/ and its four self-rendered screenshots, then writes the
// judge's dossier with the unmodified make.fun library. Same input files, same output bytes.
//   MAKEFUN_OUTPUT_DIR=../out_v3 node main.ts
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repository = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

/** The competition gate's published limits. */
const GATE_LIMITS: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

/** Replaces one published folder, so a file deleted from the repository never lingers in a reused output. */
function publishFolder(name: 'game' | 'screenshots'): void {
  const target = join(outputDir, name);
  rmSync(target, { recursive: true, force: true });
  cpSync(join(repository, name), target, { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
publishFolder('game');
publishFolder('screenshots');

try {
  const dossier = buildDossier(outputDir, GATE_LIMITS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const screenshotCount = readdirSync(join(outputDir, 'screenshots')).length;
  console.log(`EMBER DRIFT handed in: dossier.json is ${dossier.length} bytes, screenshots/ has ${screenshotCount} files`);
} catch (problem) {
  if (!(problem instanceof DossierError)) throw problem;
  console.error(`EMBER DRIFT not handed in: ${problem.message}`);
  process.exitCode = 1;
}
