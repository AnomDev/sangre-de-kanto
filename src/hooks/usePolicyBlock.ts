import { useEffect, useState } from 'react';

const EXTERNAL = /pokeapi\.co|githubusercontent\.com/;

/**
 * Detecta si el navegador ha bloqueado una conexión o imagen externa del juego por la política de seguridad (CSP).
 * Ocurre cuando el servidor (o un proxy) que sirve el juego añade una política de seguridad que no permite PokéAPI ni GitHub:
 * en ese caso `fetch` solo informa de «Failed to fetch» y esto permite dar el motivo real.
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
  'El navegador ha bloqueado la conexión con PokéAPI por la política de seguridad (CSP) del servidor que sirve este juego. Permite https://pokeapi.co en connect-src y recarga esta pantalla.';
