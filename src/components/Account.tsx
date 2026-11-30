import { useState } from 'react';
import type { FormEvent } from 'react';
import { loginAccount, logoutAccount, registerAccount, requestPasswordReset } from '../online/auth.ts';
import type { AccountUser } from '../online/auth.ts';
import { MIN_PASSWORD_LENGTH, describeAuthError, validateCredentials } from '../online/authErrors.ts';
import type { AuthMode } from '../online/authErrors.ts';
import type { OwnedCounts } from '../game/drops.ts';
import type { PlayerStats } from '../game/stats.ts';
import type { Card } from '../game/types.ts';
import { StatsPanel } from './StatsPanel.tsx';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';

interface AccountProps {
  /** La cuenta con la sesión iniciada, o null. */
  readonly user: AccountUser | null;
  /** Las cuentas necesitan las credenciales de Firebase. */
  readonly available: boolean;
  /** Por qué se ha abierto la pantalla (por ejemplo, «Para jugar online necesitas una cuenta»). */
  readonly reason?: string;
  /** Se ha iniciado sesión (o creado la cuenta). */
  readonly onSignedIn: () => void;
  /** Se ha cerrado la sesión. */
  readonly onSignedOut: () => void;
  readonly onClose: () => void;
  /** Instantánea del jugador para el panel de estadísticas (solo con la sesión iniciada). */
  readonly profile?: { readonly stats: PlayerStats | undefined; readonly owned: OwnedCounts; readonly catalog: readonly Card[] };
}

const INPUT = 'w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400';
const BUTTON = 'rounded-lg px-4 py-2 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50';

/**
 * Cuenta del jugador. Con cuenta, la colección de cartas se guarda en la nube (la tienes en cualquier dispositivo y no se pierde al borrar el navegador) y
 * se puede jugar online y apostar: el id de jugador pasa a ser el de la cuenta, así nadie puede hacerse pasar por otro. Sin cuenta se puede jugar contra la IA.
 */
export function Account({ user, available, reason, onSignedIn, onSignedOut, onClose, profile }: AccountProps) {
  useBackHandler(true, onClose);
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setInfo(null);
    const problem = validateCredentials(email, password, mode);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (mode === 'register') await registerAccount(email, password);
      else await loginAccount(email, password);
      setPassword('');
      onSignedIn();
    } catch (failure) {
      setError(describeAuthError(failure));
    } finally {
      setBusy(false);
    }
  };

  const forgot = async (): Promise<void> => {
    setInfo(null);
    const problem = validateCredentials(email, 'x', 'login');
    if (problem !== null) {
      setError(t('Escribe tu correo arriba y vuelve a pulsar: te enviaremos un enlace para elegir otra contraseña.'));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setInfo(t('Te hemos enviado un correo a {v1} para restablecer la contraseña. Revisa también la carpeta de spam.', { v1: email.trim() }));
    } catch (failure) {
      setError(describeAuthError(failure));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async (): Promise<void> => {
    setBusy(true);
    try {
      await logoutAccount();
      onSignedOut();
    } catch (failure) {
      setError(describeAuthError(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main data-account className="app-root app-bg flex w-full flex-col items-center gap-3 overflow-auto px-4 py-6 text-slate-100">
      <header className="flex w-full max-w-md items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-extrabold tracking-tight">{t('Cuenta')}</h1>
          <p className="text-xs text-slate-400">{t('Guarda tu colección en la nube y juega online.')}</p>
        </div>
        <button type="button" data-account-close onClick={onClose} className="shrink-0 rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          {t('Volver')}
        </button>
      </header>

      {reason !== undefined && user === null && (
        <p data-account-reason role="status" className="w-full max-w-md rounded-lg border border-sky-400/50 bg-sky-950/40 px-3 py-2 text-sm text-sky-200">{reason}</p>
      )}

      {!available && (
        <p data-account-unavailable role="alert" className="w-full max-w-md rounded-lg border border-amber-400/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          {t('Las cuentas no están disponibles: faltan las credenciales de Firebase (copia {example} como {env} y vuelve a compilar). Puedes seguir jugando contra la IA como invitado.', { example: '.env.example', env: '.env' })}
        </p>
      )}

      {error !== null && (
        <p data-account-error role="alert" className="w-full max-w-md rounded-lg border border-red-400/60 bg-red-950/50 px-3 py-2 text-sm text-red-200">{error}</p>
      )}
      {info !== null && (
        <p data-account-info role="status" className="w-full max-w-md rounded-lg border border-emerald-400/50 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-200">{info}</p>
      )}

      {user !== null ? (
        <section data-account-signed className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('Sesión iniciada')}</p>
          <p data-account-email className="mt-1 truncate text-lg font-bold">{user.email === '' ? t('Cuenta sin correo') : user.email}</p>
          <p className="mt-2 text-sm text-slate-300">{t('Tu colección de cartas, tus deudas de apuestas y tu progreso están guardados en tu cuenta: puedes abrir el juego desde otro dispositivo o navegador y seguir donde lo dejaste.')}</p>
          <p className="mt-2 text-xs text-slate-500">{t('Tu mazo guardado y tu colección van con tu cuenta. No juegues con la misma cuenta en dos dispositivos a la vez.')}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" data-account-signout disabled={busy} onClick={() => void signOut()} className={`${BUTTON} border border-slate-500 text-slate-200 hover:border-slate-300`}>
              {busy ? t('Cerrando…') : t('Cerrar sesión')}
            </button>
          </div>
        </section>
      ) : (
        <form data-account-form noValidate onSubmit={(event) => void submit(event)} className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/80 p-4">
          <div role="tablist" aria-label={t('Acceso')} className="mb-3 flex gap-1.5">
            {(['login', 'register'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                data-account-tab={value}
                aria-selected={mode === value}
                onClick={() => { setMode(value); setError(null); setInfo(null); }}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${mode === value ? 'border-sky-400 bg-sky-900/50 text-sky-200' : 'border-slate-600 bg-slate-950 text-slate-300 hover:border-slate-300'}`}
              >
                {value === 'login' ? t('Iniciar sesión') : t('Crear cuenta')}
              </button>
            ))}
          </div>
          <label htmlFor="account-email" className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('Correo electrónico')}</label>
          <input id="account-email" data-account-email-input type="email" className={`${INPUT} mt-1`} value={email} maxLength={120} placeholder="ash@correo.com" autoComplete="email" disabled={!available || busy} onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="account-password" className="mt-3 block text-xs font-semibold uppercase tracking-wider text-slate-400">{t('Contraseña')}</label>
          <input id="account-password" data-account-password-input type="password" className={`${INPUT} mt-1`} value={password} maxLength={200} placeholder={mode === 'register' ? t('Al menos {MIN_PASSWORD_LENGTH} caracteres', { MIN_PASSWORD_LENGTH: MIN_PASSWORD_LENGTH }) : t('Tu contraseña')} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} disabled={!available || busy} onChange={(event) => setPassword(event.target.value)} />
          <button type="submit" data-account-submit disabled={!available || busy} className={`${BUTTON} mt-4 w-full bg-sky-500 text-sky-950 hover:bg-sky-400`}>
            {busy ? t('Un momento…') : mode === 'login' ? t('Iniciar sesión') : t('Crear cuenta')}
          </button>
          {mode === 'login' && (
            <button type="button" data-account-forgot disabled={!available || busy} onClick={() => void forgot()} className="mt-2 w-full text-center text-xs text-slate-400 underline hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50">
              {t('He olvidado mi contraseña')}
            </button>
          )}
          <p className="mt-3 text-xs text-slate-500">
            {mode === 'register'
              ? t('Al crear la cuenta, la colección que tengas ahora en este navegador se sube a ella.')
              : t('Si no tienes cuenta, créala en la otra pestaña: es gratis y no necesitas confirmar el correo.')}
          </p>
        </form>
      )}

      {user !== null && profile !== undefined && <StatsPanel stats={profile.stats} owned={profile.owned} catalog={profile.catalog} />}

      <p data-account-guest className="w-full max-w-md text-center text-xs text-slate-500">
        {t('Sin cuenta puedes jugar contra la IA, usar la tienda y armar tu mazo; la colección queda solo en este navegador. El modo multijugador y las apuestas necesitan cuenta.')}
      </p>
    </main>
  );
}
