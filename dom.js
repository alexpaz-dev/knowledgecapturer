// Atajos para crear la interfaz elemento a elemento, siempre con texto y nunca con HTML.
import { cover } from './covers.js';

export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function svg(tag, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** Icono del sprite de index.html, decorativo. */
export const icon = (name) => svg('svg', { class: 'icon', 'aria-hidden': 'true' }, svg('use', { href: `#i-${name}` }));

/** Portada en pixel art. Toma los colores del `data-t` del elemento en el que se ponga. */
export function drawing(key, seed, width, height) {
  const { w, h, paths } = cover(key, seed, width, height);
  return svg('svg', { class: 'cover', viewBox: `0 0 ${w} ${h}`, 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' },
    ...paths.map(([color, d]) => svg('path', { fill: `var(--${color.toLowerCase()})`, d })));
}

/** Fila de una lista: la portada, el tipo, el nombre (un enlace, si hay `href`), un aviso y lo que se añada debajo. */
export function coverRow({ key, seed, label, name, href, flag }, ...below) {
  const row = el('li', {}, drawing(key, seed), el('div', {},
    el('small', { textContent: label }),
    href ? el('a', { className: 'name', href, textContent: name }) : el('span', { className: 'name', textContent: name }),
    ...(flag ? [el('span', { className: 'flag', textContent: flag })] : []),
    ...below));
  row.dataset.t = key;
  return row;
}
