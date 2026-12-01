import { useEffect, useRef, useState } from 'react';
import { loadAvatar } from '../online/avatarCache.ts';
import { AvatarBadge } from './AvatarBadge.tsx';

interface UserAvatarProps {
  /** Cuenta de la que se enseña la foto. */
  readonly uid: string;
  readonly className: string;
}

/**
 * La foto de perfil de otra cuenta. Se descarga cuando el círculo entra en pantalla (así el ranking no pide cien fotos de golpe) y mientras llega, o si no tiene,
 * se ve el muñeco.
 */
export function UserAvatar({ uid, className }: UserAvatarProps) {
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
      <AvatarBadge src={src} className={className} />
    </span>
  );
}
