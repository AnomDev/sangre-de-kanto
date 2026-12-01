/** Lo que la foto de perfil necesita del servidor (en el juego es Firebase). */
export interface AvatarBackend {
  /** Valor crudo de la foto de la cuenta, o null si no tiene. */
  read(uid: string): Promise<unknown>;
  write(uid: string, avatar: string | null): Promise<void>;
}

/** La foto de perfil en Firebase, que solo se descarga cuando hace falta (con la sesión iniciada). */
export const lazyAvatar: AvatarBackend = {
  read: async (uid) => (await import('./avatarStore.ts')).readAvatar(uid),
  write: async (uid, avatar) => (await import('./avatarStore.ts')).writeAvatar(uid, avatar),
};
