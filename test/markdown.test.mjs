import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, inline } from '../markdown.js';

// Forma compacta de comparar: solo para las pruebas, la app crea los elementos uno a uno.
const show = (n) => {
  if (typeof n === 'string') return n.replace(/</g, '&lt;');
  const attrs = Object.entries(n.attrs).map(([k, v]) => ` ${k}="${v}"`).join('');
  return /^(br|hr)$/.test(n.tag) ? `<${n.tag}>` : `<${n.tag}${attrs}>${n.children.map(show).join('')}</${n.tag}>`;
};
const block = (s) => parse(s).map(show).join('');
const line = (s) => inline(s).map(show).join('');

test('énfasis, código y marcas sueltas', () => {
  assert.equal(line('**a *b* c** ***d*** ~~e~~ ==f=='), '<strong>a <em>b</em> c</strong> <em><strong>d</strong></em> <del>e</del> <mark>f</mark>');
  assert.equal(line('snake_case_name y 2 * 3 * 4'), 'snake_case_name y 2 * 3 * 4');
  assert.equal(line('`**x** [[y]]` y \\*z\\*'), '<code>**x** [[y]]</code> y *z*');
  assert.equal(line('**sin cerrar'), '**sin cerrar');
});

test('enlaces entre notas y adjuntos', () => {
  assert.equal(line('[[Outer loop|el bucle]]'), '<wiki target="Outer loop">el bucle</wiki>');
  assert.equal(line('[[Nota#Sección]]'), '<wiki target="Nota#Sección">Nota > Sección</wiki>');
  assert.equal(line('![[Foto 01.png]]'), '<embed target="Foto 01.png">Foto 01.png</embed>');
});

test('enlaces a la web, con paréntesis y puntuación final', () => {
  assert.equal(line('[**a**](https://x.es/a_(b)?c=1&d=2)'), '<a href="https://x.es/a_(b)?c=1&d=2"><strong>a</strong></a>');
  assert.equal(line('<https://x.es/a>'), '<a href="https://x.es/a">https://x.es/a</a>');
  assert.equal(line('(ver https://x.es/a_(b)).'), '(ver <a href="https://x.es/a_(b)">https://x.es/a_(b)</a>).');
});

test('una nota no puede inyectar HTML ni enlaces peligrosos', () => {
  assert.equal(block('<script>alert(1)</script>'), '<p>&lt;script>alert(1)&lt;/script></p>');
  assert.equal(block('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)></p>');
  assert.equal(line('[a](javascript:alert) [b](data:text/html,x) [c]( JaVaScRiPt:x)'), 'a b c');
  const tags = new Set();
  const collect = (n) => typeof n === 'string' || (tags.add(n.tag), n.children.forEach(collect));
  parse('<a href="javascript:x">y</a>\n\n<iframe src="//x"></iframe>\n\n- <b>z</b>').forEach(collect);
  assert.deepEqual([...tags].sort(), ['li', 'p', 'ul']);
});

test('listas anidadas, numeradas y de tareas', () => {
  assert.equal(block('- a\n  - b\n    más\n- c'), '<ul><li>a<ul><li>b<br>más</li></ul></li><li>c</li></ul>');
  assert.equal(block('1. a\n2. b\n   - c\n\n5) d'), '<ol><li>a</li><li>b<ul><li>c</li></ul></li></ol><ol start="5"><li>d</li></ol>');
  assert.equal(block('- [ ] a\n- [x] b'), '<ul><li>☐ a</li><li>☑ b</li></ul>');
  assert.equal(block('- a\n\n  b'), '<ul><li><p>a</p><p>b</p></li></ul>');
});

test('párrafos, encabezados, separadores, citas y código', () => {
  assert.equal(block('a\nb\n\nc'), '<p>a<br>b</p><p>c</p>');
  assert.equal(block('# A\n## B ##\n#etiqueta'), '<h1>A</h1><h2>B</h2><p>#etiqueta</p>');
  assert.equal(block('A\n---\n\n---'), '<h2>A</h2><hr>');
  assert.equal(block('> a\n> - b'), '<blockquote><p>a</p><ul><li>b</li></ul></blockquote>');
  assert.equal(block('```js\n*a*\n\n  b\n```\nc'), '<pre><code>*a*\n\n  b</code></pre><p>c</p>');
});

test('tablas con enlaces que llevan alias', () => {
  assert.equal(
    block('| a | b |\n| --- | --- |\n| [[x\\|y]] | <https://x.es> |'),
    '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td><wiki target="x">y</wiki></td><td><a href="https://x.es">https://x.es</a></td></tr></tbody></table>',
  );
});
