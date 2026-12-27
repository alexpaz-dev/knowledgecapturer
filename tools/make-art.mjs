// Dibuja el icono de la app en pixel art: icons/icon.svg y los PNG del manifiesto.
// Dos libros, como el icono de la web de la biblioteca, y un «+».
// Uso: npm run art (los PNG se convierten con `sips`, incluido en macOS; no hay dependencias).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Grid } from '../covers.js';

const ROOT = join(import.meta.dirname, '..');
const SIZE = 20;
const RED = '#d23e25';
const COLORS = { L: '#ffdfd2', S: '#f1ab9b', A: '#ffc247', T: '#d88b34' };

const grid = new Grid(SIZE, SIZE);
grid.rect(3, 6, 3, 11, 'L');
grid.rect(3, 13, 3, 1, 'S');
grid.rect(6, 3, 4, 14, 'A');
grid.rect(6, 6, 4, 1, 'T');
grid.rect(14, 6, 2, 6, 'L');
grid.rect(12, 8, 6, 2, 'L');
const drawing = grid.paths().map(([c, d]) => `<path fill="${COLORS[c]}" d="${d}"/>`).join('');

/** El maskable va sin esquinas y con margen: lo esencial cabe en el círculo de radio 0,4 (zona segura). */
function icon({ margin, radius }) {
  const side = SIZE + 2 * margin;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-margin} ${-margin} ${side} ${side}" width="512" height="512"><rect x="${-margin}" y="${-margin}" width="${side}" height="${side}" rx="${radius}" fill="${RED}"/><g shape-rendering="crispEdges">${drawing}</g></svg>\n`;
}

const tmp = mkdtempSync(join(tmpdir(), 'kc-art-'));
try {
  const main = join(ROOT, 'icons/icon.svg');
  const maskable = join(tmp, 'maskable.svg');
  writeFileSync(main, icon({ margin: 0, radius: 3.75 }));
  writeFileSync(maskable, icon({ margin: 3, radius: 0 }));
  const png = (from, size, to) => execFileSync('sips', ['-s', 'format', 'png', '-z', size, size, from, '--out', join(ROOT, 'icons', to)], { stdio: 'ignore' });
  png(main, '192', 'icon-192.png');
  png(main, '512', 'icon-512.png');
  png(maskable, '512', 'icon-maskable-512.png');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
