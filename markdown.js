// Markdown de Obsidian → árbol de nodos { tag, attrs, children }: sin DOM, para poder probarlo.
// No interpreta HTML: las etiquetas que haya en una nota son texto, así que no se puede inyectar nada.
// Además de las etiquetas normales hay dos propias: `wiki` (enlace a otra nota) y `embed` (![[…]]).

const node = (tag, children = [], attrs = {}) => ({ tag, attrs, children });

/** Solo se enlaza a la web y al correo: nada de `javascript:` ni rutas locales. */
export const safeUrl = (url) => (/^(https?:\/\/|mailto:)\S+$/i.test(url) ? url : '');

// --- Dentro de una línea ------------------------------------------------------
const TOKEN = new RegExp([
  /\\([!-/:-@[-`{-~])/, // 1: carácter escapado
  /(?<!`)(`+)(?!`)([^]*?[^`])\2(?!`)/, // 2, 3: código
  /(!?)\[\[([^[\]\n]+)\]\]/, // 4, 5: [[nota]] y ![[adjunto]]
  /(!?)\[((?:[^[\]\\]|\\.|\[[^[\]]*\])*)\]\(\s*<?((?:[^\s()<>]|\([^\s()]*\))*)>?(?:\s+["'][^"']*["'])?\s*\)/, // 6, 7, 8: [texto](dirección)
  /<((?:https?:\/\/|mailto:)[^\s<>]+)>/, // 9: <dirección>
  /(https?:\/\/[^\s<>]+)/, // 10: dirección suelta
  /(\*+|_+|~+|=+)/, // 11: énfasis
  / *(\n) */, // 12: salto de línea
].map((re) => re.source).join('|'), 'g');

const EMPHASIS = { '*': ['em', 'strong'], _: ['em', 'strong'], '~': [, 'del'], '=': [, 'mark'] };
const isSpace = (c) => !c || /\s/.test(c);
const isPunctuation = (c) => /[\p{P}\p{S}]/u.test(c);

/** El texto de unos nodos, sin formato. */
export const plainText = (nodes) => nodes.map((n) => (typeof n === 'string' ? n : n.tag === 'br' ? ' ' : plainText(n.children))).join('');

function wiki(target, embed) {
  const [link, ...label] = target.split('|');
  return node(embed ? 'embed' : 'wiki', [label.join('|').trim() || link.trim().replace(/#\^?/g, ' > ')], { target: link.trim() });
}

function link(text, url, image) {
  const href = safeUrl(url);
  if (image && !href) return [node('embed', [text], { target: url.replace(/%20/g, ' ') })];
  const children = image ? [text || url] : inline(text);
  return href ? [node('a', children, { href })] : children;
}

/** Marca de énfasis: puede abrir, cerrar o las dos cosas según lo que la rodea (reglas de CommonMark). */
function delimiter(run, before, after) {
  const left = !isSpace(after) && (!isPunctuation(after) || isSpace(before) || isPunctuation(before));
  const right = !isSpace(before) && (!isPunctuation(before) || isSpace(after) || isPunctuation(after));
  const word = run[0] === '_'; // snake_case no es cursiva
  return {
    mark: run[0],
    length: run.length,
    size: run.length,
    open: left && (!word || !right || isPunctuation(before)),
    close: right && (!word || !left || isPunctuation(after)),
  };
}

function matches(open, close) {
  if (!open.mark || !open.open || open.mark !== close.mark || !open.size) return false;
  const ambiguous = open.close || close.open;
  return !(ambiguous && (open.length + close.length) % 3 === 0 && (open.length % 3 || close.length % 3));
}

/** Convierte las parejas de marcas en nodos; las que quedan sueltas vuelven a ser texto. */
function pairUp(items) {
  for (let c = 0; c < items.length; c += 1) {
    const close = items[c];
    while (close.mark && close.close && close.size) {
      let o = c - 1;
      while (o >= 0 && !matches(items[o], close)) o -= 1;
      if (o < 0) break;
      const size = Math.min(items[o].size, close.size, 2);
      const inner = items.splice(o + 1, c - o - 1, node(EMPHASIS[close.mark][size - 1]));
      items[o + 1].children = asText(inner);
      items[o].size -= size;
      close.size -= size;
      c = o + 2;
    }
  }
  return asText(items);
}

/** Une los textos seguidos y descarta los vacíos. */
function asText(items) {
  const out = [];
  for (const item of items) {
    const value = item.mark ? item.mark.repeat(item.size) : item;
    if (typeof value !== 'string') out.push(value);
    else if (typeof out.at(-1) === 'string') out[out.length - 1] += value;
    else if (value) out.push(value);
  }
  return out;
}

export function inline(text) {
  const items = [];
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let m; (m = TOKEN.exec(text)); ) {
    const start = m.index;
    let end = TOKEN.lastIndex;
    items.push(text.slice(last, start));
    if (m[1]) items.push(m[1]);
    else if (m[2]) items.push(node('code', [m[3].replace(/\n/g, ' ').replace(/^ (.*\S.*) $/, '$1')]));
    else if (m[5]) items.push(wiki(m[5], m[4]));
    else if (m[8] !== undefined) items.push(...link(m[7], m[8], m[6]));
    else if (m[9]) items.push(node('a', [m[9]], { href: m[9] }));
    else if (m[10]) {
      let url = m[10].replace(/[.,;:!?'"*_~\]»”]+$/, '');
      while (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1).replace(/[.,;:!?]+$/, '');
      items.push(node('a', [url], { href: url }));
      end = start + url.length;
    } else if (m[11]) {
      const twoOnly = '~='.includes(m[11][0]);
      items.push(twoOnly && m[11].length !== 2 ? m[11] : delimiter(m[11], text[start - 1], text[end]));
    } else items.push(node('br'));
    last = end;
    TOKEN.lastIndex = end; // `inline` se llama a sí misma y comparte la expresión
  }
  items.push(text.slice(last));
  return pairUp(items);
}

// --- Bloques --------------------------------------------------------------------
const FENCE = /^ {0,3}(`{3,}|~{3,})([^`]*)$/;
const HEADING = /^ {0,3}(#{1,6})(?: +(.*?))?(?: +#+)? *$/;
const RULE = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const QUOTE = /^ {0,3}> ?/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])( +(?=\S)|$)/;
const UNDERLINE = /^ {0,3}(=+|-+) *$/;
const TABLE_RULE = /^ {0,3}\|? *:?-+:? *(\| *:?-+:? *)*\|? *$/;

const isBlank = (line) => !line.trim();
const indent = (line) => line.search(/\S/);
const isTable = (lines, i) => lines[i].includes('|') && lines[i + 1]?.includes('|') && TABLE_RULE.test(lines[i + 1]);

/** ¿Empieza aquí un bloque que corta el párrafo anterior? */
function interrupts(line) {
  const item = line.match(ITEM);
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line)
    || Boolean(item && item[3] && (/^[-*+]$/.test(item[2]) || parseInt(item[2], 10) === 1));
}

const cells = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, '|')));

function listItem(lines) {
  const task = lines[0].match(/^\[([ xX])\] /);
  if (task) lines[0] = `${task[1] === ' ' ? '☐' : '☑'} ${lines[0].slice(4)}`;
  const children = blocks(lines);
  // Con un solo párrafo, el texto va directamente en el elemento, sin márgenes.
  if (children.filter((c) => c.tag === 'p').length === 1 && children[0].tag === 'p') children.splice(0, 1, ...children[0].children);
  return node('li', children);
}

function blocks(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (isBlank(line)) {
      i += 1;
    } else if (indent(line) >= 4) {
      const code = [];
      while (i < lines.length && (isBlank(lines[i]) || indent(lines[i]) >= 4)) code.push(lines[i++].slice(4));
      out.push(node('pre', [node('code', [code.join('\n').trimEnd()])]));
    } else if ((m = line.match(FENCE))) {
      const [, fence] = m;
      const code = [];
      const end = new RegExp(`^ {0,3}${fence[0]}{${fence.length},} *$`);
      for (i += 1; i < lines.length && !end.test(lines[i]); i += 1) code.push(lines[i]);
      i += 1;
      out.push(node('pre', [node('code', [code.join('\n')])]));
    } else if ((m = line.match(HEADING))) {
      out.push(node(`h${m[1].length}`, inline(m[2] || '')));
      i += 1;
    } else if (RULE.test(line)) {
      out.push(node('hr'));
      i += 1;
    } else if (QUOTE.test(line)) {
      const quote = [];
      while (i < lines.length && (QUOTE.test(lines[i]) || !(isBlank(lines[i]) || interrupts(lines[i])))) quote.push(lines[i++].replace(QUOTE, ''));
      out.push(node('blockquote', blocks(quote)));
    } else if (isTable(lines, i)) {
      const row = (tag, content) => node('tr', content.map((c) => node(tag, c)));
      const head = row('th', cells(line));
      const body = [];
      for (i += 2; i < lines.length && !isBlank(lines[i]) && !interrupts(lines[i]); i += 1) body.push(row('td', cells(lines[i])));
      out.push(node('table', [node('thead', [head]), node('tbody', body)]));
    } else if ((m = line.match(ITEM))) {
      const kind = m[2].slice(-1);
      const list = node(/\d/.test(m[2]) ? 'ol' : 'ul');
      if (list.tag === 'ol' && parseInt(m[2], 10) !== 1) list.attrs.start = parseInt(m[2], 10);
      while (i < lines.length && (m = lines[i].match(ITEM)) && m[2].slice(-1) === kind && !RULE.test(lines[i])) {
        const offset = m[0].length + (m[3] ? 0 : 1);
        const item = [lines[i].slice(offset)];
        for (i += 1; i < lines.length; i += 1) {
          if (isBlank(lines[i])) item.push('');
          else if (indent(lines[i]) >= offset) item.push(lines[i].slice(offset));
          else if (item.at(-1) && !ITEM.test(lines[i]) && !interrupts(lines[i])) item.push(lines[i].trimStart());
          else break;
        }
        list.children.push(listItem(item));
      }
      out.push(list);
    } else {
      const text = [line.trim()];
      let tag = 'p';
      for (i += 1; i < lines.length && !isBlank(lines[i]); i += 1) {
        if ((m = lines[i].match(UNDERLINE))) {
          tag = m[1][0] === '=' ? 'h1' : 'h2';
          i += 1;
          break;
        }
        if (interrupts(lines[i])) break;
        text.push(lines[i].trim());
      }
      out.push(node(tag, inline(text.join('\n'))));
    }
  }
  return out;
}

export function parse(source) {
  return blocks(source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'));
}
