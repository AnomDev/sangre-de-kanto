import { useEffect, useState } from 'react';

const EXTERNAL = /pokeapi\.co|githubusercontent\.com/;

/**
 * Detecta si el navegador ha bloqueado una conexión o imagen externa del juego por la política de seguridad (CSP).
 * Ocurre cuando el servidor de Sancho que sirve el juego es una versión anterior a la que permite PokéAPI y GitHub
 * y sigue en marcha: en ese caso `fetch` solo informa de «Failed to fetch» y esto permite dar el motivo real.
 */
export function usePolicyBlock(): boolean {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const onViolation = (event: SecurityPolicyViolationEvent): void => {
      if (EXTERNAL.test(event.blockedURI)) setBlocked(true);
    };
    document.addEventListener('securitypolicyviolation', onViolation);
    return () => document.removeEventListener('securitypolicyviolation', onViolation);
  }, []);
  return blocked;
}

export const POLICY_BLOCK_MESSAGE =
  'El navegador ha bloqueado la conexión con PokéAPI porque el servidor de Sancho que sirve este juego es una versión anterior y sigue en marcha. Apágalo y vuelve a abrirlo (Iniciar-Sancho: «Apagar» y después «Abrir Sancho») y recarga esta pantalla.';
