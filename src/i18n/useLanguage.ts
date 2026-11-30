import { useSyncExternalStore } from 'react';
import { getLanguage, subscribeLanguage } from './index.ts';
import type { Language } from './index.ts';

/** Idioma actual como estado de React: el componente que lo usa se vuelve a pintar al cambiarlo. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
}
