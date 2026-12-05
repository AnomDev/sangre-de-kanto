import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Arnés para probar la interfaz sin navegador. Empaqueta un módulo (.ts/.tsx) con esbuild (el que ya trae Vite), lo carga en Node y ofrece dos formas de usarlo:
 *  - SSR: `renderToStaticMarkup` (react-dom/server) pinta un componente a HTML real. Sirve para comprobar textos, botones y clases.
 *  - Hooks: con `{ hooks: true }` `react` se sustituye por un mini runtime (`_react-stub.ts`) y `__mount` ejecuta hooks y componentes con estado, efectos y temporizadores.
 *    El resultado de un componente es su árbol de elementos; `byData`/`click` encuentran un botón por su `data-*` y llaman a su manejador, como un clic.
 * Antes de cargar el módulo se simula un navegador mínimo (`installBrowser`): `window`, `document`, `localStorage`, `matchMedia`, `Audio`, `Element`...
 * Con eso se prueba «móvil» (puntero táctil, ventana estrecha) y «PC» (ratón, ventana ancha).
 */

const require = createRequire(import.meta.url);
const { build } = require('esbuild') as typeof import('esbuild');
const ROOT = resolve(import.meta.dirname, '..');

export interface BrowserOptions {
  readonly touch?: boolean;
  readonly width?: number;
  readonly height?: number;
  readonly language?: string;
  readonly storage?: Readonly<Record<string, string>>;
  readonly fullscreenEnabled?: boolean;
}

export interface FakeAudio {
  readonly src: string;
  loop: boolean;
  volume: number;
  paused: boolean;
  currentTime: number;
  playCalls: number;
  pauseCalls: number;
}

/** Elemento de DOM mínimo: lo justo para `closest`, `dataset`, `hasAttribute` y `getBoundingClientRect`, que es lo que usa la capa de fichas. */
export class FakeElement {
  readonly attributes = new Map<string, string>();
  parent: FakeElement | null = null;
  isConnected = true;
  constructor(attributes: Readonly<Record<string, string>> = {}) {
    for (const [name, value] of Object.entries(attributes)) this.attributes.set(name, value);
  }
  get dataset(): Record<string, string | undefined> {
    const data: Record<string, string | undefined> = {};
    for (const [name, value] of this.attributes) {
      if (name.startsWith('data-')) data[name.slice(5).replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] = value;
    }
    return data;
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  closest(selector: string): FakeElement | null {
    const name = /^\[([^\]=]+)\]$/.exec(selector)?.[1];
    if (name === undefined) return null;
    for (let element: FakeElement | null = this; element !== null; element = element.parent) if (element.hasAttribute(name)) return element;
    return null;
  }
  matches(): boolean {
    return false;
  }
  getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
    return { left: 100, top: 200, right: 160, bottom: 260, width: 60, height: 60 };
  }
}

export interface BrowserHandle {
  readonly storage: Map<string, string>;
  readonly audios: FakeAudio[];
  readonly listeners: Map<string, Set<(event: unknown) => void>>;
  /** Mensajes que ha pedido `window.confirm`. */
  readonly confirms: string[];
  answerConfirm(value: boolean): void;
  dispatch(type: string, event?: Record<string, unknown>): void;
  listenerCount(type: string): number;
  setHidden(hidden: boolean): void;
  uninstall(): void;
}

/** Evalúa una consulta de medios sencilla contra el navegador simulado: `pointer`, `hover`, `min/max-width`, `min/max-height` y listas con coma. */
function matches(query: string, options: Required<Pick<BrowserOptions, 'touch' | 'width' | 'height'>>): boolean {
  return query.split(',').some((part) => {
    const clauses = [...part.matchAll(/\(([^)]+)\)/g)].map((match) => match[1].trim());
    if (clauses.length === 0) return false;
    return clauses.every((clause) => {
      const [name, rawValue] = clause.split(':').map((text) => text.trim());
      const value = rawValue ?? '';
      if (name === 'pointer') return value === (options.touch ? 'coarse' : 'fine');
      if (name === 'hover') return value === (options.touch ? 'none' : 'hover');
      if (name === 'min-width') return options.width >= parseFloat(value) * (value.endsWith('rem') ? 16 : 1);
      if (name === 'max-width') return options.width <= parseFloat(value) * (value.endsWith('rem') ? 16 : 1);
      if (name === 'min-height') return options.height >= parseFloat(value);
      if (name === 'max-height') return options.height <= parseFloat(value);
      return false;
    });
  });
}

export function installBrowser(options: BrowserOptions = {}): BrowserHandle {
  const resolved = { touch: options.touch ?? false, width: options.width ?? 1280, height: options.height ?? 800 };
  const storage = new Map<string, string>(Object.entries(options.storage ?? {}));
  const audios: FakeAudio[] = [];
  const confirms: string[] = [];
  let confirmAnswer = true;
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const g = globalThis as Record<string, unknown>;
  const previous: Record<string, PropertyDescriptor | undefined> = {};
  const define = (name: string, value: unknown): void => {
    previous[name] = Object.getOwnPropertyDescriptor(g, name);
    Object.defineProperty(g, name, { value, configurable: true, writable: true });
  };
  const add = (type: string, listener: (event: unknown) => void): void => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type)?.add(listener);
  };
  const remove = (type: string, listener: (event: unknown) => void): void => void listeners.get(type)?.delete(listener);

  const localStorage = {
    getItem: (key: string): string | null => storage.get(key) ?? null,
    setItem: (key: string, value: string): void => void storage.set(key, String(value)),
    removeItem: (key: string): void => void storage.delete(key),
  };
  const documentState = { hidden: false };
  const documentLike = {
    get hidden() { return documentState.hidden; },
    fullscreenEnabled: options.fullscreenEnabled ?? true,
    fullscreenElement: null,
    documentElement: { lang: 'es', clientWidth: resolved.width, clientHeight: resolved.height, style: {} },
    addEventListener: add,
    removeEventListener: remove,
  };
  const windowLike = {
    localStorage,
    innerWidth: resolved.width,
    innerHeight: resolved.height,
    navigator: { language: options.language ?? 'es-ES', userAgent: 'prueba' },
    addEventListener: add,
    removeEventListener: remove,
    setTimeout: (...args: Parameters<typeof setTimeout>) => globalThis.setTimeout(...args),
    clearTimeout: (...args: Parameters<typeof clearTimeout>) => globalThis.clearTimeout(...args),
    setInterval: (...args: Parameters<typeof setInterval>) => globalThis.setInterval(...args),
    clearInterval: (...args: Parameters<typeof clearInterval>) => globalThis.clearInterval(...args),
    frameElement: null,
    confirm: (message: string): boolean => {
      confirms.push(message);
      return confirmAnswer;
    },
    matchMedia: (query: string) => ({
      matches: matches(query, resolved),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  };

  class AudioStub implements FakeAudio {
    src: string;
    loop = false;
    volume = 1;
    paused = true;
    currentTime = 0;
    preload = '';
    playCalls = 0;
    pauseCalls = 0;
    constructor(src = '') {
      this.src = src;
      audios.push(this);
    }
    addEventListener(): void {}
    load(): void {}
    play(): Promise<void> {
      this.playCalls++;
      this.paused = false;
      return Promise.resolve();
    }
    pause(): void {
      this.pauseCalls++;
      this.paused = true;
    }
  }

  define('window', windowLike);
  define('document', documentLike);
  define('localStorage', localStorage);
  define('navigator', windowLike.navigator);
  define('Audio', AudioStub);
  define('matchMedia', windowLike.matchMedia);
  define('Element', FakeElement);

  return {
    storage,
    audios,
    listeners,
    confirms,
    answerConfirm(value) {
      confirmAnswer = value;
    },
    listenerCount: (type) => listeners.get(type)?.size ?? 0,
    dispatch(type, event = {}) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener({ type, preventDefault: () => undefined, stopPropagation: () => undefined, ...event });
    },
    setHidden(hidden) {
      documentState.hidden = hidden;
      for (const listener of [...(listeners.get('visibilitychange') ?? [])]) listener({ type: 'visibilitychange' });
    },
    uninstall() {
      for (const [name, descriptor] of Object.entries(previous)) {
        if (descriptor === undefined) delete g[name];
        else Object.defineProperty(g, name, descriptor);
      }
    },
  };
}

/**
 * `renderToString` lee `useSyncExternalStore` con su instantánea de SERVIDOR, y `useMediaQuery` devuelve ahí su valor por defecto. En el navegador de verdad se lee
 * `matchMedia`, así que aquí se cambia, solo en el empaquetado de pruebas, esa lectura por la de cliente: el resto del hook (y las consultas que usa cada componente) es el real.
 */
const clientMediaQueries = {
  name: 'consultas-de-medios-de-cliente',
  setup(builder: import('esbuild').PluginBuild): void {
    builder.onLoad({ filter: /hooks[\\/]useMediaQuery\.ts$/ }, (args) => {
      const source = readFileSync(args.path, 'utf8').replace(/\r\n/g, '\n');
      const patched = source.replace('    () => fallback,\n  );', "    () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback),\n  );");
      if (patched === source) throw new Error('El arnés de pruebas ya no reconoce useMediaQuery: hay que actualizar clientMediaQueries en tests/_ui.ts');
      return { contents: patched, loader: 'ts' };
    });
  },
};

/** Sustituye exactamente el módulo `react` (no `react/jsx-runtime`, que sigue siendo el de verdad) por el mini runtime de pruebas. */
const reactStub = (stubPath: string): import('esbuild').Plugin => ({
  name: 'react-de-pruebas',
  setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: stubPath }));
  },
});

const CACHE = join(ROOT, 'node_modules', '.cache', 'axet-ui-tests');
let counter = 0;

export interface LoadOptions {
  /** Sustituye `react` por el mini runtime y expone `__mount`. */
  readonly hooks?: boolean;
}

export interface Mounted<R = unknown> {
  readonly result: R;
  readonly renders: number;
  act(action: () => void): void;
  rerender(props?: unknown): void;
  unmount(): void;
}

export interface HookRuntime {
  readonly __mount: <P, R>(fn: (props: P) => R, props: P) => Mounted<R>;
}

/** Empaqueta `entry` (ruta desde la raíz del proyecto) y lo importa. Los .mp3 se sustituyen por su nombre de fichero, como hace Vite. */
export async function loadModule<T = Record<string, unknown>>(entry: string, options: LoadOptions = {}): Promise<T & HookRuntime> {
  const entryPath = resolve(ROOT, entry).replace(/\\/g, '/');
  const stubPath = resolve(ROOT, 'tests/_react-stub.ts').replace(/\\/g, '/');
  const hooks = options.hooks === true;
  const result = await build({
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    target: 'node20',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/server', 'firebase', 'firebase/*', '@capacitor/*', '@capgo/*'].filter((name) => !(hooks && name === 'react')),
    loader: { '.mp3': 'file', '.png': 'file' },
    assetNames: '[name]',
    publicPath: '/assets',
    define: { __APP_VERSION__: '"prueba"' },
    absWorkingDir: ROOT,
    logLevel: 'silent',
    outdir: join(CACHE, 'assets'),
    plugins: hooks ? [clientMediaQueries, reactStub(stubPath)] : [clientMediaQueries],
    ...(hooks
      ? {
          stdin: { contents: `export * from ${JSON.stringify(entryPath)};\nexport { mount as __mount } from ${JSON.stringify(stubPath)};`, resolveDir: ROOT, loader: 'ts' as const, sourcefile: 'entrada.ts' },
        }
      : { entryPoints: [entryPath] }),
  });
  mkdirSync(CACHE, { recursive: true });
  const dir = mkdtempSync(join(CACHE, 'b-'));
  const file = join(dir, `bundle-${++counter}.mjs`);
  writeFileSync(file, result.outputFiles.find((output) => output.path.endsWith('.js'))?.text ?? '');
  try {
    return (await import(`${pathToFileURL(file.replace(/\\/g, '/')).href}?v=${counter}`)) as T & HookRuntime;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const count = (html: string, pattern: RegExp): number => (html.match(pattern) ?? []).length;

/** Un elemento de React tal y como lo devuelve el JSX (`type`, `props`); no es el DOM. */
export interface Node {
  readonly type: unknown;
  readonly props: Record<string, unknown>;
}

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && 'props' in value && 'type' in value;

/** Todos los elementos del árbol (y sus hijos, en cualquier profundidad) que cumplen `predicate`. No expande los componentes hijos: sus `props` sí se ven. */
export function findAll(tree: unknown, predicate: (node: Node) => boolean): Node[] {
  const found: Node[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!isNode(value)) return;
    if (predicate(value)) found.push(value);
    visit(value.props.children);
  };
  visit(tree);
  return found;
}

/** Los elementos que llevan el atributo `data-…` (con ese valor, si se indica). */
export const byData = (tree: unknown, name: string, value?: string): Node[] =>
  findAll(tree, (node) => name in node.props && (value === undefined || String(node.props[name]) === value));

/** El texto de un elemento: lo que hay en sus hijos de tipo texto o número, de forma recursiva. */
export function treeText(tree: unknown): string {
  const parts: string[] = [];
  const visit = (value: unknown): void => {
    if (typeof value === 'string' || typeof value === 'number') parts.push(String(value));
    else if (Array.isArray(value)) value.forEach(visit);
    else if (isNode(value)) visit(value.props.children);
  };
  visit(tree);
  return parts.join('').replace(/\s+/g, ' ').trim();
}

/** Pulsa un elemento: llama a su `onClick`. Falla si no existe o si está desactivado (un botón desactivado no recibe clics). */
export function click(node: Node | undefined, label = 'elemento'): void {
  if (node === undefined) throw new Error(`No existe el ${label}`);
  if (node.props.disabled === true) throw new Error(`El ${label} está desactivado`);
  const handler = node.props.onClick;
  if (typeof handler !== 'function') throw new Error(`El ${label} no tiene onClick`);
  (handler as (event: unknown) => void)({ preventDefault: () => undefined, stopPropagation: () => undefined });
}
