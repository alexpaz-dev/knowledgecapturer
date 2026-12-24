// Copia de la bóveda en IndexedDB: `localStorage` se queda pequeño y lo usan las capturas pendientes.
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('kc-vault', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('notes', { keyPath: 'path' }); // { path, sha, text, since }
      request.result.createObjectStore('images'); // sha → Blob
      request.result.createObjectStore('meta'); // 'vault' → { at, images: { ruta: sha } }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run(store, mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = action(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const get = (store, key) => run(store, 'readonly', (s) => s.get(key));
export const all = (store) => run(store, 'readonly', (s) => s.getAll());
export const keys = (store) => run(store, 'readonly', (s) => s.getAllKeys());
export const put = (store, value, key) => run(store, 'readwrite', (s) => s.put(value, key));
export const remove = (store, key) => run(store, 'readwrite', (s) => s.delete(key));
