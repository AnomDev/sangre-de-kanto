/*
 * Sustituto en memoria de `firebase/database` para probar `rooms.ts` tal cual está escrito, sin red. Cada operación se hace «como» la cuenta que haya
 * fijado `harness.as(uid)` y pasa por las reglas reales (`database.rules.json`, con el simulador de `rules-engine.mjs`): lo que Firebase rechazaría
 * aquí se rechaza también, con una promesa rechazada (escrituras) o el aviso de error de la escucha (lecturas).
 */
import { applyUpdate, checkRead, checkWrite, setNow } from './rules-engine.mjs';

const SERVER_VALUE = '.sv';
const isRecord = value => typeof value === 'object' && value !== null && !Array.isArray(value);
const state = { rules: null, tree: {}, uid: null, now: 1700000000000, listeners: new Set(), disconnects: [], log: [] };

const authOf = () => (state.uid === null ? null : { uid: state.uid });
const keysOf = path => path.split('/').filter(Boolean);
const peek = path => keysOf(path).reduce((node, key) => (isRecord(node) && key in node ? node[key] : null), state.tree);

function resolve(value) {
  if (isRecord(value)) {
    if (value[SERVER_VALUE] === 'timestamp') return state.now;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, resolve(child)]));
  }
  return value === undefined ? null : value;
}

function prune(value) {
  if (!isRecord(value)) return value ?? null;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    const clean = prune(child);
    if (clean !== null) out[key] = clean;
  }
  return Object.keys(out).length === 0 ? null : out;
}

const snapshotOf = path => ({ val: () => structuredClone(peek(path)), exists: () => peek(path) !== null });

function notify() {
  for (const listener of [...state.listeners]) {
    if (!checkRead(state.rules, state.tree, listener.path, listener.auth)) continue;
    const next = JSON.stringify(peek(listener.path));
    if (next === listener.last) continue;
    listener.last = next;
    listener.onValue(snapshotOf(listener.path));
  }
}

/** Aplica una actualización multi-ruta de forma atómica: cada ruta se comprueba contra la base de antes, y solo si todas pasan se escribe. */
function commit(update) {
  const clean = Object.fromEntries(Object.entries(update).map(([path, value]) => [path, prune(resolve(structuredClone(value ?? null)))]));
  for (const [path, value] of Object.entries(clean)) {
    const result = checkWrite(state.rules, state.tree, path, value, authOf());
    if (!result.ok) return Promise.reject(Object.assign(new Error(`PERMISSION_DENIED: ${result.reason}`), { code: 'PERMISSION_DENIED' }));
  }
  state.tree = applyUpdate(state.tree, clean) ?? {};
  state.log.push({ uid: state.uid, paths: Object.keys(clean) });
  notify();
  return Promise.resolve();
}

export const getDatabase = () => ({ fake: true });
export const forceLongPolling = () => undefined;
export const serverTimestamp = () => ({ [SERVER_VALUE]: 'timestamp' });
export const ref = (_database, path = '') => ({ path: keysOf(path).join('/') });

export const set = (reference, value) => commit({ [reference.path]: value });
export const update = (reference, values) => commit(reference.path === '' ? values : Object.fromEntries(Object.entries(values).map(([path, value]) => [`${reference.path}/${path}`, value])));

export async function get(reference) {
  if (!checkRead(state.rules, state.tree, reference.path, authOf())) throw Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' });
  return snapshotOf(reference.path);
}

export function onValue(reference, onNext, onError) {
  const listener = { path: reference.path, auth: authOf(), onValue: onNext, last: null };
  if (!checkRead(state.rules, state.tree, reference.path, listener.auth)) {
    queueMicrotask(() => onError?.(Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' })));
    return () => undefined;
  }
  state.listeners.add(listener);
  listener.last = JSON.stringify(peek(reference.path));
  onNext(snapshotOf(reference.path));
  return () => state.listeners.delete(listener);
}

export async function runTransaction(reference, compute) {
  const current = peek(reference.path);
  const next = compute(structuredClone(current));
  if (next === undefined) return { committed: false, snapshot: snapshotOf(reference.path) };
  await commit({ [reference.path]: next });
  return { committed: true, snapshot: snapshotOf(reference.path) };
}

export function onDisconnect(reference) {
  const register = value => { state.disconnects.push({ path: reference.path, value, uid: state.uid }); return Promise.resolve(); };
  return {
    set: value => register(value),
    remove: () => register(null),
    cancel: () => { state.disconnects = state.disconnects.filter(entry => !(entry.path === reference.path && entry.uid === state.uid)); return Promise.resolve(); },
  };
}

/** Controles para el test. */
export const harness = {
  load(rules, tree = {}) { state.rules = rules; state.tree = structuredClone(tree); state.listeners.clear(); state.disconnects = []; state.log = []; state.uid = null; },
  as(uid) { state.uid = uid; },
  get uid() { return state.uid; },
  setNow(milliseconds) { state.now = milliseconds; setNow(milliseconds); },
  get now() { return state.now; },
  peek,
  get log() { return state.log; },
  get pendingDisconnects() { return state.disconnects.map(({ path, uid }) => ({ path, uid })); },
  /** La conexión de `uid` se cae: el servidor ejecuta lo que dejó preparado con `onDisconnect`. */
  async disconnect(uid) {
    const mine = state.disconnects.filter(entry => entry.uid === uid);
    state.disconnects = state.disconnects.filter(entry => entry.uid !== uid);
    const before = state.uid;
    state.uid = uid;
    for (const entry of mine) await commit({ [entry.path]: entry.value }).catch(() => undefined);
    state.uid = before;
  },
};
