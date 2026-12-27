// Sección «Bóveda»: navegar por las carpetas, buscar y leer las notas guardadas en el móvil.
// En una nota solo cambia dos marcas: si está revisada y, en un concepto, si pasa de borrador a vigente.
import { $, coverRow, drawing, el, icon } from './dom.js';
import * as db from './db.js';
import { encodePath, INBOX } from './lib.js';
import { inline, parse, safeUrl } from './markdown.js';
import { GitHubError } from './sync.js';
import {
  articleState, asList, changeNote, CHANGES, downloadImage, folderLabel, listFolder, needsReview, noteCover, notesByTopic, openVault, pull,
  readingTime, search, TOPICS,
} from './vault.js';

const REFRESH_AFTER = 5 * 60 * 1000;
const STRIP = 8; // notas por revisar que se ven en la portada; el resto, en su lista
// Listas que no son carpetas, por su dirección: `#boveda/revisar`.
const LISTS = {
  revisar: { title: 'Pendientes de revisar', notes: (vault) => vault.toReview, empty: 'No queda ninguna nota por revisar.' },
  borradores: {
    title: 'Conceptos en borrador', notes: (vault) => vault.drafts, empty: 'No queda ningún concepto en borrador.',
    flag: (note) => (needsReview(note) ? 'Por revisar' : ''), // esos hay que revisarlos antes de pasarlos a vigentes
  },
};
const ACTIONS = { // los `CHANGES` de vault.js, tal como se ven en la nota
  review: { label: 'Marcar como revisada', done: 'marcada como revisada' },
  activate: { label: 'Pasar a vigente', done: 'pasa a estar vigente' },
};
const LABELS = {
  type: 'Tipo', title: 'Título original', author: 'Autor', source: 'Medio', url: 'Enlace', published: 'Publicada', created: 'Creada',
  period: 'Periodo', status: 'Estado', topics: 'Temática', tags: 'Etiquetas', aliases: 'Alias', sources: 'Fuentes', related: 'Relacionadas',
  sources_reviewed: 'Fuentes revisadas', ai_processed: 'Procesada por Claude', reviewed: 'Revisada',
};
const VALUES = {
  type: {
    article: 'Artículo', book: 'Libro', video: 'Vídeo', concept: 'Concepto', note: 'Apunte', collection: 'Colección',
    idea: 'Idea', project: 'Proyecto', digest: 'Informe', moc: 'Mapa de contenido',
  },
  status: {
    inbox: 'Sin procesar', processed: 'Procesada', draft: 'Borrador', active: 'Vigente', exploring: 'En exploración',
    paused: 'En pausa', done: 'Terminado', final: 'Cerrado', archived: 'Archivada',
  },
  ai_processed: { true: 'Sí', false: 'No' },
  reviewed: { true: 'Sí', false: 'Pendiente' },
  topics: Object.fromEntries(Object.entries(TOPICS).map(([id, { name }]) => [id, name])),
};

const valueName = (key, value) => VALUES[key]?.[value] || value;
export const noteHash = (path) => `#boveda/${encodePath(path)}`;
const noteLink = (note, ...content) => el('a', { href: noteHash(note.path) }, ...(content.length ? content : [note.name]));

/** `say` muestra un aviso y `onChange` se llama cada vez que cambia la copia de la bóveda. */
export function createReader({ request, branch, ready, say, onChange }) {
  let vault = null;
  let path = '';
  let running = null;
  let lastTry = 0;
  let problem = ''; // por qué falló la última actualización
  let objectUrls = [];

  // --- Notas ------------------------------------------------------------------
  function toDom(node, title) {
    if (typeof node === 'string') return node;
    const { tag, attrs, children } = node;
    const content = () => children.map((c) => toDom(c, title));
    if (tag === 'a') return el('a', { href: attrs.href, target: '_blank', rel: 'noopener noreferrer' }, ...content());
    if (tag === 'wiki') return wiki(attrs.target, content());
    if (tag === 'embed') return embed(attrs.target, content());
    if (tag === 'table') return el('div', { className: 'scroll', tabIndex: 0 }, el('table', {}, ...content()));
    // El título de la nota es el h2 de la página: sus secciones empiezan en h3.
    if (/^h\d$/.test(tag)) return el(`h${Math.min(6, Math.max(3, Number(tag[1]) + 1))}`, {}, ...content());
    return el(tag, attrs, ...content());
  }

  function wiki(target, content) {
    const note = vault.find(target);
    return note ? noteLink(note, ...content) : el('span', { className: 'missing', title: 'Esta nota no está entre las que se leen en el móvil' }, ...content);
  }

  function embed(target, content) {
    const sha = vault.image(target);
    if (sha) return picture(sha, target);
    const [file, view] = target.split('#');
    if (file.endsWith('.base') && view) {
      const groups = notesByTopic(vault.notes, view);
      if (groups.size) return el('div', {}, ...[...groups].flatMap(([type, notes]) => [el('h4', { textContent: `${valueName('type', type)} (${notes.length})` }), noteList(notes)]));
    }
    return wiki(target, content);
  }

  /** La imagen se descarga al acercarse a ella y queda guardada para leerla sin conexión. */
  function picture(sha, target) {
    const figure = el('span', { className: 'picture', textContent: 'Cargando imagen…' });
    new IntersectionObserver(async ([entry], observer) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        let blob = await db.get('images', sha);
        if (!blob) {
          blob = await downloadImage(sha, target, request);
          await db.put('images', blob, sha).catch(() => {}); // sin espacio se ve igual, pero no se guarda
        }
        if (!figure.isConnected) return;
        const src = URL.createObjectURL(blob);
        objectUrls.push(src);
        figure.replaceChildren(el('img', { src, alt: target.replace(/\.\w+$/, '') }));
      } catch {
        figure.textContent = `No se puede descargar la imagen «${target}» sin conexión.`;
      }
    }, { rootMargin: '600px' }).observe(figure);
    return figure;
  }

  function propertyValue(key, value) {
    return asList(value).flatMap((v, i) => [
      i ? ', ' : '',
      ...(v.includes('[[') || safeUrl(v) ? inline(safeUrl(v) ? `<${v}>` : v).map((n) => toDom(n)) : [valueName(key, v)]),
    ]);
  }

  /** El frontmatter como ficha plegada. */
  function card({ props }) {
    const rows = Object.entries(props).filter(([, value]) => asList(value).length);
    if (!rows.length) return '';
    return el('details', { className: 'card' },
      el('summary', { textContent: 'Ficha de la nota' }),
      el('dl', {}, ...rows.flatMap(([key, value]) => [el('dt', { textContent: LABELS[key] || key }), el('dd', {}, ...propertyValue(key, value))])));
  }

  function notePage(note) {
    const content = parse(note.body);
    const heading = content[0]?.tag === 'h1' ? content.shift().children : [note.name];
    const { key, seed } = noteCover(note);
    const facts = [valueName('type', note.props.type), ...asList(note.props.topics).map((t) => valueName('topics', t)), `${readingTime(note)} min`];
    $('vault-page').dataset.t = key;
    return [
      drawing(key, seed),
      el('div', { className: 'band' }, crumbs(note.folder), el('h2', {}, ...heading.map((n) => toDom(n))),
        el('p', { className: 'facts' }, ...facts.filter(Boolean).map((textContent) => el('span', { textContent })))),
      card(note),
      el('div', { className: 'prose' }, ...content.map((n) => toDom(n))),
      changeForm(note),
    ];
  }

  // --- Cambios en la nota -----------------------------------------------------
  function changeForm(note) {
    const change = Object.keys(CHANGES).find((name) => CHANGES[name].applies(note));
    if (!change || !ready()) return '';
    const button = el('button', { type: 'button', className: 'primary', textContent: ACTIONS[change].label, onclick: () => apply(change, note, button) });
    return el('div', { className: 'change' }, button, el('p', { className: 'result', role: 'status' }));
  }

  async function apply(change, note, button) {
    const { key, value } = CHANGES[change];
    const here = path;
    const tell = (message, kind = 'info') => {
      if (path !== here) return;
      const result = $('vault-page').querySelector('.change .result');
      if (result) Object.assign(result, { textContent: message }).dataset.kind = kind;
      else say(message, kind); // al releerla, la nota ya no tiene botón
    };
    button.disabled = true;
    tell('Guardando…');
    await refresh(); // así no se cambia una versión distinta de la que se ha leído
    const now = vault.open(note.path);
    const done = now?.props[key] === value; // ya se había hecho en el Mac
    if (problem) tell(problem, 'error');
    else if (now?.sha !== note.sha && !done) tell('La nota ha cambiado en GitHub. Léela otra vez antes de marcarla.', 'warn');
    else {
      try {
        if (!done) await changeNote({ request, branch, db }, now, CHANGES[change]);
        await reload();
        say(`«${note.name}» ${ACTIONS[change].done}.`, 'ok');
      } catch (e) {
        tell(explain(e), 'error');
      }
    }
    button.disabled = false;
  }

  // --- Listas -----------------------------------------------------------------
  const typeName = (note) => valueName('type', note.props.type) || 'Nota';
  const noteRow = (note, flag, ...below) => coverRow({ ...noteCover(note), label: typeName(note), name: note.name, href: noteHash(note.path), flag }, ...below);
  const noteList = (notes, flag = () => '') => el('ul', { className: 'list' }, ...notes.map((n) => noteRow(n, flag(n))));

  const groupRow = (image, name, count, target) => el('li', {}, el('a', { href: noteHash(target) }, image,
    el('span', { textContent: name }), el('small', { textContent: count === 1 ? '1 nota' : `${count} notas` })));
  const folderRow = ({ emoji, name, count, path: target }) => groupRow(
    emoji ? el('span', { className: 'emoji', ariaHidden: 'true', textContent: emoji }) : icon('folder'), name, count, target);

  function folderPage(folder) {
    const { folders, notes } = listFolder(vault.notes, folder);
    return [
      ...(folders.length ? [el('ul', { className: 'folders' }, ...folders.map(folderRow))] : []),
      ...(notes.length ? [noteList(notes)] : []),
    ];
  }

  /** La portada: primero lo que falta por revisar, con sus dibujos, y después los borradores y las carpetas. */
  function homePage() {
    const { toReview, drafts } = vault;
    const cards = toReview.slice(0, STRIP).map((note) => {
      const { key, seed } = noteCover(note);
      const card = el('li', {}, drawing(key, seed), noteLink(note), el('small', { textContent: `${typeName(note)} · ${readingTime(note)} min` }));
      card.dataset.t = key;
      return card;
    });
    return [
      ...(cards.length ? [
        el('div', { className: 'heading' }, el('h3', { textContent: `${toReview.length} por revisar` }),
          ...(cards.length > 2 ? [el('a', { href: '#boveda/revisar', textContent: 'Ver todas', ariaLabel: 'Ver todas las notas por revisar' })] : [])),
        el('ul', { className: 'strip' }, ...cards),
      ] : []),
      el('div', { className: 'heading' }, el('h3', { textContent: 'Carpetas' })),
      el('ul', { className: 'folders' },
        ...(drafts.length ? [groupRow(icon('draft'), LISTS.borradores.title, drafts.length, 'borradores')] : []),
        ...listFolder(vault.notes, '').folders.map(folderRow)),
    ];
  }

  function crumbs(folder) {
    const parts = folder ? folder.split('/') : [];
    const links = parts.map((part, i) => {
      const textContent = folderLabel(part).name;
      // El Inbox no se puede recorrer: solo se abren sus notas desde las últimas capturas.
      return parts[0] === INBOX ? el('span', { textContent }) : el('a', { textContent, href: noteHash(parts.slice(0, i + 1).join('/')) });
    });
    return el('p', { className: 'crumbs' }, el('a', { href: '#boveda', textContent: 'Bóveda' }), ...links);
  }

  function searchResults() {
    const query = $('search').value.trim();
    if (!query) return homePage();
    const found = search(vault.notes, query);
    const count = found.length === 1 ? '1 nota encontrada' : `${found.length} notas encontradas`;
    return [
      el('p', { className: 'empty', textContent: found.length ? count : `Ninguna nota contiene «${query}».` }),
      el('ul', { className: 'list' }, ...found.map(({ note, excerpt }) => noteRow(note, '',
        el('p', { className: 'excerpt' }, ...(excerpt.length ? excerpt.map((x) => (x.hit ? el('mark', { textContent: x.text }) : x.text)) : [folderLabel(note.folder).name]))))),
    ];
  }

  /** Artículos que siguen en el Inbox, con el motivo de los que hay que procesar en el Mac. */
  function renderArticles() {
    const states = vault.articles.map((article) => ({ name: article.name, ...articleState(article) }));
    const mac = states.filter((s) => s.mac).length;
    $('articles').hidden = !states.length || Boolean($('search').value.trim());
    $('articles-title').textContent = states.length === 1 ? '1 artículo sin procesar' : `${states.length} artículos sin procesar`;
    $('articles-list').replaceChildren(...states.map(({ name, mac: forMac, reason }) => coverRow({ key: 'article', seed: name, label: 'Artículo', name },
      el('p', { className: 'excerpt' }, ...(forMac ? [el('strong', { textContent: 'Para el Mac: ' })] : []), ...inline(reason).map((n) => toDom(n))))));
    $('articles-mac').textContent = mac ? `${mac} para el Mac` : 'La Action se encarga de ellos.';
    $('articles-help').hidden = !mac;
  }

  // --- Página -----------------------------------------------------------------
  function render() {
    for (const url of objectUrls.splice(0)) URL.revokeObjectURL(url);
    $('vault-home').hidden = Boolean(path);
    delete $('vault-page').dataset.t; // solo las notas llevan color
    $('vault-page').hidden = !path;
    $('vault-empty').hidden = Boolean(vault.notes.length) || ready();
    $('search').disabled = !vault.notes.length;
    $('vault-refresh').hidden = !ready();
    renderArticles();
    if (!path) return $('vault-list').replaceChildren(...(vault.notes.length ? searchResults() : []));
    const note = vault.open(path);
    const list = LISTS[path];
    if (list) {
      const notes = list.notes(vault);
      if (notes.length) $('vault-page').replaceChildren(crumbs(''), el('h2', { textContent: list.title }), noteList(notes, list.flag));
      else notice(list.title, list.empty);
    } else if (note) $('vault-page').replaceChildren(...notePage(note));
    else if (isFolder()) $('vault-page').replaceChildren(crumbs(path.split('/').slice(0, -1).join('/')), el('h2', { textContent: folderLabel(path).name }), ...folderPage(path));
    else {
      notice('No encontrada', problem
        ? `${problem} Esta nota todavía no se ha descargado en el móvil.`
        : 'Esta nota ya no está en la bóveda, o ha cambiado de nombre o de carpeta.');
    }
  }

  const isFolder = () => vault.notes.some((n) => `${n.folder}/`.startsWith(`${path}/`));
  const notice = (title, text) => $('vault-page').replaceChildren(crumbs(''), el('h2', { textContent: title }), el('p', { className: 'empty', textContent: text }));

  function status(message, kind = 'info') {
    $('vault-status').textContent = message;
    $('vault-status').dataset.kind = kind;
  }

  const updated = () => (vault.at ? `Copia del ${new Date(vault.at).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}` : '');

  async function load() {
    const [records, meta] = await Promise.all([db.all('notes'), db.get('meta', 'vault')]);
    vault = openVault(records, meta);
  }

  /** Vuelve a leer la copia. Si se está leyendo una nota que no ha cambiado, la página no se toca. */
  async function reload() {
    const before = vault.open(path);
    await load();
    const now = vault.open(path);
    if (!before || now?.path !== before.path || now.sha !== before.sha) render();
    onChange();
  }

  function explain(error) {
    if (error instanceof GitHubError) return error.message;
    return error instanceof DOMException ? 'No se puede guardar la bóveda: quizá no queda espacio en el móvil.' : 'Sin conexión con GitHub.';
  }

  async function update() {
    let downloaded = 0;
    lastTry = Date.now();
    status('Buscando cambios…');
    $('vault-refresh').disabled = true;
    try {
      await pull({ request, branch, db, onProgress: (done, total) => {
        downloaded = done;
        status(`Descargando notas: ${done} de ${total}`);
      } });
      problem = '';
      await reload();
      status(updated());
    } catch (e) {
      problem = explain(e);
      if (downloaded) await reload(); // lo que llegó antes del fallo ya se puede leer
      status([problem, updated()].filter(Boolean).join(' '), e instanceof TypeError ? 'warn' : 'error');
    } finally {
      $('vault-refresh').disabled = false;
    }
  }

  function refresh() {
    if (!ready()) return Promise.resolve();
    running ??= update().finally(() => {
      running = null;
    });
    return running;
  }

  const isOld = () => Date.now() - Math.max(vault.at, lastTry) > REFRESH_AFTER;

  /** Para la lista de últimas capturas: deja lista la copia y la actualiza si tiene ya un rato. */
  async function prepare() {
    try {
      if (!vault) await load();
    } catch {
      return; // sin la copia, la lista sale igual pero sin señalar las que faltan por revisar
    }
    onChange();
    if (isOld()) refresh();
  }

  /** Muestra una carpeta o una nota ('' es la portada) y, si la copia tiene ya un rato, busca cambios. */
  async function show(target) {
    path = target;
    try {
      if (!vault) await load();
    } catch {
      return status('Este navegador no deja guardar la bóveda en el móvil.', 'error');
    }
    if (path && !LISTS[path] && !isFolder() && !vault.open(path) && ready()) { // una captura reciente puede no estar aún en la copia
      $('vault-home').hidden = true;
      $('vault-page').hidden = false;
      notice('Buscando la nota…', 'Se está actualizando la copia de la bóveda.');
      await refresh();
      if (path !== target) return; // mientras tanto se ha abierto otra
    }
    render();
    const title = path && $('vault-page').querySelector('h2');
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true }); // los lectores de pantalla siguen desde aquí
    }
    if (!running && !problem) status(updated());
    if (isOld()) refresh();
  }

  $('search').addEventListener('input', () => render());
  $('vault-refresh').addEventListener('click', refresh);
  return {
    show,
    refresh,
    prepare,
    needsReview: (target) => {
      const note = vault?.open(target);
      return Boolean(note && needsReview(note));
    },
  };
}
