import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNote, toBase64 } from '../lib.js';
import { createSync, GitHubError, upload } from '../sync.js';

const item = (title, extra = {}) => ({ id: title, type: 'note', title, url: '', text: '', createdAt: '2026-12-24T10:00:00Z', ...extra });
const reply = (status, data = {}) => ({ status, ok: status < 300, json: async () => data });

/** Repositorio simulado: guarda los ficheros y responde como la API de contenidos de GitHub. */
function fakeRepo(files = {}) {
  return {
    files,
    async request(url, { method = 'GET', body } = {}) {
      const path = decodeURIComponent(url.replace('/contents/', '').split('?')[0]);
      if (method === 'GET') return path in files ? reply(200, { content: files[path].replace(/(.{60})/g, '$1\n'), html_url: path }) : reply(404);
      if (path in files) return reply(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' });
      files[path] = JSON.parse(body).content;
      return reply(201, { content: { html_url: path } });
    },
  };
}

/** Cola en memoria con un `send` a medida. */
function fakeQueue(items, send) {
  const state = { queue: items, uploaded: [] };
  const syncer = createSync({
    queue: () => state.queue,
    updateQueue: (fn) => { state.queue = fn(state.queue); },
    ready: () => true,
    send,
    onUploaded: (x) => state.uploaded.push(x.id),
    onChange: () => {},
  });
  return { state, syncer };
}

test('upload añade « 2» si el nombre lo tiene otra nota', async () => {
  const repo = fakeRepo({ '00 📥 Inbox/Quick-Notes/A.md': toBase64('otra nota') });
  const { path } = await upload(item('A'), { request: repo.request, branch: 'main' });
  assert.equal(path, '00 📥 Inbox/Quick-Notes/A 2.md');
});

test('upload no duplica la captura si se perdió la respuesta de GitHub', async () => {
  const repo = fakeRepo();
  let lost = false;
  const request = async (...args) => {
    const res = await repo.request(...args);
    if (lost) return res;
    lost = true;
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(upload(item('Año nuevo'), { request, branch: 'main' }), TypeError);
  const { path } = await upload(item('Año nuevo'), { request, branch: 'main' });
  assert.equal(path, '00 📥 Inbox/Quick-Notes/Año nuevo.md');
  assert.deepEqual(Object.keys(repo.files), [path]);
  assert.equal(repo.files[path], toBase64(buildNote(item('Año nuevo'), new Date('2026-12-24T10:00:00Z')).content));
});

test('upload explica por qué GitHub rechaza la captura', async () => {
  const send = (status, data) => upload(item('A'), { request: async () => reply(status, data), branch: 'main' });
  await assert.rejects(send(401), /token no es válido/);
  await assert.rejects(send(422, { message: 'path malformed' }), /path malformed/);
});

test('sync sube también lo que se guarda mientras sube', async () => {
  const { state, syncer } = fakeQueue([item('A')], async (x) => {
    if (x.id === 'A') state.queue = [...state.queue, item('B')];
  });
  const first = syncer.sync();
  assert.equal(syncer.busy, true);
  assert.equal(syncer.sync(), first);
  await first;
  assert.deepEqual(state.uploaded, ['A', 'B']);
  assert.deepEqual(state.queue, []);
  assert.equal(syncer.busy, false);
});

test('sync sigue con las demás si GitHub rechaza una, y se para sin conexión', async () => {
  const rejected = fakeQueue([item('mala'), item('buena')], async (x) => {
    if (x.id === 'mala') throw new GitHubError('no vale');
  });
  await rejected.syncer.sync();
  assert.deepEqual(rejected.state.uploaded, ['buena']);
  assert.deepEqual(rejected.state.queue.map((x) => x.error), ['no vale']);

  let calls = 0;
  const offline = fakeQueue([item('A'), item('B')], async () => { calls += 1; throw new TypeError('Failed to fetch'); });
  await offline.syncer.sync();
  assert.equal(calls, 1);
  assert.equal(offline.state.queue.length, 2);
});
