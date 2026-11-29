# Sangre de Kanto · documentación técnica

Diseño, reglas, balance y formato de datos de Sangre de Kanto. La presentación del juego, cómo ponerlo en marcha y la estructura de carpetas están en el [README](../README.md). Es un juego táctico de cartas por turnos inspirado en Queen's Blood, con los 151 Pokémon de la primera generación, que se juega contra la IA o en **modo multijugador online** (1 contra 1 por salas con código, ver «Modo multijugador online»).

La estructura de carpetas está en el [README](../README.md#-estructura-del-proyecto).

El motor (`src/game/`) es TypeScript puro: no importa React ni el DOM y se ejecuta directamente con Node.

## Comandos

```powershell
npm ci                # dependencias
npm run typecheck     # tsc en modo estricto
npm run build         # genera dist/ (rutas relativas)
```

Pruebas: `npm test` (equivale a `node --test "tests/*.test.js"`).

**Prueba en un navegador real** (no forma parte de las anteriores: necesita Playwright y su Chromium: `npm i -D playwright && npx playwright install chromium`): `npm run test:navegador` (equivale a `node tests/cartas-navegador.cjs`). Compila una copia con un Firebase **inventado** (nunca toca el tuyo), sirve la Pokédex desde el fixture y bloquea la red; recorre el menú, la pantalla de cuenta y sus errores, el constructor de mazos, la tienda, una partida entera contra la IA (elegir y soltar cartas, arrastrar, arrastre cortado, soltar fuera, premio y guardado) y un móvil. No puede probar el inicio de sesión ni las salas online reales (hacen falta Firebase de verdad y dos cuentas). Tarda unos 40 s y sale con código 1 si algo falla.

**Ditto en un navegador real:** `node tests/cartas-ditto-navegador.cjs` (siembra una colección completa y un mazo con Ditto, reintenta partidas hasta que sale en la mano y prueba elegir carta, la vista previa, Escape, Cancelar, «Jugar como Ditto» y la transformación). Con `CARTAS_CAPTURAS=<carpeta>` guarda capturas.

## Datos: PokéAPI

**El juego ya no descarga nada de PokéAPI al arrancar:** las estadísticas base de los 151 Pokémon van embebidas en `src/game/pokedexData.ts` (unos 9 KB, generado) y `embeddedPokedex()` las convierte en cartas con las mismas reglas de abajo, así que cambiar una regla de coste, poder, área o habilidad no obliga a regenerar nada. Para regenerar los datos (solo si cambia el origen): `node scripts/generar-pokedex.mjs` descarga de PokéAPI, o con un fichero (`tests/fixtures/pokedex-gen1.json`) lo lee de ahí. La caché antigua de `localStorage` (`corona_indigo_deck_v1`) se borra sola. Lo que sigue describe `pokemonService.ts`, que conserva la descarga por red (ya no la usa la aplicación, pero sigue probada).

`pokemonService.ts` pide `https://pokeapi.co/api/v2/pokemon/{id}` del 1 al 151 en lotes de 25 con `Promise.all`, reintenta los fallos transitorios (no los 404) y, de cada respuesta, copia **solo** `id`, `name`, `stats` y `types` (`summarizePokemon`; el resto, como `moves` o `game_indices`, nunca llega a procesarse ni a guardarse). Con las 151 cartas hechas, guarda el catálogo (~50 KB) en `localStorage` bajo `corona_indigo_deck_v1`; una caché manipulada o incompleta se descarta y se vuelve a descargar; las de la versión anterior se migran sin red (el área de influencia se recalcula). Si un Pokémon falla tras reintentar, no se guarda nada y se ofrece reintentar o jugar con el mazo básico.

Reglas de transformación a carta `{ id, name, primaryType, cost, power, influencePattern, ability, imageUrl }`:

| Campo | Regla |
|---|---|
| `cost` | Suma de las 6 estadísticas base (BST): `< 380` → 1; `< 495` → 2; resto → 3. |
| `power` | `min(8, max(1, round(max(attack, special-attack) / 20)))`. |
| `influencePattern` | `patternFor(types[0], cost, id)`: la familia del tipo (fire/electric/fighting = embestida; water/ice = oleada; grass/bug/flying = arboleda; rock/ground/normal = bastión; psychic/ghost/dragon/poison/fairy = alcance místico), el nivel de coste (1, 2 o 3) y una de las 3 variantes de ese nivel elegida por el número de Pokédex. Ver «Áreas de influencia». |
| `ability` | En este orden, gana la primera: poison/ghost con coste >= 2 → `DEBUFF_ENEMIES` de 2 (3 si coste 3); `hp >= 95` con coste >= 2 → `BUFF_ALLIES` de 2; psychic/dragon con coste 3 → `ROW_COMMANDER` de 1. Antes de todo eso, una habilidad **a medida** (`SIGNATURE_ABILITIES`) gana sobre las reglas: las 16 evoluciones finales, las aves legendarias, Mewtwo, Mew y Ditto (ver «Habilidades»). |
| `imageUrl` | Arte oficial por id; si falla la carga, sprite clásico y después la inicial del nombre. |

Con las reglas por tipo y vida, 23 de los 151 (15 %) llevaban habilidad, no el ~30 % que se esperaba; con las habilidades a medida son 38 (25 %). La regla de vida sigue siendo la que más limita: la regla de `hp >= 95` con coste >= 2 es la que más limita. Subirla al 30 % pide, por ejemplo, bajar el umbral de vida a 75 (30,5 %) o contar el segundo tipo (31,8 % con `hp >= 80`). Los tipos *hada* (Clefairy, Clefable) y *volador* no estaban en la lista de patrones original: hada pertenece a la familia de alcance místico y volador a la arboleda.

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
| Resultados | partidas jugadas, % de victorias, victorias, derrotas, empates, racha actual y mejor racha |
| Partidas destacadas | victoria y derrota más abultadas, con marcador, diferencia y fecha (y si fue online) |
| Tus cartas | Pokémon más utilizado (con su arte y su marco de rareza) y podio con los dos siguientes, cartas jugadas, Pokémon distintos y evoluciones |
| Puntos | puntos a favor y en contra, con su media por partida |
| Modalidades | partidas y victorias contra la IA y en línea, con su % |
| Apuestas | apuestas ganadas y perdidas y cuántas cartas se movieron (solo si ha habido alguna) |
| Colección | cartas distintas y % completado, copias en total y repetidas, cartas de oro (coste 3) y legendarios |

- **Cuándo se cuenta una partida:** al reclamar su premio (`claimReward` recibe el marcador, las cartas jugadas y las evoluciones en `ClaimRequest.match`). Cada partida cuenta una sola vez (la misma clave nunca se reclama dos veces), gane, pierda o empate, y también la online que ya no da carta por el límite diario. Una partida abandonada no cuenta.
- **Dónde viven:** dentro de la colección (`CollectionState.stats`), así que **viajan a la nube con la cuenta** (en el campo `meta`, que ya existía: las reglas de Firebase no cambian). Una colección guardada antes de que existieran se sigue leyendo; unas estadísticas rotas se descartan sin invalidar la colección.
- **Tamaño:** son contadores acotados. En el peor caso (5000 partidas con las 151 cartas, récords, 30 premios recordados y 10 deudas) ocupan unos 2900 de los 6000 caracteres de `meta`; si algún día no cupieran, `toCloud` recorta solo las cartas menos usadas (nunca los contadores ni la garantía).
- **Las cartas** se cuentan por número de Pokédex: la segunda copia de un mazo («25#2») suma a Pikachu, y Ditto transformado cuenta como Ditto.
- **Empiezan de cero:** antes de esta versión no se guardaba nada, así que no se pueden recuperar las partidas anteriores.
- **Sin cuenta** (invitado) las estadísticas también se guardan en el navegador junto con la colección, pero el panel solo se enseña con la sesión iniciada.
- **Pruebas:** `cartas-estadisticas.test.js` (lógica, guardado, nube, apuestas y tamaño) y `cartas-estadisticas-render.test.js` (cada marcador y la pantalla Cuenta). El recorrido de navegador comprueba que una partida real queda anotada una sola vez.

## Coherencia de las evoluciones

El poder, el coste y el área salen de las estadísticas de la Pokédex, y esas no siempre crecen al evolucionar: Kakuna tiene menos ataque que Weedle y salía con 1 de poder y 2 casillas frente a los 2 de poder y 3 casillas de Weedle. `harmonizeEvolutions` (`game/evolution.ts`, se aplica en `embeddedPokedex()`) recorre cada línea evolutiva de menor a mayor y garantiza que **una evolución nunca es peor que su forma anterior**:

- **Poder** >= el anterior + 1 (`EVOLUTION_POWER_GAIN`; lo mismo que ya exigía `evolveCard` al evolucionar en el tablero, ahora también en la carta de la mano).
- **Coste** >= el anterior (con las estadísticas actuales ya se cumple siempre; es una garantía).
- **Área** con al menos tantas casillas como la anterior: si la de la evolución es más pequeña, conserva el área anterior y le suma una casilla (`GROWTH_CELLS`).
- La habilidad no la toca (las evoluciones finales llevan una habilidad a medida y ninguna evolución tiene una habilidad más débil que su forma anterior; lo comprueba la prueba).

Con los datos actuales ajusta 7 cartas: Metapod y Kakuna (poder 1 a 3, área de 2 a 4), Wartortle, Blastoise, Gloom, Poliwhirl y Victreebel (+1 de poder). Las otras 62 evoluciones ya eran coherentes. Lo cubre `cartas-coherencia.test.js`, que revisa las 69 evoluciones del catálogo real. `pokemonToCard` sigue siendo función de un solo Pokémon (no conoce su línea evolutiva), así que el ajuste se hace al montar el catálogo, no ahí.

## Pesos en los mazos

`buildPokemonDeck` saca las cartas de cada coste al azar con un peso (`DECK_WEIGHTS`, por número de Pokédex; las que no figuran pesan 1). Porygon (137, coste 2) pesa **3** (`PORYGON_WEIGHT`): entra en el mazo en ~25 % de las partidas (antes ~9 %) y en la mano inicial de 5 cartas en ~8,3 % (antes ~3,1 %), sin estar garantizado. Afecta por igual al mazo de la IA. Los pesos se pasan como tercer argumento, así que se pueden cambiar o desactivar (peso 0 la excluye) sin tocar el resto, y la curva 7/5/3, la ausencia de repetidas y la reproducibilidad con semilla se mantienen.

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
- `TRANSFORM` (Ditto): ver «Ditto».

### Habilidades a medida (`SIGNATURE_ABILITIES`, por número de Pokédex)

Las más potentes del juego. Se asignan a mano, no por reglas, así que cambiar una es editar una línea de `pokemonCards.ts`.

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
| Legendarios | Mewtwo | `GLOBAL_DEBUFF` -2 |
| | Mew | `GLOBAL_BUFF` +2 |
| Especial | Ditto | `TRANSFORM` |

Una evolución en el tablero ejecuta la habilidad de su forma nueva (como si se jugara de nuevo), así que evolucionar a una final dispara su efecto. La prueba `cartas-especiales.test.js` calcula las evoluciones finales a partir de `EVOLUTIONS` y falla si alguna se queda sin habilidad a medida.

### Ditto

Al jugar Ditto en una casilla tuya, **eliges una carta del tablero (tuya o del rival)** y Ditto se transforma en ella: toma su tipo, su área de influencia y su habilidad (que se ejecuta al jugarlo), con **1 punto menos de poder** (mínimo 1; es el `value` de su `TRANSFORM`, ajustable). Conserva su coste (1) y su identidad (`id` 132, no evoluciona), y **se pinta como el original**: lleva su ilustración y se llama **«Charizard (Ditto)»**. Guarda el nombre del original en `Card.copyOf` y su número de Pokédex en `Card.copyId` (de ahí sale el arte, también al otro lado en el modo online). Copiar una copia conserva el nombre y el arte del original.

- **Motor:** `playCard(state, cardId, row, col, copy?)`, `previewPlay` y `getPlacementError` aceptan `copy` (una posición con carta). `INVALID_COPY` si apunta a una casilla sin carta, fuera del tablero o si la carta no es Ditto. Sin `copy` se juega como Ditto; con el tablero vacío no hay nada que copiar. `getLegalMoves` ofrece la jugada normal y una por cada carta del tablero (`Move.copy`), así que la IA también las evalúa.
- **Interfaz:** al soltar Ditto con cartas en el tablero queda a medias (`CopyPending`): las cartas elegibles pulsan, pasar el ratón por una enseña la vista previa con la carta resultante, y hay botones **Jugar como Ditto** y **Cancelar** (Escape también cancela). Lo comparten el modo contra la IA y el online (`hooks/useCopyPicker.ts`).
- **Pruebas:** `cartas-especiales.test.js` (cada habilidad, Ditto, Porygon, evoluciones finales, legendarios y formato en Firebase).
- **Animación:** al aparecer en el tablero, la casilla reproduce la secuencia de transformación (ver «Animaciones»): Ditto y la carta elegida se alternan como siluetas blancas cada vez más rápido y la nueva se revela con un destello.
- **Online:** la carta transformada viaja con los campos opcionales `cp` (nombre del original) y `ci` (número de Pokédex, solo dígitos), validados; el rival ve el estado final del tablero, así que no hace falta publicar qué carta se eligió. Las reglas de Firebase no cambian.

## Evoluciones

Si tienes un Pokémon en el tablero y te llega **otra copia del mismo** (el mazo permite 2), puedes jugarla **encima** para evolucionarlo (Squirtle + Squirtle = Wartortle). Lógica en `game/evolution.ts`; el motor la resuelve dentro de `playCard`/`previewPlay`.

- Solo sobre una carta **tuya** y de la **misma línea exacta**: la copia tiene que ser la misma carta que la del tablero (Squirtle sobre Squirtle, Wartortle sobre Wartortle). Las formas finales (Blastoise) y Eevee no evolucionan.
- **No cuesta peones.** La carta de la mano se gasta y la casilla sigue siendo tuya con 0 peones.
- La forma evolucionada se coloca **como si se jugara de nuevo**: expande su propio patrón de influencia y ejecuta su habilidad. Conserva el modificador de poder (`bonus`) que ya acumulaba.
- Su poder base es el de su carta, pero **nunca menos de +1 que el de la carta a la que sustituye** (`EVOLUTION_POWER_GAIN`), porque algunas formas evolucionadas tienen el mismo ataque base.
- Las formas evolucionadas se sacan de la colección de la Pokédex (`setEvolutionCatalog`, que registra `App.tsx`). Con el mazo básico no hay evoluciones. `EVOLUTIONS` es la tabla número de Pokédex -> siguiente forma.
- La previsualización (`TacticalPreview.evolution`) muestra la nueva carta en la casilla y la barra de estado avisa del cambio de poder. En el modo online la última jugada publica la forma (`e` en `publicState.last`) y no hace falta tocar las reglas de Firebase.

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
- **Pantalla completa:** `useFullscreen` + `FullscreenButton`. Suelto, pone la página a pantalla completa; incrustado en un marco (iframe) pone a pantalla completa el **marco** (el botón de la página que lo incrusta y el del juego comparten estado, y se detecta con `window.frameElement` sin usar `instanceof`, que falla entre documentos). La tecla `F` alterna y `Esc` sale (lo hace el navegador).
- **Barras compactas:** cabecera y estado de altura fija (el tablero no salta entre estados), leyenda en un panel desplegable de dos columnas (colores y tipos) y tira de la carta elegida que se adapta a la altura. Con ventanas bajas (1920×1080 al 150 %, unos 1280×610) las casillas miden ~140×107 px.
- **Tooltips:** `TooltipLayer` escucha `data-tip="card:<id>"` (carta de la mano o elegida) y `data-tip="cell:<fila>,<col>"` (carta del tablero) por delegación de eventos, con un pequeño retardo, también con el foco del teclado y sin interceptar el ratón; `CardTip` pinta la ficha (habilidad, tipo y desglose de poder). Se suspenden en el tablero mientras hay una carta elegida.
- **Resumen de fin de partida** (`EndSummary.tsx`): diálogo modal con el desglose por fila.
- **Política de seguridad (CSP):** Netlify y la mayoría de alojamientos estáticos no imponen ninguna. Si sirves el juego tras una política propia, `connect-src` debe permitir `https://identitytoolkit.googleapis.com`, `https://securetoken.googleapis.com` y los dominios de Firebase (`*.firebasedatabase.app` y `*.firebaseio.com`, https y wss); `script-src` y `frame-src`, esos mismos de Firebase (los usa su modo alternativo de long polling); e `img-src`, `https://raw.githubusercontent.com` (las ilustraciones). El juego ya no descarga nada de PokéAPI al arrancar, así que no hace falta permitirla.

## Aspecto visual

Todo el aspecto vive en dos hojas: `index.css` (mesa, casillas, contenedores que se adaptan a su tamaño) y `theme.css` (marcos, ambiente, menú y animaciones). Reglas de la casa: solo se animan `transform`, `opacity` y `background-position`, nada de `backdrop-filter`, y con «reducir movimiento» del sistema todo queda quieto (`cartas-aspecto.test.js` lo vigila).

- **Rareza = coste:** `data-tier` 1 (bronce), 2 (plata con halo) y 3 (oro con halo, medalla dorada y reflejo de lámina). Las tres aves, Mewtwo y Mew (`isLegendary`) llevan además un reflejo holográfico siempre visible y un halo de varios colores. Lo usan la mano, el tablero, el constructor, la tienda y el premio del resumen.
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
- **Ver el resultado con arte real:** `npm run capturas` (equivale a `node tests/cartas-capturas.cjs capturas`) genera capturas del menú, la partida, la mano (también con hover), el constructor, la tienda y el resumen en escritorio, móvil vertical y móvil horizontal. Descarga las ilustraciones que falten a la carpeta temporal del sistema (`arte-cartas`) y las reutiliza; sin conexión salen las iniciales. Filtros: `CARTAS_DISPOSITIVOS=escritorio,movil` y `CARTAS_PANTALLAS=01,09`.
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

## Constructor de mazos

El botón **Mi mazo** de la cabecera abre `DeckBuilder` (lógica en `game/deckbuilder.ts`). El mazo propio tiene 15 cartas con la curva 7/5/3, y **como máximo `MAX_COPIES` = 2 copias iguales** del mismo Pokémon. Ese límite es **solo del mazo**: en la colección (el «almacén» de todas tus cartas) puedes tener tantas copias como consigas, sin tope de juego (ver «Colección y drops»). Cada carta de la colección y del mazo enseña su área de influencia (`PatternGrid`) y al pasar el ratón sale la misma ficha que en la partida (`CardTip`) con el área, la habilidad y las ventajas de tipo.

- Una copia doble se juega como dos cartas distintas: la segunda lleva el id `25#2`, porque el motor identifica las cartas por su id; `pokedexId` lo entiende y la imagen es la misma.
- `canAdd` explica por qué no se puede añadir (copias, coste completo, mazo lleno); `validateDeck` y `materializeDeck` no dejan jugar un mazo inválido.
- Se guarda en `localStorage` (`sangre_de_kanto_mazo_v1`); si lo guardado no es válido (copias de más, curva rota, cartas desconocidas) se descarta. «Mazo aleatorio» lo olvida.
- Pruebas: `tests/cartas-deckbuilder.test.js`.

## Colección y drops

No se empieza con las 151 cartas: hay que **ir consiguiéndolas**. Solo se pueden meter en el mazo (y en el mazo aleatorio) las cartas que tienes, y nunca más copias de las que tienes (con un máximo de 2 por mazo, aunque tengas más). Las que aún no tienes se ven bloqueadas en **Mi mazo** (botón «Todas») para saber qué falta. Con dos copias de un Pokémon se puede evolucionar.

- **Copias: mazo y colección son cosas distintas.** El **mazo** lleva como máximo 2 copias iguales (`MAX_COPIES` en `deckbuilder.ts`). La **colección** (el almacén de todas tus cartas) no tiene tope de juego: los premios y la tienda de trueque dan y venden copias sin límite, y se pueden tener 3, 10 o 40 Pikachu. Lo único que la acota es el tope técnico `MAX_OWNED_COPIES` = 99 (`collection.ts`), el mismo que usan el guardado, las reglas de Firebase (`owned` y `stakes`, `<= 99`) y las apuestas; al llegar a 99 un premio no pasa de ahí (antes habría dado la copia 100, y al guardar la colección se habría descartado entera por «corrupta»). Las copias de más sirven para evolucionar, para la tienda y para apostar. En el constructor cada carta enseña «Tienes ×N» y «copias en el mazo / máximo de 2».
- **Colección inicial** (`STARTER_COLLECTION`, 22 cartas): flojas (poder máx. 5) pero suficientes para un mazo 7/5/3. Bulbasaur, Charmander, Squirtle y Pidgey vienen por duplicado.
- **Premio por victoria**: cada partida ganada da **una carta** (`game/collection.ts`, `claimReward`). El resumen final la enseña («¡Carta nueva!» o «Copia nº N») y, en pequeño, la probabilidad que tenía de salir en esa tirada (`DropResult.chance`; con garantía, es la probabilidad dentro del nivel forzado). Empatar o perder no da carta.
- **Online**: gana carta hasta `onlineDailyDrops` (3) veces al día, para que dos amigos no se regalen partidas. Pasado el límite, el resumen lo avisa. Contra la IA no hay límite. Abandonar una partida no premia.
- **Una partida no se premia dos veces**: se recuerdan las últimas `rememberedClaims` (30) partidas premiadas, aunque se recargue la página.
- **Garantía anti mala suerte**: cada victoria sin carta de coste >= 2 suma 1 al contador, y cada derrota 0,5 (perder también acerca el premio). Al llegar a `uncommonAfter` (5) la siguiente carta es de coste 2 o 3 seguro, y a `rareAfter` (15), de coste 3. Sacar una de ese nivel pone el contador a cero.
- **La IA escala contigo**: su mazo solo lleva cartas de poder <= tope (`aiCap`, empieza en 4 y sube 1 cada 20 cartas distintas hasta 8) **y al principio se equivoca a propósito** (`aiMistakeRate`): con un 50 % de probabilidad juega una jugada legal al azar en vez de la mejor, y ese error baja en línea recta hasta 0 al conseguir 80 cartas distintas por encima de las iniciales. Sin esto, con la colección inicial un jugador normal ganaba solo un 26 % de las partidas (uno casual, un 14 %): demasiadas derrotas seguidas antes del primer premio. Con el error, un jugador normal gana ~45 % y uno casual ~33 %.
- Sin cuenta (invitado), la colección se guarda en `localStorage` (`sangre_de_kanto_coleccion_v1`); **con cuenta vive en la nube** (ver *Cuentas*, en el modo multijugador). Lo manipulado o roto se descarta y se vuelve a la inicial, igual que una colección con la que no se pueda armar un mazo (`canFieldDeck`: hacen falta 7 cartas distintas de coste 1, 5 de coste 2 y 3 de coste 3). **Está en el navegador, así que se puede editar y no se comparte entre dispositivos** (no hay cuentas).
- Un mazo guardado que lleva cartas que ya no tienes se descarta y se juega con uno aleatorio.

### Tabla de probabilidades (`game/drops.ts`, `DROP_CONFIG`)

Todo lo ajustable está en ese objeto. Primero se elige el **coste** con `costWeights` (70 / 25 / 5) y después una carta de ese coste. El coste no es la rareza (hay coste 3 flojos y coste 1 buenos), así que cada carta se ajusta a mano con `cardMultipliers` por número de Pokédex: `0.3` = tres veces más difícil, `2` = el doble de fácil, `0` = no sale nunca. Hoy: Mewtwo 0,1, Mew 0,15, las tres aves 0,3, Dragonite 0,4, Dratini 0,6 y Porygon 2. Las cartas que no tienes salen `unownedMultiplier` (1,5) veces más a menudo.

- Pruebas: `tests/cartas-coleccion.test.js` (motor: 20.000 drops reales, garantía, límite online, persistencia, mazos y IA) y `cartas-coleccion-render.test.js` (resumen final, menú y constructor).
- No hay tienda de trueque ni apuestas entre jugadores todavía: los duplicados sirven para evolucionar.

### Tienda de trueque (`game/trade.ts`, `TRADE_CONFIG`)

Desde el menú, **Tienda de trueque** (`components/Shop.tsx`) cambia cartas repetidas por la que te falta. No hay dinero: eliges una carta, cuesta su **valor** en puntos y lo pagas con cartas tuyas, que valen un 80 % de su valor (`sellRate`). Siempre se pierde algo, así que dar vueltas no sirve para ganar valor.

- **Valor de una carta** = base por coste (4 / 10 / 28) + 1 por punto de poder sobre lo normal de su coste + 2 si tiene habilidad, multiplicado por lo rara que es en los drops: `(1 / multiplicador)^rarityExponent` (con exponente 1 el precio es proporcional a lo que tardarías en sacarla, tope `maxRarityFactor` = 10). Ejemplos: Pidgey 3, Pikachu 4, Electabuzz 10, Charizard 27, Alakazam 31, Zapdos 93, Mew 193, Mewtwo 320. `cardValues` fija el valor de una carta a mano.
- **Lo que se da** vale `floor(valor × 0,8)`, mínimo 1: un Machop da 4 y un Electabuzz cuesta 10 (unas 4 cartas baratas).
- **Reglas** (`validateTrade`): se puede comprar cualquier copia, también la tercera y las siguientes (el límite de 2 es del mazo, no de la colección), salvo al llegar al tope técnico de 99; no se paga con la propia carta; no se ofrece más de lo que tienes ni cartas de más (si quitando una ya llegas al precio, se rechaza por sobrar); y **nunca te deja sin cartas para armar un mazo** (`canFieldDeck`).
- **Sugerir pago** (`suggestPayment`): propone qué dar **pasándose lo menos posible del precio** (una mochila exacta: así no regalas valor; con la colección inicial Electabuzz sale por 10 puntos justos, no por el Magmar de 21) y, a igualdad, lo que menos duele: primero los **sobrantes** (copias por encima de 2), después el resto, luego romper una **pareja que evoluciona** y, por último, las cartas de tu mazo guardado. Si la única opción "sin dolor" se pasa más de la mitad del precio (por ejemplo, la única carta libre es de coste 3 y lo comprado cuesta 10), prefiere el pago ajustado aunque toque tu mazo, y la tienda avisa. En la lista, cada carta avisa si es sobrante, si rompe una pareja o si está en tu mazo.
- Si das cartas de tu mazo guardado, la tienda avisa y el juego vuelve al mazo aleatorio hasta que lo rehagas en **Mi mazo**.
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

## Modo multijugador online

Desde el menú inicial (**Jugar contra la IA** / **Jugar en modo multijugador** / **Mi mazo**) se puede jugar 1 contra 1 por salas con código. El modo contra la IA no cambia y no abre ninguna conexión: Firebase solo se inicializa al crear o unirse a una sala. El motor de reglas (`gameEngine`) es el mismo; el anfitrión es el Jugador 1 (azul) y el invitado el Jugador 2 (rojo).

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
src/online/useOnlineDuel.ts    hook con la misma interfaz que useDuel (salvo restart): lee Firebase y publica jugadas
src/online/Lobby.tsx           salas abiertas, crear sala (nombre, apuesta, pública o privada), unirse con código, copiar código, espera en tiempo real
src/online/OnlineGame.tsx      lobby + partida, reanudación tras recargar, aviso de desconexión y vuelta al lobby
src/components/DuelScreen.tsx  pantalla de partida compartida por el modo IA y el online
src/components/MainMenu.tsx    menú inicial
src/components/labels.ts       textos según el modo (Tú/IA o Tú/Rival, «Esperando jugada del rival...»)
database.rules.json            reglas de Realtime Database (validación de estructura)
```

### Puesta en marcha

1. En la [consola de Firebase](https://console.firebase.google.com) crea un proyecto, añade una app web y crea una **Realtime Database**.
2. Copia `.env.example` como `.env` (junto al `package.json`) y pega los valores (`VITE_FIREBASE_API_KEY`, `..._DATABASE_URL`, `..._PROJECT_ID`, `..._APP_ID` y el resto). El `.env` está en `.gitignore`. Las variables se incorporan al compilar: tras cambiarlas, `npm run build`.
3. En **Authentication > Método de acceso** activa **Correo electrónico/contraseña** (sin esto, crear cuenta e iniciar sesión fallan con «El inicio de sesión con correo no está activado en el proyecto de Firebase»). No hace falta añadir dominios autorizados: no se usan ventanas emergentes de Google.
4. En Realtime Database > Reglas pega el contenido de `database.rules.json` y publícalas. **Hay que volver a publicarlas cada vez que cambie ese archivo**: la versión con cuentas añade `users` y exige haber iniciado sesión para todo lo demás, así que con las reglas antiguas la colección en la nube no se puede guardar y con las nuevas las versiones antiguas del juego (sin inicio de sesión) dejan de poder jugar online.
5. Sin credenciales el menú indica «Multijugador no configurado», no hay cuentas y el lobby bloquea crear y unirse; el modo contra la IA sigue funcionando como invitado.

Para probar con una sola persona hacen falta **dos cuentas en dos navegadores (o dos perfiles)**: la sesión se comparte entre pestañas del mismo navegador, y una cuenta no puede jugar contra sí misma (`OWN_ROOM`).

**Compartirlo con una URL:** `npm run build` genera `dist/` con rutas relativas, que sirve cualquier alojamiento estático (Netlify, Cloudflare Pages, Firebase Hosting, GitHub Pages en un repositorio público...). Súbela tal cual y pasa la URL a tu rival: no necesita nada más que el navegador. Va con las credenciales de tu `.env` dentro. `dist/` no se versiona; con el `netlify.toml` incluido, Netlify lo compila solo en cada push (define las `VITE_FIREBASE_*` en su panel, porque el `.env` no se sube).

### Si «Crear sala» no hace nada

- **Aparece un aviso amarillo sobre la política de seguridad:** el servidor que sirve el juego bloquea las conexiones con Firebase (CSP). Permite los dominios indicados en «Política de seguridad (CSP)» y recarga la página.
- **Tras 15 s sale «No se pudo conectar con Firebase»:** puede ser la URL de la base de datos o una red que bloquea la conexión. Para la URL: `VITE_FIREBASE_DATABASE_URL` debe ser la que muestra la consola en Realtime Database > Datos (con región: `https://<proyecto>-default-rtdb.<región>.firebasedatabase.app`); si la corriges en el `.env` hay que **volver a compilar** (`npm run build`; en Netlify, un nuevo despliegue): las variables se incorporan al compilar y el juego antiguo seguirá con la URL vieja.
- **Redes de empresa, VPN y cortafuegos:** muchos proxies aceptan la conexión WebSocket y la dejan colgada sin responder, y Firebase tarda más de 15 s en rendirse. Por eso, antes de crear o unirse, el juego comprueba durante 4 s si el servidor de Firebase contesta por WebSocket (`probeWebSocket`) y, si no, fuerza el **long polling** del SDK (`forceLongPolling`), que va por HTTPS normal. No hay que hacer nada; se nota solo en que conectar tarda unos 5 s. Se verificó en Edge simulando un WebSocket colgado en los dos jugadores y con una política de seguridad real: la sala se crea en 5 s, el invitado entra y se juega un turno. **Ojo:** el modo alternativo carga scripts y un marco desde el dominio de Firebase, así que la política del servidor tiene que permitirlos (`script-src` y `frame-src`); con la política antigua (`script-src 'self'`) el navegador los bloqueaba en silencio y «Crear sala» agotaba los 15 s con ese mensaje. Si ves el mensaje de tiempo agotado, termina con `[conexión: …]` indicando qué modo se intentó.
- **«Multijugador no configurado»:** falta alguna credencial en el `.env` al compilar.

### Datos en Firebase

```text
users/{uid}                  la colección de una cuenta (solo su dueño la lee y la escribe)
  owned/{n.º de Pokédex}      copias de cada carta (estructurado: las reglas lo usan para comprobar las apuestas)
  meta                        garantía, premios online del día, partidas premiadas y deudas, como texto JSON (máx. 6000)
  at                          hora del servidor de la última escritura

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
  privateHands/{playerId}   mano y mazo restante de ese jugador (cada cliente solo se suscribe al suyo)
  presence/{playerId}       { disconnected, at }; onDisconnect lo pone a true al cerrar la pestaña o perder la conexión
  stakes/{playerId}         (solo con apuesta) colección que ese jugador pone en juego: número de Pokédex -> copias
  settlement                (solo con apuesta) { by, picks: {número de Pokédex: copias}, at } lo que eligió el ganador; se escribe una sola vez
  forfeit                   (solo si alguien abandona) playerId de quien pierde por abandono
```

Realtime Database no guarda `null`, arrays vacíos ni objetos vacíos: los campos opcionales se omiten, cada casilla lleva siempre su número de peones y las listas vacías desaparecen (al leer, «ausente» equivale a vacío). Todo lo que se lee se valida (`syncCodec.ts`): una carta, casilla o estado manipulado se rechaza en vez de romper la partida, y la ilustración se reconstruye desde el número de Pokédex (nunca se acepta una URL de la base de datos).

### Cuentas

El modo multijugador y las apuestas exigen **iniciar sesión** (Firebase Authentication con correo y contraseña, sin confirmar el correo). Sin cuenta se puede jugar contra la IA, usar la tienda y armar el mazo como **invitado**, con la colección en el navegador como siempre. Desde el menú: botón **Iniciar sesión / Cuenta**; al pulsar «Jugar en modo multijugador» sin cuenta, se abre la pantalla de cuenta y, al entrar, se sigue donde se estaba.

- **La colección vive en la nube** (`users/{uid}`): se lee al abrir (pantalla «Cargando tu colección…»), cada cambio (premio, cambio de la tienda, apuesta) se guarda al momento y se recogen los cambios de otro dispositivo. Se puede abrir el juego en otro navegador o dispositivo y seguir donde se dejó, y borrar los datos del navegador no pierde nada.
- **Al crear la cuenta**, la colección que hubiera en el navegador como invitado (si la habías tocado) se sube a ella, con un aviso. Si la cuenta ya tiene datos en la nube, mandan esos. La copia de invitado no se borra.
- **Cada cuenta tiene su copia local aparte** (`sangre_de_kanto_coleccion_v1:{uid}`) para jugar sin conexión: dos cuentas en el mismo navegador no se mezclan. Sin conexión al abrir, se juega con esa copia y se guarda en la nube al volver (`online`). El menú muestra el estado: *Guardando… / Colección guardada en tu cuenta / Sin sincronizar*.
- **Nunca se escribe en la nube sin haberla leído antes** (`CloudSync`): si al abrir falla la lectura por mala red, se puede jugar con la copia local pero no se sube nada, porque la colección local (quizá la inicial) pisaría la real de la cuenta. Al volver la conexión se lee primero y manda la nube (con un aviso de que lo conseguido sin conexión no se pudo guardar); solo si la cuenta estaba vacía se sube lo local. Hay un test que lo comprueba y otro que rompe a propósito esta regla para ver que salta.
- **El id de jugador pasa a ser el de la cuenta** (`p` + uid en minúsculas): igual en todos los dispositivos, y nadie puede hacerse pasar por otro sin iniciar sesión con esa cuenta. Antes era un id por pestaña.
- **Qué hace el servidor (reglas de `database.rules.json`):** solo tú lees y escribes `users/{tu uid}`; todo lo demás (`rooms`, `lobby`) exige estar identificado; y **no se puede apostar más copias de una carta de las que tienes guardadas en la nube** (`stakes` se compara con `users/{uid}/owned`). Por eso, antes de crear o entrar en una sala con apuesta se guarda lo pendiente y, si no se puede (sin conexión), se pide reintentar.
- **Arquitectura:** `online/auth.ts` (Firebase Auth sin ventanas emergentes ni marcos: `initializeAuth` sin «resolver», así la política del servidor no necesita scripts de Google), `hooks/useAuth.ts`, `components/Account.tsx`, `game/cloudCollection.ts` (formato: `owned/{n}` estructurado y `meta` como texto JSON; lectura validada; qué colección manda al conectar), `game/cloudSync.ts` (la sincronización, sin React, con la nube inyectada: se prueba entera con una nube simulada) y `online/cloudStore.ts` (las tres llamadas a Firebase).
- **Realtime Database devuelve como array** cualquier objeto con claves numéricas si más de la mitad de los huecos entre 0 y la clave mayor están ocupados (`game/wire.ts`, `asRecord`). Una colección con muchas cartas (ids de Pokédex) llega así, y leerla como objeto la daría por «vacía» y la sobrescribiría con la inicial: está probado con una nube simulada que reproduce esa conversión. Lo mismo aplica a lo apostado (`stakes`).
- **Contraseña olvidada:** el enlace «He olvidado mi contraseña» envía el correo de restablecimiento de Firebase.
- Pruebas: `cartas-cuentas.test.js` (formulario y errores, id de cuenta, formato en la nube, arrays de Firebase, sincronización con nube simulada —migración, orden de escrituras, fallos y reintentos, otro dispositivo, eco propio—, reglas) y `cartas-cuentas-render.test.js` (pantalla de cuenta y menú).

**Avisos de la cuenta que apuntan a la configuración de Firebase** (no son fallos del juego):

- «No hay conexión con Firebase» al crear la cuenta: si sirves el juego tras una política de seguridad propia, comprueba que permite `identitytoolkit.googleapis.com` y `securetoken.googleapis.com` (con Netlify no hace falta).
- «El inicio de sesión con correo no está activado en el proyecto de Firebase»: Authentication > Método de acceso > Correo electrónico/contraseña > Activar.
- «Firebase no deja leer ni guardar tu cuenta: faltan por publicar las reglas nuevas»: la cuenta ya existe pero la base de datos rechaza `users/{uid}` (`PERMISSION_DENIED`); publica el contenido de `database.rules.json` en Realtime Database > Reglas. Sin las reglas nuevas la colección no se sincroniza y se juega con la copia del navegador.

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

### Flujo

- **Crear sala:** genera un código (`KNT42`), lo reserva con una transacción (`rooms/{código}` solo se escribe si no existe; si choca, prueba otro), guarda su mano y espera con `onValue` a que entre el rival. El botón **Copiar código** usa el portapapeles.
- **Unirse:** el código se normaliza y valida antes de tocar la base de datos; se lee la sala y se comprueba que existe, no es suya, no está llena y sigue en `waiting`; el asiento se reserva con una transacción **solo sobre `rooms/{código}/guestId`** (si dos invitados lo intentan a la vez, solo uno lo consigue). A continuación, en una única escritura, el invitado pasa la sala a `playing`, escribe su nombre, su mano, el estado público inicial (empieza el anfitrión, que roba) y `gameState.started`. Si vuelve a entrar (recarga) con la partida en marcha, no se reinicia nada; si la sala seguía en `waiting` (la primera vez no llegó a escribir el inicio), se completa.
  - **Por qué no es una transacción sobre la sala entera:** Firebase reescribe y vuelve a validar todo lo que hay en ella con la identidad de quien escribe, y la regla de `stakes` compara la colección en juego con la de quien escribe (`users/{auth.uid}`): el invitado reescribía la colección del anfitrión y las salas **con apuesta** se rechazaban siempre con «Firebase rechazó la operación». Lo cubre `cartas-reglas-simulacion.test.js`, que simula las reglas (`fixtures/rules-engine.mjs`) y recorre crear, unirse, jugar y abandonar con colecciones distintas.
- **Mazos:** cada jugador entra con su mazo guardado en «Mi mazo» (o uno aleatorio de 15 cartas si no tiene). Se baraja en su navegador; el rival no lo conoce.
- **Vista espejada:** la interfaz da por hecho que «tú» eres P1 y atacas hacia la derecha. El invitado ve el tablero espejado (columnas invertidas y jugadores intercambiados), que es una simetría exacta del motor: así se reutilizan tal cual el motor y todos los componentes, y se vuelve a las coordenadas canónicas al publicar. Las pruebas comprueban que jugar en la vista da lo mismo que jugar en el estado canónico.
- **Turnos:** en su turno el cliente calcula la jugada con el motor y escribe, en una única actualización atómica, el estado público y su mano. Cuando el rival termina su turno, el motor «roba» una carta para ti: tu cliente la toma de su propio mazo (`reconcilePrivate`), y si el estado público anunciara una mano que no cuadra con la tuya la partida se marca como desincronizada. En el turno del rival el tablero y la mano quedan bloqueados y la barra de estado dice «Esperando jugada del rival...».
- **Desconexión:** `onDisconnect` marca `presence/{playerId}.disconnected = true`; el otro jugador ve un aviso con el botón «Volver al menú». Si el rival vuelve (recarga la página), su presencia se restablece y el aviso desaparece. Al recargar, la sala en curso se reanuda sola (se guarda en `sessionStorage`).
- **Fin de partida:** dos pases seguidos (la regla del motor). Se muestra el mismo resumen por filas y el botón pasa a **Volver al lobby**. **Abandonar** avisa al rival y vuelve al lobby.

### Limitaciones conocidas

- **La privacidad de las manos sigue siendo de interfaz, no criptográfica.** Con cuentas, el id de jugador ya es fiable, pero las reglas todavía no ligan cada nodo de la sala a su dueño: `privateHands/{id}` se puede leer sabiendo el id del rival (que es público en la sala), porque una sala se lee y se reescribe entera al unirse y exigir `hostId`/`guestId` = cuenta en las reglas rompería la unión. Cerrarlo exige reestructurar las salas (lectura por nodo) y probarlo contra el emulador de Firebase; no se ha hecho. Las reglas validan la estructura, exigen sesión y no permiten listar las salas.
- **Las apuestas son más difíciles de esquivar, pero no impagables.** Con cuentas: la deuda va ligada a la cuenta (se cobra desde cualquier dispositivo y no se pierde al borrar el navegador), no se puede apostar más de lo que la nube tiene guardado y nadie puede hacerse pasar por otro. Lo que **no** se evita: cada jugador puede escribir su propia colección (`users/{uid}/owned`) desde las herramientas del navegador, porque los premios, la tienda y los traspasos los calcula su cliente y no hay servidor propio que los valide, así que puede darse cartas o no abrir el juego para no pagar una deuda. Tampoco se puede impedir que alguien cierre la pestaña mientras va perdiendo: solo se puede reclamar la victoria tras 45 s. Para que fuera exigible del todo hace falta una Cloud Function que ejecute los premios y los traspasos (plan Blaze de Firebase).
- No hay anti-trampas de reglas: cada cliente aplica el motor y publica el resultado, y el otro lo valida solo en forma, no en reglas del juego.
- Las salas no caducan solas (solo se borra la que el anfitrión cancela mientras espera); conviene limpiar `rooms/` de vez en cuando en la consola.
- Las llamadas reales a Firebase no tienen prueba automática (necesitan credenciales o el emulador). Lo que sí está probado: códigos, reglas de entrada, serialización, vista espejada, reconciliación de manos, partidas completas entre dos clientes simulados, reglas de la base de datos y el renderizado de la interfaz en los dos modos.
- Si el servidor impone una política de seguridad, `connect-src` debe permitir `*.firebasedatabase.app` y `*.firebaseio.com` (https y wss); el SDK de Firebase también incluye un respaldo por `XMLHttpRequest` (long polling).
- Pruebas: `cartas-online-asientos`, `-config`, `-identidad`, `-salas`, `-sincronizacion`, `-vista`, `-escrituras`, `-interfaz`, `-reglas` y `-render` (`tests/`).
