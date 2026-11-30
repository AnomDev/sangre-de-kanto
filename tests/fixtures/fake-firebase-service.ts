import { accountPlayerId } from '../../src/online/identity.ts';
import { harness } from './fake-firebase-database.mjs';

/** Sustituto de `firebaseService.ts` para las pruebas: la base de datos es la simulada y el id de jugador es el de la cuenta activa. */
export const getFirebaseDatabase = () => ({ fake: true });
export const getPlayerId = (): string => {
  const id = harness.uid === null ? null : accountPlayerId(harness.uid);
  if (id === null) throw new Error('no hay sesión');
  return id;
};
