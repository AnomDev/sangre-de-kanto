import { isFirebaseConfigured } from './firebaseConfig.ts';

/** Si el juego se compiló con las credenciales de Firebase. Vive aparte de `firebaseService.ts` para poder consultarlo sin cargar el SDK de Firebase. */
export const isOnlineAvailable = (): boolean => isFirebaseConfigured();
