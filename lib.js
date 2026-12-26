// Lógica pura de Knowledge Capturer: sin DOM ni red, para poder probarla con `node --test`.
// El formato de las notas sigue las plantillas y el esquema de la bóveda
// (99 ⚙️ System/Configuration/metadata-schema.md en el repositorio de la bóveda).

export const INBOX = '00 📥 Inbox';
export const TYPES = {
  note: { label: 'Nota', folder: 'Quick-Notes' },
  article: { label: 'Artículo', folder: 'Articles' },
  idea: { label: 'Idea', folder: 'Ideas' },
};

const URL_RE = /https?:\/\/[^\s<>"]+/i;

/** Separa lo que llega desde «Compartir» de Android: muchas apps mandan el enlace dentro de `text`. */
export function parseShare({ title = '', text = '', url = '' } = {}) {
  title = title.trim();
  text = text.trim();
  url = url.trim();
  if (!url) {
    const m = text.match(URL_RE);
    if (m) {
      url = m[0].replace(/[).,;:!?]+$/, '');
      text = text.replace(m[0], '').trim();
    }
  }
  if (text === title) text = '';
  return { title, text, url, type: url ? 'article' : 'note' };
}

export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Cadena YAML entre comillas dobles. */
export function yq(s) {
  return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

/** Nombre de archivo válido en Obsidian; mismas reglas que safe_name() del script de Notion. */
export function safeName(title) {
  let s = title
    .replace(/"([^"]*)"/g, '“$1”')
    .replace(/"/g, '')
    .replace(/\*/g, '×')
    .replace(/[/|]/g, '-')
    .replace(/:/g, ' -')
    .replace(/[?¿#^[\]\\<>]/g, '');
  s = s.replace(/\s+/g, ' ').trim().replace(/\.+$/, '').trim();
  return s.length > 100 ? s.slice(0, 100).trim() : s;
}

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Título de la nota: el escrito, el dominio del enlace o la primera línea del texto. */
export function noteTitle({ type, title = '', text = '', url = '' }, now = new Date()) {
  const t = title.replace(/\s+/g, ' ').trim();
  if (t) return t;
  if (type === 'article' && hostname(url)) return hostname(url);
  const first = (text.split('\n').find((l) => l.trim()) || '').trim();
  if (first) return first.length > 60 ? first.slice(0, 60).replace(/\s+\S*$/, '') + '…' : first;
  return `Captura ${localDate(now)}`;
}

function frontmatter(fields) {
  const lines = fields
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => (Array.isArray(v) ? `${k}: [${v.join(', ')}]` : v === '' ? `${k}:` : `${k}: ${v}`));
  return ['---', ...lines, '---', ''].join('\n');
}

/** Devuelve { title, content } con el Markdown de la nota, según su tipo. */
export function buildNote(item, now = new Date()) {
  const title = noteTitle(item, now);
  const created = localDate(now);
  const text = (item.text || '').trim();
  const url = (item.url || '').trim();
  const link = url ? `<${url}>` : '';
  let fm;
  let body;
  if (item.type === 'article') {
    fm = frontmatter([
      ['type', 'article'], ['title', yq(title)], ['source', hostname(url) ? yq(hostname(url)) : ''], ['url', yq(url)],
      ['author', ''], ['published', ''], ['created', created], ['status', 'inbox'], ['topics', []], ['tags', []],
      ['ai_processed', 'false'],
    ]);
    body = [
      `# ${title}`, '## Resumen ejecutivo', 'Pendiente de procesar.', '## Ideas principales', '## Conceptos relevantes',
      '## Mi reflexión', text, '## Conexiones', '## Fuente original', link,
    ];
  } else if (item.type === 'idea') {
    fm = frontmatter([
      ['type', 'idea'], ['url', url ? yq(url) : undefined], ['created', created], ['status', 'inbox'],
      ['topics', []], ['tags', []],
    ]);
    body = [`# ${title}`, '## La idea', text, '## Por qué me interesa', '## Próximos pasos', '## Relacionado', link];
  } else {
    fm = frontmatter([
      ['type', 'note'], ['url', url ? yq(url) : undefined], ['created', created], ['status', 'inbox'],
      ['topics', []], ['tags', []],
    ]);
    body = [`# ${title}`, text, link];
  }
  return { title, content: `${fm}\n${body.filter(Boolean).join('\n\n')}\n` };
}

/** Ruta del fichero en la bóveda; n > 1 añade un sufijo si el nombre ya existe. */
export function notePath(type, name, n = 1) {
  return `${INBOX}/${TYPES[type].folder}/${n > 1 ? `${name} ${n}` : name}.md`;
}

/** Codifica cada segmento de la ruta para la URL de la API de GitHub (emojis, espacios…). */
export function encodePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

// Mensajes de commit con la convención de la bóveda (Conventional Commits + gitmoji).
const quoted = (title) => `"${(title.length > 60 ? title.slice(0, 57).trimEnd() + '...' : title).replace(/"/g, "'")}"`;
export const commitMessage = (title) => `docs(inbox):📝 capture ${quoted(title)}`;
export const markMessage = (title, scope, mark) => `docs(${scope}):📝 mark ${quoted(title)} as ${mark}`;

/** Base64 de un texto UTF-8 (btoa solo admite Latin-1). */
export function toBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Devuelve un mensaje de error para el usuario, o '' si la captura es válida. */
export function validate(item) {
  if (!TYPES[item.type]) return 'Elige Nota, Artículo o Idea.';
  if (!(item.title || '').trim()) return 'Escribe un título.';
  if (item.type === 'article' && !/^https?:\/\/\S+$/i.test((item.url || '').trim())) {
    return 'Un artículo necesita un enlace que empiece por http:// o https://.';
  }
  return '';
}
