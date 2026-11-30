import { EN } from './en.ts';

export type Language = 'es' | 'en';

export const LANGUAGES: readonly { readonly code: Language; readonly name: string }[] = [
  { code: 'es', name: 'Español' },
  { code: 'en', name: 'English' },
];

export const LANGUAGE_STORAGE_KEY = 'sangre_de_kanto_idioma';

type Params = Readonly<Record<string, string | number>>;

let current: Language | null = null;
const listeners = new Set<() => void>();

const isLanguage = (value: unknown): value is Language => value === 'es' || value === 'en';

/** Idioma inicial: el que eligió el jugador y, si nunca eligió, el del navegador (español salvo que sea inglés). Fuera del navegador (pruebas) siempre es español. */
function detect(): Language {
  if (typeof window === 'undefined') return 'es';
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguage(stored)) return stored;
  } catch {
    // sin almacenamiento: se usa el idioma del navegador
  }
  const browser = typeof window.navigator?.language === 'string' ? window.navigator.language.toLowerCase() : 'es';
  return browser.startsWith('en') ? 'en' : 'es';
}

export function getLanguage(): Language {
  current ??= detect();
  return current;
}

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Cambia el idioma, lo recuerda entre sesiones y avisa a la interfaz. */
export function setLanguage(next: Language): void {
  current = next;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  } catch {
    // sin almacenamiento: el ajuste solo dura esta sesión
  }
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  for (const listener of listeners) listener();
}

/** Para las pruebas: vuelve a decidir el idioma como la primera vez. */
export function resetLanguage(): void {
  current = null;
}

/**
 * Traduce un texto. La clave es el propio texto en español (así el código se lee igual que antes y, si falta la traducción, se ve el español). Los huecos van entre
 * llaves: `t('Te faltan {n} €', { n: 5 })`. El inglés está en `en.ts`; una prueba comprueba que no falta ninguna.
 */
export function t(text: string, params?: Params): string {
  const template = getLanguage() === 'es' ? text : (EN[text] ?? text);
  if (params === undefined) return template;
  return template.replace(/\{(\w+)\}/g, (hole, name: string) => (name in params ? String(params[name]) : hole));
}

/** Etiqueta de localización para dar formato a números y fechas según el idioma elegido. */
export const localeTag = (): string => (getLanguage() === 'es' ? 'es-ES' : 'en-GB');

/** Une una lista de textos como una frase: «a, b y c» / «a, b and c». */
export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return t('{head} y {last}', { head: items.slice(0, -1).join(', '), last: items[items.length - 1] ?? '' });
}

/**
 * Marca un texto que vive en una tabla a nivel de módulo (se crea al cargar y no puede traducirse entonces): devuelve el mismo texto en español y quien lo muestra
 * debe pasarlo por `t()`. Sirve también para que la prueba de traducciones lo encuentre.
 */
export const T = (text: string): string => text;
