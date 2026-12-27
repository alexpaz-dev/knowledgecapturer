import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cover } from '../covers.js';
import { noteCover, parseNote, readingTime, TOPICS } from '../vault.js';

const KEYS = [...Object.values(TOPICS).map((t) => t.cover), 'note', 'article', 'idea'];
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);

test('todas las portadas se dibujan en los formatos que usa la app, siempre igual para el mismo título', () => {
  for (const key of KEYS) {
    for (const [w, h] of [[40, 25], [26, 26]]) {
      const drawing = cover(key, 'Pan de oro', w, h);
      assert.deepEqual(drawing, cover(key, 'Pan de oro', w, h));
      assert.ok(drawing.paths.length > 3, key);
      for (const [color, d] of drawing.paths) {
        assert.match(color, /^[LSMDKAT]$/);
        assert.match(d, /^(M\d+ \d+h\d+v1h-\d+z)+$/);
      }
    }
    assert.notDeepEqual(cover(key, 'Pan de oro'), cover(key, 'Lapislázuli'), key);
  }
});

test('las portadas de las temáticas son las de la web: si esto falla, las dos apps ya no coinciden', () => {
  assert.equal(digest(Object.values(TOPICS).map((t) => cover(t.cover, 'Pan de oro').paths)), '2bfe78e64c80');
});

test('la portada sale de la primera temática conocida y del título; sin temática, del tipo', () => {
  const at = (yaml, body = '') => noteCover(parseNote('02 🧠 Knowledge/Nombre.md', `---\n${yaml}\n---\n${body}`));
  assert.deepEqual(at('type: concept\ntopics: [Otra, Learning, AI-Technology]', '\n# Un **título** con [[Nota|enlace]]\n'), { key: 'learning', seed: 'Un título con enlace' });
  assert.deepEqual(at('type: book\ntitle: "Título"'), { key: 'article', seed: 'Título' });
  assert.deepEqual(at('type: project\ntopics: [Otra]'), { key: 'idea', seed: 'Nombre' });
  assert.deepEqual(at('type: digest\ntopics: [toString]'), { key: 'note', seed: 'Nombre' });
});

test('los minutos de lectura no bajan de uno ni cuentan las marcas', () => {
  assert.equal(readingTime({ body: '' }), 1);
  assert.equal(readingTime({ body: '- palabra\n'.repeat(660) }), 3);
});
