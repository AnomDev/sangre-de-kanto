/*
 * Simulador mínimo de las reglas de Realtime Database (database.rules.json) para poder probar, sin emulador ni red, si una escritura concreta
 * la aceptaría Firebase. Cubre lo que usan las reglas del juego: `.read`, `.write`, `.validate`, comodines `$variable`, `auth`, `root`, `data`,
 * `newData` (`root` es la base de datos ANTES de la escritura, como en Firebase) y los métodos de DataSnapshot (`child`, `val`, `exists`, `hasChild`, `hasChildren`, `isString`, `isNumber`, `isBoolean`) más `matches`.
 *
 * Semántica que reproduce (la de Firebase):
 * - una escritura necesita un `.write` verdadero en la ruta escrita o en alguno de sus antecesores;
 * - TODOS los `.validate` se evalúan en cada antecesor de la ruta escrita y en cada nodo del dato nuevo que se escribe, sobre el resultado final;
 * - los hijos con regla propia no pasan por el comodín (`$other` solo coge los que no figuran); un nodo sin regla de validación se acepta;
 * - una expresión que da error (por ejemplo `.matches` sobre un número) cuenta como falsa; borrar un nodo no ejecuta sus `.validate`.
 */
// eslint-disable-next-line no-extend-native
String.prototype.matches = function matches(regex) { return regex.test(String(this)); };

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Valor de `now` que ven las reglas (milisegundos). Se puede mover para probar las que dependen de la hora del servidor. */
let clock = 1700000000000;
export const setNow = (milliseconds) => { clock = milliseconds; };

class Snap {
  constructor(value) { this.value = value === undefined ? null : value; }
  child(path) {
    let node = this.value;
    for (const key of String(path).split('/').filter(Boolean)) node = isRecord(node) && key in node ? node[key] : null;
    return new Snap(node);
  }
  val() { return this.value; }
  exists() { return this.value !== null; }
  hasChild(path) { return this.child(path).exists(); }
  hasChildren(keys) { return isRecord(this.value) && Object.keys(this.value).length > 0 && (keys === undefined || keys.every((key) => key in this.value && this.value[key] !== null)); }
  isString() { return typeof this.value === 'string'; }
  isNumber() { return typeof this.value === 'number'; }
  isBoolean() { return typeof this.value === 'boolean'; }
}

function run(expression, context) {
  if (typeof expression === 'boolean') return expression;
  const names = ['newData', 'data', 'root', 'auth', 'now', ...Object.keys(context.vars)];
  try {
    return new Function(...names, `return (${expression});`)(new Snap(context.newNode), new Snap(context.oldNode), new Snap(context.oldRoot), context.auth, clock, ...Object.values(context.vars)) === true;
  } catch {
    return false;
  }
}

const at = (root, keys) => keys.reduce((node, key) => (isRecord(node) && key in node ? node[key] : null), root);

function childRule(rule, key) {
  if (Object.prototype.hasOwnProperty.call(rule, key) && !key.startsWith('.')) return { rule: rule[key], vars: {} };
  const wildcard = Object.keys(rule).find((name) => name.startsWith('$'));
  return wildcard === undefined ? null : { rule: rule[wildcard], vars: { [wildcard]: key } };
}

/** Aplica `value` en `keys` de una copia del árbol (null borra) y devuelve la copia. */
export function setAt(root, keys, value) {
  if (keys.length === 0) return value;
  const copy = isRecord(root) ? { ...root } : {};
  const [head, ...rest] = keys;
  const next = setAt(copy[head] ?? null, rest, value);
  if (next === null || (isRecord(next) && Object.keys(next).length === 0)) delete copy[head];
  else copy[head] = next;
  return Object.keys(copy).length === 0 ? null : copy;
}

/** Aplica una actualización multi-ruta `{ 'a/b': valor }` sobre el árbol. */
export function applyUpdate(root, update) {
  let result = root;
  for (const [path, value] of Object.entries(update)) result = setAt(result, path.split('/').filter(Boolean), value === undefined ? null : value);
  return result;
}

/**
 * Comprueba una escritura en `path` (el valor `value` o null para borrar) sobre la base de datos `root` con el usuario `auth` (o null).
 * Devuelve `{ ok: true, root }` con la base de datos resultante, o `{ ok: false, reason }` con el primer motivo del rechazo.
 */
export function checkWrite(rules, root, path, value, auth) {
  const keys = path.split('/').filter(Boolean);
  const newRoot = setAt(root, keys, value === undefined ? null : value);
  const base = { auth, newRoot, oldRoot: root, vars: {} };
  let rule = rules.rules;
  let vars = {};
  let granted = false;
  for (let depth = 0; depth <= keys.length; depth++) {
    const context = { ...base, vars, newNode: at(newRoot, keys.slice(0, depth)), oldNode: at(root, keys.slice(0, depth)) };
    if (rule['.write'] !== undefined && run(rule['.write'], context)) granted = true;
    if (depth < keys.length) {
      const next = childRule(rule, keys[depth]);
      if (next === null) { rule = {}; continue; }
      rule = next.rule;
      vars = { ...vars, ...next.vars };
    }
  }
  if (!granted) return { ok: false, reason: `sin permiso de escritura en ${path}` };

  const failure = validateNode(rules.rules, [], {}, newRoot, root, auth, keys, value);
  return failure === null ? { ok: true, root: newRoot } : { ok: false, reason: failure };
}

/** Recorre el árbol de reglas: los antecesores de la ruta escrita y, por debajo de ella, todos los nodos del dato nuevo. */
function validateNode(rule, here, vars, newRoot, oldRoot, auth, writeKeys, value) {
  const newNode = at(newRoot, here);
  if (newNode === null) return null;
  const inside = here.length >= writeKeys.length;
  const onPath = here.length <= writeKeys.length && here.every((key, index) => key === writeKeys[index]);
  if (!inside && !onPath) return null;
  const context = { auth, newRoot, oldRoot, vars, newNode, oldNode: at(oldRoot, here) };
  if (rule['.validate'] !== undefined && !run(rule['.validate'], context)) return `.validate falla en /${here.join('/')}: ${String(rule['.validate']).slice(0, 140)}`;
  const children = isRecord(newNode) ? Object.keys(newNode) : [];
  for (const key of children) {
    const next = childRule(rule, key);
    const childHere = [...here, key];
    const childInside = childHere.length >= writeKeys.length && writeKeys.every((part, index) => part === childHere[index]);
    const childOnPath = childHere.length <= writeKeys.length && childHere.every((part, index) => part === writeKeys[index]);
    if (!childInside && !childOnPath) continue;
    if (next === null) continue;
    const failure = validateNode(next.rule, childHere, { ...vars, ...next.vars }, newRoot, oldRoot, auth, writeKeys, value);
    if (failure !== null) return failure;
  }
  return null;
}

/** Lectura permitida en `path` para `auth`. */
export function checkRead(rules, root, path, auth) {
  const keys = path.split('/').filter(Boolean);
  let rule = rules.rules;
  let vars = {};
  for (let depth = 0; depth <= keys.length; depth++) {
    const context = { auth, newRoot: root, oldRoot: root, vars, newNode: at(root, keys.slice(0, depth)), oldNode: at(root, keys.slice(0, depth)) };
    if (rule['.read'] !== undefined && run(rule['.read'], context)) return true;
    if (depth < keys.length) {
      const next = childRule(rule, keys[depth]);
      if (next === null) return false;
      rule = next.rule;
      vars = { ...vars, ...next.vars };
    }
  }
  return false;
}
