// Subida de las capturas a GitHub y cola de pendientes: sin DOM ni almacenamiento, para poder probarla.
import { buildNote, commitMessage, encodePath, localDate, notePath, safeName, toBase64 } from './lib.js';

/** GitHub ha respondido y rechaza la petición. Cualquier otro error se trata como falta de conexión. */
export class GitHubError extends Error {}

export function describe(status) {
  if (status === 401) return 'El token no es válido o ha caducado. Revísalo en Ajustes.';
  if (status === 403) return 'El token no tiene permiso de escritura en el repositorio.';
  if (status === 404) return 'No se encuentra el repositorio, o el token no tiene acceso a él.';
  return `GitHub ha respondido con un error (${status}).`;
}

/**
 * Crea el fichero de la captura con `request(ruta, opciones)`, que llama a la API del repositorio.
 * Si el nombre ya existe, prueba con « 2», « 3»… salvo que el fichero sea esta misma captura:
 * pasa cuando GitHub la guardó pero la respuesta se perdió por el camino.
 */
export async function upload(item, { request, branch }) {
  const when = new Date(item.createdAt);
  const { title, content } = buildNote(item, when);
  const name = safeName(title) || `Captura ${localDate(when)}`;
  const encoded = toBase64(content);
  const body = JSON.stringify({ message: commitMessage(title), content: encoded, branch });
  let n = 1;
  for (let attempt = 0; attempt < 25; attempt++) {
    const path = notePath(item.type, name, n);
    const url = `/contents/${encodePath(path)}`;
    const res = await request(url, { method: 'PUT', body });
    if (res.status === 201) {
      const data = await res.json();
      return { path, url: data.content?.html_url || '' };
    }
    if (res.status === 409) continue; // la rama ha cambiado entre medias: se reintenta igual
    if (res.status === 422) {
      const { message = '' } = await res.json().catch(() => ({}));
      if (!/sha/i.test(message)) throw new GitHubError(`GitHub no acepta la captura: ${message || 'datos no válidos'}.`);
      const current = await request(`${url}?ref=${encodeURIComponent(branch)}`, { cache: 'no-store' });
      const file = current.ok ? await current.json() : {};
      if ((file.content || '').replace(/\s/g, '') === encoded) return { path, url: file.html_url || '' };
      n += 1; // ya existe otro fichero con ese nombre
      continue;
    }
    throw new GitHubError(describe(res.status));
  }
  throw new GitHubError('No se ha podido encontrar un nombre libre para el fichero.');
}

/**
 * Sube la cola en orden, también lo que se añada mientras sube. Llamar a `sync()` durante una subida
 * devuelve esa misma subida. Si falla la conexión, lo que quede espera a la siguiente llamada.
 */
export function createSync({ queue, updateQueue, ready, send, onUploaded, onChange }) {
  let running = null;

  async function run() {
    const tried = new Set();
    let item;
    while ((item = queue().find((x) => !tried.has(x.id)))) {
      const { id } = item;
      tried.add(id);
      try {
        const result = await send(item);
        updateQueue((q) => q.filter((x) => x.id !== id));
        onUploaded(item, result);
      } catch (e) {
        const offline = !(e instanceof GitHubError);
        const error = offline ? 'Sin conexión con GitHub: se subirá más tarde.' : e.message;
        updateQueue((q) => q.map((x) => (x.id === id ? { ...x, error } : x)));
        if (offline) break;
      }
      onChange();
    }
  }

  return {
    get busy() {
      return Boolean(running);
    },
    sync() {
      if (running) return running;
      if (ready() && queue().length) {
        running = run().finally(() => {
          running = null;
          onChange();
        });
      }
      onChange();
      return running || Promise.resolve();
    },
  };
}
