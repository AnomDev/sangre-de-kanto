/**
 * Realtime Database devuelve como array cualquier objeto cuyas claves sean números y cuyo relleno pase de la mitad (entre 0 y la clave mayor),
 * rellenando los huecos con null. Las colecciones usan el número de Pokédex como clave, así que al tener muchas cartas dejan de llegar como objeto.
 * Esta función devuelve siempre un objeto `clave -> valor`, sin los huecos, venga como venga; null si no es ninguna de las dos formas.
 */
export function asRecord(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    const result: Record<string, unknown> = {};
    value.forEach((item, index) => {
      if (item !== null && item !== undefined) result[String(index)] = item;
    });
    return result;
  }
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}
