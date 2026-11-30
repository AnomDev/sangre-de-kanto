import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isPermissionDenied } from '../game/cloudSync.ts';
import type { CollectionState } from '../game/collection.ts';
import { ONLINE_TIMEOUT_MS, withTimeout } from '../online/connection.ts';
import { lazyProfile } from '../online/lazyProfile.ts';
import type { ProfileBackend } from '../online/lazyProfile.ts';
import { prepareLazy } from '../online/lazyCloud.ts';
import { buildProfile, checkName, parseProfile, profileKey } from '../online/profile.ts';
import { t } from '../i18n/index.ts';

/** `none` = sin cuenta (invitado); `loading` mientras se lee el perfil; `ready` con o sin nombre; `error` si no se pudo leer. */
export type ProfileStatus = 'none' | 'loading' | 'ready' | 'error';

export type ChooseNameResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface ProfileApi {
  readonly status: ProfileStatus;
  /** El nombre de entrenador de la cuenta, o null si aún no lo ha elegido. Una vez elegido no cambia nunca. */
  readonly name: string | null;
  /** Por qué no se pudo leer el perfil (solo con `status` `error`). */
  readonly error: string | null;
  /** Elige el nombre de la cuenta. Es definitivo: lo reservan las reglas de la base de datos, así que no se puede repetir ni cambiar. */
  chooseName(input: string): Promise<ChooseNameResult>;
}

/** Cuánto se espera tras un cambio antes de publicar, para juntar varios en una sola escritura. */
const PUBLISH_DELAY_MS = 1500;
/** Cuánto se espera para reintentar una publicación que falló. */
const RETRY_MS = 30_000;

const failure = (error: unknown): string =>
  isPermissionDenied(error)
    ? t('Firebase no deja usar el perfil: faltan por publicar las reglas nuevas (database.rules.json) en Realtime Database > Reglas.')
    : t('No se pudo conectar con tu cuenta. Inténtalo de nuevo en unos segundos.');

/**
 * El perfil público de la cuenta: su nombre de entrenador (que se elige una sola vez) y las cifras que salen en el ranking. Con un nombre elegido publica las cifras
 * (victorias, empates, derrotas, Pokédex y euros gastados) cada vez que cambian, una vez que la colección ya está leída (`enabled`), para no pisarlas con datos viejos.
 */
export function useProfile(uid: string | null, state: CollectionState, enabled: boolean, backend: ProfileBackend = lazyProfile): ProfileApi {
  const [status, setStatus] = useState<ProfileStatus>(uid === null ? 'none' : 'loading');
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const published = useRef<string | null>(null);
  const latest = useRef(state);
  latest.current = state;
  const nameRef = useRef<string | null>(null);
  nameRef.current = name;

  useEffect(() => {
    published.current = null;
    setName(null);
    setError(null);
    if (uid === null) {
      setStatus('none');
      return undefined;
    }
    setStatus('loading');
    let cancelled = false;
    void (async () => {
      try {
        await prepareLazy();
        const raw = await withTimeout(backend.read(uid), ONLINE_TIMEOUT_MS);
        if (cancelled) return;
        const profile = parseProfile(raw);
        published.current = profile === null ? null : profileKey(profile);
        setName(profile === null ? null : profile.name);
        setStatus('ready');
      } catch (cause) {
        if (cancelled) return;
        setError(failure(cause));
        setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, backend]);

  const profile = useMemo(() => (name === null ? null : buildProfile(name, state)), [name, state]);
  const key = profile === null ? null : profileKey(profile);

  useEffect(() => {
    if (uid === null || profile === null || key === null || status !== 'ready' || !enabled || key === published.current) return undefined;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const timer = setTimeout(() => {
      backend.write(uid, profile).then(
        () => {
          published.current = key;
        },
        () => {
          retryTimer = setTimeout(() => setRetry((count) => count + 1), RETRY_MS);
        },
      );
    }, PUBLISH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      if (retryTimer !== null) clearTimeout(retryTimer);
    };
  }, [uid, profile, key, status, enabled, retry, backend]);

  const chooseName = useCallback(
    async (input: string): Promise<ChooseNameResult> => {
      const checked = checkName(input);
      if (!checked.ok) return checked;
      if (uid === null) return { ok: false, message: t('Necesitas iniciar sesión para elegir un nombre.') };
      if (nameRef.current !== null) return { ok: false, message: t('Tu cuenta ya tiene nombre y no se puede cambiar.') };
      try {
        await prepareLazy();
        const claimed = await withTimeout(backend.claim(uid, checked.name), ONLINE_TIMEOUT_MS);
        if (claimed === 'taken') return { ok: false, message: t('Ese nombre ya lo usa otro entrenador. Elige otro.') };
        const first = buildProfile(checked.name, latest.current);
        await withTimeout(backend.write(uid, first), ONLINE_TIMEOUT_MS);
        published.current = profileKey(first);
        setName(checked.name);
        setStatus('ready');
        setError(null);
        return { ok: true };
      } catch (cause) {
        return { ok: false, message: failure(cause) };
      }
    },
    [uid, backend],
  );

  return { status, name, error, chooseName };
}
