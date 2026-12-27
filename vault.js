// Copia de la bóveda en el móvil: qué se descarga, cómo se lee y cómo se busca.
// Sin DOM ni almacenamiento propio (se le pasan `request` y `db`), para poder probarla.
import { encodePath, INBOX, markMessage, toBase64, TYPES } from './lib.js';
import { inline, plainText } from './markdown.js';
import { describe, GitHubError } from './sync.js';

const ARTICLES = `${INBOX}/Articles/`;
const READABLE = /^0[1-5] [^/]+\/.+\.md$/; // Sources, Knowledge, Projects, Reviews y Maps-of-Content
const CAPTURES = Object.values(TYPES).map(({ folder }) => `${INBOX}/${folder}/`); // para abrir las últimas capturas
const BY_TOPIC = /^0[1-3] /; // las carpetas de «Por temática.base»
const IMAGE = /^07 [^/]+\/.+\.(png|jpe?g|gif|webp|svg)$/i;
const FOR_THE_MAC = /^Pendiente de procesar en el Mac:\s*(.+)$/m; // lo escribe la Action de la bóveda
const ACTION_TIMEOUT = 60 * 60 * 1000; // lo máximo que puede durar esa Action
const WORDS_PER_MINUTE = 220;
// Temáticas de la bóveda, con el nombre y la portada que tienen en la web de la biblioteca.
export const TOPICS = {
  'AI-Technology': { cover: 'ai', name: 'IA y tecnología' },
  'Software-Engineering': { cover: 'software', name: 'Desarrollo de software' },
  'Business-Product': { cover: 'business', name: 'Negocio y producto' },
  Learning: { cover: 'learning', name: 'Libros y aprendizaje' },
  'Personal-Growth': { cover: 'growth', name: 'Desarrollo personal' },
  'Culture-General': { cover: 'culture', name: 'Cultura y curiosidades' },
};
const TYPE_COVERS = { article: 'article', book: 'article', video: 'article', idea: 'idea', project: 'idea' };

// --- Lectura de una nota --------------------------------------------------------
function scalar(value) {
  const quoted = value.match(/^"((?:[^"\\]|\\.)*)"$/);
  if (quoted) return quoted[1].replace(/\\(.)/g, '$1');
  const single = value.match(/^'((?:[^']|'')*)'$/);
  return single ? single[1].replace(/''/g, "'") : value;
}

/** Separa las propiedades YAML (texto y listas, lo que admite el esquema de la bóveda) del cuerpo. */
export function parseNote(path, source) {
  const text = source.replace(/\r\n?/g, '\n').normalize('NFC');
  const [head = '', yaml = ''] = text.match(/^---\n([^]*?\n)?---(?:\n|$)/) || [];
  const props = {};
  let key;
  for (const line of yaml.split('\n')) {
    const field = line.match(/^([\w-]+):\s*(.*?)\s*$/);
    const item = line.match(/^\s*-\s+(.*?)\s*$/);
    if (field) {
      key = field[1];
      const list = field[2].match(/^\[(.*)\]$/);
      props[key] = list ? list[1].split(',').map((x) => scalar(x.trim())).filter(Boolean) : scalar(field[2]);
    } else if (item && key) {
      props[key] = [...(Array.isArray(props[key]) ? props[key] : []), scalar(item[1])];
    }
  }
  const parts = path.normalize('NFC').split('/');
  return { path, name: parts.pop().replace(/\.md$/, ''), folder: parts.join('/'), props, body: text.slice(head.length) };
}

export const asList = (value) => [value ?? []].flat().filter(Boolean);
const byName = (a, b) => a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' });
const newestFirst = (a, b) => (b.props.created || '').localeCompare(a.props.created || '');

/** Nombre visible de una carpeta: sin el número y con el emoji aparte. */
export function folderLabel(folder) {
  const [, emoji = '', name] = folder.split('/').pop().match(/^(?:\d+ )?(?:(\p{Extended_Pictographic}\uFE0F?) )?(.+)$/u);
  return { emoji, name };
}

/** Igual que «Pendientes de revisar.base»: Claude pone `reviewed: false` y solo el usuario lo cambia. */
export const needsReview = ({ props }) => 'reviewed' in props && props.reviewed !== 'true';

/** Claude crea los conceptos en `draft` y solo el usuario los pasa a `active`, cuando los da por buenos. */
export const isDraft = ({ props }) => props.type === 'concept' && props.status === 'draft';

/** Portada de una nota: la de su primera temática y, si no tiene ninguna conocida, la de su tipo. */
export function noteCover({ name, props, body }) {
  const topic = asList(props.topics).find((t) => Object.hasOwn(TOPICS, t));
  const [, title] = body.match(/^# (.+)$/m) || [];
  return {
    key: topic ? TOPICS[topic].cover : TYPE_COVERS[props.type] || 'note',
    seed: title ? plainText(inline(title)).trim() : props.title || name, // igual que en la web, para que coincidan
  };
}

/** Minutos de lectura, sin contar las marcas de Markdown. */
export const readingTime = ({ body }) => Math.max(1, Math.round((body.match(/[\p{L}\p{N}][^\s|]*/gu) || []).length / WORDS_PER_MINUTE));

/** Prepara lo guardado en el móvil para navegar: notas, imágenes, artículos sin procesar, notas sin revisar y conceptos en borrador. */
export function openVault(records, { at = 0, images = {} } = {}) {
  const all = records.map(({ path, sha, text, since }) => ({ ...parseNote(path, text), sha, since }));
  const notes = all.filter((n) => READABLE.test(n.path)).sort(byName);
  const paths = new Map(all.map((n) => [n.path, n]));
  const names = new Map(notes.map((n) => [n.name.toLowerCase(), n]));
  const files = new Map(Object.entries(images).map(([path, sha]) => [path.normalize('NFC').split('/').pop().toLowerCase(), sha]));
  const clean = (target) => target.split('#')[0].trim().normalize('NFC').replace(/\.md$/, '').split('/').pop().toLowerCase();
  return {
    at,
    notes,
    articles: all.filter((n) => n.path.startsWith(ARTICLES) && n.props.status === 'inbox').sort(byName),
    toReview: notes.filter(needsReview).sort(newestFirst),
    drafts: notes.filter(isDraft).sort(newestFirst),
    find: (target) => names.get(clean(target)),
    // Al procesar una captura cambia de carpeta y casi siempre conserva el nombre.
    open: (path) => paths.get(path) || (path.startsWith(`${INBOX}/`) ? names.get(clean(path)) : undefined),
    image: (target) => files.get(clean(target)),
  };
}

/** Subcarpetas, con su número de notas, y notas que hay directamente en `folder` ('' es la raíz). */
export function listFolder(notes, folder) {
  const prefix = folder && `${folder}/`;
  const folders = new Map();
  for (const note of notes) {
    if (!`${note.folder}/`.startsWith(prefix) || note.folder === folder) continue;
    const path = prefix + note.folder.slice(prefix.length).split('/')[0];
    folders.set(path, (folders.get(path) || 0) + 1);
  }
  return {
    folders: [...folders].map(([path, count]) => ({ path, count, ...folderLabel(path) }))
      .sort((a, b) => (folder ? byName(a, b) : a.path.localeCompare(b.path))),
    notes: notes.filter((n) => n.folder === folder),
  };
}

/** Lo que muestra en Obsidian la vista de una temática de «Por temática.base»: sus notas agrupadas por tipo. */
export function notesByTopic(notes, topic) {
  const groups = new Map();
  for (const note of notes) {
    if (!BY_TOPIC.test(note.path) || !asList(note.props.topics).includes(topic)) continue;
    groups.set(note.props.type, [...(groups.get(note.props.type) || []), note]);
  }
  return groups;
}

/** Por qué sigue un artículo en el Inbox: `mac` indica que la Action ya no va a resolverlo sola. */
export function articleState({ body, props, since }, now = Date.now()) {
  const reason = body.match(FOR_THE_MAC)?.[1];
  if (reason) return { mac: true, reason };
  if (now - Date.parse(since || props.created) < ACTION_TIMEOUT) return { mac: false, reason: 'Recién capturado: la Action tarda unos minutos en procesarlo.' };
  return { mac: true, reason: 'La Action no ha podido procesarlo, por el cupo o por un error.' };
}

// --- Búsqueda -------------------------------------------------------------------
/** Minúsculas y sin acentos, con la misma longitud que el original para poder señalar lo encontrado. */
export const fold = (s) => s.replace(/[\u00C0-\u024F]/g, (c) => c.normalize('NFD')[0]).toLowerCase();

/** Trozos de `text`, con `hit: true` en los que coinciden con algún término. */
export function highlight(text, terms) {
  const folded = fold(text);
  const out = [];
  let from = 0;
  while (from < text.length) {
    const hits = terms.map((t) => [folded.indexOf(t, from), t.length]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const [at, length] = hits[0] || [text.length, 0];
    if (at > from) out.push({ text: text.slice(from, at), hit: false });
    if (length) out.push({ text: text.slice(at, at + length), hit: true });
    from = at + length;
  }
  return out;
}

function excerpt(note, terms) {
  const at = Math.min(...terms.map((t) => note.folded.body.indexOf(t)).filter((i) => i >= 0));
  if (at === Infinity) return [];
  const from = Math.max(0, at - 50);
  const start = from && Math.min(at, note.body.slice(from, at).search(/\s/) + from + 1); // que no empiece a mitad de palabra
  const end = at + 110;
  const text = note.body.slice(start, end).replace(/[*`]|!?\[\[|\]\]|^#+ /gm, '').replace(/\s+/g, ' ').trim();
  return highlight(`${start ? '…' : ''}${text}${end < note.body.length ? '…' : ''}`, terms);
}

/** Notas que contienen todas las palabras; primero las que las tienen en el título o en los alias. */
export function search(notes, query) {
  const terms = fold(query.normalize('NFC')).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const found = [];
  for (const note of notes) {
    note.folded ??= { names: fold([note.name, note.props.title, ...asList(note.props.aliases)].join('\n')), body: fold(note.body) };
    const { names, body } = note.folded;
    if (!terms.every((t) => names.includes(t) || body.includes(t))) continue;
    found.push({ note, score: terms.filter((t) => names.includes(t)).length, excerpt: excerpt(note, terms) });
  }
  return found.sort((a, b) => b.score - a.score || byName(a.note, b.note));
}

// --- Descarga -------------------------------------------------------------------
const RAW = { headers: { Accept: 'application/vnd.github.raw+json' } };

async function ask(request, path, options) {
  const res = await request(path, options);
  if (res.ok) return res;
  throw new GitHubError(res.status === 403 ? 'GitHub no deja leer la bóveda: el token no tiene permiso o ha hecho demasiadas peticiones.' : describe(res.status));
}

export async function downloadImage(sha, target, request) {
  const type = target.split('.').pop().toLowerCase().replace('jpg', 'jpeg').replace('svg', 'svg+xml');
  const res = await ask(request, `/git/blobs/${sha}`, RAW);
  return new Blob([await res.arrayBuffer()], { type: `image/${type}` });
}

/**
 * Pone la copia del móvil al día: descarga las notas nuevas o cambiadas y quita las que ya no están.
 * Cada nota se guarda al llegar, así que si se corta sigue donde se quedó.
 */
export async function pull({ request, branch, db, onProgress = () => {} }) {
  const { tree, truncated } = await (await ask(request, `/git/trees/${branch}?recursive=1`, { cache: 'no-cache' })).json();
  if (truncated) throw new GitHubError('La bóveda es demasiado grande para leerla desde el móvil.');
  const files = tree.filter((f) => f.type === 'blob');
  const wanted = files.filter((f) => READABLE.test(f.path) || (f.path.endsWith('.md') && CAPTURES.some((folder) => f.path.startsWith(folder))));
  const images = Object.fromEntries(files.filter((f) => IMAGE.test(f.path)).map((f) => [f.path, f.sha]));

  const saved = new Map((await db.all('notes')).map((n) => [n.path, n.sha]));
  const pending = wanted.filter((f) => saved.get(f.path) !== f.sha);
  const total = pending.length;
  let done = 0;
  let failure;

  async function worker() {
    for (let file; !failure && (file = pending.shift()); ) {
      const { path, sha } = file;
      const text = await (await ask(request, `/git/blobs/${sha}`, RAW)).text();
      const record = { path, sha, text };
      if (path.startsWith(ARTICLES)) { // cuándo llegó, para saber si la Action ya ha tenido tiempo
        const [last] = await (await ask(request, `/commits?sha=${branch}&path=${encodeURIComponent(path)}&per_page=1`)).json();
        record.since = last?.commit.committer.date || '';
      }
      await db.put('notes', record);
      onProgress(done += 1, total);
    }
  }
  await Promise.all(Array.from({ length: 6 }, () => worker().catch((e) => {
    failure ??= e;
  })));
  if (failure) throw failure;

  const paths = new Set(wanted.map((f) => f.path));
  for (const path of saved.keys()) if (!paths.has(path)) await db.remove('notes', path);
  const shas = new Set(Object.values(images));
  for (const sha of await db.keys('images')) if (!shas.has(sha)) await db.remove('images', sha);
  await db.put('meta', { at: Date.now(), images }, 'vault');
}

// --- Cambios en una nota --------------------------------------------------------
/** Lo único que la app cambia en una nota que ya existe: una propiedad, solo a este valor y solo si `applies`. */
export const CHANGES = {
  review: { key: 'reviewed', value: 'true', mark: 'reviewed', applies: needsReview },
  activate: { key: 'status', value: 'active', mark: 'active', applies: (note) => isDraft(note) && !needsReview(note) },
};

/** Pone `key: value` en una propiedad que ya existe y deja el resto del texto igual, carácter a carácter. */
export function setProperty(text, key, value) {
  const [head = ''] = text.match(/^---\r?\n[^]*?\r?\n---(?=\r?\n|$)/) || [];
  return head.replace(new RegExp(`^${key}:[^\\r\\n]*`, 'm'), `${key}: ${value}`) + text.slice(head.length);
}

/**
 * Hace uno de los `CHANGES` en GitHub y en la copia.
 * Se envía el `sha` de la versión leída: si la nota ha cambiado, GitHub rechaza el cambio.
 */
export async function changeNote({ request, branch, db }, { path, name }, { key, value, mark }) {
  const record = await db.get('notes', path);
  const text = setProperty(record.text, key, value);
  const scope = folderLabel(path.split('/')[0]).name.toLowerCase().split('-')[0];
  const body = JSON.stringify({ message: markMessage(name, scope, mark), content: toBase64(text), sha: record.sha, branch });
  const res = await request(`/contents/${encodePath(path)}`, { method: 'PUT', body });
  if (res.status === 409) throw new GitHubError('La bóveda acaba de cambiar en GitHub. Inténtalo de nuevo.');
  if (!res.ok) throw new GitHubError(describe(res.status));
  const { content } = await res.json();
  await db.put('notes', { ...record, text, sha: content.sha });
}
