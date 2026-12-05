/**
 * Mini runtime de React para las pruebas: ejecuta hooks y componentes de función SIN navegador. Sustituye a `react` solo dentro del empaquetado de pruebas
 * (ver `loadModule(..., { hooks: true })` en `_ui.ts`); la aplicación real usa React de verdad. Implementa lo que usa el código bajo prueba: estado, referencias,
 * memoización, efectos (con su limpieza y el orden de React: primero todas las limpiezas, luego todos los efectos) y `useSyncExternalStore`.
 * No pinta nada: el resultado de un componente es su árbol de elementos, que las pruebas recorren para encontrar botones y llamar a sus manejadores.
 */

interface Slot {
  value?: unknown;
  deps?: readonly unknown[] | undefined;
  ref?: { current: unknown };
  set?: (next: unknown) => void;
  effect?: () => (() => void) | void;
  cleanup?: (() => void) | undefined;
  hasRun?: boolean;
}

interface Instance {
  fn: (props: never) => unknown;
  props: unknown;
  slots: Slot[];
  index: number;
  result: unknown;
  dirty: boolean;
  rendering: boolean;
  acting: number;
  unmounted: boolean;
  renders: number;
  pending: Slot[];
}

let current: Instance | null = null;

const sameDeps = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined): boolean =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((item, index) => Object.is(item, b[index]));

function slot(): Slot {
  const instance = current;
  if (instance === null) throw new Error('Un hook se ha llamado fuera de un componente montado con mount()');
  const index = instance.index++;
  instance.slots[index] ??= {};
  return instance.slots[index];
}

function commitEffects(instance: Instance): void {
  const pending = instance.pending;
  instance.pending = [];
  for (const item of pending) {
    if (item.cleanup !== undefined) item.cleanup();
    item.cleanup = undefined;
  }
  for (const item of pending) {
    const cleanup = item.effect?.();
    item.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
  }
}

function render(instance: Instance): void {
  instance.rendering = true;
  current = instance;
  instance.index = 0;
  instance.pending = [];
  try {
    instance.result = instance.fn(instance.props as never);
    instance.renders++;
  } finally {
    current = null;
    instance.rendering = false;
  }
  commitEffects(instance);
}

function flush(instance: Instance): void {
  for (let guard = 0; instance.dirty && !instance.unmounted; guard++) {
    if (guard > 100) throw new Error('Bucle de renderizado: el componente no se estabiliza');
    instance.dirty = false;
    render(instance);
  }
}

export function useState<T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void] {
  const instance = current as Instance;
  const item = slot();
  if (!('value' in item)) item.value = typeof initial === 'function' ? (initial as () => T)() : initial;
  item.set ??= (next) => {
    const value = typeof next === 'function' ? (next as (previous: unknown) => unknown)(item.value) : next;
    if (Object.is(value, item.value)) return;
    item.value = value;
    instance.dirty = true;
    if (!instance.rendering && instance.acting === 0) flush(instance);
  };
  return [item.value as T, item.set as (next: T | ((previous: T) => T)) => void];
}

export function useRef<T>(initial: T): { current: T } {
  const item = slot();
  item.ref ??= { current: initial };
  return item.ref as { current: T };
}

export function useMemo<T>(factory: () => T, deps?: readonly unknown[]): T {
  const item = slot();
  if (!item.hasRun || deps === undefined || !sameDeps(item.deps, deps)) {
    item.value = factory();
    item.deps = deps;
    item.hasRun = true;
  }
  return item.value as T;
}

export function useCallback<T>(callback: T, deps?: readonly unknown[]): T {
  return useMemo(() => callback, deps);
}

export function useEffect(effect: () => (() => void) | void, deps?: readonly unknown[]): void {
  const instance = current as Instance;
  const item = slot();
  if (!item.hasRun || deps === undefined || !sameDeps(item.deps, deps)) {
    item.effect = effect;
    item.deps = deps;
    item.hasRun = true;
    instance.pending.push(item);
  }
}

export const useLayoutEffect = useEffect;

export function useSyncExternalStore<T>(_subscribe: (notify: () => void) => () => void, getSnapshot: () => T): T {
  return getSnapshot();
}

export function createContext<T>(defaultValue: T): { _default: T; Provider: unknown; Consumer: unknown } {
  return { _default: defaultValue, Provider: 'context-provider', Consumer: 'context-consumer' };
}

export function useContext<T>(context: { _default: T }): T {
  return context._default;
}

export const Fragment = Symbol.for('react.fragment');
export const Suspense = 'suspense';
export const memo = <T>(component: T): T => component;
export const lazy = <T>(factory: T): T => factory;
export const forwardRef = <T>(component: T): T => component;

export interface Mounted<R = unknown> {
  /** Lo que devolvió el componente o hook en el último renderizado. */
  readonly result: R;
  readonly renders: number;
  /** Ejecuta `action` y después renderiza lo que haya cambiado (como `act` de React: agrupa los cambios de estado). */
  act(action: () => void): void;
  rerender(props?: unknown): void;
  /** Ejecuta las limpiezas de los efectos, como al desmontar. */
  unmount(): void;
}

export function mount<P, R>(fn: (props: P) => R, props: P): Mounted<R> {
  const instance: Instance = { fn: fn as never, props, slots: [], index: 0, result: undefined, dirty: true, rendering: false, acting: 0, unmounted: false, renders: 0, pending: [] };
  flush(instance);
  return {
    get result() { return instance.result as R; },
    get renders() { return instance.renders; },
    act(action) {
      instance.acting++;
      try {
        action();
      } finally {
        instance.acting--;
      }
      flush(instance);
    },
    rerender(next) {
      if (next !== undefined) instance.props = next;
      instance.dirty = true;
      flush(instance);
    },
    unmount() {
      instance.unmounted = true;
      for (const item of instance.slots) {
        if (item.cleanup !== undefined) item.cleanup();
        item.cleanup = undefined;
      }
    },
  };
}
