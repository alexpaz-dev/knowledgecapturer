import {
  TYPES, buildNote, commitMessage, encodePath, localDate, notePath, parseShare, safeName, toBase64, validate,
} from './lib.js';

const DEFAULTS = { token: '', owner: 'alexpaz-dev', repo: 'knowledgerforme', branch: 'main' };
const KEY = { settings: 'kc-settings', queue: 'kc-queue', recent: 'kc-recent' };
const $ = (id) => document.getElementById(id);

// --- Almacenamiento local (solo en este dispositivo) ------------------------
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const settings = () => ({ ...DEFAULTS, ...load(KEY.settings, {}) });
const queue = () => load(KEY.queue, []);

function updateQueue(fn) {
  store(KEY.queue, fn(queue()));
}

function addRecent(entry) {
  store(KEY.recent, [entry, ...load(KEY.recent, [])].slice(0, 5));
}

// --- GitHub -----------------------------------------------------------------
class GitHubError extends Error {}

function describe(status) {
  if (status === 401) return 'El token no es válido o ha caducado. Revísalo en ⚙️ Ajustes.';
  if (status === 403) return 'El token no tiene permiso de escritura en el repositorio.';
  if (status === 404) return 'No se encuentra el repositorio, o el token no tiene acceso a él.';
  return `GitHub ha respondido con un error (${status}).`;
}

async function github(path, options = {}) {
  const s = settings();
  return fetch(`https://api.github.com/repos/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}${path}`, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${s.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
}

/** Crea el fichero de la captura; si el nombre ya existe, prueba con « 2», « 3»… */
async function upload(item) {
  const when = new Date(item.createdAt);
  const { title, content } = buildNote(item, when);
  const name = safeName(title) || `Captura ${localDate(when)}`;
  const body = JSON.stringify({ message: commitMessage(title), content: toBase64(content), branch: settings().branch });
  let n = 1;
  for (let attempt = 0; attempt < 25; attempt++) {
    const path = notePath(item.type, name, n);
    const res = await github(`/contents/${encodePath(path)}`, { method: 'PUT', body });
    if (res.status === 201) {
      const data = await res.json();
      return { path, url: data.content?.html_url || '' };
    }
    if (res.status === 409) continue; // la rama ha cambiado entre medias: se reintenta igual
    if (res.status === 422) {
      const { message = '' } = await res.json().catch(() => ({}));
      if (/sha/i.test(message)) {
        n += 1; // ya existe un fichero con ese nombre
        continue;
      }
      throw new GitHubError(`GitHub no acepta la captura: ${message || 'datos no válidos'}.`);
    }
    throw new GitHubError(describe(res.status));
  }
  throw new GitHubError('No se ha podido encontrar un nombre libre para el fichero.');
}

let syncing = false;

/** Sube las capturas pendientes, en orden. Si falla la conexión, se queda para más tarde. */
async function sync() {
  if (syncing || !settings().token || !queue().length) return render();
  syncing = true;
  render();
  try {
    for (const item of queue()) {
      try {
        const { path, url } = await upload(item);
        updateQueue((q) => q.filter((x) => x.id !== item.id));
        addRecent({ type: item.type, name: path.split('/').pop().replace(/\.md$/, ''), url, at: new Date().toISOString() });
      } catch (e) {
        const offline = !(e instanceof GitHubError);
        const error = offline ? 'Sin conexión con GitHub: se subirá más tarde.' : e.message;
        updateQueue((q) => q.map((x) => (x.id === item.id ? { ...x, error } : x)));
        if (offline) break;
      }
    }
  } finally {
    syncing = false;
    render();
  }
}

// --- Interfaz ---------------------------------------------------------------
const TEXT_LABEL = { note: 'Texto', article: 'Comentario (irá a «Mi reflexión»)', idea: 'La idea' };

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
  $('text-label').textContent = TEXT_LABEL[type] || 'Texto';
  $('url-hint').textContent = type === 'article' ? '(obligatorio)' : '(opcional)';
}

function say(message, kind = 'info') {
  const el = $('message');
  el.textContent = message;
  el.dataset.kind = kind;
}

function render() {
  const q = queue();
  $('pending').hidden = !q.length;
  $('pending-count').textContent = q.length;
  $('retry').disabled = syncing;
  $('retry').textContent = syncing ? 'Subiendo…' : 'Reintentar';
  const errors = [...new Set(q.map((x) => x.error).filter(Boolean))];
  $('pending-error').textContent = errors.join(' ');
  $('no-token').hidden = Boolean(settings().token);
  const list = $('recent');
  list.replaceChildren(
    ...load(KEY.recent, []).map((r) => {
      const li = document.createElement('li');
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = TYPES[r.type]?.label || r.type;
      const name = document.createElement(r.url ? 'a' : 'span');
      name.textContent = r.name;
      if (r.url) {
        name.href = r.url;
        name.target = '_blank';
        name.rel = 'noopener';
      }
      li.append('✓ ', tag, ' ', name);
      return li;
    }),
  );
  $('recent-section').hidden = !list.children.length;
}

async function save(event) {
  event.preventDefault();
  const item = {
    type: selectedType(),
    title: $('title').value,
    url: $('url').value.trim(),
    text: $('text').value,
  };
  const error = validate(item);
  if (error) return say(error, 'error');
  updateQueue((q) => [...q, { ...item, id: crypto.randomUUID(), createdAt: new Date().toISOString() }]);
  $('form').reset();
  setType('note');
  if (!settings().token) {
    render();
    return say('Guardada en el móvil. Configura el token en ⚙️ Ajustes para subirla.', 'warn');
  }
  say('Subiendo…');
  await sync();
  say(queue().length ? 'Guardada en el móvil; se subirá en cuanto se pueda.' : 'Guardada en la bandeja de entrada ✓', queue().length ? 'warn' : 'ok');
}

// --- Ajustes ----------------------------------------------------------------
function openSettings() {
  const s = settings();
  for (const k of ['token', 'owner', 'repo', 'branch']) $(`s-${k}`).value = s[k];
  $('s-result').textContent = '';
  $('settings').showModal();
}

function readSettingsForm() {
  const value = (k) => $(`s-${k}`).value.trim();
  return { token: value('token'), owner: value('owner'), repo: value('repo'), branch: value('branch') || 'main' };
}

async function testConnection() {
  const previous = settings();
  store(KEY.settings, readSettingsForm());
  $('s-result').textContent = 'Comprobando…';
  try {
    const res = await github('');
    if (!res.ok) {
      $('s-result').textContent = describe(res.status);
      return;
    }
    const repo = await res.json();
    const canWrite = repo.permissions ? repo.permissions.push : undefined;
    $('s-result').textContent = canWrite === false
      ? 'Se ve el repositorio, pero el token no puede escribir en él.'
      : `Conexión correcta con ${repo.full_name}.`;
  } catch {
    $('s-result').textContent = 'Sin conexión con GitHub.';
  } finally {
    store(KEY.settings, previous);
  }
}

function saveSettings(event) {
  event.preventDefault();
  store(KEY.settings, readSettingsForm());
  $('settings').close();
  say('Ajustes guardados.', 'ok');
  sync();
}

// --- Arranque ---------------------------------------------------------------
function applyShare() {
  const params = new URLSearchParams(location.search);
  if (!['title', 'text', 'url'].some((k) => params.has(k))) return;
  const shared = parseShare({ title: params.get('title') || '', text: params.get('text') || '', url: params.get('url') || '' });
  $('title').value = shared.title;
  $('url').value = shared.url;
  $('text').value = shared.text;
  setType(shared.type);
  history.replaceState(null, '', location.pathname); // que una recarga no repita lo compartido
}

function init() {
  $('form').addEventListener('submit', save);
  for (const input of document.querySelectorAll('input[name="type"]')) input.addEventListener('change', updateLabels);
  $('open-settings').addEventListener('click', openSettings);
  $('settings-form').addEventListener('submit', saveSettings);
  $('s-test').addEventListener('click', testConnection);
  $('s-cancel').addEventListener('click', () => $('settings').close());
  $('retry').addEventListener('click', sync);
  $('configure').addEventListener('click', openSettings);
  window.addEventListener('online', sync);
  setType('note');
  applyShare();
  render();
  sync();
  navigator.storage?.persist?.(); // pide al navegador que no borre las capturas pendientes
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
}

init();
