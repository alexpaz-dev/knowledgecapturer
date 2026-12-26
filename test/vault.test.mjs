import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  articleState, changeNote, CHANGES, folderLabel, highlight, listFolder, notesByTopic, openVault, parseNote, pull, search, setProperty,
} from '../vault.js';
import { GitHubError } from '../sync.js';

const note = (path, props = '', body = '') => ({ path, sha: path, text: `---\n${props}\n---\n${body}` });
const RECORDS = [
  note('01 📚 Sources/News/En primera fila.md', 'type: article\ntopics:\n  - AI-Technology\ntitle: "Título: \\"original\\""', '# En primera fila\n\nHabla de la **supercomputación** en España.'),
  note('02 🧠 Knowledge/🤖 AI-Technology/Guardarraíl.md', 'type: concept\ntopics: [AI-Technology, Learning]\naliases:\n  - guardrail', 'Límite para un agente.'),
  note('02 🧠 Knowledge/🎓 Learning/Año 10.md', 'type: note\ntopics:\n  - Learning', 'Nada'),
  note('02 🧠 Knowledge/🎓 Learning/Año 9.md', 'type: note\ntopics:\n  - Learning', 'Nada'),
  note('05 🗺️ Maps-of-Content/IA.md', 'type: moc\ntopics:\n  - AI-Technology', 'Mapa'),
  note('00 📥 Inbox/Articles/Pendiente.md', 'type: article\ncreated: 2026-12-20\nstatus: inbox', '## Resumen ejecutivo\n\nPendiente de procesar.'),
  note('00 📥 Inbox/Articles/Ya procesado.md', 'type: article\nstatus: processed', ''),
];
const vault = openVault(RECORDS, { at: 5, images: { '07 📎 Attachments/Foto 01.PNG': 'abc' } });

test('parseNote lee las propiedades del esquema y separa el cuerpo', () => {
  const n = parseNote('01 📚 Sources/News/A.md', '---\ntype: article\ntitle: "A: \\"b\\""\nauthor:\nurl: https://x.es/?a=1#b\naliases: []\nsources:\n  - "[[B]]"\n  - \'c\'\n---\n\n# A\n\n---\nfin');
  assert.deepEqual(n.props, { type: 'article', title: 'A: "b"', author: '', url: 'https://x.es/?a=1#b', aliases: [], sources: ['[[B]]', 'c'] });
  assert.equal(n.body, '\n# A\n\n---\nfin');
  assert.equal(n.name, 'A');
  assert.equal(n.folder, '01 📚 Sources/News');
  assert.deepEqual(parseNote('04 🔁 Reviews/Sin.md', '# Sin\n\n---\na: b\n---').props, {});
});

test('solo se leen las cinco carpetas; del Inbox, los artículos sin procesar', () => {
  assert.equal(vault.notes.length, 5);
  assert.deepEqual(vault.articles.map((a) => a.name), ['Pendiente']);
});

test('los enlaces encuentran la nota por nombre, ruta o sección, y las imágenes su sha', () => {
  assert.equal(vault.find('guardarraíl#Definición').name, 'Guardarraíl');
  assert.equal(vault.find('02 🧠 Knowledge/🎓 Learning/Año 9.md').name, 'Año 9');
  assert.equal(vault.find('Pendiente'), undefined);
  assert.equal(vault.image('Foto 01.png'), 'abc');
});

test('una captura se abre en el Inbox o, si ya se ha procesado, en su nueva carpeta', () => {
  assert.equal(vault.open('00 📥 Inbox/Articles/Pendiente.md').name, 'Pendiente');
  assert.equal(vault.open('00 📥 Inbox/Articles/En primera fila.md').folder, '01 📚 Sources/News');
  assert.equal(vault.open('01 📚 Sources/Books/En primera fila.md'), undefined); // solo vale para capturas
  assert.equal(vault.open('00 📥 Inbox/Ideas/No existe.md'), undefined);
});

test('carpetas con su recuento y notas en orden natural', () => {
  const root = listFolder(vault.notes, '');
  assert.deepEqual(root.folders.map((f) => [f.emoji, f.name, f.count]), [['📚', 'Sources', 1], ['🧠', 'Knowledge', 3], ['🗺️', 'Maps-of-Content', 1]]);
  assert.deepEqual(listFolder(vault.notes, '02 🧠 Knowledge').folders.map((f) => f.name), ['AI-Technology', 'Learning']);
  assert.deepEqual(listFolder(vault.notes, '02 🧠 Knowledge/🎓 Learning').notes.map((n) => n.name), ['Año 9', 'Año 10']);
  assert.deepEqual(folderLabel('01 📚 Sources/News'), { emoji: '', name: 'News' });
});

test('la vista de una temática agrupa por tipo y no incluye los mapas', () => {
  const groups = notesByTopic(vault.notes, 'AI-Technology');
  assert.deepEqual([...groups].map(([type, notes]) => [type, notes.map((n) => n.name)]), [['article', ['En primera fila']], ['concept', ['Guardarraíl']]]);
});

test('buscar no distingue acentos, exige todas las palabras y pone antes los títulos y alias', () => {
  assert.deepEqual(search(vault.notes, 'supercomputacion espana').map((r) => r.note.name), ['En primera fila']);
  assert.deepEqual(search(vault.notes, 'GUARDRAIL').map((r) => r.note.name), ['Guardarraíl']);
  assert.deepEqual(search(vault.notes, 'original').map((r) => r.note.name), ['En primera fila']);
  assert.deepEqual(search(vault.notes, 'agente supercomputación'), []);
  assert.deepEqual(search(vault.notes, '  '), []);
  const [{ excerpt }] = search(vault.notes, 'supercomputacion');
  assert.equal(excerpt.find((x) => x.hit).text, 'supercomputación');
  const long = parseNote('a/b.md', `${'palabras '.repeat(20)}aguja en un pajar`);
  assert.equal(search([long], 'aguja')[0].excerpt[0].text.slice(0, 9), '…palabras');
  const short = parseNote('a/b.md', '# Título\n\nVer [[Otra]] y **aguja**.\n\n![[Por temática.base#Arte]]\n');
  assert.equal(search([short], 'aguja')[0].excerpt.map((x) => x.text).join(''), 'Título Ver Otra y aguja. Por temática.base#Arte');
  assert.deepEqual(highlight('Aña a', ['a']).filter((x) => x.hit).map((x) => x.text), ['A', 'a', 'a']);
});

test('un artículo sin procesar es para el Mac si la Action lo dice o ha pasado una hora', () => {
  const [article] = vault.articles;
  const now = Date.parse('2026-12-24T12:00:00Z');
  assert.equal(articleState({ ...article, since: '2026-12-24T11:50:00Z' }, now).mac, false);
  assert.equal(articleState({ ...article, since: '2026-12-24T10:50:00Z' }, now).mac, true);
  assert.equal(articleState(article, now).mac, true); // sin fecha del commit, cuenta la de la nota
  const marked = { ...article, since: '2026-12-24T11:59:00Z', body: 'Pendiente de procesar en el Mac: muro de suscripción.\n' };
  assert.deepEqual(articleState(marked, now), { mac: true, reason: 'muro de suscripción.' });
});

// --- Descarga ---
function fakeDb(notes = []) {
  const stores = { notes: new Map(notes.map((n) => [n.path, n])), images: new Map([['vieja', 1], ['abc', 1]]), meta: new Map() };
  return {
    stores,
    all: async (s) => [...stores[s].values()],
    get: async (s, key) => stores[s].get(key),
    keys: async (s) => [...stores[s].keys()],
    put: async (s, value, key) => stores[s].set(key ?? value.path, value),
    remove: async (s, key) => stores[s].delete(key),
  };
}

function fakeGitHub(files, { fail } = {}) {
  const calls = [];
  const request = async (path) => {
    calls.push(path);
    if (fail?.(path)) return new Response('', { status: 401 });
    if (path.startsWith('/git/trees/')) return Response.json({ truncated: false, tree: Object.entries(files).map(([p, sha]) => ({ path: p, sha, type: 'blob' })) });
    if (path.startsWith('/commits')) return Response.json([{ commit: { committer: { date: '2026-12-24T10:00:00Z' } } }]);
    return new Response(`texto de ${path.split('/').pop()}`);
  };
  return { request, calls };
}

const FILES = {
  '01 📚 Sources/News/A.md': 'a2',
  '02 🧠 Knowledge/B.md': 'b1',
  '00 📥 Inbox/Articles/C.md': 'c1',
  '00 📥 Inbox/Ideas/D.md': 'd1',
  '00 📥 Inbox/Daily/2026-12-24.md': 'i1',
  '06 🧩 Templates/E.md': 'e1',
  '99 ⚙️ System/F.md': 'f1',
  '.obsidian/app.json': 'g1',
  '05 🗺️ Maps-of-Content/Por tipo.base': 'h1',
  '07 📎 Attachments/Foto.png': 'abc',
};

test('pull descarga solo lo nuevo o cambiado, borra lo que ya no está y apunta las imágenes', async () => {
  const db = fakeDb([{ path: '01 📚 Sources/News/A.md', sha: 'a1' }, { path: '02 🧠 Knowledge/B.md', sha: 'b1' }, { path: '02 🧠 Knowledge/Vieja.md', sha: 'v1' }]);
  const { request, calls } = fakeGitHub(FILES);
  await pull({ request, branch: 'main', db });
  assert.deepEqual([...db.stores.notes.keys()].sort(), ['00 📥 Inbox/Articles/C.md', '00 📥 Inbox/Ideas/D.md', '01 📚 Sources/News/A.md', '02 🧠 Knowledge/B.md']);
  assert.equal(db.stores.notes.get('01 📚 Sources/News/A.md').text, 'texto de a2');
  assert.equal(db.stores.notes.get('00 📥 Inbox/Articles/C.md').since, '2026-12-24T10:00:00Z');
  assert.deepEqual(calls.filter((c) => c.includes('/blobs/')).sort(), ['/git/blobs/a2', '/git/blobs/c1', '/git/blobs/d1']);
  assert.deepEqual(db.stores.meta.get('vault').images, { '07 📎 Attachments/Foto.png': 'abc' });
  assert.deepEqual([...db.stores.images.keys()], ['abc']);
  calls.length = 0;
  await pull({ request, branch: 'main', db });
  assert.deepEqual(calls, ['/git/trees/main?recursive=1']);
});

test('si la descarga falla a medias, lo guardado se conserva y no se borra nada', async () => {
  const db = fakeDb([{ path: '02 🧠 Knowledge/Vieja.md', sha: 'v1' }]);
  const { request } = fakeGitHub(FILES, { fail: (path) => path.endsWith('b1') });
  await assert.rejects(pull({ request, branch: 'main', db }), GitHubError);
  assert.ok(db.stores.notes.has('02 🧠 Knowledge/Vieja.md'));
  assert.equal(db.stores.meta.size, 0);
});

// --- Revisión ---
test('setProperty solo cambia esa propiedad y conserva el resto carácter a carácter', () => {
  const text = '---\r\ntype: article\r\nreviewed: false\r\ntags: []\r\n---\r\n# A\r\n\r\nreviewed: false\r\n\r\n---\r\nfin  ';
  assert.equal(setProperty(text, 'reviewed', 'true'), text.replace('reviewed: false', 'reviewed: true'));
  assert.equal(setProperty('---\nreviewed:\n---\n', 'reviewed', 'true'), '---\nreviewed: true\n---\n');
  assert.equal(setProperty('# Sin propiedades\n\nreviewed: false\n', 'reviewed', 'true'), '# Sin propiedades\n\nreviewed: false\n');
  assert.equal(setProperty('---\nold-status: draft\nstatus: draft\n---\nstatus: draft', 'status', 'active'), '---\nold-status: draft\nstatus: active\n---\nstatus: draft');
});

test('pendientes de revisar: las que tienen `reviewed` sin marcar, primero las más nuevas', () => {
  const { toReview } = openVault([
    note('01 📚 Sources/A.md', 'created: 2026-12-20\nreviewed: false'), note('02 🧠 Knowledge/B.md', 'created: 2026-12-24\nreviewed:'),
    note('02 🧠 Knowledge/C.md', 'created: 2026-12-25\nreviewed: true'), note('02 🧠 Knowledge/D.md', 'created: 2026-12-25'),
    note('00 📥 Inbox/Articles/E.md', 'reviewed: false'),
  ]);
  assert.deepEqual(toReview.map((n) => n.name), ['B', 'A']);
});

test('conceptos en borrador: solo conceptos en `draft`, revisados o no, primero los más nuevos', () => {
  const { drafts } = openVault([
    note('02 🧠 Knowledge/A.md', 'type: concept\ncreated: 2026-12-20\nstatus: draft\nreviewed: true'),
    note('02 🧠 Knowledge/B.md', 'type: concept\ncreated: 2026-12-24\nstatus: draft\nreviewed: false'),
    note('02 🧠 Knowledge/C.md', 'type: concept\ncreated: 2026-12-25\nstatus: active'),
    note('04 🔁 Reviews/Weekly/2026-W52.md', 'type: digest\ncreated: 2026-12-25\nstatus: draft'), // el informe se cierra solo
  ]);
  assert.deepEqual(drafts.map((n) => n.name), ['B', 'A']);
});

test('un concepto en borrador se revisa primero y después puede pasar a vigente', () => {
  const available = (props) => Object.keys(CHANGES).filter((name) => CHANGES[name].applies(parseNote('02 🧠 Knowledge/A.md', `---\n${props}\n---\n`)));
  assert.deepEqual(available('type: concept\nstatus: draft\nreviewed: false'), ['review']);
  assert.deepEqual(available('type: concept\nstatus: draft\nreviewed: true'), ['activate']);
  assert.deepEqual(available('type: concept\nstatus: draft'), ['activate']);
  assert.deepEqual(available('type: concept\nstatus: active\nreviewed: false'), ['review']); // ampliado por Claude
  for (const props of ['type: concept\nstatus: active\nreviewed: true', 'type: concept\nstatus: archived', 'type: digest\nstatus: draft\nreviewed: true']) assert.deepEqual(available(props), []);
});

test('changeNote sube la nota con el sha que se ha leído y actualiza la copia', async () => {
  const path = '05 🗺️ Maps-of-Content/IA.md';
  const text = '---\nstatus: draft\nreviewed: false\n---\n# IA ñ 🧠\n';
  for (const [change, expected, message] of [
    ['review', text.replace('false', 'true'), 'docs(maps):📝 mark "IA" as reviewed'],
    ['activate', text.replace('draft', 'active'), 'docs(maps):📝 mark "IA" as active'],
  ]) {
    const db = fakeDb([{ path, sha: 'v1', text }]);
    let sent;
    const request = async (url, { method, body }) => {
      sent = { url, method, ...JSON.parse(body) };
      return Response.json({ content: { sha: 'v2' } });
    };
    await changeNote({ request, branch: 'main', db }, { path, name: 'IA' }, CHANGES[change]);
    assert.equal(decodeURIComponent(sent.url), `/contents/${path}`);
    assert.deepEqual([sent.method, sent.sha, sent.branch, sent.message], ['PUT', 'v1', 'main', message]);
    assert.equal(Buffer.from(sent.content, 'base64').toString(), expected);
    assert.deepEqual(db.stores.notes.get(path), { path, sha: 'v2', text: expected });
  }
});

test('si GitHub rechaza el cambio, la copia no cambia', async () => {
  const record = { path: '01 📚 Sources/A.md', sha: 'v1', text: '---\nreviewed: false\n---\n' };
  for (const [status, message] of [[409, /acaba de cambiar/], [403, /permiso de escritura/]]) {
    const db = fakeDb([record]);
    const request = async () => new Response('{}', { status });
    await assert.rejects(changeNote({ request, branch: 'main', db }, { ...record, name: 'A' }, CHANGES.review), message);
    assert.deepEqual(db.stores.notes.get(record.path), record);
  }
});
