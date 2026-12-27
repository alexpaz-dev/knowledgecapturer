// Portadas en pixel art: cada temática y cada tipo de captura tienen su escena, y cada nota, su variación.
// La misma semilla (el título) produce siempre la misma portada. Es el generador de la web de la biblioteca
// (src/lib/covers.ts en knowledgereader): si cambia allí, hay que cambiarlo aquí para que coincidan.
// L claro, S claro en sombra, M medio, D oscuro, K muy oscuro, A acento, T acento en sombra y B fondo.

function random(seed) {
  let a = 2166136261;
  for (const c of seed) a = Math.imul(a ^ c.codePointAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const SHADE = { L: 'S', S: 'M', A: 'T', T: 'D', D: 'K', M: 'D', K: 'K', B: 'M' };

export class Grid {
  constructor(w, h) { Object.assign(this, { w, h, cells: Array(w * h).fill('') }); }
  get tall() { return this.h > this.w; }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? '' : this.cells[y * this.w + x]; }
  dot(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.cells[y * this.w + x] = c === 'B' ? '' : c; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, c); }
  disc(cx, cy, r, c) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) this.dot(cx + x, cy + y, c); }
  art(x, y, rows) { rows.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') this.dot(x + i, y + j, c); })); }
  // Dos partes iguales a los lados de cx; dx es la distancia al centro.
  pair(cx, dx, y, w, h, c) { this.rect(cx + dx, y, w, h, c); this.rect(cx - dx - w, y, w, h, c); }
  flip() { for (let y = 0; y < this.h; y++) this.cells.splice(y * this.w, this.w, ...this.cells.slice(y * this.w, (y + 1) * this.w).reverse()); }
  /** Pares [color, trazado], con las celdas seguidas del mismo color unidas. */
  paths() {
    const paths = new Map();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w;) {
      const c = this.cells[y * this.w + x];
      let n = 1;
      while (x + n < this.w && this.cells[y * this.w + x + n] === c) n++;
      if (c) paths.set(c, `${paths.get(c) ?? ''}M${x} ${y}h${n}v1h-${n}z`);
      x += n;
    }
    return [...paths];
  }
}

/* ---------- IA: un chip con sus pistas ---------- */
const chip = (g, r) => {
  const cx = g.w / 2, cy = Math.floor(g.h / 2), hw = int(r, 5, 8), hh = int(r, 4, 6), used = new Set();
  const trace = (x, y, dx, dy, side) => {
    const cells = [];
    const go = (ax, ay, n) => {
      for (let k = 0; k < n; k++) {
        const nx = x + ax, ny = y + ay;
        if (nx < 1 || ny < 1 || nx > g.w - 2 || ny > g.h - 2) return false;
        if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => used.has(`${nx + a},${ny + b}`))) return false;
        x = nx; y = ny; cells.push([x, y]);
      }
      return true;
    };
    if (go(dx, dy, int(r, 2, 4)) && go(dy ? side : 0, dx ? side : 0, int(r, 0, 5))) go(dx, dy, int(r, 2, 16));
    if (cells.length < 2) return;
    const c = pick(r, ['L', 'L', 'S', 'M']);
    for (const [a, b] of cells) { used.add(`${a},${b}`); g.dot(a, b, c); }
    const [ex, ey] = cells.at(-1);
    g.rect(ex - (dx < 0 ? 1 : 0), ey - (dy < 0 ? 1 : 0), 2, 2, c === 'M' ? 'M' : pick(r, ['A', 'L']));
  };
  for (let k = 1 - hh; k < hh; k += 2) { trace(cx + hw, cy + k, 1, 0, k < 0 ? -1 : 1); trace(cx - hw - 1, cy + k, -1, 0, k < 0 ? -1 : 1); g.pair(cx, hw, cy + k, 1, 1, 'L'); }
  for (let k = 1 - hw; k < hw; k += 2) { trace(cx + k, cy - hh - 1, 0, -1, k < 0 ? -1 : 1); trace(cx + k, cy + hh + 1, 0, 1, k < 0 ? -1 : 1); g.dot(cx + k, cy - hh - 1, 'L'); g.dot(cx + k, cy + hh + 1, 'L'); }
  const light = r() < 0.35;
  g.rect(cx - hw, cy - hh, hw * 2, hh * 2 + 1, light ? 'L' : 'D');
  g.rect(cx - hw + 1, cy - hh + 1, hw * 2 - 2, hh * 2 - 1, light ? 'S' : 'K');
  if (light) g.rect(cx - hw + 2, cy - hh + 2, hw * 2 - 4, hh * 2 - 3, 'K');
  for (let y = 3 - hh; y <= hh - 3; y++) for (let x = 0; x < hw - 3; x++) if (r() < 0.6 - x * 0.06) g.pair(cx, x, cy + y, 1, 1, pick(r, ['A', 'A', 'L']));
};

/* ---------- Software: ventanas de trabajo ---------- */
const terminal = (g, r) => {
  const count = g.tall ? 2 : 1, room = g.h / count, first = int(r, 0, 4);
  const line = (x, y, max, colors) => {
    for (let k = int(r, 1, 3), at = x; k > 0 && at < x + max - 1; k--) { const n = Math.min(int(r, 2, 8), x + max - at); g.rect(at, y, n, 1, pick(r, colors)); at += n + 1; }
  };
  const code = (x, y, w, end) => {
    let indent = 0;
    for (; y <= end; y += 2) {
      if (r() < 0.9) line(x + indent * 2, y, w - indent * 2, ['L', 'L', 'B', 'A', 'S']);
      indent = Math.max(0, Math.min(3, indent + pick(r, [-1, 0, 1, 1])));
    }
  };
  const frame = (x, y, w, h) => {
    g.rect(x + 1, y + 1, w, h, 'D'); g.rect(x, y, w, h, 'K'); g.rect(x, y, w, 3, 'L');
    g.dot(x + 1, y + 1, 'A'); g.dot(x + 3, y + 1, 'M'); g.dot(x + 5, y + 1, 'D');
  };
  for (let i = 0; i < count; i++) {
    const x = 3, y = Math.round(i * room) + 3, w = g.w - 6, h = Math.round(room) - 6, end = y + h - 2, kind = (first + i * 2) % 5;
    if (kind === 4) {
      // Dos ventanas, una sobre otra
      frame(x - 1, y - 1, w - 7, h - 4); code(x + 1, y + 4, w - 12, end - 5);
      frame(x + 8, y + 6, w - 7, h - 5); code(x + 10, y + 11, w - 12, end - 1); g.rect(x + 10, end, 2, 1, 'A');
      continue;
    }
    frame(x, y, w, h);
    if (kind === 0) { code(x + 2, y + 5, w - 4, end - 3); g.dot(x + 2, end, 'A'); const n = int(r, 3, 9); g.rect(x + 4, end, n, 1, 'L'); g.rect(x + 5 + n, end, 2, 1, 'A'); }
    if (kind === 1) {
      // Editor con la lista de archivos
      g.rect(x, y + 3, 9, h - 3, 'D');
      const open = int(r, 0, 4); for (let k = 0, ly = y + 5; ly <= end; k++, ly += 2) { if (k === open) g.rect(x, ly - 1, 9, 3, 'M'); g.rect(x + 1 + (k % 3 ? 1 : 0), ly, int(r, 3, 5), 1, k === open ? 'A' : 'S'); }
      code(x + 11, y + 5, w - 13, end);
    }
    if (kind === 2) {
      // Pruebas y barra de progreso
      const fail = int(r, 0, 8);
      for (let k = 0, ly = y + 5; ly < end - 2; k++, ly += 2) { g.rect(x + 2, ly, 2, 1, k === fail ? 'A' : 'M'); g.rect(x + 5, ly, int(r, 6, w - 9), 1, k === fail ? 'A' : 'L'); }
      g.rect(x + 2, end - 1, w - 4, 2, 'D'); g.rect(x + 2, end - 1, int(r, Math.floor(w / 3), w - 6), 2, 'A');
    }
    if (kind === 3) {
      // Comparación de cambios
      for (let ly = y + 4; ly <= end; ly += 2) {
        const change = pick(r, ['', '+', '+', '-']);
        if (change) g.rect(x, ly, w, 1, change === '+' ? 'D' : 'K');
        g.dot(x + 1, ly, change === '+' ? 'L' : change === '-' ? 'A' : 'M');
        g.rect(x + 4 + int(r, 0, 2) * 2, ly, int(r, 6, w - 11), 1, change === '+' ? 'L' : change === '-' ? 'A' : 'M');
      }
      g.rect(x + 2, y + 3, 1, h - 3, 'K');
    }
  }
};

/* ---------- Negocio: subir hasta la bandera ---------- */
const COIN = ['.DD.', 'DLLD', 'DLSD', 'DLSD', '.DD.'];
const HERO = ['.KKK.', '.KLL.', '.LLL.', 'AAAAA', 'LAAAL', '.K.K.', '.K.K.'];
const climb = (g, r) => {
  const flag = (x, y) => { g.rect(x, y - 9, 1, 9, 'K'); g.rect(x - 5, y - 9, 5, 4, 'A'); g.dot(x - 5, y - 8, 'B'); g.dot(x - 5, y - 7, 'B'); };
  const bricks = (x, y, w, h) => {
    for (let b = 0; b < h; b++) for (let a = x; a < x + w; a++) {
      const joint = b % 4 === 0 || (a + (Math.floor(b / 4) % 2) * 3) % 6 === 0;
      g.dot(a, y + b, b < 1 ? 'L' : b < 2 ? 'S' : joint ? 'K' : 'D');
    }
  };
  const cloud = (x, y) => { g.rect(x, y + 1, 8, 2, 'L'); g.rect(x + 2, y, 4, 1, 'L'); g.rect(x + 1, y + 3, 6, 1, 'S'); };
  if (r() < 0.6) g.disc(int(r, 5, 10), int(r, 4, 6), int(r, 2, 3), 'L'); else { cloud(int(r, 1, 5), int(r, 1, 3)); if (g.w > 32) cloud(int(r, 14, 18), int(r, 0, 2)); }
  if (r() < 0.5) {
    // Escalera
    const n = Math.round(g.w / int(r, 5, 8)), size = g.w / n;
    const tops = Array.from({ length: n }, (_, i) => Math.round(g.h * (0.9 - 0.5 * (i / (n - 1)))) + (i && i < n - 1 ? int(r, -1, 1) : 0));
    const at = (i) => Math.round(i * size + size / 2);
    tops.forEach((t, i) => bricks(Math.round(i * size), t, Math.round((i + 1) * size) - Math.round(i * size), g.h - t));
    const start = int(r, 0, Math.min(2, n - 3));
    g.art(at(start) - 2, tops[start] - 7, HERO);
    for (let i = start + 1; i < n - 1; i++) if (r() < 0.65) g.art(at(i) - 2, tops[i] - 7 - int(r, 0, 2), COIN);
    flag(at(n - 1), tops[n - 1]);
  } else {
    // Plataformas flotantes
    const ground = g.h - int(r, 3, 4), n = Math.max(3, Math.round(g.w / 12)), gap = g.w / n;
    bricks(0, ground, g.w, g.h - ground);
    for (let k = int(r, 0, 1); k < 2; k++) { const x = int(r, 9, g.w - 6); g.rect(x, ground - 2, 5, 2, 'D'); g.rect(x + 1, ground - 3, 3, 1, 'D'); g.dot(x + 1, ground - 2, 'M'); }
    let y = ground - 1;
    for (let i = 1; i < n; i++) {
      y = i === n - 1 ? Math.round(g.h * 0.44) : Math.round(ground - (ground - g.h * 0.44) * (i / (n - 1))) + int(r, -1, 1);
      const w = int(r, 7, 9), x = Math.min(g.w - w - 1, Math.round(i * gap + (gap - w) / 2));
      bricks(x, y, w, 4); g.rect(x, y + 4, w, 1, 'K');
      if (i === n - 1) flag(x + w - 2, y); else if (r() < 0.8) g.art(x + Math.floor(w / 2) - 2, y - 6, COIN);
    }
    g.art(int(r, 2, 5), ground - 7, HERO);
  }
  if (r() < 0.45) g.flip();
};

/* ---------- Aprendizaje: lo que sale de un libro ---------- */
const ITEMS = [
  ['..AAA..', '.AAAAA.', '.ALAAA.', '.ALAAA.', '..AAA..', '..SSS..', '..KKK..'], // idea
  ['...A...', '...A...', '..AAA..', 'AAALAAA', '..AAA..', '.AA.AA.', '.A...A.'], // estrella
  ['.LLLLL.', '...L...', '..L.L..', '..L.L..', '.LAAAL.', 'LAAAAAL', 'LLLLLLL'], // matraz
  ['A..A..A', 'AA.A.AA', 'AAAAAAA', 'ALALALA', 'TTTTTTT'], // corona
  ['...L...', '..LLL..', '..LKL..', '..LLL..', '.ALLLA.', '.A.L.A.', '...A...'], // cohete
  ['...LLL...', '..LLLLS..', 'AALLLLSAA', '..LLLSS..', '...LSS...'], // planeta
  ['.AA.AA.', 'AALAAAA', 'AAAAAAA', '.AAAAA.', '..AAA..', '...A...'], // corazón
  ['.AAA.....', 'A...A....', 'A...AAAAA', 'A...A.A.A', '.AAA.....'], // llave
  ['...AA', '..AA.', '.AAA.', 'AAAAA', '..AA.', '.AA..', '.A...'], // rayo
  ['.LLLL..', 'L....L.', 'L.S..L.', 'L....L.', '.LLLL..', '.....AA', '......A'], // lupa
  ['LLLLLLL', '.L...L.', '..LAL..', '...L...', '..LAL..', '.LAAAL.', 'LLLLLLL'], // reloj de arena
  ['..LL...', '.LL....', 'LLL....', 'LLL....', 'LLLL..L', '.LLLLL.', '..LLL..'], // luna
  ['...L...', '..LLL..', '..LLL..', '...L...', '..LSL..', '.LLSSL.', 'LLLLSSL'], // peón
  ['.L.....L.', 'LLL...LLL', '.LLL.LLL.', '...LAL...', '....A....'], // pájaro
];
const book = (g, r) => {
  const cx = g.w / 2, by = g.h - 12, cover = pick(r, ['K', 'D', 'K']);
  g.pair(cx, 0, by + 9, 13, 2, cover); g.pair(cx, 12, by + 3, 1, 7, cover);
  [2, 1, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2].forEach((t, i) => { g.pair(cx, i, by + t, 1, 9, 'L'); g.pair(cx, i, by + t + 8, 1, 1, 'S'); });
  const picture = int(r, 0, 2);
  for (let k = 2; k < 8; k += 2) {
    if (picture !== 1) g.rect(cx + 2, by + k, int(r, 5, 8), 1, k === 2 ? 'D' : 'S');
    if (picture !== 2) g.rect(cx - 10, by + k, int(r, 5, 8), 1, 'S');
  }
  if (picture) { const x = picture === 1 ? cx + 3 : cx - 9; g.rect(x, by + 2, 6, 5, pick(r, ['S', 'M'])); g.rect(x, by + 5, 6, 2, 'D'); g.dot(x + int(r, 1, 4), by + 3, 'A'); }
  g.pair(cx, 0, by + 1, 1, 9, 'S');
  const items = [...ITEMS], count = Math.max(1, Math.min(3, Math.floor(by / 11)));
  for (let k = 0; k < count; k++) {
    const [item] = items.splice(int(r, 0, items.length - 1), 1);
    g.art(cx - Math.floor(item[0].length / 2) + (count > 1 ? [2, -6, 5][k] : 0), count > 1 ? by - 11 - k * 11 : 2 + int(r, 0, 1), item);
  }
  for (let k = 0; k < (g.w * by) / 28; k++) {
    const x = int(r, 2, g.w - 3), y = int(r, 1, by - 3);
    if ([-2, -1, 0, 1, 2].some((a) => [-2, -1, 0, 1, 2].some((b) => g.get(x + a, y + b)))) continue;
    g.dot(x, y, pick(r, ['L', 'A']));
    if (r() < 0.3) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.dot(x + a, y + b, 'M');
  }
};

/* ---------- Desarrollo personal: una planta que crece ---------- */
const plant = (g, r) => {
  const leaf = (x, y, dir, n, c) => {
    for (let i = 0; i < n; i++) {
      const up = Math.round(Math.sin((i / (n - 1)) * Math.PI) * n * 0.32), lift = Math.round(i * 0.45);
      for (let k = -up; k <= Math.round(up * 0.6); k++) g.dot(x + dir * i, y - lift + k, k > 0 ? SHADE[c] : c);
    }
  };
  const cx = Math.floor(g.w / 2) + int(r, -3, 2), base = g.h - 2, pw = int(r, 4, 6), ph = int(r, 5, 6), py = base - ph;
  const top = Math.round(g.h * (g.tall ? 0.16 : 0.24)) + int(r, 0, 3), pot = pick(r, ['A', 'A', 'A', 'L', 'K']);
  g.rect(0, base, g.w, 2, 'D');
  const side = r() < 0.5 ? int(r, 5, 7) : g.w - int(r, 6, 8);
  if (r() < 0.7) g.disc(side, int(r, 4, 6), int(r, 2, 3), 'L'); else { g.rect(side - 4, 4, 8, 2, 'L'); g.rect(side - 2, 3, 4, 1, 'L'); }
  if (r() < 0.2) {
    // Cactus
    const y = top + 2; g.rect(cx - 2, y, 6, py - y, 'D'); g.rect(cx - 1, y - 1, 4, 1, 'D'); g.rect(cx + 2, y, 2, py - y, 'K');
    for (const s of [-1, 1]) { const ay = int(r, y + 3, py - 4), x = s < 0 ? cx - 6 : cx + 5; g.rect(s < 0 ? cx - 6 : cx + 4, ay, s < 0 ? 4 : 4, 2, 'D'); g.rect(x, ay - 3, 2, 4, 'D'); }
    for (let k = y + 1; k < py - 1; k += 2) { g.dot(cx, k, 'L'); g.dot(cx + 2, k + 1, 'S'); }
    g.rect(cx - 1, y - 3, 4, 2, 'A'); g.dot(cx, y - 4, 'A'); g.dot(cx + 1, y - 2, 'L');
  } else {
    let x = cx;
    const nodes = [];
    for (let y = py - 1; y > top; y--) {
      if (r() < 0.16) x = Math.max(cx - 2, Math.min(cx + 2, x + pick(r, [-1, 1])));
      g.dot(x, y, 'K'); g.dot(x + 1, y, 'D');
      if ((py - y) % 4 === 3) nodes.push([x, y]);
    }
    const both = r() < 0.5;
    nodes.forEach(([a, b], k) => {
      const size = Math.max(4, Math.min(g.tall ? 11 : 10, 5 + (nodes.length - k) * 2));
      if (both || k % 2 === 0) leaf(a + 2, b, 1, size, pick(r, ['D', 'D', 'L']));
      if (both || k % 2) leaf(a - 1, b, -1, size, pick(r, ['D', 'L', 'D']));
    });
    const flower = int(r, 0, 3);
    if (flower === 0) { g.disc(x, top - 1, 3, 'A'); g.disc(x, top - 1, 1, 'L'); }
    if (flower === 1) { for (const [a, b] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) g.disc(x + a, top - 1 + b, 1, 'L'); g.disc(x, top - 1, 1, 'A'); }
    if (flower === 2) { g.rect(x - 2, top - 3, 5, 5, 'A'); g.dot(x - 1, top - 3, 'B'); g.dot(x + 1, top - 3, 'B'); g.rect(x + 1, top - 2, 2, 4, 'T'); }
    if (flower === 3) { leaf(x + 1, top, 1, 6, 'L'); leaf(x, top, -1, 6, 'L'); }
  }
  for (let y = 0; y < ph; y++) { const w = pw - Math.floor(y / 3); g.rect(cx - w, py + y, w * 2 + 1, 1, pot); g.rect(cx + w - 1, py + y, 2, 1, SHADE[pot]); }
  g.rect(cx - pw - 1, py, pw * 2 + 3, 2, pot); g.rect(cx - pw, py + 2, pw * 2 + 1, 1, SHADE[pot]);
};

/* ---------- Cultura: una pared con cuadros ---------- */
const gallery = (g, r) => {
  const rows = g.tall ? Math.round(g.h / 16) : 1, room = g.h / rows, floor = rows === 1 ? 4 : 0;
  if (floor) { g.rect(0, g.h - 4, g.w, 1, 'K'); g.rect(0, g.h - 3, g.w, 3, 'D'); }
  let last = -1;
  for (let k = 0; k < rows; k++) {
    // Primero los anchos, para repartir los cuadros sin dejar huecos a un lado.
    const widths = [];
    for (let left = g.w - 4; left >= 9;) { const w = Math.min(int(r, 9, 14), left); widths.push(w); left -= w + 3; }
    let x = Math.floor((g.w - widths.reduce((a, b) => a + b + 3, -3)) / 2);
    for (const w of widths) {
      const h = Math.min(int(r, 10, 16), Math.round(room) - (floor ? 6 : 3)), y = Math.round(k * room + (room - floor - h) / 2) + int(r, -1, 1);
      const frame = pick(r, ['A', 'K', 'L']);
      g.rect(x + 1, y + 1, w, h, 'D'); g.rect(x, y, w, h, frame); g.rect(x + 1, y + 1, w - 2, h - 2, frame === 'L' ? 'K' : 'L');
      const ix = x + 2, iy = y + 2, iw = w - 4, ih = h - 4, mid = ix + (iw >> 1);
      let kind = int(r, 0, 4);
      if (kind === last) kind = (kind + 1) % 5;
      last = kind;
      if (kind === 0) { // paisaje
        g.rect(ix, iy, iw, ih, 'S'); g.rect(ix + int(r, 1, iw - 3), iy + 1, 2, 2, 'A');
        for (let i = 0; i < iw; i++) { const top = Math.round(ih * 0.45 + Math.sin(i * 0.9 + iw) * 1.4); g.rect(ix + i, iy + ih - top, 1, top, i % 5 < 2 ? 'D' : 'M'); }
      }
      if (kind === 1) { // abstracto
        const a = int(r, 2, iw - 2), b = int(r, 2, ih - 3);
        g.rect(ix, iy, iw, ih, 'L'); g.rect(ix, iy, a, b, 'A'); g.rect(ix + a, iy + b, iw - a, ih - b, 'D'); g.rect(ix + a, iy, 1, ih, 'K'); g.rect(ix, iy + b, iw, 1, 'K');
      }
      if (kind === 2) { // retrato
        g.rect(ix, iy, iw, ih, 'M'); g.disc(mid, iy + 3, 2, 'L'); g.rect(mid - 2, iy + 1, 5, 1, 'K'); g.dot(mid - 2, iy + 2, 'K'); g.dot(mid - 1, iy + 3, 'K'); g.dot(mid + 1, iy + 3, 'K');
        g.rect(ix, iy + 6, iw, ih - 6, 'A'); g.rect(mid, iy + 6, 1, ih - 6, 'T');
      }
      if (kind === 3) { // marina
        const sea = iy + Math.round(ih * 0.62);
        g.rect(ix, iy, iw, ih, 'L'); g.rect(ix, sea, iw, iy + ih - sea, 'D'); for (let i = 0; i < iw; i += 2) g.dot(ix + i, sea, 'M');
        g.rect(mid - 2, sea - 1, 5, 1, 'K'); g.rect(mid, sea - 5, 1, 4, 'K'); g.rect(mid + 1, sea - 4, 2, 3, 'A');
      }
      if (kind === 4) { // bodegón
        g.rect(ix, iy, iw, ih, 'S'); g.rect(ix, iy + ih - 2, iw, 2, 'D'); g.rect(mid - 1, iy + ih - 5, 3, 3, 'K'); g.dot(mid, iy + ih - 6, 'D'); g.rect(mid - 1, iy + ih - 8, 3, 2, 'A');
      }
      x += w + 3;
    }
  }
};

/* ---------- Capturas: libreta, periódico y bombilla ---------- */
const lines = (g, r, x, y, w, n, c) => { for (let k = 0; k < n; k++) g.rect(x, y + k * 2, k === n - 1 ? int(r, 3, w - 2) : int(r, w - 3, w), 1, c); };
const notebook = (g, r) => {
  const cx = g.w >> 1, cy = g.h >> 1, x = cx - 9, y = cy - 8;
  g.rect(x + 1, y + 1, 15, 18, 'D'); g.rect(x, y, 15, 18, 'L'); g.rect(x, y + 17, 15, 1, 'S');
  for (let i = 1; i < 15; i += 2) { g.rect(x + i, y - 2, 1, 3, 'K'); }
  g.rect(x + 2, y + 3, int(r, 5, 8), 2, 'A'); lines(g, r, x + 2, y + 7, 11, 5, 'M');
  const px = cx + 1, py = cy + 6;
  for (let i = 0; i < 10; i++) { const c = i > 7 ? 'K' : 'A', t = i > 7 ? 'K' : 'T'; g.rect(px + i, py - i, 2, 1, c); g.dot(px + i + 2, py - i, t); g.dot(px + i + 1, py - i + 1, t); }
  g.dot(px, py + 1, 'S'); g.dot(px - 1, py + 1, 'S'); g.dot(px - 1, py + 2, 'K');
};
const newspaper = (g, r) => {
  const cx = g.w >> 1, cy = g.h >> 1, x = cx - 10, y = cy - 9;
  g.rect(x + 3, y + 2, 18, 17, 'D'); g.rect(x + 17, y + 3, 3, 15, 'S'); g.rect(x + 18, y + 5, 1, 11, 'M');
  g.rect(x, y, 17, 18, 'L'); g.rect(x + 2, y + 2, 13, 2, 'K'); g.rect(x + 2, y + 5, 13, 1, 'A');
  const left = r() < 0.5, px = left ? x + 2 : x + 9, tx = left ? x + 9 : x + 2;
  g.rect(px, y + 7, 6, 5, 'S'); g.rect(px, y + 10, 6, 2, 'D'); g.rect(px + int(r, 0, 2), y + 9, 3, 1, 'D'); g.dot(px + int(r, 3, 5), y + 8, 'A');
  lines(g, r, tx, y + 7, 6, 3, 'M'); lines(g, r, x + 2, y + 13, 6, 2, 'M'); lines(g, r, x + 9, y + 13, 6, 2, 'M');
};
const bulb = (g, r) => {
  const cx = g.w >> 1, cy = (g.h >> 1) - 1;
  g.disc(cx, cy - 2, 6, 'A'); g.rect(cx - 3, cy + 4, 7, 2, 'A'); g.rect(cx + 3, cy + 1, 2, 2, 'T'); g.rect(cx + 2, cy + 3, 2, 2, 'T');
  g.rect(cx - 4, cy - 5, 2, 3, 'L'); g.rect(cx - 3, cy - 6, 2, 1, 'L');
  g.rect(cx - 2, cy, 1, 1, 'K'); g.rect(cx - 1, cy + 1, 1, 5, 'K'); g.rect(cx + 1, cy + 1, 1, 5, 'K'); g.dot(cx + 2, cy, 'K'); g.dot(cx, cy, 'K');
  g.rect(cx - 3, cy + 6, 7, 1, 'L'); g.rect(cx - 3, cy + 7, 7, 1, 'S'); g.rect(cx - 3, cy + 8, 7, 1, 'L'); g.rect(cx - 2, cy + 9, 5, 1, 'K');
  const n = int(r, 1, 2);
  g.pair(cx + 0.5, 8.5, cy - 2, n + 1, 1, 'L');
  for (const s of [-1, 1]) for (let i = 0; i <= n; i++) { g.dot(cx + s * (7 + i), cy - 9 - i + 1, 'L'); g.dot(cx + s * (7 + i), cy + 4 + i, 'L'); }
};

const DRAW = {
  ai: chip, software: terminal, business: climb, learning: book, growth: plant, culture: gallery,
  note: notebook, article: newspaper, idea: bulb,
};

/** Portada de `key` (una temática o un tipo de captura). Las medidas son píxeles del dibujo, no de la pantalla. */
export function cover(key, seed, w = 40, h = 25) {
  const grid = new Grid(w, h);
  DRAW[key](grid, random(seed));
  return { w, h, paths: grid.paths() };
}
