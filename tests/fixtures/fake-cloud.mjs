/**
 * Imita lo que Realtime Database devuelve al leer: un objeto con claves numéricas se convierte en ARRAY (con null en los huecos) cuando más de la mitad
 * de las claves entre 0 y la mayor están rellenas. Las colecciones usan el número de Pokédex como clave, así que al tener muchas cartas llegan como array.
 */
export function firebaseValue(value) {
  if (Array.isArray(value)) return value.map(firebaseValue);
  if (value === null || typeof value !== 'object') return value;
  const entries = Object.entries(value).map(([key, item]) => [key, firebaseValue(item)]);
  const numeric = entries.length > 0 && entries.every(([key]) => /^(0|[1-9]\d*)$/.test(key));
  if (numeric) {
    const max = Math.max(...entries.map(([key]) => Number(key)));
    if (entries.length > (max + 1) / 2) {
      const array = new Array(max + 1).fill(null);
      for (const [key, item] of entries) array[Number(key)] = item;
      return array;
    }
  }
  return Object.fromEntries(entries);
}

/**
 * Nube simulada con la misma interfaz que el backend real. Guarda lo que escribe la colección (`toCloud`), lo devuelve con las rarezas de Firebase,
 * avisa a quien escucha en cada escritura (también a quien escribe, como Firebase) y permite provocar fallos y retrasos.
 */
export function createFakeCloud(toCloud, initialRaw = null) {
  const cloud = { raw: initialRaw, writes: [], reads: 0, listeners: new Set(), failWrites: 0, failReads: false, hangRead: false, writeDelay: 0, writing: 0, maxParallel: 0 };
  const notify = () => { for (const listener of [...cloud.listeners]) listener(cloud.raw === null ? null : firebaseValue(cloud.raw)); };
  cloud.backend = {
    read: async () => {
      cloud.reads++;
      if (cloud.failReads) throw new Error('sin conexión');
      if (cloud.hangRead) return new Promise(() => undefined);
      return cloud.raw === null ? null : firebaseValue(cloud.raw);
    },
    write: async (uid, state) => {
      cloud.writing++;
      cloud.maxParallel = Math.max(cloud.maxParallel, cloud.writing);
      try {
        if (cloud.writeDelay > 0) await new Promise((resolve) => setTimeout(resolve, cloud.writeDelay));
        if (cloud.failWrites > 0) { cloud.failWrites--; throw new Error('permission_denied'); }
        const wire = toCloud(state);
        cloud.raw = { owned: wire.owned, meta: wire.meta };
        cloud.writes.push({ uid, owned: { ...state.owned } });
        queueMicrotask(notify);
      } finally {
        cloud.writing--;
      }
    },
    watch: (uid, onData) => {
      cloud.listeners.add(onData);
      return () => cloud.listeners.delete(onData);
    },
  };
  cloud.setRaw = (raw) => { cloud.raw = raw; notify(); };
  return cloud;
}
