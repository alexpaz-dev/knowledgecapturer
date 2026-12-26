import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNote, commitMessage, encodePath, markMessage, notePath, noteTitle, parseShare, safeName, toBase64, validate,
} from '../lib.js';

const NOW = new Date(2026, 11, 22, 10, 30); // 22-12-2026, hora local

test('parseShare saca el enlace del texto y propone Artículo', () => {
  const s = parseShare({ title: 'Agentes', text: 'Mira esto https://example.com/a?b=1).' });
  assert.equal(s.url, 'https://example.com/a?b=1');
  assert.equal(s.text, 'Mira esto');
  assert.equal(s.type, 'article');
});

test('parseShare sin enlace propone Nota y descarta el texto repetido', () => {
  assert.deepEqual(parseShare({ title: 'Hola', text: 'Hola' }), { title: 'Hola', text: '', url: '', type: 'note' });
});

test('parseShare respeta el parámetro url', () => {
  const s = parseShare({ title: 'T', text: 'comentario', url: 'https://a.com' });
  assert.equal(s.url, 'https://a.com');
  assert.equal(s.text, 'comentario');
});

test('safeName quita los caracteres que Obsidian no admite', () => {
  assert.equal(safeName('¿Qué es "esto"? A/B: C | D*E.'), 'Qué es “esto” A-B - C - D×E');
  assert.equal(safeName('x'.repeat(150)).length, 100);
});

test('noteTitle usa el título, el dominio o la primera línea', () => {
  assert.equal(noteTitle({ type: 'article', title: '', url: 'https://www.example.com/x' }), 'example.com');
  assert.equal(noteTitle({ type: 'note', title: '  Mi  título ', text: '' }), 'Mi título');
  assert.equal(noteTitle({ type: 'idea', title: '', text: '\nPrimera línea\nSegunda' }), 'Primera línea');
  assert.equal(noteTitle({ type: 'note', title: '', text: '' }, NOW), 'Captura 2026-12-22');
});

test('buildNote de artículo sigue la plantilla Article', () => {
  const { title, content } = buildNote(
    { type: 'article', title: 'The "future"', url: 'https://www.example.com/a', text: 'Para la charla' }, NOW);
  assert.equal(title, 'The "future"');
  assert.equal(content, [
    '---',
    'type: article',
    'title: "The \\"future\\""',
    'source: "example.com"',
    'url: "https://www.example.com/a"',
    'author:',
    'published:',
    'created: 2026-12-22',
    'status: inbox',
    'topics: []',
    'tags: []',
    'ai_processed: false',
    '---',
    '',
    '# The "future"',
    '',
    '## Resumen ejecutivo',
    '',
    'Pendiente de procesar.',
    '',
    '## Ideas principales',
    '',
    '## Conceptos relevantes',
    '',
    '## Mi reflexión',
    '',
    'Para la charla',
    '',
    '## Conexiones',
    '',
    '## Fuente original',
    '',
    '<https://www.example.com/a>',
    '',
  ].join('\n'));
});

test('buildNote de idea sigue la plantilla Idea e incluye el enlace si lo hay', () => {
  const { content } = buildNote({ type: 'idea', title: 'App', url: 'https://a.com', text: 'Una app' }, NOW);
  assert.match(content, /^---\ntype: idea\nurl: "https:\/\/a.com"\ncreated: 2026-12-22\nstatus: inbox\ntopics: \[\]\ntags: \[\]\n---\n/);
  assert.match(content, /## La idea\n\nUna app\n\n## Por qué me interesa\n\n## Próximos pasos\n\n## Relacionado\n\n<https:\/\/a.com>\n$/);
});

test('buildNote de nota usa type note y status inbox', () => {
  const { content } = buildNote({ type: 'note', title: '', url: '', text: 'Comprar café' }, NOW);
  assert.equal(content, '---\ntype: note\ncreated: 2026-12-22\nstatus: inbox\ntopics: []\ntags: []\n---\n\n# Comprar café\n\nComprar café\n');
});

test('notePath y encodePath construyen la ruta del Inbox', () => {
  const path = notePath('article', 'Hola mundo', 2);
  assert.equal(path, '00 📥 Inbox/Articles/Hola mundo 2.md');
  assert.equal(encodePath(path), '00%20%F0%9F%93%A5%20Inbox/Articles/Hola%20mundo%202.md');
});

test('commitMessage sigue la convención y acorta títulos largos', () => {
  assert.equal(commitMessage('Hola "mundo"'), 'docs(inbox):📝 capture "Hola \'mundo\'"');
  assert.ok(commitMessage('x'.repeat(80)).endsWith('..."'));
  assert.equal(markMessage('Año "nuevo"', 'sources', 'reviewed'), 'docs(sources):📝 mark "Año \'nuevo\'" as reviewed');
});

test('toBase64 conserva UTF-8', () => {
  const text = 'Inbox 📥 — ñandú';
  assert.equal(Buffer.from(toBase64(text), 'base64').toString('utf8'), text);
});

test('validate exige tipo y título siempre, y enlace en los artículos', () => {
  assert.equal(validate({ type: '', title: 'x' }), 'Elige Nota, Artículo o Idea.');
  assert.match(validate({ type: 'note', title: ' ', text: 'algo' }), /título/);
  assert.match(validate({ type: 'article', title: '', url: 'https://example.com' }), /título/);
  assert.match(validate({ type: 'article', title: 'x', url: 'example.com' }), /enlace/);
  assert.equal(validate({ type: 'article', title: 'x', url: 'https://example.com' }), '');
  assert.equal(validate({ type: 'idea', title: 'x' }), '');
});
