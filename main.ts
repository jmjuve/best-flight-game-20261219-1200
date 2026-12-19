// main.ts — hand-in program for Skyhaven Ring Run.
// Copies game/ and screenshots/ from this repository into the output
// directory (MAKEFUN_OUTPUT_DIR locally, /output in the grader) and
// writes dossier.json with the kit's buildDossier, exactly the way
// the gate rebuilds it. Deterministic: sorted walks, no clocks, no
// network — Node 22 standard library only.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Gate caps for best-flight-game-20261219-1200, from the kit rules:
// dossier text 160 KiB, at most 4 screenshots of 256 KiB each,
// game/ within 993 entries / 48 MiB / 1000-byte paths.
const CAPS = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyTree(from: string, to: string): number {
  let files = 0;
  mkdirSync(to, { recursive: true });
  const entries = readdirSync(from, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) files += copyTree(src, dst);
    else if (entry.isFile()) {
      cpSync(src, dst);
      files += 1;
    } else {
      throw new Error(`refusing to copy non-regular file: ${src}`);
    }
  }
  return files;
}

const gameFiles = copyTree(join(repoRoot, 'game'), join(outputDir, 'game'));
let shotFiles = 0;
if (existsSync(join(repoRoot, 'screenshots'))) {
  shotFiles = copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
}

const dossier = buildDossier(outputDir, CAPS);
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(
  `Skyhaven Ring Run handed in: ${gameFiles} game files, ` +
  `${shotFiles} screenshots, dossier.json ${Buffer.byteLength(dossier)} bytes -> ${outputDir}`,
);
