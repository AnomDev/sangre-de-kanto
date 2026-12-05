# Sangre de Kanto · documentación técnica

Diseño, reglas, balance y formato de datos de Sangre de Kanto. La presentación del juego, cómo ponerlo en marcha y la estructura de carpetas están en el [README](../README.md). Es un juego táctico de cartas por turnos inspirado en Queen's Blood, con los 151 Pokémon de la primera generación, que se juega contra la IA o en **modo multijugador online** (1 contra 1 por salas con código, ver «Modo multijugador online»).

La estructura de carpetas está en el [README](../README.md#-estructura-del-proyecto).

El motor (`src/game/`) es TypeScript puro: no importa React ni el DOM y se ejecuta directamente con Node.

## Comandos

```powershell
npm.cmd ci                # dependencias
npm.cmd run typecheck     # tsc en modo estricto
npm.cmd run build         # genera dist/ (base /cartas/)
npm.cmd test              # pruebas del motor en TypeScript (tests/*.test.ts, Node 22.18 o superior)
```

**Pruebas de interfaz sin navegador** (`tests/16` a `tests/24`, se ejecutan con `npm test`): `tests/_ui.ts` empaqueta el componente real con el esbuild que ya trae Vite y lo prueba de dos formas. (1) Con `react-dom/server` lo pinta a HTML y comprueba textos, botones y clases en móvil (puntero táctil, 390 px), tableta y PC, en español e inglés. (2) Con un mini runtime de hooks (`tests/_react-stub.ts`, solo para pruebas) ejecuta hooks y componentes con estado, efectos y temporizadores simulados, encuentra un botón por su `data-*` y llama a su manejador como un clic: así se prueban la ficha con un toque (`TooltipLayer` con eventos táctiles y de ratón), la música (`music.ts` con un `Audio` simulado), el constructor de mazos (crear, límite de 5, borrar con aviso, usar, renombrar, guardado con espera, pestañas del móvil) y Ditto, Eevee y el aviso de jugada rechazada dentro de `useDuel`. No sustituye a probar en un móvil de verdad: no comprueba el aspecto, los solapes ni el sonido real. Las simulaciones de balance (`tests/_sim-balance.ts`, `_sim-ditto.ts`, `_sim-eevee.ts`) no forman parte de `npm test`.

Simulaciones de las cartas de élite (ver «Cartas de élite»): `node tests/_sim-elite.ts blind 1 3000 salida.txt` (jugarlas en cuanto se puede) o `ia` en vez de `blind` (solo si a la IA le compensa).

Pruebas antiguas, desde la raíz: `node --test tests/cartas*.test.js`.

**Prueba en un navegador real** (no forma parte de las anteriores: necesita Playwright y Chromium: `npm i -D playwright && npx playwright install chromium`): `node tests/cartas-navegador.cjs`. Compila una copia con un Firebase **inventado** (nunca toca el tuyo), sirve la Pokédex desde el fixture y bloquea la red; recorre la bienvenida (el lema al pie, que espera sin avanzar, y que entra con un clic, una tecla o un toque), el menú, la pantalla de cuenta y sus errores, el constructor de mazos, la tienda, una partida entera contra la IA (elegir y soltar cartas, arrastrar, arrastre cortado, soltar fuera, premio y guardado), el tamaño del tablero a 1280x800, 1920x1080 y 2560x1440 y un móvil. No puede probar el inicio de sesión ni las salas online reales (hacen falta Firebase de verdad y dos cuentas). Tarda unos 40 s y sale con código 1 si algo falla.

**Ditto en un navegador real:** `node tests/cartas-ditto-navegador.cjs` (siembra una colección completa y un mazo con Ditto, reintenta partidas hasta que sale en la mano y prueba elegir carta, la vista previa, Escape, Cancelar, «Jugar como Ditto» y la transformación). Con `CARTAS_CAPTURAS=<carpeta>` guarda capturas.

## Datos: PokéAPI

**El juego ya no descarga nada de PokéAPI al arrancar:** las estadísticas base de los 493 Pokémon van embebidas en `src/game/pokedexData.ts` (unos 26 KB, generado; incluye también sus líneas evolutivas, los bebés y los legendarios, deducidos de PokéAPI) y `embeddedPokedex()` las convierte en cartas con las mismas reglas de abajo, así que cambiar una regla de coste, poder, área o habilidad no obliga a regenerar nada. Para regenerar los datos (solo si cambia el origen): `node scripts/generar-pokedex.mjs` descarga de PokéAPI cada Pokémon y su especie (unas 770 peticiones), o con un fichero (`tests/fixtures/pokedex.json`, el que escribe la opción `--guardar`) lo lee de ahí. La caché antigua de `localStorage` (`corona_indigo_deck_v1`) se borra sola. La descarga en lotes que había en `src/services/pokemonService.ts` se eliminó en la 1.0.0: ya nada la usaba.



Reglas de transformación a carta `{ id, name, primaryType, cost, power, influencePattern, ability, imageUrl }`:

| Campo | Regla |
|---|---|
| `cost` | Suma de las 6 estadísticas base (BST): `< 380` → 1; `< 495` → 2; resto → 3. |
| `power` | `min(8, max(1, round(max(attack, special-attack) / 20)))`. |
| `influencePattern` | `patternFor(types[0], cost, id)`: la familia del tipo (fire/electric/fighting = embestida; water/ice = oleada; grass/bug/flying = arboleda; rock/ground/normal/steel = bastión; psychic/ghost/dragon/poison/fairy/dark = alcance místico), el nivel de coste (1, 2 o 3) y una de las 3 variantes de ese nivel elegida por el número de Pokédex. Ver «Áreas de influencia». |
| `ability` | En este orden, gana la primera: poison/ghost con coste >= 2 → `DEBUFF_ENEMIES` de 2 (3 si coste 3); `hp >= 95` con coste >= 2 → `BUFF_ALLIES` de 2; psychic/dragon con coste 3 → `ROW_COMMANDER` de 1. Antes de todo eso, una habilidad **a medida** (`SIGNATURE_ABILITIES`) gana sobre las reglas: las 41 evoluciones finales de líneas de tres etapas (sin contar al bebé), los 21 legendarios y singulares y Ditto (ver «Habilidades»). |
| `imageUrl` | Arte oficial por id; si falla la carga, sprite de 96 px (va empaquetado en `public/sprites/`, 384 KB los 493, y se ve sin conexión; se bajan con `scripts/descargar-sprites.mjs`) y después la inicial del nombre. |

Con las 386 cartas, 103 (27 %) llevan habilidad: 63 a medida y 40 por las reglas de tipo y vida (con solo las reglas, en Kanto eran 23 de 151, el 15 %, no el ~30 % que se esperaba; las habilidades a medida lo subieron al 25 %). La regla de vida sigue siendo la que más limita: la regla de `hp >= 95` con coste >= 2 es la que más limita. Subirla al 30 % pide, por ejemplo, bajar el umbral de vida a 75 (30,5 %) o contar el segundo tipo (31,8 % con `hp >= 80`). Los tipos *hada* (Clefairy, Clefable) y *volador* no estaban en la lista de patrones original: hada pertenece a la familia de alcance místico y volador a la arboleda; los dos de Johto, *acero* y *siniestro*, van al bastión y al alcance místico. (En estas tres generaciones el tipo volador nunca es el principal de un Pokémon, solo el secundario.)

## Áreas de influencia

`patterns.ts` define **45 formas** (5 familias × 3 niveles de coste × 3 variantes), todas distintas entre sí, dentro de ±2 casillas (caben en el diagrama de 5x5) y escritas para el jugador 1; la IA las recibe espejadas. Las cartas más caras tienen áreas más grandes: 2-3 casillas con coste 1, 3-4 con coste 2 y 4-5 con coste 3 (la media pasa de 2,8 a 3,5 casillas). La forma original de la especificación sigue siendo una de las variantes básicas de cada familia.

| Familia | Tipos | Carácter |
|---|---|---|
| Embestida | fuego, eléctrico, lucha | líneas hacia delante y ataques con punta |
| Oleada | agua, hielo | arcos y pinzas frontales |
| Arboleda | planta, bicho, volador | cruces que crecen en vertical |
| Bastión | roca, tierra, normal | columnas y casillas de retaguardia |
| Alcance místico | psíquico, fantasma, dragón, veneno, hada | saltos a distancia 2 sin tocar lo de en medio |

`patternFor(tipo, coste, id)` es una función pura: `variantIndex` reparte los números de Pokédex entre las variantes con la secuencia del número áureo, de modo que el reparto es uniforme, estable y las evoluciones consecutivas no repiten forma (con los 151 Pokémon se usan 44 de las 45 formas, ninguna en más de 7 cartas). **El área no se guarda en la caché del navegador**: se recalcula al leerla desde el id, el tipo y el coste, de modo que los cambios en la biblioteca llegan sin volver a descargar la Pokédex, una caché antigua (versión 1) se migra sola incluso sin conexión y una caché manipulada no puede alterar el juego.

**Áreas a medida (`PATTERN_OVERRIDES`).** Porygon (137) ignora la familia y el coste: solo conquista las **dos casillas de delante** (`[[0, 1], [0, 2]]`, espejadas para la IA). Es una de las formas de la biblioteca (embestida de nivel 1), así que no hay ninguna forma nueva.

Efecto medido (900 partidas por línea): la IA gana al ~88 % frente a un jugador aleatorio (antes ~90 %) y ~48 % contra sí misma, así que sigue equilibrada; hay algo menos de robos de casillas por jugada (0,30 frente a 0,40) y algo más de refuerzos.

## Estadísticas del jugador (KPIs)

Con la sesión iniciada, **Cuenta** enseña debajo de «Cerrar sesión» el panel «Tus estadísticas» (`components/StatsPanel.tsx`). Todo sale de `game/stats.ts` (lógica pura, sin interfaz) y de las copias que tienes:

| Sección | Qué enseña |
|---|---|
| Resultados | partidas jugadas, % de victorias, victorias, derrotas y empates (con su % de las partidas) |
| Rachas | **racha actual de victorias** y **mayor racha de victorias conseguida**, en dos tarjetas. Un empate no rompe la racha y una derrota la pone a cero; el récord nunca baja y avisa cuando la racha actual lo está igualando |
| Partidas destacadas | victoria y derrota más abultadas, con marcador, diferencia y fecha (y si fue online) |
| Tus cartas | Pokémon más utilizado (con su arte y su marco de rareza) y podio con los dos siguientes, cartas jugadas, Pokémon distintos y evoluciones |
| Puntos | puntos a favor y en contra, con su media por partida |
| Modalidades | partidas y victorias contra la IA y en línea, con su % |
| Apuestas | apuestas ganadas y perdidas y cuántas cartas se movieron (solo si ha habido alguna) |
| Colección | cartas distintas y % completado, copias en total y repetidas, cartas de oro (coste 3) y legendarios |

- **Cuándo se cuenta una partida:** al reclamar su premio (`claimReward` recibe el marcador, las cartas jugadas y las evoluciones en `ClaimRequest.match`). Cada partida cuenta una sola vez (la misma clave nunca se reclama dos veces), gane, pierda o empate, y también la online que ya no da carta por el límite diario. Una partida abandonada no cuenta.
- **Dónde viven:** dentro de la colección (`CollectionState.stats`), así que **viajan a la nube con la cuenta** (en el campo `meta`, que ya existía: las reglas de Firebase no cambian). Una colección guardada antes de que existieran se sigue leyendo; unas estadísticas rotas se descartan sin invalidar la colección.
- **Tamaño:** son contadores acotados. En el peor caso (5000 partidas con las 386 cartas, récords, 30 premios recordados y 10 deudas) ocupan unos 5100 de los 12 000 caracteres de `meta` (con 151 cartas eran unos 2900 de 6000; el tope se duplicó al ampliar la Pokédex); si algún día no cupieran, `toCloud` recorta solo las cartas menos usadas (nunca los contadores ni la garantía).
- **Las cartas** se cuentan por número de Pokédex: la segunda copia de un mazo («25#2») suma a Pikachu, y Ditto transformado cuenta como Ditto.
- **Empiezan de cero:** antes de esta versión no se guardaba nada, así que no se pueden recuperar las partidas anteriores.
- **Sin cuenta** (invitado) las estadísticas también se guardan en el navegador junto con la colección, pero el panel solo se enseña con la sesión iniciada.
- **Pruebas:** `cartas-estadisticas.test.js` (lógica, guardado, nube, apuestas y tamaño) y `cartas-estadisticas-render.test.js` (cada marcador, las dos rachas —en curso, récord igualado, empate y derrota— y la pantalla Cuenta). El recorrido de navegador comprueba que una partida real queda anotada una sola vez.

## Coherencia de las evoluciones

El poder, el coste y el área salen de las estadísticas de la Pokédex, y esas no siempre crecen al evolucionar: Kakuna tiene menos ataque que Weedle y salía con 1 de poder y 2 casillas frente a los 2 de poder y 3 casillas de Weedle. `harmonizeEvolutions` (`game/evolution.ts`, se aplica en `embeddedPokedex()`) recorre cada línea evolutiva de menor a mayor y garantiza que **una evolución nunca es peor que su forma anterior**:

- **Poder** >= el anterior + 1 (`EVOLUTION_POWER_GAIN`; lo mismo que ya exigía `evolveCard` al evolucionar en el tablero, ahora también en la carta de la mano).
- **Coste** >= el anterior (con las estadísticas actuales ya se cumple siempre; es una garantía).
- **Área** con al menos tantas casillas como la anterior: si la de la evolución es más pequeña, conserva el área anterior y le suma una casilla (`GROWTH_CELLS`).
- La habilidad no la toca (las evoluciones finales llevan una habilidad a medida y ninguna evolución tiene una habilidad más débil que su forma anterior; lo comprueba la prueba).

Con los datos actuales ajusta 7 cartas: Metapod y Kakuna (poder 1 a 3, área de 2 a 4), Wartortle, Blastoise, Gloom, Poliwhirl y Victreebel (+1 de poder). Las otras 62 evoluciones ya eran coherentes. Lo cubre `cartas-coherencia.test.js`, que revisa las 69 evoluciones del catálogo real. `pokemonToCard` sigue siendo función de un solo Pokémon (no conoce su línea evolutiva), así que el ajuste se hace al montar el catálogo, no ahí.

## Pesos en los mazos

`buildPokemonDeck` saca las cartas de cada coste al azar con un peso (`DECK_WEIGHTS`, por número de Pokédex; las que no figuran pesan 1). Porygon (137, coste 2) pesa **8** (`PORYGON_WEIGHT`): entra en el mazo en ~24 % de las partidas (sin peso, ~3,4 %) y en la mano inicial de 5 cartas en ~8,2 % (sin peso, ~1,2 %), sin estar garantizado. Con 151 cartas bastaba un peso de 3 para esa misma presencia; con 386 hay muchas más cartas de coste 2 entre las que repartir. Afecta por igual al mazo de la IA. Los pesos se pasan como tercer argumento, así que se pueden cambiar o desactivar (peso 0 la excluye) sin tocar el resto, y la curva 7/5/3, la ausencia de repetidas y la reproducibilidad con semilla se mantienen.

## API del motor

Todas las funciones son puras: devuelven un estado nuevo y nunca modifican el recibido. Las jugadas ilegales no lanzan excepciones, devuelven `{ ok: false, error }` con un código (`ERROR_MESSAGES` los traduce).

| Función | Para qué |
|---|---|
| `createMatch({ deck?, decks?, firstPlayer?, handSize?, rng? })` | Partida completa: copia barajada del mazo por jugador (o mazos distintos con `decks`), mano de 5 y robo del primer turno. |
| `createGame({ hands?, firstPlayer? })` | Partida sin mazos de robo, con las manos dadas (pruebas y escenarios). |
| `getPlacementError` / `getLegalMoves` | Motivo de una jugada ilegal y lista de jugadas legales. |
| `previewPlay(state, cardId, row, col, copy?)` | Tablero resultante, cambios de casillas y efectos de la habilidad, sin aplicar la jugada. |
| `playCard(state, cardId, row, col, copy?)` / `pass` | Aplican la acción; devuelven estado, `changes`, `powerChanges` y la carta robada por el siguiente jugador (`drawn`). |
| `scoreBoard` / `getWinner` | Puntuación por fila (con el poder efectivo) y ganador. |
| `cellPower` / `effectivePower` | Poder base + habilidades de una casilla / ese poder más el modificador de tipos de su fila, sin bajar de 0. |
| `typeBreakdown` (`elements.ts`) | Ventajas, desventajas y afinidades de una carta con las demás de su fila, y el modificador resultante. |
| `chooseBestMove` / `evaluateMoves` (`ai.ts`) | Mejor jugada de la IA o `null` para pasar, y la lista evaluada con el desglose de puntos. |

## Habilidades


Se ejecutan al colocar la carta, después de resolver su influencia, y actúan sobre las cartas ya jugadas. El modificador se guarda en `Cell.bonus` y se suma al poder base (`cellPower`).

- `BUFF_ALLIES`: suma `value` a las cartas aliadas de las casillas de su patrón.
- `DEBUFF_ENEMIES`: resta `value` a las cartas rivales de su patrón. Si el poder efectivo llega a 0 o menos, la carta se destruye: sale del tablero y su casilla vuelve a su dueño con 1 peón.
- `ROW_COMMANDER`: suma `value` a todas las demás cartas aliadas de su fila.
- `ROW_BLAST`: resta `value` a **todas las cartas rivales de su fila**, estén donde estén (a 0 o menos se destruyen).
- `GLOBAL_BUFF`: suma `value` a todas tus demás cartas del tablero, de cualquier fila.
- `GLOBAL_DEBUFF`: resta `value` a todas las cartas rivales del tablero (a 0 o menos se destruyen).
- `SMITE`: resta `value` a la carta rival con más poder de todo el tablero (si hay empate, la de su fila; después, la primera en orden de lectura). Si llega a 0 o menos se destruye.
- `DRAIN`: como `SMITE`, y la propia carta gana `value` (aunque la víctima muera; sin rivales no hace nada).
- `SELF_SURGE`: la propia carta gana `value` por cada otra carta tuya en el tablero en el momento de jugarla.
- `BACKLASH`: resta `value` a **tus propias** cartas de las demás filas (la de la carta queda a salvo); a 0 o menos se destruyen. Es un handicap (Mewtwo).
- `BLESSING`: suma `value` a tus cartas de las demás filas. Es el espejo de `BACKLASH` (Mew).
- `CLEAR_SKY`: destruye tus demás cartas de las `value` columnas más cercanas a ti, sea cual sea su poder. Es un handicap (Rayquaza).
- `PHOENIX_PACT`: destruye tu carta más fuerte del tablero y su casilla pasa al rival. Es un handicap (Ho-Oh).
- `RESET`: si al jugarla vas perdiendo alguna fila, destruye las cartas de coste `value` o más y se queda con poder 4. Es un handicap condicional (Arceus).
- `TRANSFORM` (Ditto): ver «Ditto».

Las cinco de arriba que son handicap se explican en «Cartas de élite».

### Habilidades a medida (`SIGNATURE_ABILITIES`, por número de Pokédex)

Las más potentes del juego. Se asignan a mano, no por reglas, así que cambiar una es editar una línea de `pokemonCards.ts`.

**Smeargle (235), la única carta de coste 1 con habilidad:** tiene poder 1 (el mínimo) y era de las peores cartas del juego (-2,3 puntos de % de victoria frente a una carta media de su coste; las 9 cartas de coste 1 y poder 1 están en -2,5 de media). Lleva `GLOBAL_BUFF` +1 (Himno: +1 a todas tus demás cartas del tablero), con lo que pasa a +1,8 con la IA normal (4.000 pares x 3 de partidas; `tests/_sim-smeargle.ts`). Probadas y descartadas: `ROW_COMMANDER` +1 (-1,0, solo su fila), `BUFF_ALLIES` +1 (-1,6, solo su área) y subirle el poder a 3 sin habilidad (+0,1, y no la distingue de las demás). Con poder 2 y la misma habilidad saldría +2,7. En la tienda vale 6 € (la mediana de las de su coste sin habilidad es 5 €).

| Grupo | Pokémon | Habilidad |
|---|---|---|
| Evoluciones finales (evolución de una evolución) | Venusaur, Golem | `GLOBAL_BUFF` +1 |
| | Charizard | `ROW_BLAST` -2 |
| | Pidgeot | `ROW_BLAST` -1 |
| | Blastoise, Nidoking | `SMITE` -3 |
| | Beedrill | `SMITE` -2 |
| | Butterfree, Alakazam | `ROW_COMMANDER` +2 |
| | Dragonite | `ROW_COMMANDER` +3 |
| | Nidoqueen, Victreebel | `DRAIN` 2 |
| | Gengar | `DRAIN` 3 |
| | Vileplume | `GLOBAL_DEBUFF` -1 |
| | Poliwrath | `SELF_SURGE` +1 por aliada |
| | Machamp | `SELF_SURGE` +2 por aliada |
| Aves legendarias | Articuno | `ROW_BLAST` -3 |
| | Zapdos | `SMITE` -4 |
| | Moltres | `DRAIN` 4 |
| Legendarios | Mewtwo, Ho-Oh, Rayquaza, Arceus | cartas de élite: ver «Cartas de élite» |
| | Mew | `BLESSING` +2 |
| Especial | Ditto | `TRANSFORM` |

Una evolución en el tablero ejecuta la habilidad de su forma nueva (como si se jugara de nuevo), así que evolucionar a una final dispara su efecto. La prueba `cartas-especiales.test.js` calcula las evoluciones finales a partir de `EVOLUTIONS` y falla si alguna se queda sin habilidad a medida.

### Ditto

Al jugar Ditto en una casilla tuya, **eliges una carta de su misma fila (tuya o del rival)** y Ditto se transforma en ella: toma su tipo, su área de influencia y su habilidad (que se ejecuta al jugarlo), con **1 punto menos de poder** (mínimo 1; es el `value` de su `TRANSFORM`, ajustable). Conserva su coste (**2**) y su identidad (`id` 132, no evoluciona), y **se pinta como el original**: lleva su ilustración y se llama **«Charizard (Ditto)»**. Guarda el nombre del original en `Card.copyOf` y su número de Pokédex en `Card.copyId` (de ahí sale el arte, también al otro lado en el modo online). Copiar una copia conserva el nombre y el arte del original.

- **Motor:** `playCard(state, cardId, row, col, copy?)`, `previewPlay` y `getPlacementError` aceptan `copy` (una posición con carta). `INVALID_COPY` si apunta a una casilla sin carta, fuera del tablero, **de otra fila que la de Ditto** o si la carta no es Ditto. `getCopyTargets(board, row)` solo devuelve las de esa fila. Sin `copy` se juega como Ditto; si no hay ninguna carta en su fila, no queda nada que elegir y se juega directamente como Ditto. `getLegalMoves` ofrece la jugada normal y una por cada carta de su fila (`Move.copy`), así que la IA también las evalúa.
- **Interfaz:** al soltar Ditto con cartas en el tablero queda a medias (`CopyPending`): las cartas elegibles pulsan, pasar el ratón por una enseña la vista previa con la carta resultante, y hay botones **Jugar como Ditto** y **Cancelar** (Escape también cancela). Lo comparten el modo contra la IA y el online (`hooks/useCopyPicker.ts`).
- **Equilibrio (versión 1.0):** antes costaba 1 y copiaba cualquier carta del tablero, y era de las mejores cartas del juego (+6,9 puntos de % de victoria sobre una carta media de su coste, en 18.000 pares de partidas IA contra IA; `tests/_sim-ditto.ts`). Se probaron tres rebajas: coste 3 (queda en 0,0 pero la IA solo la juega el 4 % de las veces: carta muerta), coste 1 solo copiando coste 1 (+4,7: sigue entre las mejores) y **coste 2 solo copiando de su fila** (−0,5: la deja en la media y se juega el 31 %), que es la aplicada. En la tienda vale 10 € (la mediana de las cartas de coste 2; antes 28 €). El coste sale de `COST_OVERRIDES` en `pokemonCards.ts`.
- **Pruebas:** `tests/17-ditto.test.ts` (coste, restricción de fila en el motor y en las jugadas legales, sin objetivos en su fila, textos, precio y 200 partidas completas) y `cartas-especiales.test.js` (cada habilidad, Porygon, evoluciones finales, legendarios y formato en Firebase).
- **Animación:** al aparecer en el tablero, la casilla reproduce la secuencia de transformación (ver «Animaciones»): Ditto y la carta elegida se alternan como siluetas blancas cada vez más rápido y la nueva se revela con un destello.
- **Online:** la carta transformada viaja con los campos opcionales `cp` (nombre del original) y `ci` (número de Pokédex, solo dígitos), validados; el rival ve el estado final del tablero, así que no hace falta publicar qué carta se eligió. Las reglas de Firebase no cambian.

## Cartas de élite (poder 11 a cambio de un handicap)

Mewtwo (150), Ho-Oh (250), Rayquaza (384) y Arceus (493) son las cartas más fuertes del juego: **11 de poder**, frente al máximo de 8 de las demás (`POWER_OVERRIDES` en `pokemonCards.ts`), y las cuatro cuestan 3. Su habilidad no es una ventaja: es **el precio de ese poder**, y casi siempre te perjudica a ti. Lo que importa es *cuándo* la juegas. La IA lo tiene en cuenta (`evaluateMove` resta el poder propio que se destruye y las filas que dejas de ganar).

| Carta | Poder | Habilidad | Qué pasa al jugarla |
|---|---:|---|---|
| Mewtwo | 11 | `BACKLASH` 1 | Tus cartas de las **otras filas** pierden 1 de poder; las que llegan a 0 mueren. **Carta única**: solo una copia por mazo (`UNIQUE_CARDS`). |
| Ho-Oh | 11 | `PHOENIX_PACT` | Destruye **tu carta más fuerte** del tablero (si hay empate, la primera en orden de lectura) y su casilla **pasa a tu rival** con 1 peón. |
| Rayquaza | 11 | `CLEAR_SKY` 3 | Destruye tus demás cartas de las **3 columnas más cercanas a ti** (las que se rellenan primero: la izquierda para el jugador, la derecha para el rival), sea cual sea su poder. Las casillas vuelven a ti con 1 peón. No toca las cartas rivales. |
| Arceus | 11 o 4 | `RESET` 2 | Si **al jugarla vas perdiendo alguna fila** (sin contarla a ella), destruye **todas las cartas de coste 2 o 3, tuyas y rivales**, y se queda con poder 4. Si no vas perdiendo ninguna fila, no hace nada y conserva el 11. |
| Mew | 3 | `BLESSING` 2 | No es un handicap: tus cartas de las otras filas ganan 2. Su fuerza está en la habilidad. |
| Slaking | 5 | `SELF_SURGE` 1 | Gana 1 por cada otra carta tuya en el tablero (con 5 cartas, 10). |

- **Sin ninguna carta propia en juego, el handicap no cuesta nada**, así que el 11 llega limpio. El dilema es esperar a tener un buen tablero para jugarla (y entonces el handicap duele) o usarla pronto.
- **Arceus** es la única que afecta a los dos jugadores: el que tiene menos cartas caras en mesa sale ganando. `RESET_LOST_ROWS` (`gameEngine.ts`) fija cuántas filas hay que ir perdiendo (hoy, 1) y `RESET_POWER` el poder con el que se queda (4). El `value` de la habilidad es el coste mínimo de lo que destruye.
- **Medido** con `tests/_sim-elite.ts` (4656 partidas por carta, la carta sustituye a una de coste 3 de la mano inicial y se juega en cuanto se puede; con una carta normal en su lugar se gana el 93 %):

| Carta | Victorias cuando se juega | Margen de puntos (normal: 43,0) | Cartas propias destruidas |
|---|---:|---:|---:|
| Mewtwo | 92 % | 37,5 | 0,09 |
| Rayquaza (3 columnas) | 91 % | 36,3 | 5,6 |
| Arceus | 86 % | 35,3 | 1,05 (y 0,62 rivales); resetea en el 58 % |
| Ho-Oh | 86 % | 27,2 | 1,00 |

  Con las reglas anteriores los handicaps no dolían: Arceus reseteaba si perdías 2 filas (solo el 13 % de las veces) y Rayquaza con 2 columnas costaba menos de un punto de victorias. Cuando decide la IA, casi nunca juega estas cartas (menos del 4 % de las partidas en las mediciones): el handicap le pesa más que el 11.
- **Pruebas:** `tests/14-mewtwo-mew-slaking.test.ts` (los datos, cada handicap, el lado del rival de Rayquaza en 200 tableros al azar, la vista previa, la IA y 150 partidas completas).

## Evoluciones

Si tienes un Pokémon en el tablero y te llega **otra copia del mismo** (el mazo permite 2), puedes jugarla **encima** para evolucionarlo (Squirtle + Squirtle = Wartortle; Pichu + Pichu = Pikachu). Lógica en `game/evolution.ts`; el motor la resuelve dentro de `playCard`/`previewPlay`.

- Solo sobre una carta **tuya** y de la **misma línea exacta**: la copia tiene que ser la misma carta que la del tablero (Squirtle sobre Squirtle, Wartortle sobre Wartortle). Las formas finales (Blastoise) no evolucionan.
- **No cuesta peones.** La carta de la mano se gasta y la casilla sigue siendo tuya con 0 peones.
- La forma evolucionada se coloca **como si se jugara de nuevo**: expande su propio patrón de influencia y ejecuta su habilidad. Conserva el modificador de poder (`bonus`) que ya acumulaba.
- Su poder base es el de su carta, pero **nunca menos de +1 que el de la carta a la que sustituye** (`EVOLUTION_POWER_GAIN`), porque algunas formas evolucionadas tienen el mismo ataque base.
- Las formas evolucionadas se sacan de la colección de la Pokédex (`setEvolutionCatalog`, que registra `App.tsx`). Con el mazo básico no hay evoluciones. `EVOLUTIONS` es la tabla número de Pokédex -> **lista** de formas siguientes (casi siempre una; ver «Ramas y bebés»), deducida de PokéAPI por `scripts/generar-pokedex.mjs`.
- La previsualización (`TacticalPreview.evolution`) muestra la nueva carta en la casilla y la barra de estado avisa del cambio de poder. En el modo online la última jugada publica la forma (`e` en `publicState.last`) y no hace falta tocar las reglas de Firebase.

### Ramas y bebés (Johto y Hoenn)

- **Bebés hacia delante.** Pichu, Cleffa, Igglybuff, Togepi, Tyrogue, Smoochum, Elekid, Magby, Azurill y Wynaut son cartas normales de coste 1: jugando otra copia encima evolucionan a su forma de siempre (Pichu → Pikachu → Raichu). No hay evoluciones hacia atrás. `harmonizeEvolutions` recorre cada línea desde el bebé aunque tenga un número de Pokédex mayor que su evolución, y sigue exigiendo que evolucionar nunca deje una carta peor (más poder, mismo o más coste y un área igual o mayor).
- **Ramas: se elige la forma.** Ocho Pokémon evolucionan de varias formas: Eevee (7: Vaporeon, Jolteon, Flareon, Espeon, Umbreon, Leafeon, Glaceon), Tyrogue (3), Gloom, Poliwhirl, Slowpoke, Wurmple, Nincada y Clamperl (2 cada uno). Al jugar la segunda copia sobre el Pokémon del tablero aparece un panel con cada forma (nombre, tipo y poder) y el jugador toca la que quiere (`useCopyPicker`: `evolution`, `chooseForm`; el mismo patrón que la elección de carta de Ditto). Con una sola forma se evoluciona directamente, como siempre.
- **Eevee evoluciona según su entorno (versión 1.0).** Eevee pasa de coste 1 a coste 3 gratis y elige entre siete formas, y con eso era de las mejores cartas del juego: su pareja aportaba +17,5 puntos de % de victoria sobre una pareja media, frente a +8,9 de las otras 35 cartas que también saltan de coste 1 a 3 (14.000 pares de partidas IA contra IA; `tests/_sim-eevee.ts`). Ahora **solo puede evolucionar a una forma cuyo tipo ya esté en su fila** (en una carta tuya o del rival; no cuenta el propio Eevee ni otras filas): Vaporeon pide una carta de agua, Jolteon eléctrica, Flareon fuego, Espeon psíquica, Umbreon siniestra, Leafeon planta y Glaceon hielo. Con esa regla la pareja da +9,9 (medido con el motor ya con la regla) y evoluciona en el 55 % de las partidas (en vez del 75 %). Probadas y descartadas: exigir que la carta sea tuya (+5,7, demasiado duro), cualquier carta del tablero (+14,3, apenas cambia), quitar el +1 de poder (+16,5) y subirle el coste a 2 (−2,8, inservible). La regla vive en el motor (`allowedEvolutions` y `TYPE_BOUND_EVOLUTIONS` en `evolution.ts`; `getPlacementError`, `getLegalMoves` y la evolución la aplican), así que vale igual contra la IA, online y para la IA rival.
  - Si ninguna forma está permitida, la jugada se rechaza con el aviso **«No puede evolucionar: falta una carta del tipo de su evolución en su fila»** (`EVOLUTION_BLOCKED`) y **no se gasta nada**: el segundo Eevee sigue en la mano y se puede jugar en una casilla libre como un Eevee normal. En móvil el aviso se queda 4 s en la barra de estado (`useRejection`), porque con el dedo no hay «pasar por encima».
  - Si solo hay una forma permitida, evoluciona a esa sin preguntar; con varias, el panel solo ofrece las permitidas y lo dice. La ficha de Eevee explica la regla. Los otros Pokémon con ramas no cambian.
- **En el motor:** `playCard`, `previewPlay` y `getPlacementError` aceptan un último parámetro `into` (el número de Pokédex de la forma elegida); sin él, la primera de la lista. Una forma que no es de ese Pokémon, o indicar forma en una casilla vacía, da `INVALID_EVOLUTION`. `getLegalMoves` devuelve una jugada por cada forma, así que la IA evalúa todas y elige la mejor sin código aparte.
- **Online:** la forma elegida no viaja: cada jugador calcula su jugada y publica el tablero resultante, así que el rival ve la carta que quedó (y `evolvedInto` con su nombre). Las reglas de Firebase no cambian.
- **Pruebas:** `cartas-evolucion.test.js` (tabla, ramas, bebés, forma elegida y rechazos, jugadas legales, IA) y `cartas-evolucion-render.test.js` (el panel, en español y en inglés).

## Johto y Hoenn: de 151 a 386 cartas

Qué se hizo para pasar de Kanto a las tres primeras generaciones, y por qué:

- **Datos:** `scripts/generar-pokedex.mjs` baja de PokéAPI los 386 Pokémon y sus especies y escribe `pokedexData.ts` (estadísticas, 184 evoluciones, bebés y legendarios). Ninguna tabla se escribe a mano: las 63 evoluciones de Kanto que ya existían salen idénticas de la API, y la única novedad dentro de Kanto es que Eevee evoluciona.
- **Tipos:** Acero y Siniestro (18 en total). La tabla de ventajas es la real de los juegos (`fire > steel`, `fighting > dark/steel`, `bug > dark`, `fairy > dark`, `ground > steel`, `steel > ice/rock/fairy`, `dark > psychic/ghost`); las ventajas entre los tipos de Kanto no cambian.
- **Habilidades:** las 25 evoluciones finales nuevas (Meganium, Typhlosion, Feraligatr, Tyranitar, Sceptile, Blaziken, Swampert, Gardevoir, Salamence, Metagross...) y los 16 legendarios y singulares nuevos (Raikou, Entei, Suicune, Lugia, Ho-Oh, Celebi, los tres Regis, Latias, Latios, Kyogre, Groudon, Rayquaza, Jirachi y Deoxys) tienen habilidad a medida (`SIGNATURE_ABILITIES`, 63 en total), siguiendo el patrón de Kanto: los iniciales y los de combate golpean, los de apoyo mejoran, los más oscuros roban o debilitan; el valor sube con el poder y la rareza.
- **Reparto por coste:** 151 de coste 1, 148 de coste 2 y 87 de coste 3, casi la misma proporción que en Kanto (60/54/37).
- **Rareza** (`DROP_CONFIG.cardMultipliers`): los legendarios salen entre 3 y 10 veces menos que una carta normal (los tres perros y los Regis 0,3; Latias y Latios 0,25; Lugia, Ho-Oh, Celebi y Jirachi 0,15; Kyogre, Groudon, Rayquaza y Deoxys 0,1) y los «pseudolegendarios» (Larvitar, Bagon y Beldum 0,6; Tyranitar, Salamence y Metagross 0,4; Slaking, por su poder 8, 0,6). Como la tienda cobra más cuanto más rara es la carta, el precio sale solo: legendarios de 93 a 320 €, pseudolegendarios 78 €, el resto de coste 3 a unos 29 €.
- **Mazo inicial:** incluye cartas de las tres regiones (ver «Colección y drops»).
- **Equilibrio medido** (con el simulador, mismos criterios que antes): el arranque sigue en la banda objetivo (jugador normal ~58 %, casual ~46 %, experto ~83 %, sin error de la IA ~34 %), así que no hizo falta tocar la dificultad de la IA. Lo que sí cambió por tener 2,5 veces más cartas: caen menos repetidas, de modo que con los sobrantes se compra una carta de coste 2 hacia las **100 victorias** (con 151 cartas eran ~60); 300 victorias llenan unas 220 de las 386 cartas; y Porygon necesitó un peso de 8 en vez de 3 para conservar su presencia.
- **Guardado:** las cartas que has tenido (`seen`) ahora van como un mapa de bits en hexadecimal (386 cartas en 97 caracteres en vez de unos 2000; se siguen leyendo las listas antiguas) y el tope de `meta` pasó de 6000 a 12 000 (código y reglas de Firebase: **hay que volver a publicar `database.rules.json`**).
- **Pruebas:** las que fijaban «151 cartas», «16 tipos» o el mazo inicial antiguo se actualizaron (522 en total en verde); `cartas-especiales.test.js` cubre las 63 habilidades a medida y los 21 legendarios.

## Sinnoh: de 386 a 493 cartas

Cuarta generación (ids 387-493), integrada con los mismos criterios que Johto y Hoenn:

- **Datos:** `scripts/generar-pokedex.mjs` baja de PokéAPI los 493 Pokémon y sus especies y regenera `pokedexData.ts` (246 enlaces evolutivos, bebés, legendarios y singulares). Los nombres especiales de la API (`deoxys-normal`, `wormadam-plant`, `giratina-altered`, `shaymin-land`...) se arreglan al crear la carta.
- **Evoluciones nuevas de Pokémon antiguos** (por tabla, sin escribir nada a mano): Magnezone, Rhyperior, Tangrowth, Electivire, Magmortar, Togekiss, Yanmega, Leafeon, Glaceon, Gliscor, Mamoswine, Porygon-Z, Gallade, Probopass, Dusknoir, Froslass, Lickilicky, Ambipom, Mismagius, Honchkrow, Weavile, Roserade; y los bebés nuevos (Munchlax, Riolu, Bonsly, Mime Jr., Happiny, Mantyke, Budew, Chingling) cuestan siempre 1.
- **Habilidades:** 48 a medida nuevas (`SIGNATURE_ABILITIES`, 151 en total): las evoluciones finales de las líneas de tres etapas y los legendarios y singulares de Sinnoh (Uxie, Mesprit, Azelf, Dialga, Palkia, Heatran, Regigigas, Giratina, Cresselia, Phione, Manaphy, Darkrai, Shaymin y Arceus) con área propia y única.
- **Reparto por coste:** Sinnoh aporta 35 de coste 1, 26 de coste 2 y 46 de coste 3 (total 186/174/133). Como el drop elige primero el coste (70/25/5), la rareza global no cambia aunque haya más cartas de coste 3.
- **Rareza** (`DROP_CONFIG.cardMultipliers`): el trío de los lagos 0,3; Dialga y Palkia 0,1; Arceus 0,1; Heatran y Cresselia 0,25; Regigigas, Giratina, Darkrai, Shaymin y Manaphy 0,15; Phione 0,4; y las líneas de Gible, Cranidos y Porygon-Z salen menos.
- **Guardado:** las 493 caben en 124 caracteres del mapa de bits `seen`, dentro del tope de `meta` (12 000); no hay que cambiar `database.rules.json`.
- **Pruebas:** `tests/13-evolucion-sinnoh.test.ts` cubre el catálogo de 493, las evoluciones nuevas, los bebés, las habilidades y las áreas a medida (166 pruebas en verde en total, contando las 27 de `tests/14-mewtwo-mew-slaking.test.ts`).

## Tipos

Los tipos importan **dentro de cada fila**, que es donde se puntúa. El modificador de una carta con las demás cartas de su fila es:

- **+1 por cada carta rival a la que gana** (tabla de efectividad de los juegos, solo «supereficaz»), hasta 2.
- **−1 por cada carta rival que la gana**, hasta 2.
- **+1 por cada otra carta aliada del mismo tipo** (afinidad), hasta 2. Los rivales del mismo tipo no cuentan.

Fantasma contra fantasma y dragón contra dragón se anulan (se ganan mutuamente). Las cartas sin tipo (el mazo básico) no cambian. El modificador **no se guarda**: `effectivePower(board, row, col)` lo recalcula siempre, con lo que desaparece si la carta que lo causaba se destruye; además **no destruye cartas** (la destrucción por habilidades usa solo el poder base más el modificador de habilidades, `cellPower`). Las constantes están en `elements.ts` (`TYPE_ADVANTAGE_CAP`, `TYPE_DISADVANTAGE_CAP`, `TYPE_AFFINITY_CAP`).

Efecto medido con mazos Pokémon: más de la mitad de las cartas del tablero tienen algún modificador de tipo y los tipos cambian el ganador de la partida en un 5 % de las partidas contra un jugador aleatorio y en un 10 % entre dos jugadores igualados (y el de un 6-8 % de las filas).

## IA

Para cada jugada legal (carta de la mano + casilla válida) simula el resultado con `previewPlay` y puntúa: +10 por casilla neutral conquistada, +20 por casilla robada, +5 por nivel de peón ganado en casillas propias, +3 por punto de poder neto ganado en la fila donde juega (diferencia con el rival antes y después, así cuentan igual un buff propio y un debuff al rival) y +15 por cada fila que pasa de perderse o empatarse a ganarse. La puntuación usa el poder efectivo de la fila, de modo que la IA tiene en cuenta los tipos (elige la carta y la fila donde gana ventaja o evita desventajas) sin ninguna regla aparte. Elige la mejor (los empates, por orden de mano y casilla) y **pasa si no hay jugadas o si la mejor vale menos de 4** (`AI_PASS_THRESHOLD`). El umbral se midió en 400 partidas por valor: de 1 a 7 rinde igual y desde ~16 empeora.

Medido con mazos Pokémon y tipos: gana al ~89 % frente a un jugador aleatorio, al ~84 % frente a la IA de la fase 2 (primera jugada legal) y queda equilibrada (~50 %) contra sí misma, sin ventaja por empezar.

## Interfaz

- **Mano emergente** (`Hand.tsx`): panel fijo en la parte baja, sobre el tablero. Con la mano abierta se ven todas las cartas; **elegir una oculta las demás**: queda sola en una tira horizontal (`HeldChip`) en un hueco reservado bajo el tablero (`--dock-h`), así que no tapa casillas, y pulsarla la suelta. Se **arrastra** una carta al tablero con ratón o dedo (`pointer events`): al soltarla en una casilla se llama al motor, que decide si es legal. Fuera de tu turno la mano se pliega en un botón. Con muchas cartas se solapan en abanico y la señalada sube.
- **Diagrama del patrón:** cada carta de la mano y la carta elegida muestran una cuadrícula 5x5 con la propia carta (blanco) y las casillas que alcanza (verde), hacia la derecha (el rival). Solo se omite en cartas diminutas.
- **Sin scroll:** el juego ocupa `100dvh`; el tablero se reparte el espacio libre y las casillas, las cartas y los marcadores escalan su contenido con *container queries* y ocultan los detalles que no les caben (el texto completo de la carta aparece en el panel de estado al señalarla).
- **Pantalla de bienvenida** (`components/Splash.tsx`): al abrir el juego sale primero un emblema con el título (sin frase descriptiva debajo, igual que el menú), un «Toca para entrar» que respira suavemente y, al pie de la pantalla, el lema **«AnomDev · From Segovia with ❤️ to the world»**. **No avanza sola**: se queda hasta que el jugador toca la pantalla (clic, toque o cualquier tecla; Mayús, Ctrl, Alt, Tab, F5 y similares no cuentan) y entonces hace un fundido de 0,35 s y da paso al menú. Detrás de ella ya se está resolviendo la sesión, así que no añade espera real. **En la esquina superior derecha** sale la versión del juego (`v0.9.1`): es la de `package.json`, que Vite inyecta al compilar (`__APP_VERSION__`, `src/version.ts`), así que cambia con cada paquete de Capgo y no solo con cada APK; en pruebas sin Vite queda vacía y no se pinta. Entra con `click` y no con `pointerdown` a propósito: con un toque, el clic llega después de soltar el dedo y, si el menú ya estuviera montado, caería sobre uno de sus botones y entraría solo en una partida (el recorrido de navegador lo comprueba). El lema respeta la zona segura de los móviles (`safe-area-inset-bottom`). Pruebas: `cartas-splash.test.js` (contenido, lema exacto y anclado abajo, que no hay temporizador que la cierre sola y que `App` la monta antes que nada) y los pasos de bienvenida del recorrido de navegador (el lema al pie, que a los 4 s sigue ahí, que un clic y una tecla entran y que Mayús sola no). Los scripts de navegador (`cartas-navegador`, `cartas-capturas`, `cartas-ditto-navegador`) pasan la bienvenida pulsando una tecla.
- **Tablero a pantalla grande y completa:** el ancho máximo de la mesa y de las barras que la acompañan es `--game-w` (`index.css`) = `max(860px, 150dvh)`: nunca baja de los 860 px de siempre y crece con el alto de la ventana, de modo que en una pantalla de 1920x1080 el tablero pasa de 860 a 1620 px (del 45 % al 84 % del ancho) y las casillas salen casi cuadradas (antes eran tiras de 135x265 px). En ventanas estrechas y en móvil no cambia nada (manda el 100 % del ancho). Lo usan `Board`, `Header`, `StatusBar`, `DuelScreen`, `EmoteBar` y los avisos; la mano emergente sigue en 860 px centrada porque sus cartas tienen un tamaño máximo.
- **Pantalla completa:** `useFullscreen` + `FullscreenButton`. Pone la página a pantalla completa. La tecla `F` alterna y `Esc` sale (lo hace el navegador).
- **Barras compactas:** cabecera y estado de altura fija (el tablero no salta entre estados) y tira de la carta elegida que se adapta a la altura. Con ventanas bajas (1920×1080 al 150 %, unos 1280×610) las casillas miden ~140×107 px.
- **Tooltips:** `TooltipLayer` escucha `data-tip="card:<id>"` (carta de la mano o elegida) y `data-tip="cell:<fila>,<col>"` (carta del tablero) por delegación de eventos, con un pequeño retardo, también con el foco del teclado y sin interceptar el ratón; `CardTip` pinta la ficha (habilidad, tipo y desglose de poder). Se suspenden en el tablero mientras hay una carta elegida.
- **Resumen de fin de partida** (`EndSummary.tsx`): diálogo modal con el desglose por fila.

## Sonido

Los gritos se reproducen con un `<audio>`, los efectos con Web Audio (sintetizados, sin ficheros) y la música de fondo son dos mp3 (ver «Música»). Se desbloquea con el primer gesto del jugador (el «Toca para entrar» de la bienvenida), porque los navegadores no dejan sonar nada antes.

- **Gritos de los Pokémon** (`cries.ts`): PokéAPI los publica en el campo `cries` de `/pokemon/{id}` (`legacy`, los de los juegos clásicos, y `latest`), y la dirección solo depende del número de Pokédex (`https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/legacy/{id}.ogg`), así que no hace falta ninguna llamada extra. Se usa `legacy`, con `latest` de respaldo si falla. Se descargan por adelantado los de tu mano. Un Ditto transformado grita como el Pokémon que copia.
- **Volumen de los gritos** (`CRY_VOLUME` en `cries.ts`, **0,25**): son grabaciones con mucho nivel y, al ser un `<audio>`, no pasan por la mezcla de los efectos (que lleva su volumen general de 0,9 y un limitador), así que con el 0,6 de antes tapaban todo lo demás. Con 0,25 quedan a la altura de los efectos. Es un solo número: si se quiere más o menos fuerte, se cambia ahí (de 0 a 1) y se vuelve a compilar. Se aplica al crear cada grito y en cada reproducción, y con el juego silenciado no suena ninguno.
- **Efectos** (`sfx.ts`): sintetizados con osciladores y ruido. Elegir carta, soltarla en el tablero (golpe), robar, pasar, subir o bajar poder, destruir una carta, **evolución** (arpegio ascendente y acorde), victoria, derrota, empate, premio y carta nueva, y un «clic» en cualquier botón.
- **Música de fondo:** ver «Música» más abajo. La pista de Rojo y Azul es de Nintendo y Game Freak y no se incluye.
- **Silencio:** botón con el altavoz en la cabecera de la partida y en la esquina del menú, y tecla **M**. Se recuerda en `localStorage` (`sangre_de_kanto_sonido`). Con la pestaña oculta el audio se suspende.
- **Dónde se dispara:** `useDuelAudio` (la pantalla `DuelScreen` la comparten la IA y el online) mira el contador de turnos y el último movimiento: el grito sale de la carta que hay en la casilla jugada, así que tras una evolución grita la forma nueva. `useAppAudio` desbloquea el audio y pone el «clic» y la tecla M.
- **Pruebas:** `cartas-sonido.test.js` (notas, direcciones de los gritos, conexión con la pantalla y la CSP del servidor) y `cartas-gritos.test.js` (con un `Audio` simulado: el volumen, que se reutiliza el elemento, el silencio, los números inválidos y el respaldo `latest`).

## Botón «atrás» en Android

En la app Android, el botón nativo de atrás **retrocede una pantalla en lugar de cerrar la aplicación**. Funciona con una pila de manejadores (`navigation/backController.ts`, sin React, probada con un reloj simulado): cada pantalla o diálogo abierto registra el suyo con `useBackHandler(activo, función)` y «atrás» atiende siempre al último que se abrió.

- **Qué hace en cada sitio:** constructor de mazos, tienda, cuenta, ranking, ajustes, diálogo del nombre y resumen final → se cierran / vuelven al menú. Lobby → cierra la confirmación de una apuesta y, si no, sale al menú. Partida contra la IA → hace lo mismo que el botón de menú (con la misma pregunta si hay una partida en curso). Partida online → lo mismo que *Abandonar* (con su confirmación; si ya terminó, vuelve al lobby).
- **En el menú principal** (nada que cerrar) hace falta pulsarlo **dos veces seguidas**: la primera muestra «Pulsa atrás otra vez para salir» (`ExitHint`) y la segunda (en menos de 2 s) cierra la app.
- **Solo en la app nativa:** `navigation/index.ts` engancha el evento `backButton` del plugin oficial `@capacitor/app` (se descarga bajo demanda y solo si `Capacitor.isNativePlatform()`); en un navegador no hace nada. Al escuchar el botón, Capacitor deja de cerrar la app por su cuenta y decide el controlador.
- Pruebas: `cartas-atras.test.js`. No hay pruebas con un móvil real: el recorrido de pantallas hay que comprobarlo a mano en el dispositivo.

## Idiomas (español e inglés)

En el menú, el botón **Ajustes** abre un panel con el selector de **Idioma** (Español / English). Se recuerda en `localStorage` (`sangre_de_kanto_idioma`); la primera vez se usa el idioma del navegador (inglés si es inglés, español en cualquier otro caso). La interfaz se repinta al instante, sin recargar ni perder la sesión.

- **Cómo funciona** (`src/i18n/`): `t('Texto en español', { hueco: valor })` devuelve el texto en el idioma activo. La clave es el propio texto en español, con los huecos entre llaves (`{n}`), y el inglés está en `en.ts` (`EN`). Si falta una traducción se ve el español. `useLanguage()` hace que `App` se repinte al cambiar; `joinList` («a, b y c» / «a, b and c») y `localeTag` (`es-ES` / `en-GB`, para fechas y números) adaptan lo que no es una simple traducción.
- **Tablas a nivel de módulo** (etiquetas, nombres de habilidades y de tipos, mensajes de error por código...): sus valores son *getters* (`get campo() { return t('...'); }`), así que el texto se calcula al leerlo y no se queda congelado en el idioma con el que se cargó el módulo.
- **No se traduce:** los nombres de los Pokémon (vienen de PokéAPI en inglés), el nombre del juego, las claves de datos ni los mensajes internos de desarrollo (validación del motor y de las cartas).
- **Añadir un texto o un idioma:** escribe el texto con `t()` en el código y su traducción en `en.ts`. Para otro idioma, añádelo a `LANGUAGES` y crea su diccionario junto a `en.ts`.
- **Pruebas:** `cartas-i18n.test.js` lee todo el código y exige que cada `t('...')` tenga traducción (y que no sobre ninguna), que los huecos coincidan, que no quede español en las traducciones, que el idioma se recuerde y se detecte, y que 20 pantallas renderizadas en inglés no tengan ni una palabra en español.

## Aspecto visual

Todo el aspecto vive en dos hojas: `index.css` (mesa, casillas, contenedores que se adaptan a su tamaño) y `theme.css` (marcos, ambiente, menú y animaciones). Reglas de la casa: solo se animan `transform`, `opacity` y `background-position`, nada de `backdrop-filter`, y con «reducir movimiento» del sistema todo queda quieto (`cartas-aspecto.test.js` lo vigila).

- **Rareza = coste:** `data-tier` 1 (bronce), 2 (plata con halo) y 3 (oro con halo, medalla dorada y reflejo de lámina). Los 21 legendarios y singulares (`isLegendary`, a partir de los datos de PokéAPI) llevan además un reflejo holográfico siempre visible y un halo de varios colores. Lo usan la mano, el tablero, el constructor, la tienda y el premio del resumen.
- **Escenario de la ilustración** (`.card-stage`): foco de luz del color del tipo detrás del Pokémon y viñeta abajo. En el tablero, una banda azul (tuya) o roja (rival) arriba de cada carta indica el dueño aunque el nombre no quepa.
- **Sprites ampliados:** el sprite de 96 px deja casi la mitad del lienzo vacío, así que en móvil se amplía 1,45 veces dentro de un marco que lo recorta (`data-sprite-frame`, `.sprite-zoom`) y el Pokémon se ve grande y nítido. El arte oficial no lleva envoltorio.
- **Atenuado sin transparencia:** las cartas de la mano sin jugadas y las casillas que no admiten la carta elegida se apagan con un filtro (`data-dim`, `.is-dim`) y no con opacidad, que dejaba ver el tablero a través de la carta.
- **Mano:** las cartas entran escalonadas, suben con halo del color de su tipo al señalarlas y un reflejo las cruza; el rótulo tiene fondo propio para leerse sobre el tablero.
- **Tablero:** mesa con cenefa dorada, ola de color al conquistar o reforzar una casilla, rebote de peones y marcadores, y brillo que cruza la carta al caer.
- **Menú:** emblema que flota, título dorado, campo de estrellas, barra de colección proporcional y botones con icono que entran uno tras otro.
- **Resumen:** diálogo con el color de quien gana, filas que entran escalonadas, premio con su marco de rareza (las cartas nuevas brillan) y **confeti si ganas** (determinista: se pinta igual en el servidor y el navegador).
- **Barra de estado:** late con un brillo azul solo en tu turno.
- **Pantallas bajas** (móvil horizontal, `max-height: 520px`): cabecera y barra de estado compactas, sin subtítulo ni tachuelas de los marcadores, y la mano más baja. En móvil estrecho la cabecera se queda con el emblema.
- **Tarjetas-botón en táctil** (`data-tile`): la regla de 44 px de zona táctil las aplastaba a 44 px de alto en la tienda; llevan `min-height: auto` (con `0` también se colapsan: su contenido es una caja con `aspect-ratio`). Lo cubre el recorrido de navegador.
- **Ver el resultado con arte real:** `node tests/cartas-capturas.cjs <carpeta> [etiqueta]` genera capturas del menú, la partida, la mano (también con hover), el constructor, la tienda y el resumen en escritorio, móvil vertical y móvil horizontal. Sirve las ilustraciones desde `%LOCALAPPDATA%\\Temp\\arte-cartas` (se descargan una vez; sin ellas salen las iniciales). Filtros: `CARTAS_DISPOSITIVOS=escritorio,movil` y `CARTAS_PANTALLAS=01,09`.
- Peso: la hoja de estilos pasa de 49 a 61 KB (13 KB comprimidos); el JavaScript de arranque casi no cambia.

## Móvil: visual y rendimiento

Medido con emulación de Pixel 5 y CPU 4 veces más lenta: el menú pasó de **3598 ms a 566 ms** (primer pintado a 540 ms), de **151 peticiones a PokéAPI (~963 KB de JSON) a ninguna**, y el JavaScript de arranque de 560 KB (171 KB comprimidos) a **84 KB comprimidos** (la aplicación ~41 KB y React ~46 KB).

- **Pokédex embebida** (ver «Datos: PokéAPI»): sin red ni pantalla de carga.
- **Firebase bajo demanda:** el SDK (~68 KB comprimidos) es un fragmento aparte (`vite.config.ts`, `manualChunks`: `firebase`, `react` y el resto, con nombres estables para que el navegador los guarde entre versiones). Un invitado no lo descarga: `useAuth` solo lo carga si en este navegador hubo una sesión (`SESSION_HINT_KEY`) o al abrir la cuenta o el multijugador; `online/availability.ts` comprueba la configuración sin tocar el SDK y `online/lazyCloud.ts` importa la nube con `import()`.
- **Ilustraciones ligeras** (`cardArt.tsx`): las miniaturas (rejillas, listas, resumen) usan siempre el sprite de 96 px (~1 KB frente a ~130 KB del arte oficial); el tablero y la mano usan el arte oficial en pantallas grandes con ratón y el sprite en móviles y tabletas (`hooks/useMediaQuery.ts`: `COMPACT_ART_QUERY` = `(max-width: 900px), (pointer: coarse)`; `WIDE_LAYOUT_QUERY` = `(min-width: 820px)` para el constructor y la tienda).
- **Táctil y pantalla:** botones de al menos 2,75 rem con puntero grueso, `touch-action: manipulation`, sin el menú de mantener pulsado, efectos de `hover` solo con `@media (hover: hover)` (sin «hover pegajoso»), alto `100dvh` descontando las zonas seguras (`env(safe-area-inset-*)`), y en `index.html` `viewport-fit=cover`, `theme-color` y las metaetiquetas de aplicación web para iOS y Android.

## Animaciones

Todas son CSS (`index.css` y `tailwind.config.js`) y solo mueven `transform`, `opacity` y, en la transformación, un filtro sobre una imagen pequeña: baratas en un móvil. Con «reducir movimiento» del sistema (`prefers-reduced-motion`) no se anima nada y la transformación ni siquiera se monta.

- **Transformación de una carta** (`hooks/useMorph.ts`, `.morph-from` / `.morph-to` / `.morph-glow`, 1,5 s): cuando una casilla recién jugada cambia de carta, la forma anterior y la nueva se alternan como siluetas blancas cada vez más rápido, como en las evoluciones clásicas, y la nueva se revela con un destello. Se usa en **Ditto** (de Ditto a la carta que copia) y en las **evoluciones** (de la forma anterior a la nueva). Solo se anima lo que acaba de pasar en esa casilla, nunca lo que ya estaba al abrir la partida, y funciona igual para las jugadas del rival (también online: se detecta por el cambio de carta, no por un mensaje aparte).
- **Números flotantes de habilidad** (`.fx-float`): tras una jugada, sobre cada carta afectada sube «+2», «-3» o «Destruida» (con una onda roja). Salen del propio evento de la jugada, también online.
- **Peones nuevos** (`animate-pop`): las casillas conquistadas o reforzadas rebotan. **Marcadores de fila** (`animate-bump`): el número late al cambiar.
- **Resumen de fin de partida:** el diálogo entra con un fundido y un ligero ascenso, el resultado rebota y la carta del premio se da la vuelta (`animate-reveal`).

## Decisiones donde la especificación no decía nada

1. **Casillas con carta.** No cambian de dueño ni de peones por influencia; sí pueden recibir buffs, debuffs o destruirse por habilidades.
2. **Al colocar una carta** los peones de la casilla pasan a 0 (la carta los sustituye) y el dueño se mantiene.
3. **Patrones.** Se definen para `P1`; la IA los recibe con `dCol` invertido, también en las habilidades. Las casillas fuera del tablero se ignoran.
4. **Mazos.** Cada jugador tiene su propio mazo barajado y puede coincidir con el del rival. Se roba al principio de cada turno propio, incluido el primero (el primer jugador empieza con 6). Con el mazo vacío no se roba. Al terminar no se roba. No hay límite de mano.
5. **Puntuación de fila.** El ganador suma *su* poder efectivo de esa fila, no la diferencia. Un empate no suma.
6. **Fin de partida.** Solo con dos pases seguidos; quien no tenga jugadas debe pasar explícitamente.
7. **Habilidades.** Se aplican una sola vez, al jugar la carta; los modificadores son permanentes y se acumulan. Una carta destruida no se puede jugar de nuevo.
8. **Peones de una carta destruida.** La casilla vuelve a su dueño con 1 peón, aunque estuviera a 0.
9. **Tipos.** Dinámicos y por fila, nunca destruyen cartas y se limitan a 2 de cada clase para que no desbalanceen una fila entera. Hada y volador, que no estaban en la lista de patrones de influencia, sí están en la tabla de ventajas.
10. **Poder mostrado.** El tablero, los marcadores de fila y el resumen final usan el poder efectivo (base + habilidades + tipos).

## Música

Dos pistas en bucle (`audio/music.ts`, mp3 en `src/audio/`): **Shadow Strike** suena mientras hay un combate en pantalla (`DuelScreen`, tanto contra la IA como online, y se reinicia al entrar) y **Dreamlike Minor Key** en todo lo demás (menú, tienda, ranking, amigos, sobres, mazo y lobby online). Arranca con el primer toque del jugador (los navegadores no permiten antes), sigue el volumen y el silencio de Ajustes y del botón de sonido, va a un 45 % del volumen general para no tapar los efectos y se pausa con la app en segundo plano. Cambiar de pantalla cambia de pista al instante.

## Constructor de mazos

El botón **Mazos** (menú principal y lobby online) abre `DeckBuilder` (lógica en `game/deckbuilder.ts` y `game/decks.ts`). Cada mazo propio tiene 15 cartas con la curva 7/5/3, y **como máximo `MAX_COPIES` = 2 copias iguales** del mismo Pokémon. Ese límite es **solo del mazo**: en la colección (el «almacén» de todas tus cartas) puedes tener tantas copias como consigas, sin tope de juego (ver «Colección y drops»). Cada carta de la colección y del mazo enseña su área de influencia (`PatternGrid`) y al pasar el ratón sale la misma ficha que en la partida (`CardTip`) con el área, la habilidad y las ventajas de tipo.

- Una copia doble se juega como dos cartas distintas: la segunda lleva el id `25#2`, porque el motor identifica las cartas por su id; `pokedexId` lo entiende y la imagen es la misma.
- `canAdd` explica por qué no se puede añadir (copias, coste completo, mazo lleno); `validateDeck` y `materializeDeck` no dejan jugar un mazo inválido.
- **Autocompletar** (`autoComplete`) rellena los huecos libres (desde 1 carta hasta las 15) con las mejores cartas que tienes: valora poder, habilidad y alcance, y prima las sinergias (afinidad de tipo, habilidades variadas, parejas que pueden evolucionar), penaliza los handicaps legendarios y respeta la curva 7/5/3 y las copias. Puede repetir cartas. Es determinista.
- **Varios mazos** (`game/decks.ts`): hasta `MAX_DECKS` = **5** mazos con nombre (20 caracteres). La pantalla tiene dos vistas, **Colección** y **Mazos** (pestañas en el móvil, dos columnas en PC). En **Mazos** hay un listado con cada mazo (nombre, cartas, si está completo o incompleto y la insignia **En uso**), **+ Nuevo mazo** (desactivado al llegar a 5), **Usar** y **Borrar**; borrar pide confirmación y avisa si es el mazo en uso (se juega con uno aleatorio hasta elegir otro). Pulsar un mazo lo selecciona para editarlo: las cartas que se añaden en **Colección** van a ese mazo, y se puede renombrar. Un mazo a medias se guarda, pero solo se puede **usar** uno completo.
- **El mazo «en uso» es el de todas las partidas** (contra la IA y online): no se pregunta con cuál jugar al empezar. Para cambiarlo, vuelve a **Mazos** y elige otro; vale desde la partida siguiente. Si el mazo en uso deja de ser válido (incompleto o con cartas que ya no tienes), se juega con uno aleatorio y el menú lo avisa. Entrar en **Mazos** desde una partida en curso pide confirmación, porque la partida se pierde.
- Se guardan solos (al momento al crear, borrar o elegir; con una espera de ~1 s al editar cartas o el nombre, para no subir a la nube cada carta) en la colección de la cuenta: `CollectionState.decks` y `activeDeck`, dentro de `meta` (717 caracteres medidos con 5 mazos llenos y nombres de 20 caracteres, de un tope de 12000; el tope de `meta` sigue siendo 12000 y las reglas de Firebase no cambian). El mazo único de versiones anteriores (`deck`, o `sangre_de_kanto_mazo_v1` en el navegador) pasa a ser **Mazo 1** y el mazo en uso. Los datos guardados se validan al cargarlos (ids, nombres, cartas que existen, máximo de mazos).
- Pruebas: `tests/cartas-deckbuilder.test.js`.

## Colección y drops

No se empieza con las 493 cartas: hay que **ir consiguiéndolas**. Solo se pueden meter en el mazo (y en el mazo aleatorio) las cartas que tienes, y nunca más copias de las que tienes (con un máximo de 2 por mazo, aunque tengas más). Las que aún no tienes se ven bloqueadas en **Mazos** (botón «Todas») para saber qué falta. Con dos copias de un Pokémon se puede evolucionar.

- **Copias: mazo y colección son cosas distintas.** El **mazo** lleva como máximo 2 copias iguales (`MAX_COPIES` en `deckbuilder.ts`). La **colección** (el almacén de todas tus cartas) no tiene tope de juego: los premios y la tienda de trueque dan y venden copias sin límite, y se pueden tener 3, 10 o 40 Pikachu. Lo único que la acota es el tope técnico `MAX_OWNED_COPIES` = 99 (`collection.ts`), el mismo que usan el guardado, las reglas de Firebase (`owned` y `stakes`, `<= 99`) y las apuestas; al llegar a 99 un premio no pasa de ahí (antes habría dado la copia 100, y al guardar la colección se habría descartado entera por «corrupta»). Las copias de más sirven para evolucionar, para la tienda y para apostar. En el constructor cada carta enseña «Tienes ×N» y «copias en el mazo / máximo de 2».
- **Colección inicial** (`STARTER_COLLECTION`, 34 copias de 29 cartas distintas, 16 de coste 1, 7 de coste 2 y 6 de coste 3): flojas (poder máx. 5) pero suficientes para un mazo 7/5/3. Bulbasaur, Charmander, Squirtle, Pidgey y Eevee vienen por duplicado (con dos copias se puede evolucionar; Eevee evoluciona a la forma cuyo tipo ya esté en su fila). Lleva cartas de las tres regiones: los seis iniciales de Johto y Hoenn y, de cada tipo nuevo, una carta (Sneasel es Siniestro; Steelix, Acero).
- **Premio por victoria**: cada partida ganada da **una carta** (`game/collection.ts`, `claimReward`). El resumen final la enseña («¡Carta nueva!» o «Copia nº N») y, en pequeño, la probabilidad que tenía de salir en esa tirada (`DropResult.chance`; con garantía, es la probabilidad dentro del nivel forzado). Empatar o perder no da carta.
- **Online**: no da carta ni mueve la racha de garantía (para evitar trampas con varias cuentas). Sí cuenta en las estadísticas y en el ranking, y el resumen lo explica. Contra la IA no hay límite. Abandonar una partida no premia.
- **Una partida no se premia dos veces**: se recuerdan las últimas `rememberedClaims` (30) partidas premiadas, aunque se recargue la página.
- **Garantía anti mala suerte**: cada victoria sin carta de coste >= 2 suma 1 al contador, y cada derrota 0,5 (perder también acerca el premio). Al llegar a `uncommonAfter` (5) la siguiente carta es de coste 2 o 3 seguro, y a `rareAfter` (15), de coste 3. Sacar una de ese nivel pone el contador a cero.
- **La IA escala contigo**: su mazo solo lleva cartas de poder <= tope (`aiCap`, empieza en 4 y sube 1 cada 20 cartas distintas hasta 8) **y al principio se equivoca a propósito** (`aiMistakeRate`): con un 50 % de probabilidad juega una jugada legal al azar en vez de la mejor, y ese error baja en línea recta hasta 0 al conseguir 80 cartas distintas por encima de las iniciales. Sin esto, con la colección inicial un jugador normal ganaba solo un 26 % de las partidas (uno casual, un 14 %): demasiadas derrotas seguidas antes del primer premio. Con el error, un jugador normal gana ~45 % y uno casual ~33 %.
- Sin cuenta (invitado), la colección se guarda en `localStorage` (`sangre_de_kanto_coleccion_v1`); **con cuenta vive en la nube** (ver *Cuentas*, en el modo multijugador). Lo manipulado o roto se descarta y se vuelve a la inicial, igual que una colección con la que no se pueda armar un mazo (`canFieldDeck`: hacen falta 7 cartas distintas de coste 1, 5 de coste 2 y 3 de coste 3). **Está en el navegador, así que se puede editar y no se comparte entre dispositivos** (no hay cuentas).
- Un mazo guardado que lleva cartas que ya no tienes se descarta y se juega con uno aleatorio.

### Tabla de probabilidades (`game/drops.ts`, `DROP_CONFIG`)

Todo lo ajustable está en ese objeto. Primero se elige el **coste** con `costWeights` (70 / 25 / 5) y después una carta de ese coste. El coste no es la rareza (hay coste 3 flojos y coste 1 buenos), así que cada carta se ajusta a mano con `cardMultipliers` por número de Pokédex: `0.3` = tres veces más difícil, `2` = el doble de fácil, `0` = no sale nunca. Hoy: Mewtwo 0,1, Mew 0,15, las tres aves 0,3, Dragonite 0,4, Dratini 0,6 y Porygon 2. Las cartas que no tienes salen `unownedMultiplier` (1,5) veces más a menudo.

- Pruebas: `tests/cartas-coleccion.test.js` (motor: 20.000 drops reales, garantía, límite online, persistencia, mazos y IA) y `cartas-coleccion-render.test.js` (resumen final, menú y constructor).
- Además de la carta, las partidas contra la IA pueden dar **dinero** (ver «Dinero» más abajo).

### Dinero (`game/wallet.ts`, `WALLET_CONFIG`)

Cada partida **contra la IA** puede dar dinero (euros, la misma moneda que El Rastro), gane, empate o pierda. Las partidas online no dan dinero, igual que no dan carta. Todo lo ajustable está en `WALLET_CONFIG`.

- **Es aleatorio:** primero se tira si cae dinero: **80 %** al ganar, **50 %** al empatar y **40 %** al perder.
- **Cuánto:** `0,15 + 0,075 × movimientos + 0,09 × diferencia de puntos`, multiplicado por un azar entre 0,6 y 1,4. Los movimientos son los de los dos jugadores (pasar incluido, máximo 40) y la diferencia de puntos solo cuenta al ganar (máximo 60); al empatar o perder se cobra la mitad de lo que dan los movimientos. Así, cuantos más movimientos y más diferencia, más dinero.
- **Premio gordo:** un 5 % de las veces lo que cae se multiplica por 3. Una partida da como mucho 60 € y siempre un entero (mínimo 1 si cae algo).
- **Medido** con carreras simuladas (`tests/_sim-carrera.ts`: 12 carreras de 300 partidas por nivel de jugador, con la IA escalando con la colección y los premios reales). Un jugador **normal** cobra unos 1,6 €/partida: **30 € en unas 12 partidas, 100 € en unas 50, 220 € en unas 123 y 400 € en unas 225**. Un casual tarda más de 300 en los 400 € y un experto unas 177. Las cartas que caen valen unos 4-5 €/partida, así que el dinero es un complemento y no sustituye al premio. Con las cifras iniciales (×3,3 más) los 400 € llegaban en unas 66 partidas y los legendarios dejaban de ser una meta lejana; `tests/29-monedero.test.ts` fija ahora el ritmo (entre 1 y 2 € por partida media y más de 200 partidas para 400 €). Para cambiarlo, multiplica `base`, `perMove` y `perPoint` por el mismo número y vuelve a ejecutar la simulación (`node tests/_sim-carrera.ts <acierto> <carreras> <partidas> <semilla>`, con acierto 0,5, 0,75 o 1). La tasa de victorias que sale es la de siempre: ~56 % al principio y ~42 % hacia la partida 300 para un jugador normal.
- **El dinero se tira después de la carta**, así que la carta que cae no depende de si cae dinero.
- **Dónde se ve:** al acabar la partida («A tu rival se le han caído N €» si ganas, «Has encontrado N €» si no) y en El Rastro («Tu dinero»). El menú principal no lo enseña.
- **Dónde se guarda:** `CollectionState.coins`, dentro de `meta` (navegador y nube; tope `MAX_COINS`). Una clave de partida que no se pueda recordar al recargar (vacía o de más de 40 caracteres, `MAX_CLAIM_KEY`) no da premio.
- **Pruebas:** `tests/29-monedero.test.ts`.

### El Rastro (antes «Tienda de trueque», `game/trade.ts`, `TRADE_CONFIG`)

Desde el menú, **El Rastro** (`components/Shop.tsx`, antes «Tienda de trueque») cambia cartas por las que te faltan. La moneda son los **euros (€)**: eliges una o varias cartas, cuestan su **valor** y lo pagas con cartas tuyas, que valen un 80 % de su valor (`sellRate`), y/o con el **dinero** del monedero, que vale 1 € por euro y se gasta sin pérdida. Entre cartas siempre se pierde algo, así que dar vueltas no sirve para ganar valor. Arriba sale «Tu dinero» y un interruptor «Usando mi dinero» que cubre lo que no cubren las cartas ofrecidas; un euro de más se rechaza como cualquier sobrante. Sobre el catálogo están los filtros de coste y, plegados, los **Filtros avanzados** (tipo, poder, legendario, habilidad y rango de precio, de 0 € a la carta más cara, 400 €), los mismos que usa el constructor de mazos (`components/CardFilters.tsx`).

- **Compra múltiple (cesta).** Pulsar una carta del catálogo añade una copia a la compra (pulsarla otra vez, otra copia; en la cesta, − y + cambian las copias y − hasta 0 la quita). Se pueden comprar **varias cartas distintas y varias copias de la misma** en un solo cambio, y el pago se calcula sobre el **total**. Sirve para aprovechar una carta cara: con lo que da un Lapras (22 €) se compran varias cartas de 4 € en vez de regalar la diferencia. Si pagas de más, la tienda lo dice en amarillo («te sobran N €: añade otra carta a la compra»); no lo impide, porque a veces no hay forma de cuadrar exacto. Una carta que compras no se puede usar para pagar.
- **Valor de una carta** = base por coste (4 / 10 / 28) + 1 € por punto de poder sobre lo normal de su coste + **1,5 € por casilla de influencia** sobre la normal de su coste (2 / 4 / 5 casillas; `areaStep`) + 2 € si tiene habilidad, multiplicado por lo rara que es en los drops: `(1 / multiplicador)^rarityExponent` (con exponente 1 el precio es proporcional a lo que tardarías en sacarla, tope `maxRarityFactor` = 10). Ejemplos: Pidgey 3, Pikachu 4, Electabuzz 9, Charizard 29, Alakazam 31, Zapdos 100, Mew 193, Mewtwo 320. `cardValues` fija el valor de una carta a mano: **Ditto vale 28 €** (antes 5): por un solo peón se convierte en cualquier carta del tablero, con su área y su habilidad, y la fórmula solo veía su poder 2.
- **Por qué cuenta el área.** Medido con 200 000 partidas simuladas (IA contra IA, mazos aleatorios de las 151 cartas), el área de influencia pesa más de lo que se cobraba. En coste 1 es muy claro: con el mismo poder, una casilla de más sube la tasa de victoria unos 3 puntos porcentuales, más que un punto de poder (~2); en coste 2 las diferencias son pequeñas. Antes el área no contaba nada y, por ejemplo, Kakuna y Metapod (4 casillas por coste 1) valían lo mismo que un Squirtle. Con `areaStep` = 1,5 cambian 40 de las 151 cartas, la mayoría en 1-2 €. En coste 3 casi no hay diferencias medibles: esas cartas se juegan en ~3 % de las partidas en las que van en el mazo (hacen falta 3 peones), así que su precio sigue anclado a lo difícil que es sacarlas.
- **Lo que se da** vale `floor(valor × 0,8)`, mínimo 1: un Machop da 4 y un Electabuzz cuesta 9 (unas 3 cartas baratas).
- **Reglas** (`validateTrade`): se puede comprar cualquier copia, también la tercera y las siguientes (el límite de 2 es del mazo, no de la colección), salvo al llegar al tope técnico de 99 (también cuenta lo que ya llevas en la compra); no se paga con una carta que se compra; no se ofrece más de lo que tienes ni cartas de más (si quitando una ya llegas al precio total, se rechaza por sobrar); y **nunca te deja sin cartas para armar un mazo** (`canFieldDeck`). La petición es `{ buy: { id: copias }, pay: { id: copias } }`; la forma antigua `{ buyId, pay }` (una sola copia) sigue funcionando.
- **Sugerir pago** (`suggestPayment`, acepta un id o una cesta): propone qué dar **pasándose lo menos posible del precio total** (una mochila exacta: así no regalas valor; con la colección inicial Electabuzz sale por 9 € justos) y, a igualdad, lo que menos duele: primero los **sobrantes** (copias por encima de 2), después el resto, luego romper una **pareja que evoluciona** y, por último, las cartas de tu mazo guardado. Si la única opción "sin dolor" se pasa más de la mitad del precio (por ejemplo, la única carta libre es de coste 3 y lo comprado cuesta 10), prefiere el pago ajustado aunque toque tu mazo, y la tienda avisa. En la lista, cada carta avisa si es sobrante, si rompe una pareja o si está en tu mazo.
- Si das cartas de tu mazo guardado, la tienda avisa y el juego vuelve al mazo aleatorio hasta que lo rehagas en **Mazos** (solo se vigila el mazo en uso).
- No hay límite de cambios al día: como cada cambio pierde valor, no hay nada que farmear. Ritmo medido (puntos que valen las copias sobrantes, mediana de 5 jugadores que solo ganan): 30 victorias ~3, 60 ~12 (una carta de coste 2), 100 ~40 (una de coste 3), 150 ~95, 250 ~310 (Mewtwo cuesta 320). Vendiendo también cartas que no sobran se llega antes, pero a costa de la colección.
- Pruebas: `tests/cartas-trueque.test.js` (precios, reglas, sugerencia y una simulación de miles de cambios al azar que nunca crean valor ni dejan sin mazo) y `cartas-trueque-render.test.js` (pantalla).

### Balance: cómo se midió y cómo reajustarlo

El juego se ha medido con partidas simuladas del motor real (mazos, evoluciones, premios y garantía incluidos). Hay jugadores simulados de cuatro niveles: `heuristic` (juega como la IA, muy bueno), `mixed` (acierta 3 de cada 4 jugadas), `casual` (acierta 1 de cada 2) y `random`. Resultados con la configuración actual (400 partidas por celda, 3 semillas):

| Con la colección inicial | mazo aleatorio | mejor mazo |
|---|---|---|
| juega como la IA | 56 % | 67 % |
| acierta 3 de cada 4 | 45 % | 57 % |
| acierta 1 de cada 2 | 33 % | 46 % |

Una carrera completa (premio solo al ganar): un jugador normal llega a 30 cartas en ~25-35 partidas, a 50 en ~65-95 y a 100 en ~210-320; las últimas cartas (los legendarios, con multiplicador bajo) tardan mucho más a propósito. La tasa de victoria se mantiene entre el 35 % y el 75 % durante las 400 partidas, sin paredes. Subir `unownedMultiplier` de 1,5 a 4 solo adelanta unas 55 partidas el llegar a 100 cartas.

- **Reajustar**: cambia `DROP_CONFIG` en `game/drops.ts` y ejecuta `node tests/cartas-balance-simulador.mjs [partidas] [semillas]`. Imprime las dos tablas de arriba con los valores nuevos (unos 10 s).
- `tests/cartas-balance.test.js` fija esas medidas con semillas fijas y márgenes amplios. Si cambias la dificultad a propósito y falla, ajusta el margen; si falla sin querer, algo ha movido el balance.
- La IA que se equivoca está en `ai.ts` (`chooseMoveWithMistakes`); `useDuel(makeGame, aiMistakeRate)` la usa solo contra la IA, no en el modo online.

## Sobre diario

Cada **8 horas** (contadas con el **reloj del servidor**, no con el del dispositivo) se puede abrir un sobre de **5 cartas**. Solo con cuenta: sin ella el botón invita a iniciar sesión.

- **No se acumulan.** Lo único que se guarda es la hora del último sobre abierto (`packAt`). Si pasan 24 horas sin abrirlo sigue habiendo un solo sobre esperando, y el siguiente llega 8 horas después de abrirlo. La primera vez está listo desde el principio.
- **Última carta.** Las cuatro primeras salen como un premio de partida (`DROP_CONFIG.costWeights`, 70/25/5); la última usa `PACK_CONFIG.lastCostWeights` (60/32/8) y `PACK_CONFIG.lastRareBoost` (1,25), que acerca a 1 el multiplicador de las cartas difíciles (legendarios, singulares). Es un empujoncito: las cartas poderosas siguen siendo raras, solo algo más probables. Todo se ajusta en `src/game/packs.ts`. Las cartas que ya tienes pierden peso a medida que salen del sobre, y no se pasa de 99 copias. No toca la garantía anti mala suerte de las partidas.
- **Reloj.** El cliente calcula la hora del servidor con `.info/serverTimeOffset` de Firebase (solo para la cuenta atrás); quien decide es la base de datos. La hora a la que estará listo el siguiente sobre se enseña siempre en hora de España (`Europe/Madrid`), sea cual sea la zona del dispositivo.
- **Reglas de Firebase** (`database.rules.json`, `users/{uid}/packAt`): solo se puede cambiar con la hora del servidor (`now`), solo si han pasado 8 horas desde el anterior (salvo la cuenta que tiene reservado `names/admin`), y no se puede borrar. El sobre se guarda en **una sola escritura multi-ruta** con las cartas (`writePack`): o entra todo o no entra nada, y dos dispositivos no pueden abrir el mismo sobre a la vez. **Hay que publicar las reglas nuevas** o el servidor rechazará el sobre. Las cartas las genera el cliente, igual que el resto de la colección, así que las reglas frenan el cambio de reloj, no a quien manipule la app.
- **Sincronización.** `packAt` es un nodo propio (no va en `meta`). `CloudSync.exclusive` mete la apertura en la misma cola que el resto de escrituras y evita que el eco de la nube parezca un cambio de otro dispositivo; si otro dispositivo abre el sobre, la hora se recoge sin avisar. La huella de la colección (`fingerprint`) no cuenta `packAt`.
- **Animación** (`src/components/PackOpening.tsx`, estilos `.pack-*` en `index.css`): el sobre «Sangre de Kanto · Booster pack» (con el logotipo: Porygon con sus cartas) llega cerrado y se **corta**: el jugador desliza el dedo o el ratón en horizontal por el borde de arriba, una línea luminosa sigue al dedo y, al recorrer cerca del 80 % del ancho, la tira se va volando (o con «Abrir sin cortar») y las cartas salen apiladas boca abajo. Cada toque da la vuelta a la de arriba (giro 3D con CSS) con la etiqueta «¡Nueva!» si no la tenías. Las de coste 3 o legendarias tienen **animación especial**: la carta tiembla y se ilumina con rayos durante un segundo, gira más despacio, se desvela con una cortinilla y estalla con un anillo de luz y confeti (más si es legendaria). Bajo la carta grande, una tira de cinco huecos enseña las ya vistas (nombre, foto, coste y poder); cada una aparece cuando acaba la animación de la de arriba (`stripDelayMs`). Las cartas boca abajo llevan de contraportada el logotipo pasado a línea, solo trazos (`scripts/generar-contraportada.mjs`). Al final, un resumen con las cinco. Las cartas ya están en la colección cuando se enseñan: cerrar a mitad no pierde nada.
- **Cuenta `admin`:** la cuenta de pruebas abre sobres sin esperar las 8 horas (el cliente se salta la comprobación y las reglas de Firebase dejan escribir `packAt` si `names/admin` es del usuario), para poder probar esta mecánica.
- **Tests:** `tests/15-sobres.test.ts` (temporizador, tirada, nube, `CloudSync.exclusive`) y el caso `SOBRE DIARIO` de `tests/12-reglas-firebase.test.ts`.

## Modo multijugador online

Desde el menú inicial (**Jugar contra la IA** / **Jugar en modo multijugador** / **Mazos**) se puede jugar 1 contra 1 por salas con código. El modo contra la IA no cambia y no abre ninguna conexión: Firebase solo se inicializa al crear o unirse a una sala. El motor de reglas (`gameEngine`) es el mismo; el anfitrión es el Jugador 1 (azul) y el invitado el Jugador 2 (rojo).

```text
src/online/firebaseConfig.ts   lee las variables VITE_FIREBASE_* (placeholders PEGA_AQUI si faltan) y valida la configuración
src/online/firebaseService.ts  inicializa firebase/app y firebase/database la primera vez que se piden (lazy)
src/online/identity.ts         playerId por sesión (sessionStorage) y nombre de entrenador opcional (localStorage, saneado)
src/online/seats.ts            asientos P1/P2 de la sala <-> ids P1/AI del motor
src/online/roomCode.ts         código de sala de 5 caracteres legibles (sin 0/O/1/I/L), generado con crypto
src/online/roomModel.ts        modelo de la sala, reglas de «unirse» y creación con reintentos (puro, probado con una BD simulada)
src/online/rooms.ts            capa de Firebase: crear, unirse, publicar turnos, escuchar sala/estado/mano/presencia, lobby público y liquidación de apuestas
src/online/lobbyModel.ts       nombre de sala, entrada del lobby público, lectura de las salas abiertas y de la apuesta de una sala (puro)
src/online/betFlow.ts          fases de la apuesta (quién gana, qué toca hacer) y qué hacer con una deuda pendiente (puro)
src/game/bets.ts               apuestas de 0/1/5 cartas: qué se puede arriesgar, validar la elección del ganador, entregar y recibir sin duplicar
src/hooks/useBetSettlement.ts  sigue la apuesta de la sala en curso y traspasa las cartas
src/components/BetPanel.tsx    panel donde el ganador elige las cartas y el perdedor ve lo que entrega
src/online/syncCodec.ts        estado del motor <-> formato de Firebase, con validación estricta de lo que se lee
src/online/matchView.ts        vista espejada del invitado, estado inicial y reconciliación de la mano propia
src/online/matchUpdates.ts     rutas y escrituras multi-ruta (atómicas) de cada paso
src/online/emotes.ts           lista cerrada de mensajes rápidos (emotes), lectura validada y filtro de lo que se enseña
src/online/useEmotes.ts        hook de los mensajes rápidos: escucha al rival, envía los propios con enfriamiento
src/online/EmoteBar.tsx        fila de la partida online: mensaje del rival a la izquierda y botón/panel de emotes a la derecha
src/online/useOnlineDuel.ts    hook con la misma interfaz que useDuel (salvo restart): lee Firebase y publica jugadas
src/online/Lobby.tsx           salas abiertas, crear sala (nombre, apuesta, pública o privada), unirse con código, copiar código, espera en tiempo real
src/online/OnlineGame.tsx      lobby + partida, reanudación tras recargar, aviso de desconexión y vuelta al lobby
src/components/DuelScreen.tsx  pantalla de partida compartida por el modo IA y el online
src/components/MainMenu.tsx    menú inicial
src/components/labels.ts       textos según el modo (Tú/IA o Tú/Rival, «Esperando jugada del rival...»)
database.rules.json            reglas de Realtime Database: estructura, sesión obligatoria y cada nodo escrito solo por quien le toca (ver «Qué hace el servidor»)
```

### Puesta en marcha

1. En la [consola de Firebase](https://console.firebase.google.com) crea un proyecto, añade una app web y crea una **Realtime Database**.
2. Copia `.env.example` como `.env` (junto al `package.json`) y pega los valores (`VITE_FIREBASE_API_KEY`, `..._DATABASE_URL`, `..._PROJECT_ID`, `..._APP_ID` y el resto). El `.env` está en `.gitignore`. Las variables se incorporan al compilar: tras cambiarlas, `npm run build`.
3. En **Authentication > Método de acceso** activa **Correo electrónico/contraseña** (sin esto, crear cuenta e iniciar sesión fallan con «El inicio de sesión con correo no está activado en el proyecto de Firebase»). No hace falta añadir dominios autorizados: no se usan ventanas emergentes de Google.
4. En Realtime Database > Reglas pega el contenido de `database.rules.json` y publícalas (o `firebase deploy --only database`). **Hay que volver a publicarlas cada vez que cambie ese archivo**: la versión con cuentas añade `users` y exige haber iniciado sesión para todo lo demás, así que con las reglas antiguas la colección en la nube no se puede guardar y con las nuevas las versiones antiguas del juego (sin inicio de sesión) dejan de poder jugar online. **Las reglas y el juego compilado van juntos:** las manos privadas viven ahora en `hands/{código}/{playerId}` (antes, `rooms/{código}/privateHands`) y las reglas de cada nodo exigen ser jugador de la sala; publica las reglas y vuelve a compilar (`npm run build`) a la vez, y avisa a quien tenga el juego abierto de que recargue. Las salas que estuvieran abiertas con la versión anterior dejan de funcionar (son efímeras: basta con crear otra).
5. Sin credenciales el menú indica «Multijugador no configurado», no hay cuentas y el lobby bloquea crear y unirse; el modo contra la IA sigue funcionando como invitado.

Para probar con una sola persona hacen falta **dos cuentas en dos navegadores (o dos perfiles)**: la sesión se comparte entre pestañas del mismo navegador, y una cuenta no puede jugar contra sí misma (`OWN_ROOM`).

**Compartirlo con una URL:** `npm run build` compila una versión con rutas relativas en `dist/` que sirve cualquier alojamiento estático (Netlify, Cloudflare Pages, Firebase Hosting, GitHub Pages en un repositorio público...). Súbela tal cual y pasa la URL a tu rival: no necesita nada más que el navegador. Va con las credenciales de tu `.env` dentro, igual que el `dist/`. Las carpetas `dist/` y `dist-web/` no se versionan.

### Si «Crear sala» no hace nada

- **Tras 15 s sale «No se pudo conectar con Firebase»:** puede ser la URL de la base de datos o una red que bloquea la conexión. Para la URL: `VITE_FIREBASE_DATABASE_URL` debe ser la que muestra la consola en Realtime Database > Datos (con región: `https://<proyecto>-default-rtdb.<región>.firebasedatabase.app`); si la corriges en el `.env` hay que **volver a compilar** (`npm run build`): las variables se incorporan al compilar y el juego antiguo seguirá con la URL vieja.
- **Redes de empresa, VPN y cortafuegos:** muchos proxies aceptan la conexión WebSocket y la dejan colgada sin responder, y Firebase tarda más de 15 s en rendirse. Por eso, antes de crear o unirse, el juego comprueba durante 4 s si el servidor de Firebase contesta por WebSocket (`probeWebSocket`) y, si no, fuerza el **long polling** del SDK (`forceLongPolling`), que va por HTTPS normal. No hay que hacer nada; se nota solo en que conectar tarda unos 5 s. Si ves el mensaje de tiempo agotado, termina con `[conexión: …]` indicando qué modo se intentó.
- **«Multijugador no configurado»:** falta alguna credencial en el `.env` al compilar.

### Datos en Firebase

```text
users/{uid}                  la colección de una cuenta (solo su dueño la lee y la escribe)
  owned/{n.º de Pokédex}      copias de cada carta (estructurado: las reglas lo usan para comprobar las apuestas)
  meta                        garantía, premios online del día, partidas premiadas, deudas, estadísticas, mazos propios (`decks` y `activeDeck`), cartas que has tenido (`seen`), euros gastados (`spent`) y dinero (`coins`), como texto JSON (máx. 12000)
  at                          hora del servidor de la última escritura

names/{nombre en minúsculas}  uid de la cuenta que reservó ese nombre de entrenador (solo se escribe una vez y nadie lo suelta ni lo cambia)

profiles/{uid}               perfil público para el ranking (lo lee cualquiera con sesión; solo lo escribe su dueño)
  name, wins, draws, losses, dex, spent, at   nombre (inmutable), victorias, empates, derrotas, cartas distintas que ha tenido, euros gastados y hora del servidor

lobby/{código}               la sala anunciada en la lista de salas abiertas (solo si es pública)
  name, hostId, hostName, bet, at   lo que se ve en la lista; `at` es la hora del servidor

rooms/{código}
  status       'waiting' | 'playing' | 'finished'
  hostId       playerId del anfitrión (Jugador 1, azul)
  guestId      playerId del invitado (Jugador 2, rojo); ausente hasta que entra
  hostName / guestName   nombre de entrenador (opcional, máx. 20 caracteres)
  roomName     nombre de la sala (opcional, máx. 30 caracteres); ausente = «Sala de <entrenador>»
  bet          cartas que pierde el perdedor: 1 o 5; ausente = sin apuesta
  gameState    { started: false } al crear; { started: true } cuando el invitado inicia la partida
  updatedAt    marca de tiempo del servidor
  publicState  tablero 3x5, turno, pases seguidos, estado, nº de cartas en mano y mazo de cada jugador y última jugada con sus efectos
  presence/{playerId}       { disconnected, at }; onDisconnect lo pone a true al cerrar la pestaña o perder la conexión
  emotes/{playerId}         { id, at } último mensaje rápido de ese jugador (se sobrescribe: no crece); `id` es uno de la lista cerrada de `emotes.ts`, `at` la hora del servidor
  stakes/{playerId}         (solo con apuesta) colección que ese jugador pone en juego: número de Pokédex -> copias
  settlement                (solo con apuesta) { by, picks: {número de Pokédex: copias}, at } lo que eligió el ganador; se escribe una sola vez
  forfeit                   (solo si alguien abandona) playerId de quien pierde por abandono

hands/{código}/{playerId}   mano y mazo restante de ese jugador. FUERA de la sala a propósito: la sala la lee cualquiera con sesión que conozca el código (hace falta para unirse), pero cada mano solo la lee su dueño
```

Realtime Database no guarda `null`, arrays vacíos ni objetos vacíos: los campos opcionales se omiten, cada casilla lleva siempre su número de peones y las listas vacías desaparecen (al leer, «ausente» equivale a vacío). Todo lo que se lee se valida (`syncCodec.ts`): una carta, casilla o estado manipulado se rechaza en vez de romper la partida, y la ilustración se reconstruye desde el número de Pokédex (nunca se acepta una URL de la base de datos).

### Cuentas

El modo multijugador y las apuestas exigen **iniciar sesión** (Firebase Authentication con correo y contraseña, sin confirmar el correo). Sin cuenta se puede jugar contra la IA, usar la tienda y armar el mazo como **invitado**, con la colección en el navegador como siempre. Desde el menú: botón **Iniciar sesión / Cuenta**; al pulsar «Jugar en modo multijugador» sin cuenta, se abre la pantalla de cuenta y, al entrar, se sigue donde se estaba.

- **La colección vive en la nube** (`users/{uid}`): se lee al abrir (pantalla «Cargando tu colección…»), cada cambio (premio, cambio de la tienda, apuesta) se guarda al momento y se recogen los cambios de otro dispositivo. Se puede abrir el juego en otro navegador o dispositivo y seguir donde se dejó, y borrar los datos del navegador no pierde nada.
- **Al crear la cuenta**, la colección que hubiera en el navegador como invitado (si la habías tocado) se sube a ella, con un aviso. Si la cuenta ya tiene datos en la nube, mandan esos. La copia de invitado no se borra.
- **Cada cuenta tiene su copia local aparte** (`sangre_de_kanto_coleccion_v1:{uid}`) para jugar sin conexión: dos cuentas en el mismo navegador no se mezclan. Sin conexión al abrir, se juega con esa copia y se guarda en la nube al volver (`online`). El menú muestra el estado: *Guardando… / Colección guardada en tu cuenta / Sin sincronizar*.
- **Nunca se escribe en la nube sin haberla leído antes** (`CloudSync`): si al abrir falla la lectura por mala red, se puede jugar con la copia local pero no se sube nada, porque la colección local (quizá la inicial) pisaría la real de la cuenta. Al volver la conexión se lee primero y manda la nube (con un aviso de que lo conseguido sin conexión no se pudo guardar); solo si la cuenta estaba vacía se sube lo local. Hay un test que lo comprueba y otro que rompe a propósito esta regla para ver que salta.
- **Una cuenta que existe pero no se puede leer no se toca.** Si al conectar `users/{uid}` tiene algo que esta versión no entiende (una carta que no conoce, un valor imposible, un JSON roto), ya no se restablece ni se sube otra colección encima (antes se perdía la cuenta real). No se escribe nada, ni guardados ni sobres; se juega con la copia local con un aviso, y cuando se lee bien manda la nube. Una cuenta vacía sí sigue subiendo la colección. Pruebas: `tests/35-migracion.test.ts` (también cubre que las colecciones de versiones anteriores se abren enteras).
- **El id de jugador pasa a ser el de la cuenta** (`p` + uid en minúsculas): igual en todos los dispositivos, y nadie puede hacerse pasar por otro sin iniciar sesión con esa cuenta. Antes era un id por pestaña.
- **Qué hace el servidor (reglas de `database.rules.json`):** solo tú lees y escribes `users/{tu uid}`; todo lo demás exige estar identificado; y **no se puede apostar más copias de una carta de las que tienes guardadas en la nube** (`stakes` se compara con `users/{uid}/owned`). Por eso, antes de crear o entrar en una sala con apuesta se guarda lo pendiente y, si no se puede (sin conexión), se pide reintentar. El detalle de quién puede escribir cada nodo de una sala está en «Qué hace el servidor en las salas».
- **Arquitectura:** `online/auth.ts` (Firebase Auth sin ventanas emergentes ni marcos: `initializeAuth` sin «resolver», así la política del servidor no necesita scripts de Google), `hooks/useAuth.ts`, `components/Account.tsx`, `game/cloudCollection.ts` (formato: `owned/{n}` estructurado y `meta` como texto JSON; lectura validada; qué colección manda al conectar), `game/cloudSync.ts` (la sincronización, sin React, con la nube inyectada: se prueba entera con una nube simulada) y `online/cloudStore.ts` (las tres llamadas a Firebase).
- **Realtime Database devuelve como array** cualquier objeto con claves numéricas si más de la mitad de los huecos entre 0 y la clave mayor están ocupados (`game/wire.ts`, `asRecord`). Una colección con muchas cartas (ids de Pokédex) llega así, y leerla como objeto la daría por «vacía» y la sobrescribiría con la inicial: está probado con una nube simulada que reproduce esa conversión. Lo mismo aplica a lo apostado (`stakes`).
- **Contraseña olvidada:** el enlace «He olvidado mi contraseña» envía el correo de restablecimiento de Firebase.
- Pruebas: `cartas-cuentas.test.js` (formulario y errores, id de cuenta, formato en la nube, arrays de Firebase, sincronización con nube simulada —migración, orden de escrituras, fallos y reintentos, otro dispositivo, eco propio—, reglas) y `cartas-cuentas-render.test.js` (pantalla de cuenta y menú).

**Avisos de la cuenta que apuntan a la configuración de Firebase** (no son fallos del juego):

- «El inicio de sesión con correo no está activado en el proyecto de Firebase»: Authentication > Método de acceso > Correo electrónico/contraseña > Activar.
- «Firebase no deja leer ni guardar tu cuenta: faltan por publicar las reglas nuevas»: la cuenta ya existe pero la base de datos rechaza `users/{uid}` (`PERMISSION_DENIED`); publica el contenido de `database.rules.json` en Realtime Database > Reglas. Sin las reglas nuevas la colección no se sincroniza y se juega con la copia del navegador.

### Nombre de entrenador y ranking

- **El nombre se elige una sola vez y es definitivo.** Con la sesión iniciada, el menú invita a elegirlo (`NameDialog`) y el diálogo avisa claramente de que queda asociado a la cuenta y no se podrá cambiar nunca más; hay que marcar *«Entiendo que no podré cambiarlo nunca más»* para poder pulsar *Guardar para siempre*. De 3 a 16 caracteres: letras sin tildes, números, guion y guion bajo (sin espacios). Lo comprueba `online/profile.ts` (`checkName`) y, lo que importa, las reglas de Firebase.
- **Cómo se garantiza que no cambia** (reglas, `database.rules.json`): el nombre se reserva en `names/{minúsculas}` (solo si está libre, a nombre de tu propio uid y mientras no tengas perfil) y ese nodo no se puede borrar ni reescribir; el perfil `profiles/{uid}` exige que su `name` esté reservado por ti y, si ya existe, que sea **exactamente el mismo** (ni siquiera cambiando mayúsculas); el perfil no se puede borrar. Así no se puede cambiar de nombre borrando y volviendo a empezar, ni repetir el de otro («Ash» y «ash» son el mismo). Pasos de la app (`useProfile.chooseName`): reservar el nombre (`claimName`, que distingue «ya es tuyo» de «ya es de otro» para poder reintentar tras un corte) y publicar el perfil. Es una limitación conocida que alguien podría reservar varios nombres sin llegar a publicar perfil; solo lo puede hacer saltándose la aplicación.
- **El nombre sale en las salas online:** con nombre de cuenta, el lobby lo usa y no deja editarlo (`accountName`).
- **El ranking** (menú > Ranking, `components/Ranking.tsx`) lista a los 100 con más victorias (`orderByChild('wins')` + `limitToLast`, con `.indexOn` en las reglas). Si no estás entre ellos, salen los 99 primeros y tu fila en el último hueco, con tu puesto real (`online/rankingView.ts`: se leen los perfiles con tus mismas victorias o más, hasta 2000; si hay más, sale como «101+»); la cuenta `admin` no sale nunca y un perfil con más de 493 cartas se descarta y `rankProfiles` los ordena: más victorias, y a igualdad menos derrotas, más empates, más Pokédex y nombre. Columnas: **posición** (medallas del 1 al 3), **nombre**, **victorias, empates y derrotas** (las de `stats`: contra la IA y online), **Pokédex** (cartas distintas que ha tenido *alguna vez*, sobre 493) y **euros gastados en trueques**. Tu fila va resaltada; sin nombre no apareces y se te invita a elegirlo. Un invitado que abre el ranking pasa por iniciar sesión y vuelve.
- **Qué se anota para esto** (nuevo en la colección, dentro de `meta`): `seen` (números de Pokédex de toda carta que has llegado a tener; se actualiza en cada cambio de la colección con `trackProgress`, así una carta cambiada, apostada o perdida sigue contando) y `spent` (los euros que han costado todas tus compras de la tienda; un cambio rechazado no suma). En cuentas antiguas `seen` empieza vacío y se toma lo que tienes ahora; lo ya vendido antes de esta versión no se puede recuperar. `seen` no cuenta para decidir si «la colección ha cambiado en otro dispositivo» (`fingerprint`).
- **Publicación:** con nombre, `useProfile` publica el perfil cuando cambian las cifras (con 1,5 s de margen para juntar cambios, reintento a los 30 s si falla) y solo cuando ya se ha leído la colección de la cuenta, para no pisar el ranking con datos viejos.
- **Las cifras las publica cada jugador desde su dispositivo.** Las reglas comprueban que son números razonables, pero no pueden saber si son ciertas: es un ranking entre amigos, no a prueba de trampas.
- **Hay que publicar las reglas nuevas** (`database.rules.json`) en Realtime Database > Reglas, o el nombre y el ranking mostrarán «Firebase no deja usar el perfil: faltan por publicar las reglas nuevas».
- Pruebas: `cartas-perfil.test.js` (nombre, perfil, orden del ranking, Pokédex histórica, euros gastados, límite de tamaño, las reglas con el simulador de reglas —nombre único e inmutable, perfil ajeno, cifras— y las pantallas en español e inglés).

### Salas abiertas (lobby público)

Al crear una sala se elige su **nombre** (opcional), la **apuesta** y si es **pública** (por defecto sí). Una sala pública se anuncia en `lobby/{código}` y aparece en **Salas abiertas** para cualquiera, en tiempo real, con su nombre, anfitrión y apuesta; un clic en **Entrar** basta. Una sala privada no se anuncia y solo se entra con el código. `rooms/` sigue sin poder listarse: lo único listable es `lobby/`.

- La entrada se borra sola: cuando el invitado entra (lo hace él mismo en la misma escritura atómica que inicia la partida), cuando el anfitrión cancela, y si el anfitrión pierde la conexión (`onDisconnect().remove()`, que ejecuta el servidor de Firebase). Como red de seguridad, el lobby ignora las entradas de más de 2 horas y las propias, ordena de la más nueva a la más antigua y muestra como mucho 50.
- La apuesta que cuenta es la de la sala, no la que anuncia la lista: antes de entrar se lee la sala y, si tiene apuesta, se pide confirmación explicando lo que se arriesga.
- Las salas abiertas, el nombre y la apuesta son públicos y modificables por cualquiera con las herramientas del navegador (no hay autenticación); entre amigos no importa.

### Apuestas

Quien crea la sala elige **sin apuesta**, **1 carta** o **5 cartas**. El invitado la ve antes de entrar y debe poder pagarla.

- **Poder pagarla** (`maxGiveable`): hay que tener al menos tantas cartas que se puedan perder sin quedarse sin mazo posible (7 cartas distintas de coste 1, 5 de coste 2 y 3 de coste 3). Valen las copias repetidas y las cartas distintas que sobran de cada coste. Con la colección inicial son 7. Las apuestas que no puedes pagar salen desactivadas, al crear y al entrar.
- **Quien gana elige.** Al acabar la partida, el ganador ve la colección del perdedor (cada jugador la publica en `stakes/` al entrar) y elige justo las cartas de la apuesta (`BetPanel`; hay un botón **Elegir las mejores**). No puede elegir lo que dejaría al perdedor sin mazo: si este solo puede dar 2, elige 2.
- **Traspaso sin duplicar** (`applyBetLoss` / `applyBetWin`): el ganador escribe su elección una sola vez (transacción en `settlement`) y la recibe en su colección; el perdedor la entrega en cuanto se escribe. Cada sala se cobra una sola vez por jugador (claves `betwin:` y `betlose:`), aunque se recargue. Si al perdedor ya no le queda alguna carta (la cambió en la tienda) o daría dejarle sin mazo, esa copia no se entrega, y el panel lo avisa.
- **Empate:** nadie paga.
- **Abandonar cuenta como perder.** El botón **Abandonar** de una partida con apuesta lo avisa en la confirmación y marca `forfeit`; el rival gana y elige. Salir por un error (desincronización, sala cerrada) no cuenta como abandono. Si el rival simplemente desaparece, tras 45 s aparece **Reclamar victoria** (el retraso evita castigar un simple recargo de página).
- **Deudas pendientes:** al entrar en una sala con apuesta se anota en la colección (`owes`, como mucho 10 y 3 días). Si pierdes y no estás cuando el ganador elige, la próxima vez que abras el lobby se lee la sala y se te descuentan las cartas, con un aviso. Si el ganador recarga antes de elegir, la sala se reanuda para que pueda cobrar.
- **Contra la IA no hay apuestas.** Y el premio de carta de siempre por ganar online se mantiene aparte (con su límite diario).
- Pruebas: `cartas-apuestas.test.js` (motor, modelo del lobby, reglas, escrituras y una simulación de apuestas que conserva las cartas) y `cartas-apuestas-render.test.js` (fases, lobby, salas abiertas y panel).

### Mensajes rápidos (emotes)

En la partida online hay una fila fina entre la cabecera y la barra de estado (`EmoteBar`): a la derecha, el botón **💬 Mensajes** abre un panel con ocho mensajes y a la izquierda aparece lo que dice el rival. No hay texto libre: solo la lista cerrada de `online/emotes.ts`, así que no hay insultos, moderación ni nada que escapar.

| id | Mensaje | Se ve |
|---|---|---|
| `hi` | 👋 ¡Hola! | 3 s |
| `laugh` | 😂 Jajaja | 3 s |
| `nice` | 👏 ¡Buena jugada! | 3 s |
| `think` | 🤔 Pensando… | 3 s |
| `sad` | 😢 Qué pena | 3 s |
| `fear` | 😱 ¡Ay! | 3 s |
| `no` | 🚫 Ni hablar | 3 s |
| `stuck` | 🆘 Se me ha bloqueado la partida | 8 s, en rojo |

`stuck` sirve para avisar al rival de que a uno se le ha colgado la partida por un fallo de la aplicación (no es una rendición: no cuenta como abandono ni toca la apuesta). Si el rival lo manda, el aviso sale en rojo y se queda más tiempo.

- **Dónde se guarda:** `rooms/{código}/emotes/{playerId}` = `{ id, at }`. Cada jugador sobrescribe su único nodo, así que la sala no crece por mucho que se hable.
- **Qué enseña cada cliente:** `createEmoteReceiver` (puro, probado) toma como punto de partida lo que el rival ya había dicho al entrar o recargar y solo enseña lo más nuevo, una vez cada mensaje (el mismo emote dos veces seguidas se distingue por la hora del servidor).
- **Límite de ritmo:** el cliente espera 1,5 s entre mensajes (`EMOTE_COOLDOWN_MS`) y las reglas del servidor exigen al menos 1 s entre dos del mismo jugador, con hora del servidor (`at === now`, no se puede falsear), `id` de la lista, sin campos extra y solo desde un jugador de la sala y a su nombre. Si el envío falla, la fila avisa «No se pudo enviar».
- **Añadir un mensaje:** nuevo elemento en `EMOTES` **y** en la expresión `matches(/^(hi|laugh|…)$/)` de `emotes/$playerId/id` en `database.rules.json`, y publicar las reglas. Un test comprueba que las dos listas coinciden exactamente.

### Qué hace el servidor en las salas

Las reglas (`database.rules.json`) ya no dejan que cualquiera con sesión escriba en cualquier sala. Con cuentas, el id de jugador es `p` + el uid en minúsculas, y las reglas lo comprueban contra `auth.uid`:

| Nodo | Quién lo puede escribir |
|---|---|
| `rooms/{código}` entera | crearla: quien aparece como `hostId` (y solo si no existe); borrarla: ese anfitrión. Nadie la reescribe |
| `hostId`, `hostName`, `roomName`, `bet` | nadie después de crear la sala |
| `guestId` | quien reserva el asiento a su nombre, solo con la sala en `waiting` y sin ser el anfitrión (la recarga del mismo invitado se admite) |
| `guestName` | el invitado |
| `status`, `updatedAt`, `gameState`, `publicState` | los dos jugadores; una sala `finished` no vuelve atrás |
| `hands/{código}/{id}` | solo su dueño, y solo si juega en esa sala; **solo su dueño la lee** |
| `stakes/{id}`, `presence/{id}`, `emotes/{id}` | solo el jugador al que pertenece (y, en `stakes` y `emotes`, si juega en la sala) |
| `forfeit` | un jugador, una sola vez: o se rinde él, o da por perdedor al rival **si el rival está marcado como desconectado** (no se puede dar la victoria a nadie contra un rival conectado) |
| `settlement` | un jugador, una sola vez, a su nombre y con la partida `finished` |
| `lobby/{código}` | quien es anfitrión o invitado de esa sala; la entrada lleva el id de quien la anuncia |

Lo leen todos los que tengan sesión salvo las manos (para unirse hace falta leer la sala con el código) y las listas (`rooms`, `hands`) no se pueden recorrer.

**Cómo se prueba sin Firebase:** `cartas-online-reglas-simulacion.test.js` ejecuta las reglas reales con el simulador `fixtures/rules-engine.mjs` y prueba el flujo legítimo completo y decenas de intentos de trampa (extraño en una sala ajena, suplantar al rival, leer su mano, abandono falso, cobrar dos veces, pasarse del ritmo de mensajes…); `cartas-online-integracion.test.js` hace funcionar el `rooms.ts` real contra una base de datos en memoria que aplica esas mismas reglas (`fixtures/fake-firebase-database.mjs`). Se comprobó que el simulador sí detecta los agujeros: con las reglas anteriores un extraño podía cambiar el estado, borrar la sala o leer la mano del rival. **Lo que no se puede probar aquí** es el motor de reglas de Firebase en sí (el simulador cubre las expresiones que usamos, no es el emulador oficial): tras publicarlas, una partida real entre dos cuentas sigue siendo la prueba definitiva.

### Flujo

- **Crear sala:** genera un código (`KNT42`), lo reserva con una transacción (`rooms/{código}` solo se escribe si no existe; si choca, prueba otro), guarda su mano y espera con `onValue` a que entre el rival. El botón **Copiar código** usa el portapapeles.
- **Unirse:** el código se normaliza y valida antes de tocar la base de datos; se lee la sala y se comprueba que existe, no es suya, no está llena y sigue en `waiting`; el asiento se reserva con una transacción **solo sobre `rooms/{código}/guestId`** (si dos invitados lo intentan a la vez, solo uno lo consigue). A continuación, en una única escritura, el invitado pasa la sala a `playing`, escribe su nombre, su mano, el estado público inicial (empieza el anfitrión, que roba) y `gameState.started`. Si vuelve a entrar (recarga) con la partida en marcha, no se reinicia nada; si la sala seguía en `waiting` (la primera vez no llegó a escribir el inicio), se completa.
  - **Por qué no es una transacción sobre la sala entera:** Firebase reescribe y vuelve a validar todo lo que hay en ella con la identidad de quien escribe, y la regla de `stakes` compara la colección en juego con la de quien escribe (`users/{auth.uid}`): el invitado reescribía la colección del anfitrión y las salas **con apuesta** se rechazaban siempre con «Firebase rechazó la operación». Lo cubre `cartas-reglas-simulacion.test.js`, que simula las reglas (`fixtures/rules-engine.mjs`) y recorre crear, unirse, jugar y abandonar con colecciones distintas.
- **Mazos:** cada jugador entra con su mazo en uso de «Mazos» (o uno aleatorio de 15 cartas si no tiene). Se baraja en su navegador; el rival no lo conoce.
- **Vista espejada:** la interfaz da por hecho que «tú» eres P1 y atacas hacia la derecha. El invitado ve el tablero espejado (columnas invertidas y jugadores intercambiados), que es una simetría exacta del motor: así se reutilizan tal cual el motor y todos los componentes, y se vuelve a las coordenadas canónicas al publicar. Las pruebas comprueban que jugar en la vista da lo mismo que jugar en el estado canónico.
- **Turnos:** en su turno el cliente calcula la jugada con el motor y escribe, en una única actualización atómica, el estado público y su mano. Cuando el rival termina su turno, el motor «roba» una carta para ti: tu cliente la toma de su propio mazo (`reconcilePrivate`), y si el estado público anunciara una mano que no cuadra con la tuya la partida se marca como desincronizada. En el turno del rival el tablero y la mano quedan bloqueados y la barra de estado dice «Esperando jugada del rival...».
- **Desconexión:** `onDisconnect` marca `presence/{playerId}.disconnected = true`; el otro jugador ve un aviso con el botón «Volver al menú». Si el rival vuelve (recarga la página), su presencia se restablece y el aviso desaparece. Al recargar, la sala en curso se reanuda sola (se guarda en `sessionStorage`).
- **Fin de partida:** dos pases seguidos (la regla del motor). Se muestra el mismo resumen por filas y el botón pasa a **Volver al lobby**. **Abandonar** avisa al rival y vuelve al lobby.

### Limitaciones conocidas

- **Las manos ya no se pueden espiar.** Cada mano vive en `hands/{código}/{id}` y solo la lee su dueño (la regla compara con `auth.uid`); antes `privateHands` colgaba de la sala y cualquiera con sesión que supiera el código podía leer la mano y el mazo del rival. Siguen sin ser criptográficas en un sentido: el mazo se baraja en el navegador de cada jugador y el rival confía en el estado público que publica.
- **Las reglas ya ligan la sala a sus jugadores** (ver «Qué hace el servidor en las salas»): un extraño no puede tocar una sala ajena, nadie escribe por el rival y no se da la victoria por abandono contra un rival conectado. Lo que no pueden hacer es comprobar las reglas del juego (que la jugada publicada sea legal o que quien cobra haya ganado de verdad): para eso haría falta un servidor.
- **Las apuestas son más difíciles de esquivar, pero no impagables.** Con cuentas: la deuda va ligada a la cuenta (se cobra desde cualquier dispositivo y no se pierde al borrar el navegador), no se puede apostar más de lo que la nube tiene guardado y nadie puede hacerse pasar por otro. Lo que **no** se evita: cada jugador puede escribir su propia colección (`users/{uid}/owned`) desde las herramientas del navegador, porque los premios, la tienda y los traspasos los calcula su cliente y no hay servidor propio que los valide, así que puede darse cartas o no abrir el juego para no pagar una deuda. Tampoco se puede impedir que alguien cierre la pestaña mientras va perdiendo: solo se puede reclamar la victoria tras 45 s. Para que fuera exigible del todo hace falta una Cloud Function que ejecute los premios y los traspasos (plan Blaze de Firebase).
- No hay anti-trampas de reglas: cada cliente aplica el motor y publica el resultado, y el otro lo valida solo en forma, no en reglas del juego.
- Las salas no caducan solas (solo se borra la que el anfitrión cancela mientras espera); conviene limpiar `rooms/` de vez en cuando en la consola.
- La lógica de Firebase se prueba contra una base de datos en memoria que aplica las reglas reales (`cartas-online-integracion.test.js`), no contra Firebase de verdad: eso necesita credenciales o el emulador. Lo que sí está probado: códigos, reglas de entrada, serialización, vista espejada, reconciliación de manos, partidas completas entre dos clientes simulados, reglas de la base de datos, mensajes rápidos y el renderizado de la interfaz en los dos modos.
- Pruebas: `cartas-online-asientos`, `-config`, `-identidad`, `-salas`, `-sincronizacion`, `-vista`, `-escrituras`, `-interfaz`, `-reglas`, `-reglas-simulacion`, `-integracion`, `-emotes` y `-render` (`tests/`).

## Versión 1.0.0: estado, comprobaciones y publicación

Pruebas propias del proyecto (`npm test`, `tests/*.test.ts`) añadidas para la 1.0.0: `29-monedero` (dinero y El Rastro), `30-ranking-puesto` (tu fila en el ranking), `31-sobre-tira` (tira del sobre y su retraso), `32-seguridad` (servidor local, perfil, claves de premio y cuentas), `33-sin-conexion` (sin red: imágenes, gritos, 493 sprites empaquetados), `34-repositorio` (qué entra en git: las claves de firma nunca) y `35-migracion` (colecciones antiguas y cuenta ilegíble).

### Qué se revisó antes de publicar

- **Seguridad** (informe de `.axet-code/security/reports/`, 22 hallazgos, ninguno crítico). Casi todo viene de que el cliente calcula y escribe sus cartas, su dinero y sus victorias, y las reglas de Firebase solo comprueban forma y rangos. Es un límite de diseño: lo cierra de verdad un servidor (Cloud Functions, plan Blaze), y mientras tanto el ranking y las apuestas son de confianza entre jugadores. Aplicado: servidor local sin caídas con rutas rotas, perfiles imposibles fuera del ranking, claves de premio acotadas, mensajes de cuenta que no revelan qué correos están registrados, contraseñas comunes rechazadas al registrarse y correo de verificación. **Decidido:** la actualización en vivo (Capgo) se mantiene como está (ver `ACTUALIZACIONES.md`) y la economía en el cliente se acepta, porque el juego se comparte entre amigos. **Pendiente:** reservar `names/admin` en la consola de Firebase con tu UID.
- **Sin conexión:** el catálogo de cartas va dentro de la app y los sprites de 96 px también; solo la ilustración grande y los gritos salen de internet, y si fallan se prueba otra imagen, la inicial del nombre o el silencio. La web no tiene service worker: sin red la página no carga (en Android sí).
- **Datos de jugadores anteriores:** lo nuevo (dinero, euros gastados, hora del sobre, cartas vistas) es solo añadido y una colección antigua se abre entera. Prueba con una cuenta real de una versión anterior después de publicar.
- **Músicas:** `dreamlike-minor-key.mp3` (3,5 MB) y `shadow-strike.mp3` (2,1 MB), a unos 192 kbps. Se dejan como están. Llevan en sus etiquetas ID3 su procedencia (generadas con Suno) y no se deben borrar. **Legal:** no se ha revisado, porque solo se comparte entre amigos y no se sube a ninguna tienda. Antes de publicarlo más allá habría que comprobar que el plan de Suno con el que se hicieron las músicas permite el uso comercial y cómo acreditarlas, y revisar el uso de la marca y las imágenes de Pokémon (los 493 sprites ahora van dentro de la app), una `LICENSE` y una política de privacidad.

### Compilar la APK release (Android)

1. `npm run android:sync` (compila con rutas relativas y sincroniza). Ejecutarlo siempre, para que lleguen los sprites y lo último.
2. Sube `versionName` y `versionCode` en `android/app/build.gradle` (el `versionCode` tiene que ser mayor que el anterior; hoy 13) y `version` en `package.json`.
3. Compila la release desde Android Studio o Gradle. **Hace falta** `android/keystore.properties` (con `storeFile`, `storePassword`, `keyAlias` y `keyPassword`) y el fichero de clave `android/sangre-de-dragon.keystore`. Sin ellos la release sale sin firmar.
4. **La clave de firma hay que guardarla fuera del proyecto** (gestor de contraseñas y copia en otro disco). Si se pierde no se puede actualizar la app ya instalada en ningún móvil. `.gitignore` la deja fuera del repositorio y `tests/34-repositorio.test.ts` lo vigila. Comprueba una vez que la APK release instala encima de la anterior sin desinstalar.
5. `minifyEnabled` sigue en `false` a propósito: Capacitor carga sus plugins por reflexión y minificar sin poder probar en un móvil puede romper la app, a cambio de apenas unos KB.

### Estado de la 1.0.0

Publicada como APK firmada en las *releases* de GitHub (`SangreDeKanto-1.0.0.apk`, `versionCode` 14, mismo certificado que la 0.11, así que se instala encima). La versión web se compila con `npm run build` (Netlify, ver `netlify.toml`). Lo que queda y no se puede hacer desde el código: reservar `names/admin` en Firebase, guardar la clave de firma fuera del proyecto (ver arriba) y, si se quiere, probar el ritmo del dinero y de las cartas con gente que no conozca el juego.
