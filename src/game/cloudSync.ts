import { COLLECTION_STORAGE_KEY, initialCollection, parseCollection } from './collection.ts';
import type { CollectionState, CollectionStorage } from './collection.ts';
import { fingerprint, fromCloud, planInitialSync } from './cloudCollection.ts';
import type { Card } from './types.ts';
import { t } from '../i18n/index.ts';

/** Estado de la copia en la nube: `local` (modo invitado, no hay nube), `saving`, `synced` o `error` (no se pudo guardar; se reintenta con el siguiente cambio). */
export type SyncStatus = 'local' | 'saving' | 'synced' | 'error';

/** Lo que la sincronización necesita del servidor (en el juego es Firebase; en las pruebas, una nube simulada). */
export interface CloudBackend {
  /** Valor crudo de la cuenta, o null si no hay nada. */
  read(uid: string): Promise<unknown>;
  write(uid: string, state: CollectionState): Promise<void>;
  /** Avisa de cada cambio del valor crudo (incluidos los propios). Devuelve la función que cancela la escucha. */
  watch(uid: string, onData: (raw: unknown) => void): () => void;
}

export interface CloudSyncOptions {
  readonly uid: string;
  readonly catalog: readonly Card[];
  readonly backend: CloudBackend;
  /** Copia de esta cuenta en este navegador (por si no hay conexión). */
  readonly cache: CollectionStorage | null;
  /** Almacenamiento del modo invitado: si la cuenta es nueva, se sube lo que hubiera ahí. */
  readonly guest: CollectionStorage | null;
  /** La colección actual (el hook es quien la guarda). */
  readonly getLatest: () => CollectionState;
  /** Se ha adoptado una colección distinta de la actual (la de la nube, la migrada...). */
  readonly onAdopt: (state: CollectionState) => void;
  readonly onStatus: (status: SyncStatus) => void;
  readonly onNotice: (text: string) => void;
  /** La colección ya está lista para jugar (con la nube o, si no hubo conexión, con la copia local). */
  readonly onReady: () => void;
  /** Se ejecuta antes de la primera lectura (en el juego, comprueba si hay que forzar el long polling). */
  readonly prepare?: () => Promise<void>;
  /** Pone un plazo a una operación de red: rechaza si tarda demasiado. */
  readonly limit?: <T>(promise: Promise<T>) => Promise<T>;
}

/** Firebase rechazó la operación por las reglas de la base de datos (el error trae `PERMISSION_DENIED` en su código o en su texto). */
export function isPermissionDenied(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return /permission[_ -]?denied/i.test(typeof code === 'string' ? code : '') || /permission[_ -]?denied/i.test(typeof message === 'string' ? message : '');
}

const readLocal = (catalog: readonly Card[], storage: CollectionStorage | null): CollectionState | null => {
  if (storage === null) return null;
  try {
    return parseCollection(storage.getItem(COLLECTION_STORAGE_KEY), catalog);
  } catch {
    return null;
  }
};

/**
 * Mantiene la colección de una cuenta igual en este navegador y en la nube, sin depender de React.
 *
 * Regla de oro: **no se escribe nada en la nube hasta haberla leído con éxito.** Si al abrir falla la lectura (mala red) se puede jugar con la copia local,
 * pero esos cambios no se suben: si se hiciera, la colección local (quizá la inicial) pisaría la real de la cuenta. Al volver la conexión se lee primero
 * (`attemptConnect`) y manda la nube; solo si la cuenta estaba vacía se sube lo local.
 *
 * Con la nube leída: decide con qué se queda (`planInitialSync`), guarda cada cambio en orden (una sola escritura a la vez, siempre la colección más
 * reciente), reintenta si falla y recoge los cambios que haga otro dispositivo (ignorando los propios).
 */
export class CloudSync {
  private queue: Promise<boolean> = Promise.resolve(true);
  private pending = 0;
  private stopWatch: (() => void) | null = null;
  private stopped = false;
  private connected = false;
  private needsUpload = false;
  private connecting: Promise<boolean> | null = null;
  private failure: unknown = null;
  private unreadable = false;
  private readonly options: CloudSyncOptions;

  constructor(options: CloudSyncOptions) {
    this.options = options;
  }

  /** La cuenta tiene datos en la nube pero no se pueden leer: no se toca nada en ella (subir otra cosa los pisaría para siempre). */
  get accountUnreadable(): boolean {
    return this.unreadable;
  }

  private limit<T>(promise: Promise<T>): Promise<T> {
    return this.options.limit === undefined ? promise : this.options.limit(promise);
  }

  /** Lee la nube una vez (aunque la pidan dos a la vez) y adopta la colección que toque. false si no se pudo leer. */
  private attemptConnect(first: boolean): Promise<boolean> {
    this.connecting ??= this.connect(first).finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async connect(first: boolean): Promise<boolean> {
    const { uid, catalog, backend, cache, guest, onAdopt, onNotice } = this.options;
    try {
      await this.options.prepare?.();
      const raw = await this.limit(backend.read(uid));
      if (this.stopped) return false;
      const cloud = fromCloud(raw, catalog);
      if (raw !== null && raw !== undefined && cloud === null) {
        // la cuenta existe pero no se puede leer (una carta que esta versión no conoce, un valor imposible...): se deja como está. Antes se restablecía con la copia local o la
        // colección inicial y se subía, y la cuenta de verdad se perdía sin remedio. Mientras no se lea no se escribe nada: ni guardados ni sobres.
        this.unreadable = true;
        return false;
      }
      this.unreadable = false;
      const before = this.options.getLatest();
      const initial = initialCollection();
      // lo que ya hay en memoria (lo conseguido sin conexión) es lo más reciente: manda sobre la copia guardada
      const local = fingerprint(before) !== fingerprint(initial) ? before : readLocal(catalog, cache);
      const plan = planInitialSync({ cloud, cache: local, guest: readLocal(catalog, guest), initial });
      const changed = fingerprint(plan.state) !== fingerprint(before);
      if (changed) onAdopt(plan.state);
      if (plan.source === 'guest') onNotice(t('Se ha subido a tu cuenta la colección que tenías en este navegador.'));
      else if (!first && plan.source === 'cloud' && changed) onNotice(t('Se ha cargado tu colección de la cuenta: lo que conseguiste sin conexión no se pudo guardar.'));
      this.needsUpload = plan.upload;
      this.connected = true;
      if (this.stopWatch === null) this.stopWatch = backend.watch(uid, (remoteRaw) => this.onRemote(remoteRaw));
      return true;
    } catch (error) {
      this.failure = error;
      return false;
    }
  }

  /** Lee la nube y deja la colección lista. Nunca rechaza: sin conexión sigue con la copia local, lo avisa y no escribe nada. */
  async start(): Promise<void> {
    const ok = await this.attemptConnect(true);
    if (this.stopped) return;
    if (!ok) {
      this.options.onStatus('error');
      this.options.onNotice(
        this.unreadable
          ? t('No se han podido leer los datos de tu cuenta, así que no se ha cambiado nada en ella. Juegas con la copia de este navegador y no se guardará en la cuenta hasta que se arregle.')
          : isPermissionDenied(this.failure)
          ? t('Firebase no deja leer ni guardar tu cuenta: faltan por publicar las reglas nuevas (database.rules.json) en Realtime Database > Reglas. Mientras tanto juegas con la copia de este navegador.')
          : t('No se pudo conectar con tu cuenta: juegas con la copia de este navegador. Lo que consigas ahora no se guardará en la cuenta hasta que haya conexión.'),
      );
      this.options.onReady();
      return;
    }
    this.options.onReady();
    if (this.needsUpload) await this.flush();
  }

  private onRemote(raw: unknown): void {
    const remote = fromCloud(raw, this.options.catalog);
    if (remote === null || this.pending > 0) return;
    const latest = this.options.getLatest();
    if (fingerprint(remote) === fingerprint(latest)) {
      // lo único que puede diferir es la hora del sobre (la fija el servidor): se recoge sin avisar
      if (remote.packAt !== undefined && remote.packAt !== latest.packAt) this.options.onAdopt({ ...latest, packAt: remote.packAt });
      return;
    }
    this.options.onAdopt(remote);
    this.options.onNotice(t('Tu colección se ha actualizado desde otro dispositivo.'));
  }

  /**
   * Ejecuta una escritura especial (abrir un sobre) detrás de lo que ya hubiera pendiente y antes de lo que venga después. Mientras corre, los avisos de la nube sobre lo
   * que ella misma escribe no se toman por cambios de otro dispositivo. Si todavía no se ha podido leer la nube, lo primero es leerla. Rechaza si la acción falla.
   */
  exclusive<T>(action: () => Promise<T>): Promise<T> {
    this.pending += 1;
    this.options.onStatus('saving');
    const run = async (): Promise<T> => {
      try {
        if (!this.connected && !(await this.attemptConnect(false))) throw new Error(t('sin lectura previa de la nube'));
        const result = await this.limit(action());
        this.pending -= 1;
        if (this.pending === 0) this.options.onStatus('synced');
        return result;
      } catch (error) {
        this.pending -= 1;
        if (this.pending === 0) this.options.onStatus(isPermissionDenied(error) ? 'synced' : 'error');
        throw error;
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.then(() => true, () => false);
    return result;
  }

  /**
   * Guarda ahora la colección actual en la nube (detrás de lo que ya hubiera pendiente). Si todavía no se ha podido leer la nube, lo primero es leerla.
   * Devuelve true si la nube tiene la colección actual.
   */
  flush(): Promise<boolean> {
    this.pending += 1;
    this.options.onStatus('saving');
    const run = async (): Promise<boolean> => {
      try {
        if (!this.connected && !(await this.attemptConnect(false))) throw new Error(t('sin lectura previa de la nube'));
        await this.limit(this.options.backend.write(this.options.uid, this.options.getLatest()));
        this.pending -= 1;
        if (this.pending === 0) this.options.onStatus('synced');
        return true;
      } catch {
        this.pending -= 1;
        if (this.pending === 0) this.options.onStatus('error');
        return false;
      }
    };
    this.queue = this.queue.then(run, run);
    return this.queue;
  }

  stop(): void {
    this.stopped = true;
    this.stopWatch?.();
    this.stopWatch = null;
  }
}
