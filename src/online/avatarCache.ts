import { ONLINE_TIMEOUT_MS, withTimeout } from './connection.ts';
import { isAvatar } from './avatar.ts';
import { lazyAvatar } from './lazyAvatar.ts';
import type { AvatarBackend } from './lazyAvatar.ts';
import { prepareLazy } from './lazyCloud.ts';

/** Fotos de perfil ya pedidas (por cuenta): el ranking, los amigos y las invitaciones las comparten, y cada una se descarga una sola vez por sesión. */
const cache = new Map<string, Promise<string | null>>();

/**
 * La foto de perfil de cualquier cuenta (las fotos son públicas; el correo no). Devuelve null si no tiene o no es válida, y nunca lanza: una foto que no carga
 * no debe estropear la pantalla. Si la lectura falla (sin conexión) no se recuerda el fallo, para poder reintentarlo.
 */
export function loadAvatar(uid: string, backend: AvatarBackend = lazyAvatar): Promise<string | null> {
  const known = cache.get(uid);
  if (known !== undefined) return known;
  const pending = (async (): Promise<string | null> => {
    try {
      await prepareLazy();
      const raw = await withTimeout(backend.read(uid), ONLINE_TIMEOUT_MS);
      return isAvatar(raw) ? raw : null;
    } catch {
      cache.delete(uid);
      return null;
    }
  })();
  cache.set(uid, pending);
  return pending;
}

/** Recuerda la foto de esta cuenta (al cambiarla o quitarla) para que el resto de pantallas la vean al instante. */
export function rememberAvatar(uid: string, avatar: string | null): void {
  cache.set(uid, Promise.resolve(avatar));
}
