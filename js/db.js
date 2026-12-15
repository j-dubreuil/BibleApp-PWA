// Client du Web Worker SQLite : chaque requête renvoie une promesse de lignes (tableaux).

export class Database {
  constructor(onProgress) {
    this.worker = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' });
    this.pending = new Map();
    this.nextId = 1;
    this.worker.onmessage = (event) => {
      const message = event.data;
      if (message.type === 'progress') {
        onProgress?.(message.received, message.total);
        return;
      }
      const request = this.pending.get(message.id);
      if (!request) return;
      this.pending.delete(message.id);
      if (message.ok) request.resolve(message.rows);
      else request.reject(new Error(message.error));
    };
    this.worker.onerror = (event) => {
      for (const request of this.pending.values()) request.reject(new Error(event.message || 'Erreur du worker SQLite'));
      this.pending.clear();
    };
  }

  send(message) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, ...message });
    });
  }

  open() {
    return this.send({ type: 'open' });
  }

  query(sql, bind = []) {
    return this.send({ type: 'query', sql, bind });
  }
}
