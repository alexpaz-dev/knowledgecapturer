// Dibuja el icono y los ornamentos de la app: icons/icon.svg, los PNG del manifiesto y art/*.svg.
// Estilo de códice iluminado: pan de oro, lapislázuli, bermellón y orlas de hiedra.
// Uso: npm run art (los PNG se convierten con `sips`, incluido en macOS; no hay dependencias).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const INK = '#2b1a0e';
const LAPIS = '#1d3a80';
const VERMILION = '#b3261e';
const GREEN = '#2f6b3c';
const CREAM = '#fbf1d9';
const n = (x) => String(Math.round(x * 10) / 10);
const pt = ([x, y]) => `${n(x)} ${n(y)}`;
const deg = (a) => (a * 180) / Math.PI;

const GOLD = '<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".3" stop-color="#ecc04a"/><stop offset=".62" stop-color="#bd8424"/><stop offset=".82" stop-color="#f5d777"/><stop offset="1" stop-color="#a56c18"/></linearGradient>';
const FIELD = '<radialGradient id="field"><stop offset="0" stop-color="#cf3a2c"/><stop offset="1" stop-color="#8a1814"/></radialGradient>';
const svg = (w, h, body, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>${GOLD}${defs}</defs>${body}</svg>\n`;

/**
 * Línea de una voluta: su curvatura crece hacia el final hasta enroscarse. Sale de (x, y) con el
 * ángulo `angle` (en grados); `to` son las vueltas del final (el signo es el sentido) y `bend`, las del resto.
 */
function curve({ x, y, angle, length, to = 1, bend = 0, power = 3, steps = 60 }) {
  const line = [];
  let a = (angle * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    line.push({ x, y, a });
    a += ((bend + (power + 1) * to * (i / steps) ** power) * 2 * Math.PI) / steps;
    x += (Math.cos(a) * length) / steps;
    y += (Math.sin(a) * length) / steps;
  }
  return line;
}

/** Voluta rellena, de grosor `w`, que afina en los extremos y acaba en una bolita. */
function scroll({ w = 8, tip = 0.25, ...options }) {
  const line = curve(options);
  const width = (i) => w * (tip + (1 - tip) * Math.sin(Math.PI * (0.12 + (0.88 * i) / (line.length - 1))) ** 0.8);
  const side = (s) => line.map((p, i) => [p.x - Math.sin(p.a) * width(i) * 0.5 * s, p.y + Math.cos(p.a) * width(i) * 0.5 * s]);
  const end = line.at(-1);
  const r = n(w * 0.42);
  return `M${[...side(1), ...side(-1).reverse()].map(pt).join('L')}zM${pt([end.x - w * 0.42, end.y])}a${r} ${r} 0 1 0 ${n(w * 0.84)} 0a${r} ${r} 0 1 0 ${n(-w * 0.84)} 0z`;
}

/** Hoja de hiedra de tres puntas; mide 22 unidades y apunta en la dirección `angle`. */
const LEAF = 'M0 0Q1-8 8-12Q11-8 12-5Q18-4 22 0Q18 4 12 5Q11 8 8 12Q1 8 0 0z';
const leaf = (x, y, angle, scale, fill = 'url(#gold)') => `<path d="${LEAF}" fill="${fill}" transform="translate(${n(x)} ${n(y)}) rotate(${n(angle)}) scale(${n(scale * 10) / 10})"/>`;

/** Tallo de hiedra: una voluta fina con hojas a los lados. `at` son las posiciones de las hojas (0 a 1). */
function vine({ at, size, width, stem, fills = ['url(#gold)'], ...options }) {
  const line = curve(options);
  const leaves = at.map((t, i) => {
    const p = line[Math.round(t * (line.length - 1))];
    return leaf(p.x, p.y, deg(p.a) + (i % 2 ? 58 : -58), size * (1 - t * 0.35), fills[i % fills.length]);
  }).join('');
  return `<path d="M${line.map((p) => pt([p.x, p.y])).join('L')}" fill="none" stroke="${stem}" stroke-width="${width}" stroke-linecap="round"/>${leaves}`;
}

/** Roseta de cinco pétalos. */
function rosette(x, y, r, petals, center = 'url(#gold)') {
  let out = '';
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    out += `<circle cx="${n(x + Math.cos(a) * r * 0.58)}" cy="${n(y + Math.sin(a) * r * 0.58)}" r="${n(r * 0.42)}"/>`;
  }
  return `<g fill="${petals}">${out}</g><circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.34)}" fill="${center}"/>`;
}

// --- Capitular --------------------------------------------------------------
/** C lombarda: gruesa a la izquierda, abierta a la derecha y con los extremos vueltos. */
function letterC() {
  const outer = (a) => [256 + 178 * Math.cos(a), 256 + 178 * Math.sin(a)];
  const inner = (a) => [288 + 116 * Math.cos(a), 256 + 142 * Math.sin(a)];
  const range = (from, to, f) => Array.from({ length: 61 }, (_, i) => f(((from + ((to - from) * i) / 60) * Math.PI) / 180));
  const body = `M${[...range(52, 308, outer), ...range(308, 52, inner)].map(pt).join('L')}z`;
  const inlay = (s) => (a) => {
    const [[ox, oy], [ix, iy]] = [outer(a), inner(a)];
    const half = 0.3 * Math.max(0, Math.cos(((a - Math.PI) / 1.15) * (Math.PI / 2)));
    return [ox + (ix - ox) * (0.5 + s * half), oy + (iy - oy) * (0.5 + s * half)];
  };
  const lens = `M${[...range(114, 246, inlay(-1)), ...range(246, 114, inlay(1))].map(pt).join('L')}z`;
  let pearls = '';
  for (let i = -4; i <= 4; i++) {
    const [x, y] = inlay(0)(Math.PI + i * 0.2);
    pearls += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(9.5 - Math.abs(i) * 1.4)}"/>`;
  }
  const curl = scroll({ x: 352, y: 124, angle: 30, length: 112, to: 1.1, bend: 0.12, w: 27, tip: 0.5 });
  return `<g fill="url(#gold)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"><path d="${curl}"/><path d="${curl}" transform="matrix(1 0 0 -1 0 512)"/><path d="${body}"/></g>
<path d="${lens}" fill="${LAPIS}" stroke="${INK}" stroke-width="3"/><g fill="${CREAM}">${pearls}</g>`;
}

/**
 * Icono: la C y un libro, sin más adornos, para que se reconozca en pequeño. Lo esencial cabe en el
 * círculo de radio 0,4 (zona segura del icono maskable), que va sin marco y con el fondo hasta el borde.
 */
function icon(framed) {
  const ring = (f, from, to) => Array.from({ length: 49 }, (_, i) => f(((from + ((to - from) * i) / 48) * Math.PI) / 180));
  const outer = (a) => [262 + 182 * Math.cos(a), 256 + 182 * Math.sin(a)];
  const inner = (a) => [302 + 126 * Math.cos(a), 256 + 140 * Math.sin(a)];
  const letter = `M${[...ring(outer, 48, 312), ...ring(inner, 312, 48)].map(pt).join('L')}z`;
  const [x, y] = [(outer(5.44)[0] + inner(5.44)[0]) / 2, (outer(5.44)[1] + inner(5.44)[1]) / 2];
  const page = 'M318 226C292 205 254 202 222 214V298C254 286 292 290 318 311z';
  const mirror = 'matrix(-1 0 0 1 636 0)';
  const field = framed
    ? '<rect width="512" height="512" rx="112" fill="url(#gold)"/><rect x="26" y="26" width="460" height="460" rx="86" fill="url(#field)"/>'
    : '<rect width="512" height="512" fill="url(#field)"/>';
  return svg(512, 512, `${field}
<g fill="url(#gold)" stroke="${INK}" stroke-width="8" stroke-linejoin="round"><path d="${letter}"/><circle cx="${n(x)}" cy="${n(y)}" r="32"/><circle cx="${n(x)}" cy="${n(512 - y)}" r="32"/></g>
<g fill="${CREAM}" stroke="${INK}" stroke-width="8" stroke-linejoin="round"><path d="${page}"/><path d="${page}" transform="${mirror}"/></g>`, FIELD);
}

/** Capitular de la cabecera: la misma C, con todo el adorno de un manuscrito. */
function initial() {
  const field = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => `<use href="#c" transform="translate(${sx < 0 ? 512 : 0} ${sy < 0 ? 512 : 0}) scale(${sx} ${sy})"/>`).join('');
  const branch = scroll({ x: 46, y: 46, angle: 6, length: 230, to: 1.3, bend: 0.03, w: 12, steps: 70 });
  const twig = scroll({ x: 50, y: 50, angle: 32, length: 104, to: -1.1, w: 8, steps: 40 });
  const page = 'M286 292C264 272 224 268 194 279V342C224 331 264 335 286 354z';
  const lines = 'M208 298C230 292 256 295 273 305M208 317C230 311 256 314 273 324';
  const mirror = 'matrix(-1 0 0 1 572 0)';
  const defs = `<path id="b" d="${branch}${twig}"/><g id="c"><use href="#b"/><use href="#b" transform="matrix(0 1 1 0 0 0)"/>${leaf(56, 56, 45, 1.9)}</g>
${FIELD}
<linearGradient id="paper"><stop offset="0" stop-color="${CREAM}"/><stop offset=".75" stop-color="#f3dfb4"/><stop offset="1" stop-color="#c99f62"/></linearGradient>`;
  const border = `<g fill="none"><rect x="14" y="14" width="484" height="484" stroke="${INK}" stroke-width="28"/><rect x="14" y="14" width="484" height="484" stroke="url(#gold)" stroke-width="18"/></g>`;
  const sprig = `<g stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"><path d="M286 296V196" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/><path d="M286 296V196" fill="none" stroke="#ecc04a" stroke-width="6" stroke-linecap="round"/>${leaf(286, 204, -90, 2.4)}${leaf(284, 244, -158, 2.1)}${leaf(288, 244, -22, 2.1)}</g>`;
  return svg(512, 512, `<rect width="512" height="512" fill="url(#field)"/>
<g fill="#f0dca4" stroke="${INK}" stroke-width="2.5">${field}</g>${border}
${sprig}
<g stroke="${INK}" stroke-width="5" stroke-linejoin="round"><path d="${page}" fill="url(#paper)"/><path d="${page}" fill="url(#paper)" transform="${mirror}"/></g>
<g fill="none" stroke="#6b4a2a" stroke-width="6" stroke-linecap="round"><path d="${lines}"/><path d="${lines}" transform="${mirror}"/></g>
${letterC()}`, defs);
}

// --- Ornamentos de la interfaz ------------------------------------------------
/** Orla para `border-image` (corte de 24, lados que se repiten cada 48): hiedra de oro sobre lapislázuli. */
function frame() {
  let stem = 'M0 12';
  for (let x = 2; x <= 48; x += 2) stem += `L${x} ${n(12 + 3.6 * Math.sin((x / 48) * 2 * Math.PI))}`;
  const edge = `<path d="${stem}" fill="none" stroke="#ecc04a" stroke-width="1.2"/><g stroke="${INK}" stroke-width=".8">${leaf(9, 14.6, -62, 0.42)}${leaf(33, 9.4, 62, 0.42)}</g>${rosette(24, 12, 3.4, '#f0a090', CREAM)}`;
  const side = (r) => `<g transform="rotate(${r} 48 48)"><rect x="24" width="48" height="24" fill="${LAPIS}"/><svg x="24" width="48" height="24">${edge}</svg><path d="M24 2H72M24 22H72" stroke="${INK}" stroke-width="4"/><path d="M24 2H72M24 22H72" stroke="#e0b040" stroke-width="2.4"/></g>`;
  const corner = (r) => `<g transform="rotate(${r} 48 48)"><rect x="1.4" y="1.4" width="21.2" height="21.2" fill="${VERMILION}" stroke="${INK}" stroke-width="2.8"/><rect x="2" y="2" width="20" height="20" fill="none" stroke="#e0b040" stroke-width="2.4"/>${rosette(12, 12, 7, 'url(#gold)', LAPIS)}</g>`;
  return svg(96, 96, [0, 90, 180, 270].map(side).join('') + [0, 90, 180, 270].map(corner).join(''));
}

/** Remate de la cabecera: roseta y dos ramas de hiedra. */
function divider() {
  const branch = vine({ x: 172, y: 20, angle: -8, length: 150, to: 1.5, bend: 0.02, power: 6, steps: 90, at: [0.12, 0.24, 0.36, 0.48, 0.6, 0.72], size: 0.62, width: 1.8, stem: '#a87420', fills: ['url(#gold)', '#c8402f', 'url(#gold)', '#3f63b8'] });
  return svg(320, 44, `<g stroke="${INK}" stroke-width=".9" stroke-linejoin="round"><g id="b">${branch}</g><use href="#b" transform="matrix(-1 0 0 1 320 0)"/>${rosette(160, 21, 15, VERMILION)}</g>`);
}

/** Fondo de la cabecera: losanges de oro sobre lapislázuli, como el de las miniaturas. */
function diaper() {
  const lis = 'M0-6Q3-2.500 1 1.500H4Q5-1 3-2.500Q7-2 5.500 2.500H1L0 6L-1 2.500H-5.500Q-7-2-3-2.500Q-5-1-4 1.500H-1Q-3-2.500 0-6z';
  return svg(40, 40, `<rect width="40" height="40" fill="${LAPIS}"/><path d="M20 0L40 20L20 40L0 20z" fill="#16306f"/><path d="M0 20L20 0L40 20L20 40z" fill="none" stroke="#e0b040" stroke-width=".9" opacity=".75"/><g fill="#e0b040"><path d="${lis}" transform="translate(20 20)" opacity=".8"/>${[[0, 0], [40, 0], [0, 40], [40, 40]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" opacity=".8"/>`).join('')}</g>`);
}

/** Pergamino: motas tenues repartidas siempre igual, que casan por los bordes. */
function parchment() {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let spots = '';
  for (let i = 0; i < 90; i++) {
    const [x, y, r] = [random() * 240, random() * 240, 0.5 + random() ** 4 * 34];
    const squash = 0.5 + random() * 0.5;
    const spot = (dx, dy) => `<ellipse cx="${n(x + dx)}" cy="${n(y + dy)}" rx="${n(r)}" ry="${n(r * squash)}"${r > 3 ? ' fill="url(#stain)"' : ' opacity=".14"'}/>`;
    spots += spot(0, 0);
    if (x < 35) spots += spot(240, 0);
    if (x > 205) spots += spot(-240, 0);
    if (y < 35) spots += spot(0, 240);
    if (y > 205) spots += spot(0, -240);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><defs><radialGradient id="stain"><stop offset="0" stop-color="#7a4a1a" stop-opacity=".13"/><stop offset="1" stop-color="#7a4a1a" stop-opacity="0"/></radialGradient></defs><g fill="#7a4a1a">${spots}</g></svg>\n`;
}

/** Cuero gofrado: losanges con una hoja, para el tema oscuro. */
function leather() {
  const mark = (x, y) => `<g transform="translate(${x} ${y})">${[0, 90, 180, 270].map((a) => `<path d="${LEAF}" transform="rotate(${a}) translate(1.5 0) scale(.42)"/>`).join('')}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M32 0L64 32L32 64L0 32z" fill="none" stroke="#d8a84a" stroke-width="1.2" opacity=".16"/><g fill="#d8a84a" opacity=".13">${mark(32, 32)}${mark(0, 0)}${mark(64, 0)}${mark(0, 64)}${mark(64, 64)}</g></svg>\n`;
}

// --- Salida -----------------------------------------------------------------
const tmp = mkdtempSync(join(tmpdir(), 'kc-art-'));
try {
  const files = {
    'icons/icon.svg': icon(true),
    'art/initial.svg': initial(),
    'art/frame.svg': frame(),
    'art/divider.svg': divider(),
    'art/diaper.svg': diaper(),
    'art/parchment.svg': parchment(),
    'art/leather.svg': leather(),
  };
  for (const [path, content] of Object.entries(files)) writeFileSync(join(ROOT, path), content);
  writeFileSync(join(tmp, 'maskable.svg'), icon(false));
  const png = (from, size, to) => execFileSync('sips', ['-s', 'format', 'png', '-z', size, size, from, '--out', join(ROOT, to)], { stdio: 'ignore' });
  png(join(ROOT, 'icons/icon.svg'), '192', 'icons/icon-192.png');
  png(join(ROOT, 'icons/icon.svg'), '512', 'icons/icon-512.png');
  png(join(tmp, 'maskable.svg'), '512', 'icons/icon-maskable-512.png');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
