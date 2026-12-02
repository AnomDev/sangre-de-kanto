import type { Bet } from '../game/bets.ts';
import type { InviteView } from '../hooks/useFriends.ts';
import { t } from '../i18n/index.ts';

/** La apuesta de una invitación, en una frase corta. */
export const inviteBetText = (bet: Bet): string => (bet === 0 ? t('sin apuesta') : bet === 1 ? t('apuesta de 1 carta') : t('apuesta de {bet} cartas', { bet: bet }));

interface InviteToastProps {
  readonly invite: InviteView;
  /** Cuántas invitaciones más esperan detrás de esta. */
  readonly more: number;
  readonly busy?: boolean;
  /** Si aceptar obliga a dejar una partida en curso: se avisa y el botón pasa a «Aceptar y salir». */
  readonly leavesGame?: boolean;
  readonly onAccept: () => void;
  /** «Cancelar»: rechaza la invitación. */
  readonly onDecline: () => void;
  /** «Espera»: avisa al amigo de que estás ocupado y esconde este aviso un rato. */
  readonly onWait: () => void;
}

/** Aviso que salta en cualquier pantalla cuando un amigo te invita a una partida. */
export function InviteToast({ invite, more, busy = false, leavesGame = false, onAccept, onDecline, onWait }: InviteToastProps) {
  return (
    <div data-invite-toast role="alertdialog" aria-live="assertive" aria-label={t('Invitación a una partida')} className="fixed inset-x-2 z-50 mx-auto flex max-w-md flex-col gap-2 rounded-xl border-2 border-sky-400 bg-slate-900/95 p-3 text-slate-100 shadow-2xl" style={{ top: 'max(0.5rem, env(safe-area-inset-top))' }}>
      <p className="text-sm font-bold">
        {t('{name} te invita a una partida', { name: invite.name })}
        <span className="ml-1 text-xs font-semibold text-amber-300">({inviteBetText(invite.bet)})</span>
      </p>
      {more > 0 && <p className="text-[0.7rem] text-slate-400">{t('Y {more} invitaciones más esperando.', { more: more })}</p>}
      {leavesGame && <p data-invite-leaves className="text-[0.7rem] text-amber-300">{t('Si aceptas, dejas la partida que tienes en curso.')}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" data-invite-accept disabled={busy} onClick={onAccept} className="rounded-lg bg-sky-500 px-3 py-1.5 text-sm font-bold text-sky-950 hover:bg-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50">
          {leavesGame ? t('Aceptar y salir') : t('Aceptar')}
        </button>
        <button type="button" data-invite-wait disabled={busy} onClick={onWait} className="rounded-lg border border-amber-400/70 px-3 py-1.5 text-sm font-semibold text-amber-200 hover:border-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50">
          {t('Espera')}
        </button>
        <button type="button" data-invite-decline disabled={busy} onClick={onDecline} className="rounded-lg border border-slate-500 px-3 py-1.5 text-sm font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50">
          {t('Cancelar')}
        </button>
      </div>
    </div>
  );
}
