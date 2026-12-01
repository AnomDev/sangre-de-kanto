import { useCallback, useEffect, useState } from 'react';
import { ONLINE_TIMEOUT_MS, withTimeout } from '../online/connection.ts';
import { AvatarError, fileToAvatar, isAvatar } from '../online/avatar.ts';
import { rememberAvatar } from '../online/avatarCache.ts';
import { lazyAvatar } from '../online/lazyAvatar.ts';
import type { AvatarBackend } from '../online/lazyAvatar.ts';
import { prepareLazy } from '../online/lazyCloud.ts';
import { t } from '../i18n/index.ts';

export type AvatarResult = { readonly ok: true; readonly message?: string } | { readonly ok: false; readonly message: string };

export interface AvatarApi {
  /** La foto de perfil (un JPEG en base64 ya validado), o null si no tiene. */
  readonly avatar: string | null;
  /** Procesa y guarda la foto elegida (se recorta al cuadrado y se reduce). */
  change(file: File): Promise<AvatarResult>;
  /** Quita la foto de perfil. */
  remove(): Promise<AvatarResult>;
}

const localKey = (uid: string): string => `sangre_de_kanto_foto_${uid}`;

function readLocal(uid: string | null): string | null {
  if (uid === null) return null;
  try {
    const value = localStorage.getItem(localKey(uid));
    return isAvatar(value) ? value : null;
  } catch {
    return null;
  }
}

function writeLocal(uid: string, avatar: string | null): void {
  try {
    if (avatar === null) localStorage.removeItem(localKey(uid));
    else localStorage.setItem(localKey(uid), avatar);
  } catch {
    // sin almacenamiento: la foto solo queda en la nube
  }
}

/**
 * La foto de perfil de la cuenta. Se enseña al instante desde la copia de este dispositivo y se compara con la de la nube al abrir la sesión: si la cuenta ya
 * tiene una (puesta desde otro dispositivo) se usa esa, y si solo está en este dispositivo se sube. Si la nube falla, la foto se queda en este dispositivo y se avisa.
 */
export function useAvatar(uid: string | null, backend: AvatarBackend = lazyAvatar): AvatarApi {
  const [avatar, setAvatar] = useState<string | null>(() => readLocal(uid));

  useEffect(() => {
    if (uid === null) return undefined;
    let cancelled = false;
    void (async () => {
      try {
        await prepareLazy();
        const raw = await withTimeout(backend.read(uid), ONLINE_TIMEOUT_MS);
        if (cancelled) return;
        if (isAvatar(raw)) {
          writeLocal(uid, raw);
          rememberAvatar(uid, raw);
          setAvatar(raw);
          return;
        }
        const local = readLocal(uid);
        if (local !== null) await withTimeout(backend.write(uid, local), ONLINE_TIMEOUT_MS);
        rememberAvatar(uid, local);
      } catch {
        // sin conexión o sin permiso: se sigue con la copia de este dispositivo
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, backend]);

  const save = useCallback(
    async (next: string | null): Promise<AvatarResult> => {
      if (uid === null) return { ok: false, message: t('Necesitas iniciar sesión para tener foto de perfil.') };
      setAvatar(next);
      writeLocal(uid, next);
      rememberAvatar(uid, next);
      try {
        await prepareLazy();
        await withTimeout(backend.write(uid, next), ONLINE_TIMEOUT_MS);
        return { ok: true };
      } catch {
        return { ok: true, message: t('La foto se ha guardado solo en este dispositivo: no se pudo subir a tu cuenta. Se volverá a intentar al abrir el juego.') };
      }
    },
    [uid, backend],
  );

  const change = useCallback(
    async (file: File): Promise<AvatarResult> => {
      try {
        return await save(await fileToAvatar(file));
      } catch (cause) {
        return { ok: false, message: cause instanceof AvatarError ? cause.message : t('No se pudo procesar la imagen. Prueba con otra.') };
      }
    },
    [save],
  );

  const remove = useCallback((): Promise<AvatarResult> => save(null), [save]);

  return { avatar, change, remove };
}
