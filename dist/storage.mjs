import { emptyBundle } from './core/import.mjs';

const initial = () => ({ catalog: emptyBundle(), snapshots: {} });
let fallback = initial();
let connection;
let memoryOnly = false;

function open() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const request = indexedDB.open('formline-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workspace');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  }).catch(() => {
    memoryOnly = true;
    return null;
  });
  return connection;
}

export const isMemoryOnly = () => memoryOnly;

export async function access(change) {
  const db = await open();
  if (!db) {
    if (change) fallback = change(fallback);
    return fallback;
  }
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('workspace', change ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('workspace');
    const request = store.get('active');
    let value;
    let failure;
    request.onsuccess = () => {
      try {
        const stored = request.result ?? initial();
        value = change ? change(stored) : stored;
        if (change) store.put(value, 'active');
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(value);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('The local database rejected the change.'));
    transaction.onerror = () => reject(failure ?? transaction.error);
  });
}
