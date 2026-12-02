import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/index.ts';
import { loadAvatar } from '../online/avatarCache.ts';
import { AvatarBadge } from './AvatarBadge.tsx';

interface UserAvatarProps {
  /** Cuenta de la que se enseña la foto. */
  readonly uid: string;
  readonly className: string;
  /** Si se indica y la cuenta tiene foto, el círculo es un botón que la entrega para verla en grande. */
  readonly onOpen?: (src: string, name: string) => void;
  /** Nombre del dueño, para el texto del botón. */
  readonly name?: string;
}

/**
 * La foto de perfil de otra cuenta. Se descarga cuando el círculo entra en pantalla (así el ranking no pide cien fotos de golpe) y mientras llega, o si no tiene,
 * se ve el muñeco.
 */
export function UserAvatar({ uid, className, onOpen, name = '' }: UserAvatarProps) {
  const [src, setSrc] = useState<string | null>(null);
  const holder = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setSrc(null);
    let cancelled = false;
    const fetchNow = (): void => {
      void loadAvatar(uid).then((avatar) => {
        if (!cancelled) setSrc(avatar);
      });
    };
    const node = holder.current;
    if (node === null || typeof IntersectionObserver === 'undefined') {
      fetchNow();
      return () => {
        cancelled = true;
      };
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        fetchNow();
      }
    });
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [uid]);

  return (
    <span ref={holder} data-user-avatar={uid} className="inline-flex shrink-0">
      {onOpen !== undefined && src !== null ? (
        <button type="button" data-avatar-zoom onClick={() => onOpen(src, name)} aria-label={t('Ver la foto de {name} en grande', { name })} className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          <AvatarBadge src={src} className={`${className} cursor-zoom-in`} />
        </button>
      ) : (
        <AvatarBadge src={src} className={className} />
      )}
    </span>
  );
}
