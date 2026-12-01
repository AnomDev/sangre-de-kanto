/** La foto de perfil en redondo, o un muñeco si todavía no tiene. */
export function AvatarBadge({ src, className }: { readonly src: string | null; readonly className: string }) {
  if (src !== null) return <img src={src} alt="" draggable={false} className={`${className} rounded-full object-cover`} />;
  return (
    <span aria-hidden="true" className={`${className} inline-flex items-center justify-center rounded-full bg-slate-800 text-slate-300`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-3/5 w-3/5">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </svg>
    </span>
  );
}
