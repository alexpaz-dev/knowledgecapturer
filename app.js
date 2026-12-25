import { $, el, icon } from './dom.js';
import { notePath, noteTitle, parseShare, TYPES, validate } from './lib.js';
import { createReader, noteHash } from './reader.js';
import { createSync, describe, upload } from './sync.js';

// Repositorio de la bóveda. En Ajustes solo se pide el token.
const VAULT = { owner: 'alexpaz-dev', repo: 'knowledgerforme', branch: 'main' };
const KEY = { settings: 'kc-settings', queue: 'kc-queue', recent: 'kc-recent', draft: 'kc-draft', parked: 'kc-parked' };

// --- Almacenamiento local (solo en este dispositivo) ------------------------
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const token = () => load(KEY.settings, {}).token || '';
const queue = () => load(KEY.queue, []);

function updateQueue(fn) {
  store(KEY.queue, fn(queue()));
}

function addRecent(entry) {
  store(KEY.recent, [entry, ...load(KEY.recent, [])].slice(0, 20));
}

// --- GitHub -----------------------------------------------------------------
function github(path, options = {}, auth = token()) {
  return fetch(`https://api.github.com/repos/${VAULT.owner}/${VAULT.repo}${path}`, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${auth}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
}

const syncer = createSync({
  queue,
  updateQueue,
  ready: () => Boolean(token()),
  send: (item) => upload(item, { request: github, branch: VAULT.branch }),
  onUploaded: (item, path) => addRecent({ type: item.type, name: path.split('/').pop().replace(/\.md$/, '') }),
  onChange: render,
});

const reader = createReader({ request: github, branch: VAULT.branch, ready: () => Boolean(token()), say, onChange: render });

// --- Borrador -----------------------------------------------------------------
// Lo que se está escribiendo se guarda en cada cambio, para no perderlo si la página se cierra.
// Si llega algo compartido o se edita una captura pendiente, el borrador se aparta y vuelve después.
let editedSince = ''; // fecha original de la captura pendiente que se está editando

const readForm = () => ({ type: selectedType(), title: $('title').value, url: $('url').value.trim(), text: $('text').value });
const isEmpty = (d) => !d || !`${d.title}${d.url}${d.text}`.trim();

function fillForm(d) {
  for (const k of ['title', 'url', 'text']) $(k).value = d[k] || '';
  editedSince = d.createdAt || '';
  setType(d.type || 'note');
  storeDraft();
}

function storeDraft() {
  const draft = { ...readForm(), createdAt: editedSince };
  if (isEmpty(draft)) localStorage.removeItem(KEY.draft);
  else store(KEY.draft, draft);
  $('discard').hidden = isEmpty(draft);
}

function parkDraft() {
  const draft = load(KEY.draft, null);
  if (!isEmpty(draft)) store(KEY.parked, [...load(KEY.parked, []), draft]);
}

/** Vacía el formulario o recupera el último borrador apartado; devuelve si había alguno. */
function nextDraft() {
  const parked = load(KEY.parked, []);
  const draft = parked.pop();
  store(KEY.parked, parked);
  fillForm(draft || {});
  return Boolean(draft);
}

// --- Interfaz ---------------------------------------------------------------
const TEXT_LABEL = { note: ['Texto', ''], article: ['Comentario', '(irá a «Mi reflexión»)'], idea: ['La idea', ''] };

function selectedType() {
  return document.querySelector('input[name="type"]:checked')?.value || '';
}

function setType(type) {
  const input = document.querySelector(`input[name="type"][value="${type}"]`);
  if (input) input.checked = true;
  updateLabels();
}

function updateLabels() {
  const type = selectedType();
  [$('text-label').textContent, $('text-hint').textContent] = TEXT_LABEL[type] || TEXT_LABEL.note;
  $('url-hint').textContent = type === 'article' ? '' : '(opcional)';
  $('url').required = type === 'article';
}

let hideMessage;

/** Aviso en la parte de arriba de la pantalla. El de éxito se quita solo; los demás, al seguir escribiendo. */
function say(message, kind = 'info') {
  clearTimeout(hideMessage);
  const el = $('message');
  el.textContent = message;
  el.dataset.kind = kind;
  if (kind === 'ok') hideMessage = setTimeout(() => say(''), 6000);
}

function ask(text, yes) {
  const dialog = $('confirm');
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yes;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}

const typeIcon = (type) => icon(type, TYPES[type]?.label || type);

function pendingRow(item) {
  const title = noteTitle(item, new Date(item.createdAt));
  const action = (label, onclick) => {
    const button = el('button', { type: 'button', textContent: label, disabled: syncer.busy, onclick });
    button.setAttribute('aria-label', `${label} «${title}»`);
    return button;
  };
  return el('li', {},
    typeIcon(item.type),
    el('span', { className: 'name', textContent: title }),
    ...(item.error ? [el('p', { className: 'error', textContent: item.error })] : []),
    el('div', { className: 'actions' }, action('Editar', () => editPending(item)), action('Borrar', () => deletePending(item, title))));
}

/** Abre la captura en la sección Bóveda, que la encuentra aunque ya se haya movido del Inbox. */
function recentRow({ type, name }) {
  const path = notePath(type, name);
  return el('li', {}, typeIcon(type), el('a', { className: 'name', href: noteHash(path) },
    el('span', { textContent: name }),
    ...(reader.needsReview(path) ? [el('small', { className: 'to-review', textContent: 'Por revisar' })] : [])));
}

function render() {
  const q = queue();
  const recent = load(KEY.recent, []);
  $('no-token').hidden = Boolean(token());
  $('pending').hidden = !q.length;
  $('pending-title').textContent = `Pendientes de subir: ${q.length}`;
  $('pending-list').replaceChildren(...q.map(pendingRow));
  $('retry').disabled = syncer.busy;
  $('retry').textContent = syncer.busy ? 'Subiendo…' : 'Reintentar';
  $('nav-pending').hidden = !q.length;
  $('nav-pending').replaceChildren(String(q.length), el('span', { className: 'visually-hidden', textContent: ' pendientes de subir' }));
  $('recent-empty').hidden = Boolean(recent.length);
  $('recent').replaceChildren(...recent.map(recentRow));
}

function editPending(item) {
  parkDraft();
  updateQueue((q) => q.filter((x) => x.id !== item.id));
  fillForm(item);
  render();
  location.hash = 'capturar';
  showView();
  $('title').focus();
}

async function deletePending(item, title) {
  if (!(await ask(`¿Borrar «${title}»? No se ha subido y no se podrá recuperar.`, 'Borrar'))) return;
  updateQueue((q) => q.filter((x) => x.id !== item.id));
  render();
}

async function discard() {
  if (await ask('¿Descartar lo que estás escribiendo?', 'Descartar')) nextDraft();
}

async function save(event) {
  event.preventDefault();
  const item = { ...readForm(), id: crypto.randomUUID(), createdAt: editedSince || new Date().toISOString() };
  const error = validate(item);
  if (error) {
    const field = item.title.trim() ? $('url') : $('title');
    field.setAttribute('aria-invalid', 'true');
    field.focus();
    return say(error, 'error');
  }
  updateQueue((q) => [...q, item]);
  const recovered = nextDraft() ? ' Vuelves a tener tu borrador anterior.' : '';
  if (!token()) {
    render();
    return say(`Guardada en el móvil. Configura el token en Ajustes para subirla.${recovered}`, 'warn');
  }
  say('Subiendo…');
  await syncer.sync();
  const left = queue().find((x) => x.id === item.id);
  if (left) say(`Guardada en el móvil. ${left.error || 'Se subirá en cuanto se pueda.'}${recovered}`, 'warn');
  else say(`Captura guardada en la bandeja de entrada.${recovered}`, 'ok');
}

function edited() {
  storeDraft();
  for (const k of ['title', 'url']) $(k).removeAttribute('aria-invalid');
  if ($('message').dataset.kind !== 'info') say('');
}

// --- Ajustes ----------------------------------------------------------------
function openSettings() {
  $('s-token').value = token();
  settingsResult('');
  $('settings').showModal();
}

function settingsResult(message, kind = 'info') {
  $('s-result').textContent = message;
  $('s-result').dataset.kind = kind;
}

async function testConnection() {
  settingsResult('Comprobando…');
  try {
    const res = await github('', { cache: 'no-store' }, $('s-token').value.trim());
    if (!res.ok) return settingsResult(describe(res.status), 'error');
    const repo = await res.json();
    if (repo.permissions?.push === false) return settingsResult('Se ve el repositorio, pero el token no puede escribir en él.', 'error');
    settingsResult(`Conexión correcta con ${repo.full_name}.`, 'ok');
  } catch {
    settingsResult('Sin conexión con GitHub.', 'error');
  }
}

function saveSettings(event) {
  event.preventDefault();
  store(KEY.settings, { token: $('s-token').value.trim() });
  $('settings').close();
  say('Ajustes guardados.', 'ok');
  syncer.sync();
  if (!$('view-boveda').hidden) showView().then(reader.refresh);
}

// --- Arranque ---------------------------------------------------------------
function applyShare() {
  const params = new URLSearchParams(location.search);
  if (!['title', 'text', 'url'].some((k) => params.has(k))) return;
  const shared = parseShare({ title: params.get('title') || '', text: params.get('text') || '', url: params.get('url') || '' });
  parkDraft();
  fillForm(shared);
  history.replaceState(null, '', location.pathname); // que una recarga no repita lo compartido
  if (!shared.title) $('title').focus(); // muchas apps comparten solo el enlace
}

// --- Secciones ----------------------------------------------------------------
const VIEWS = ['capturar', 'ultimas', 'boveda'];

function decode(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * Muestra la sección que indica el `#` de la dirección, así funciona también el botón Atrás.
 * En la bóveda va seguida de la ruta de la carpeta o de la nota: `#boveda/<ruta>`.
 */
async function showView() {
  const { hash } = location;
  const [name, ...path] = hash.slice(1).split('/');
  const current = VIEWS.includes(name) ? name : VIEWS[0];
  for (const view of VIEWS) $(`view-${view}`).hidden = view !== current;
  for (const link of document.querySelectorAll('#nav a')) {
    if (link.hash === `#${current}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (current === 'ultimas' && load(KEY.recent, []).length) reader.prepare();
  if (current === 'boveda') await reader.show(decode(path.join('/')));
  if (location.hash === hash) window.scrollTo(0, history.state?.y || 0);
}

/** Al salir por un enlace se apunta por dónde se iba, para volver al mismo sitio con el botón Atrás. */
function rememberScroll(event) {
  if (event.target.closest('a[href^="#"]')) history.replaceState({ y: window.scrollY }, '');
}

/** El teclado encoge la ventana: mientras está abierto, la barra se quita para dejar sitio. */
const full = { width: window.innerWidth, height: window.innerHeight };
function hideNavWhileTyping() {
  if (window.innerWidth !== full.width) Object.assign(full, { width: window.innerWidth, height: window.innerHeight });
  full.height = Math.max(full.height, window.innerHeight);
  document.body.classList.toggle('typing', window.innerHeight < full.height * 0.75);
}

function init() {
  $('form').addEventListener('submit', save);
  $('form').addEventListener('input', edited);
  for (const input of document.querySelectorAll('input[name="type"]')) input.addEventListener('change', updateLabels);
  $('discard').addEventListener('click', discard);
  $('open-settings').addEventListener('click', openSettings);
  $('settings-form').addEventListener('submit', saveSettings);
  $('s-test').addEventListener('click', testConnection);
  $('s-cancel').addEventListener('click', () => $('settings').close());
  $('retry').addEventListener('click', () => syncer.sync());
  $('configure').addEventListener('click', openSettings);
  $('vault-configure').addEventListener('click', openSettings);
  document.addEventListener('click', rememberScroll);
  history.scrollRestoration = 'manual';
  window.addEventListener('online', () => {
    syncer.sync();
    if (!$('view-boveda').hidden) reader.refresh();
  });
  window.addEventListener('hashchange', showView);
  window.addEventListener('resize', hideNavWhileTyping);
  fillForm(load(KEY.draft, {}));
  showView();
  applyShare();
  syncer.sync(); // también pinta la pantalla
  navigator.storage?.persist?.(); // pide al navegador que no borre las capturas pendientes
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
}

init();
