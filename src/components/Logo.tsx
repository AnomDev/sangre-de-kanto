import logoUrl from '../assets/logo.png';

/** Logotipo del juego: Porygon sujetando un abanico de cartas. Es decorativo; el nombre del juego va siempre en el título. */
export function Logo({ className = '' }: { readonly className?: string }) {
  return <img src={logoUrl} alt="" aria-hidden="true" draggable={false} className={`menu-emblem ${className}`.trim()} />;
}
