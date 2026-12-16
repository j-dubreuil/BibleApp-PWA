// Web Worker : SQLite (version WebAssembly officielle) et la base bible.sqlite.
//
// La base est téléchargée une fois (le service worker la garde ensuite en cache,
// pour un usage hors ligne), puis chargée en mémoire : la recherche FTS5 et toutes
// les requêtes tournent ici, sans bloquer l'interface.
import sqlite3InitModule from './vendor/sqlite3.mjs';

let db = null;

async function open() {
  const sqlite3 = await sqlite3InitModule({ print: () => {}, printErr: (...a) => console.error(...a) });

  const response = await fetch('bible.sqlite');
  if (!response.ok) throw new Error(`bible.sqlite introuvable (erreur ${response.status}).`);

  // Lecture par morceaux, pour afficher la progression du premier téléchargement.
  const total = Number(response.headers.get('Content-Length')) || 0;
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    postMessage({ type: 'progress', received, total });
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }

  const pointer = sqlite3.wasm.allocFromTypedArray(bytes);
  db = new sqlite3.oo1.DB();
  const rc = sqlite3.capi.sqlite3_deserialize(
    db.pointer, 'main', pointer, bytes.byteLength, bytes.byteLength,
    // FREEONCLOSE = 1, READONLY = 4 (valeurs de sqlite3.h)
    (sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE ?? 1) | (sqlite3.capi.SQLITE_DESERIALIZE_READONLY ?? 4),
  );
  db.checkRc(rc);
}

onmessage = async (event) => {
  const { id, type, sql, bind } = event.data;
  try {
    if (type === 'open') {
      await open();
      postMessage({ id, ok: true });
    } else {
      const start = performance.now();
      const rows = db.exec({ sql, bind, returnValue: 'resultRows', rowMode: 'array' });
      postMessage({ id, ok: true, rows, ms: Math.round(performance.now() - start) });
    }
  } catch (error) {
    postMessage({ id, ok: false, error: String(error?.message ?? error) });
  }
};
