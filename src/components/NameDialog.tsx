import { useState } from 'react';
import type { FormEvent } from 'react';
import type { ChooseNameResult } from '../hooks/useProfile.ts';
import { t } from '../i18n/index.ts';
import { useBackHandler } from '../navigation/useBackHandler.ts';
import { NAME_MAX, NAME_MIN, checkName } from '../online/profile.ts';

interface NameDialogProps {
  /** Reserva el nombre en la cuenta; se llama solo tras marcar que se entiende que es definitivo. */
  readonly onChoose: (name: string) => Promise<ChooseNameResult>;
  readonly onClose: () => void;
}

/** Diálogo para elegir el nombre de entrenador. El nombre es definitivo (queda ligado a la cuenta y no se puede cambiar), y aquí se avisa claramente antes de guardarlo. */
export function NameDialog({ onChoose, onClose }: NameDialogProps) {
  useBackHandler(true, onClose);
  const [value, setValue] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checked = checkName(value);
  const canSave = checked.ok && agreed && !busy;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!checked.ok || !agreed || busy) return;
    setBusy(true);
    setError(null);
    const result = await onChoose(checked.name);
    setBusy(false);
    if (result.ok) onClose();
    else setError(result.message);
  };

  return (
    <div data-name-dialog role="dialog" aria-modal="true" aria-label={t('Elige tu nombre de entrenador')} onClick={busy ? undefined : onClose} className="fixed inset-0 z-40 flex items-center justify-center overflow-auto bg-black/70 p-4">
      <form onClick={(event) => event.stopPropagation()} onSubmit={(event) => void submit(event)} className="w-full max-w-sm rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-2xl">
        <h2 className="text-lg font-extrabold">{t('Elige tu nombre de entrenador')}</h2>
        <p className="mt-1 text-xs text-slate-400">{t('Es el nombre con el que aparecerás en el ranking y en las salas online.')}</p>

        <p data-name-warning role="alert" className="mt-3 rounded-lg border border-amber-400/70 bg-amber-950/50 px-3 py-2 text-sm font-semibold text-amber-200">
          {t('Atención: el nombre es definitivo. Queda asociado a tu cuenta y no podrás cambiarlo nunca más. Será visible para todos los jugadores.')}
        </p>

        <label htmlFor="trainer-name-input" className="mt-3 block text-[0.7rem] font-semibold uppercase tracking-wider text-slate-400">{t('Nombre')}</label>
        <input
          id="trainer-name-input"
          data-name-input
          value={value}
          maxLength={NAME_MAX + 4}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Ash_Ketchum"
          disabled={busy}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
        />
        <p data-name-hint className={`mt-1 text-xs ${value !== '' && !checked.ok ? 'text-amber-300' : 'text-slate-400'}`}>
          {value !== '' && !checked.ok ? checked.message : t('De {min} a {max} caracteres: letras sin tildes, números, guion (-) y guion bajo (_). No se puede repetir el nombre de otro entrenador.', { min: NAME_MIN, max: NAME_MAX })}
        </p>

        <label className="mt-3 flex items-start gap-2 text-sm text-slate-200">
          <input type="checkbox" data-name-agree checked={agreed} disabled={busy} onChange={(event) => setAgreed(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-400" />
          <span>{t('Entiendo que no podré cambiarlo nunca más.')}</span>
        </label>

        {error !== null && <p data-name-error role="alert" className="mt-3 rounded-lg border border-red-400/60 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" data-name-cancel disabled={busy} onClick={onClose} className="rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm font-semibold text-slate-200 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50">
            {t('Cancelar')}
          </button>
          <button type="submit" data-name-save disabled={!canSave} className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-extrabold text-amber-950 hover:bg-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40">
            {busy ? t('Guardando…') : t('Guardar para siempre')}
          </button>
        </div>
      </form>
    </div>
  );
}
