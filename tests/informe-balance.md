# Informe de balance: Sangre de Kanto

Partidas IA contra IA con las reglas y la IA reales del juego (`chooseBestMove` en ambos bandos). Para cada carta se juegan partidas **pareadas**: misma semilla, mismo rival y mismo primer jugador; una con el mazo base de P1 (control) y otra con la carta puesta en lugar de otra del mismo coste (en la misma posición del mazo, así que se roba en el mismo momento). El aporte es la diferencia de resultado entre las dos (victoria = 1, empate = 0,5, en puntos porcentuales, pp).

Dos formas de jugar la carta probada:
- **IA normal**: la decide la IA como siempre (puede descartarla o llegar tarde con ella). Mide lo que la carta rinde en una partida real de la IA.
- **Forzada**: P1 la juega en cuanto es legal. Mide su fuerza intrínseca y garantiza que se juegue (la IA normal casi nunca juega las de coste 3).

## 1. Cobertura

- Cartas probadas: **493 de 493** con la IA normal (197200 pares = 394400 partidas) y **493 de 493** en modo forzado (147900 pares = 295800 partidas).
- Pares de partidas por carta: 400 (IA normal) y 300 (forzado).
- Veces que se ha jugado cada carta (suma de ambos modos): mínimo **16**, mediana **301**.
- Cartas jugadas **menos de 2 veces**: **0** (objetivo cumplido: todas se han jugado al menos 2 veces).
- Cartas con evolución probadas con pareja (2 copias): **229**.

Margen de error: el aporte de una carta suelta tiene un error estándar de unos ±3.5 pp, así que la lectura fiable está en los **grupos** (decenas de cartas); las listas de cartas sueltas señalan candidatas a revisar, no sentencias.

## 2. IA normal: qué aporta cada grupo de cartas

El aporte es respecto a una carta cualquiera del mismo coste, por lo que la media global es 0 por construcción: lo que importa es qué grupos quedan por encima o por debajo.

#### Por coste

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Coste 1 | 186 | 74400 | -0.1 pp (±0.3) | -0.01 | 80.0% | +0.5 pp | +0.55 | 6.4 |
| Coste 2 | 174 | 69600 | +0.1 pp (±0.1) | +0.08 | 33.1% | +3.1 pp | +2.47 | 9.6 |
| Coste 3 | 133 | 53200 | +0.0 pp (±0.0) | +0.01 | 3.9% | +1.4 pp | +2.58 | 14.4 |

#### Por poder base (dentro de su coste)

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Coste 1, poder 1 | 9 | 3600 | -2.5 pp (±0.8) | -2.04 | 59.9% | -1.8 pp | -0.86 | 7.3 |
| Coste 1, poder 2 | 42 | 16800 | -1.9 pp (±0.5) | -1.06 | 75.9% | -1.7 pp | -0.64 | 7.2 |
| Coste 1, poder 3 | 79 | 31600 | +0.2 pp (±0.4) | +0.32 | 81.3% | +0.8 pp | +0.85 | 6.3 |
| Coste 1, poder 4 | 44 | 17600 | +0.3 pp (±0.5) | +0.07 | 84.1% | +0.7 pp | +0.38 | 6.0 |
| Coste 1, poder 5 | 10 | 4000 | +4.3 pp (±1.5) | +2.89 | 85.8% | +5.6 pp | +3.90 | 5.5 |
| Coste 1, poder 6 | 2 | 800 | +4.0 pp (±0.2) | +1.89 | 88.0% | +5.0 pp | +2.47 | 5.5 |
| Coste 2, poder 2 | 4 | 1600 | -1.0 pp (±0.3) | -0.61 | 14.6% | +0.9 pp | +3.52 | 10.4 |
| Coste 2, poder 3 | 8 | 3200 | -0.3 pp (±0.4) | -0.35 | 21.9% | +5.1 pp | +4.07 | 10.0 |
| Coste 2, poder 4 | 67 | 26800 | -0.1 pp (±0.2) | -0.24 | 27.3% | +3.7 pp | +2.56 | 10.0 |
| Coste 2, poder 5 | 73 | 29200 | +0.3 pp (±0.2) | +0.23 | 37.4% | +2.6 pp | +2.17 | 9.4 |
| Coste 2, poder 6 | 18 | 7200 | +0.8 pp (±0.4) | +0.90 | 43.5% | +3.1 pp | +2.97 | 8.8 |
| Coste 2, poder 7 | 4 | 1600 | +0.5 pp (±0.7) | +0.52 | 44.2% | +2.0 pp | +2.18 | 9.0 |
| Coste 3, poder 1 | 1 | 400 | +0.0 pp (±0.0) | -0.14 | 2.2% | +0.0 pp | -3.50 | 15.5 |
| Coste 3, poder 3 | 2 | 800 | +0.0 pp (±0.0) | -0.18 | 0.9% | +0.0 pp | -2.29 | 13.4 |
| Coste 3, poder 4 | 15 | 6000 | -0.0 pp (±0.0) | -0.02 | 2.0% | +1.8 pp | +4.06 | 15.0 |
| Coste 3, poder 5 | 42 | 16800 | +0.0 pp (±0.0) | -0.05 | 3.6% | +1.5 pp | +1.34 | 14.5 |
| Coste 3, poder 6 | 41 | 16400 | +0.0 pp (±0.0) | -0.00 | 4.1% | +1.8 pp | +2.07 | 14.3 |
| Coste 3, poder 7 | 20 | 8000 | +0.1 pp (±0.1) | +0.21 | 5.7% | +1.8 pp | +4.47 | 14.2 |
| Coste 3, poder 8 | 8 | 3200 | -0.0 pp (±0.0) | +0.16 | 6.2% | +0.0 pp | +3.87 | 14.1 |
| Coste 3, poder 11 | 4 | 1600 | -0.2 pp (±0.1) | -0.15 | 1.6% | -6.5 pp | -1.52 | 12.8 |

#### Con y sin habilidad

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Sin habilidad | 291 | 116400 | -0.2 pp (±0.2) | -0.11 | 59.3% | +0.8 pp | +0.79 | 8.0 |
| Con habilidad | 202 | 80800 | +0.3 pp (±0.1) | +0.23 | 18.9% | +2.9 pp | +2.64 | 12.1 |

#### Por tipo de habilidad

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| BUFF_ALLIES | 37 | 14800 | +0.2 pp (±0.2) | +0.25 | 22.7% | +3.6 pp | +3.58 | 11.3 |
| ROW_COMMANDER | 29 | 11600 | +0.3 pp (±0.2) | +0.35 | 21.2% | +2.8 pp | +2.79 | 12.6 |
| SELF_SURGE | 26 | 10400 | +0.5 pp (±0.2) | +0.65 | 23.5% | +3.0 pp | +3.46 | 12.3 |
| DEBUFF_ENEMIES | 26 | 10400 | +0.6 pp (±0.2) | +0.16 | 29.8% | +3.1 pp | +1.82 | 9.7 |
| SMITE | 22 | 8800 | +0.2 pp (±0.2) | +0.05 | 13.4% | +3.2 pp | +2.10 | 13.0 |
| ROW_BLAST | 20 | 8000 | -0.3 pp (±0.1) | -0.34 | 13.5% | -0.6 pp | -1.15 | 12.8 |
| DRAIN | 15 | 6000 | +0.1 pp (±0.1) | +0.16 | 10.6% | +1.1 pp | +1.87 | 13.1 |
| GLOBAL_BUFF | 12 | 4800 | +0.3 pp (±0.3) | +0.39 | 7.3% | +5.2 pp | +7.44 | 14.3 |
| GLOBAL_DEBUFF | 9 | 3600 | +0.2 pp (±0.2) | -0.06 | 8.0% | +4.2 pp | +0.73 | 13.9 |
| BLESSING | 1 | 400 | +0.0 pp (±0.0) | -0.12 | 0.8% | +0.0 pp | +0.00 | 10.3 |
| TRANSFORM | 1 | 400 | +5.6 pp (±0.0) | +4.99 | 90.5% | +6.8 pp | +6.09 | 5.6 |
| RESET | 1 | 400 | -0.3 pp (±0.0) | -0.24 | 3.7% | +0.0 pp | +2.00 | 14.3 |
| CLEAR_SKY | 1 | 400 | +0.0 pp (±0.0) | -0.03 | 0.0% | +0.0 pp | +0.00 | n/d |
| BACKLASH | 1 | 400 | -0.3 pp (±0.0) | -0.10 | 2.1% | -12.5 pp | -5.13 | 15.3 |
| PHOENIX_PACT | 1 | 400 | -0.1 pp (±0.0) | -0.24 | 0.3% | -50.0 pp | -22.00 | 9.0 |

#### Por tipo de Pokémon

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| bug | 42 | 16800 | +0.1 pp (±0.6) | +0.25 | 48.6% | +1.9 pp | +1.83 | 9.1 |
| dark | 12 | 4800 | -0.6 pp (±0.6) | -0.25 | 30.1% | -1.1 pp | +0.07 | 9.9 |
| dragon | 13 | 5200 | +0.3 pp (±0.2) | +0.24 | 30.7% | +1.6 pp | +1.50 | 10.2 |
| electric | 26 | 10400 | +0.9 pp (±0.4) | +0.54 | 46.9% | +2.3 pp | +1.57 | 8.6 |
| fairy | 8 | 3200 | +0.5 pp (±1.1) | +0.36 | 56.3% | +1.5 pp | +1.20 | 8.0 |
| fighting | 15 | 6000 | +0.6 pp (±0.4) | +0.65 | 53.7% | +1.5 pp | +1.63 | 8.1 |
| fire | 31 | 12400 | +0.1 pp (±0.3) | +0.25 | 33.7% | +1.0 pp | +1.43 | 10.0 |
| ghost | 14 | 5600 | +1.2 pp (±0.5) | +0.53 | 39.9% | +3.4 pp | +2.00 | 9.6 |
| grass | 46 | 18400 | -0.2 pp (±0.3) | -0.09 | 46.0% | +0.7 pp | +0.73 | 9.5 |
| ground | 21 | 8400 | -1.1 pp (±0.5) | -1.12 | 40.9% | -1.3 pp | -1.43 | 10.5 |
| ice | 15 | 6000 | +0.0 pp (±0.5) | +0.21 | 39.4% | +1.2 pp | +1.50 | 9.7 |
| normal | 72 | 28800 | -1.2 pp (±0.3) | -0.88 | 44.2% | -0.3 pp | +0.04 | 10.4 |
| poison | 24 | 9600 | +0.6 pp (±0.7) | +0.44 | 53.2% | +1.5 pp | +1.24 | 7.9 |
| psychic | 30 | 12000 | +0.1 pp (±0.5) | +0.21 | 37.4% | +0.8 pp | +1.12 | 10.0 |
| rock | 27 | 10800 | -0.7 pp (±0.5) | -0.86 | 33.4% | -0.2 pp | -0.75 | 11.6 |
| steel | 14 | 5600 | -0.8 pp (±0.3) | -0.87 | 21.2% | +0.2 pp | -0.60 | 13.0 |
| water | 83 | 33200 | +0.9 pp (±0.3) | +0.82 | 45.7% | +2.9 pp | +2.55 | 8.9 |

#### Por tamaño del área de influencia

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2 casillas | 135 | 54000 | -1.4 pp (±0.3) | -1.01 | 79.0% | -1.2 pp | -0.79 | 6.7 |
| 3 casillas | 80 | 32000 | +1.8 pp (±0.3) | +1.34 | 62.3% | +3.8 pp | +2.96 | 6.9 |
| 4 casillas | 154 | 61600 | +0.3 pp (±0.2) | +0.27 | 32.5% | +3.8 pp | +3.20 | 9.9 |
| 5 casillas | 124 | 49600 | +0.0 pp (±0.0) | +0.01 | 3.9% | +1.3 pp | +2.52 | 14.4 |

#### Por región

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Kanto (1-151) | 151 | 60400 | +0.4 pp (±0.3) | +0.26 | 44.5% | +1.9 pp | +1.57 | 9.4 |
| Johto (152-251) | 100 | 40000 | -0.1 pp (±0.2) | -0.14 | 42.4% | +0.9 pp | +0.81 | 9.6 |
| Hoenn (252-386) | 135 | 54000 | -0.0 pp (±0.3) | +0.09 | 46.7% | +1.0 pp | +1.18 | 9.1 |
| Sinnoh (387-493) | 107 | 42800 | -0.3 pp (±0.2) | -0.21 | 35.0% | +0.5 pp | +0.61 | 10.8 |

## 3. IA normal: cartas sueltas

##### Coste 1: mejores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Shedinja (#292) | 5 | - | +14.0 pp | +12.10 | 85.1% | 5.1 |
| Kakuna (#14) | 3 | - | +12.1 pp | +10.71 | 87.2% | 4.6 |
| Metapod (#11) | 3 | - | +11.9 pp | +9.33 | 86.2% | 3.9 |
| Loudred (#294) | 4 | - | +11.1 pp | +7.92 | 88.6% | 4.6 |
| Tentacool (#72) | 3 | - | +10.9 pp | +6.93 | 82.9% | 5.1 |
| Grimer (#88) | 4 | - | +9.1 pp | +6.05 | 85.0% | 4.9 |
| Krabby (#98) | 5 | - | +8.3 pp | +4.62 | 85.6% | 4.9 |
| Omanyte (#138) | 5 | - | +6.9 pp | +1.43 | 85.6% | 6.6 |

##### Coste 1: peores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Ralts (#280) | 2 | - | -9.5 pp | -3.75 | 74.7% | 6.5 |
| Phanpy (#231) | 3 | - | -8.3 pp | -5.82 | 76.4% | 7.9 |
| Seel (#86) | 2 | - | -7.9 pp | -5.26 | 73.0% | 7.5 |
| Poochyena (#261) | 3 | - | -7.4 pp | -3.04 | 79.8% | 6.2 |
| Bulbasaur (#1) | 3 | - | -7.4 pp | -3.98 | 77.6% | 7.7 |
| Skitty (#300) | 2 | - | -7.0 pp | -4.42 | 68.3% | 9.0 |
| Silcoon (#266) | 3 | - | -6.6 pp | -2.98 | 76.5% | 7.9 |
| Igglybuff (#174) | 2 | - | -6.4 pp | -3.73 | 66.8% | 9.0 |

##### Coste 2: mejores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Dewgong (#87) | 4 | - | +4.6 pp | +2.49 | 32.0% | 7.8 |
| Magneton (#82) | 6 | - | +4.4 pp | +3.88 | 45.2% | 7.8 |
| Mr. Mime (#122) | 5 | - | +4.1 pp | +2.54 | 31.2% | 9.3 |
| Chimecho (#358) | 5 | ROW_COMMANDER 1 | +4.1 pp | +3.63 | 41.0% | 7.7 |
| Sharpedo (#319) | 6 | SMITE 1 | +4.1 pp | +3.18 | 44.8% | 8.5 |
| Minun (#312) | 4 | - | +3.9 pp | +1.99 | 39.6% | 7.5 |
| Ludicolo (#272) | 5 | ROW_COMMANDER 2 | +3.6 pp | +2.21 | 52.9% | 7.9 |
| Hypno (#97) | 4 | - | +3.6 pp | +1.66 | 28.0% | 7.4 |

##### Coste 2: peores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Bibarel (#400) | 4 | - | -3.8 pp | -1.92 | 16.0% | 12.7 |
| Miltank (#241) | 4 | BUFF_ALLIES 2 | -3.6 pp | -2.30 | 20.6% | 11.4 |
| Ivysaur (#2) | 4 | - | -3.5 pp | -1.53 | 24.7% | 10.9 |
| Graveler (#75) | 5 | - | -3.4 pp | -1.89 | 23.7% | 11.1 |
| Volbeat (#313) | 4 | - | -3.3 pp | -2.07 | 30.7% | 8.5 |
| Venomoth (#49) | 5 | - | -2.9 pp | -0.93 | 33.5% | 9.9 |
| Sandslash (#28) | 5 | - | -2.9 pp | -2.40 | 25.7% | 10.7 |
| Sudowoodo (#185) | 5 | - | -2.9 pp | -2.48 | 25.0% | 12.1 |

##### Coste 3: mejores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Leafeon (#470) | 6 | SELF_SURGE 1 | +0.8 pp | +0.54 | 8.9% | 14.1 |
| Ampharos (#181) | 6 | ROW_BLAST 2 | +0.5 pp | +0.08 | 4.5% | 12.6 |
| Alakazam (#65) | 7 | ROW_COMMANDER 2 | +0.5 pp | +0.34 | 5.5% | 14.7 |
| Regirock (#377) | 5 | SMITE 3 | +0.5 pp | -0.29 | 3.5% | 15.4 |
| Machamp (#68) | 7 | SELF_SURGE 2 | +0.5 pp | +0.86 | 8.4% | 13.3 |
| Tyranitar (#248) | 7 | DRAIN 3 | +0.5 pp | +0.17 | 7.6% | 13.0 |
| Gyarados (#130) | 6 | BUFF_ALLIES 2 | +0.5 pp | +0.22 | 6.3% | 13.7 |
| Kingdra (#230) | 6 | SMITE 3 | +0.5 pp | +0.18 | 2.9% | 13.7 |

##### Coste 3: peores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Porygon2 (#233) | 5 | GLOBAL_BUFF 1 | -0.8 pp | -0.14 | 1.4% | 15.2 |
| Honchkrow (#430) | 6 | DEBUFF_ENEMIES 2 | -0.5 pp | -0.27 | 1.9% | 15.7 |
| Weavile (#461) | 6 | SMITE 2 | -0.5 pp | -0.21 | 3.0% | 14.0 |
| Flygon (#330) | 7 | ROW_COMMANDER 2 | -0.3 pp | +0.08 | 6.3% | 16.7 |
| Feraligatr (#160) | 5 | SMITE 3 | -0.3 pp | -0.36 | 2.2% | 14.6 |
| Mewtwo (#150) | 11 | BACKLASH 1 | -0.3 pp | -0.10 | 2.1% | 15.3 |
| Mismagius (#429) | 5 | DEBUFF_ENEMIES 3 | -0.3 pp | -0.55 | 2.4% | 12.9 |
| Lugia (#249) | 5 | GLOBAL_DEBUFF 2 | -0.3 pp | -0.56 | 5.4% | 16.1 |

## 4. IA normal: habilidades únicas y handicaps

| Carta | Poder | Habilidad | Aporte | Margen | Se juega (si la roba) | Turno | Destruye rivales | Destruye propias | Mejoras / debilitaciones por partida jugada |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| Mew (#151) | 3 | BLESSING 2 | +0.0 pp (±3.5) | -0.12 | 0.8% | 10.3 | 0.00 | 0.00 | 3.7 / 0.0 |
| Ditto (#132) | 2 | TRANSFORM 1 | +5.6 pp (±3.5) | +4.99 | 90.5% | 5.6 | 0.02 | 0.00 | 0.2 / 0.1 |
| Arceus (#493) | 11 | RESET 2 | -0.3 pp (±3.5) | -0.24 | 3.7% | 14.3 | 0.00 | 0.00 | 0.0 / 0.0 |
| Rayquaza (#384) | 11 | CLEAR_SKY 3 | +0.0 pp (±3.5) | -0.03 | 0.0% | -1.0 | 0.00 | 0.00 | 0.0 / 0.0 |
| Mewtwo (#150) | 11 | BACKLASH 1 | -0.3 pp (±3.5) | -0.10 | 2.1% | 15.3 | 0.00 | 0.00 | 0.0 / 0.0 |
| Ho-Oh (#250) | 11 | PHOENIX_PACT 1 | -0.1 pp (±3.5) | -0.24 | 0.3% | 9.0 | 0.00 | 1.00 | 0.0 / 0.0 |

## 5. Forzada (la carta se juega en cuanto se puede): fuerza intrínseca

#### Por coste

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Coste 1 | 186 | 55800 | -1.5 pp (±0.3) | -1.28 | 88.9% | -1.9 pp | -1.59 | 4.4 |
| Coste 2 | 174 | 52200 | -3.2 pp (±0.3) | -2.79 | 57.0% | -6.1 pp | -5.30 | 7.5 |
| Coste 3 | 133 | 39900 | -0.1 pp (±0.0) | -0.26 | 8.6% | -1.2 pp | -3.29 | 13.9 |

#### Por poder base (dentro de su coste)

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Coste 1, poder 1 | 9 | 2700 | -3.2 pp (±1.0) | -2.99 | 87.9% | -4.0 pp | -3.78 | 4.5 |
| Coste 1, poder 2 | 42 | 12600 | -2.5 pp (±0.7) | -2.18 | 89.4% | -3.1 pp | -2.69 | 4.4 |
| Coste 1, poder 3 | 79 | 23700 | -1.9 pp (±0.5) | -1.23 | 88.8% | -2.4 pp | -1.53 | 4.4 |
| Coste 1, poder 4 | 44 | 13200 | -0.9 pp (±0.5) | -1.13 | 89.2% | -1.1 pp | -1.40 | 4.4 |
| Coste 1, poder 5 | 10 | 3000 | +3.9 pp (±1.4) | +2.50 | 88.6% | +5.0 pp | +3.16 | 4.3 |
| Coste 1, poder 6 | 2 | 600 | +2.2 pp (±2.0) | +1.21 | 86.6% | +2.7 pp | +1.53 | 4.4 |
| Coste 2, poder 2 | 4 | 1200 | -6.8 pp (±1.4) | -5.28 | 55.1% | -13.4 pp | -10.33 | 7.3 |
| Coste 2, poder 3 | 8 | 2400 | -3.4 pp (±1.1) | -3.73 | 57.1% | -6.5 pp | -7.07 | 7.2 |
| Coste 2, poder 4 | 67 | 20100 | -4.4 pp (±0.4) | -3.78 | 56.8% | -8.4 pp | -7.19 | 7.5 |
| Coste 2, poder 5 | 73 | 21900 | -2.3 pp (±0.4) | -2.07 | 57.7% | -4.4 pp | -3.89 | 7.5 |
| Coste 2, poder 6 | 18 | 5400 | -2.0 pp (±0.6) | -1.46 | 55.6% | -3.8 pp | -2.84 | 7.7 |
| Coste 2, poder 7 | 4 | 1200 | -1.2 pp (±0.9) | -1.14 | 57.7% | -2.3 pp | -2.14 | 7.7 |
| Coste 3, poder 1 | 1 | 300 | -0.7 pp (±0.0) | -0.72 | 8.5% | -8.3 pp | -9.04 | 13.6 |
| Coste 3, poder 3 | 2 | 600 | -0.2 pp (±0.1) | -0.45 | 8.7% | -2.0 pp | -5.51 | 13.7 |
| Coste 3, poder 4 | 15 | 4500 | -0.3 pp (±0.1) | -0.43 | 8.5% | -3.7 pp | -5.42 | 13.7 |
| Coste 3, poder 5 | 42 | 12600 | -0.1 pp (±0.1) | -0.32 | 8.5% | -1.7 pp | -4.11 | 13.9 |
| Coste 3, poder 6 | 41 | 12300 | -0.1 pp (±0.0) | -0.30 | 8.8% | -1.7 pp | -3.65 | 14.0 |
| Coste 3, poder 7 | 20 | 6000 | +0.2 pp (±0.1) | +0.05 | 8.2% | +2.2 pp | +0.69 | 13.6 |
| Coste 3, poder 8 | 8 | 2400 | -0.0 pp (±0.1) | +0.04 | 8.9% | -0.3 pp | +0.42 | 13.7 |
| Coste 3, poder 11 | 4 | 1200 | +0.1 pp (±0.1) | -0.58 | 8.7% | +1.6 pp | -7.24 | 14.2 |

#### Con y sin habilidad

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Sin habilidad | 291 | 87300 | -2.4 pp (±0.3) | -2.02 | 74.7% | -3.5 pp | -2.96 | 5.8 |
| Con habilidad | 202 | 60600 | -0.8 pp (±0.1) | -0.85 | 28.7% | -3.2 pp | -3.20 | 11.2 |

#### Por tipo de habilidad

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| BUFF_ALLIES | 37 | 11100 | -1.3 pp (±0.4) | -1.27 | 40.0% | -3.6 pp | -3.43 | 9.8 |
| ROW_COMMANDER | 29 | 8700 | -0.9 pp (±0.4) | -0.87 | 30.6% | -3.3 pp | -3.07 | 11.1 |
| SELF_SURGE | 26 | 7800 | -0.6 pp (±0.4) | -0.29 | 27.3% | -2.6 pp | -1.14 | 11.3 |
| DEBUFF_ENEMIES | 26 | 7800 | -1.6 pp (±0.5) | -1.48 | 45.5% | -3.7 pp | -3.50 | 8.9 |
| SMITE | 22 | 6600 | -0.3 pp (±0.4) | -0.46 | 20.5% | -1.4 pp | -2.43 | 12.3 |
| ROW_BLAST | 20 | 6000 | -1.3 pp (±0.5) | -1.65 | 22.8% | -6.3 pp | -7.82 | 12.0 |
| DRAIN | 15 | 4500 | -0.1 pp (±0.2) | -0.18 | 14.7% | -0.4 pp | -1.29 | 13.0 |
| GLOBAL_BUFF | 12 | 3600 | -0.4 pp (±0.1) | +0.04 | 12.6% | -3.8 pp | +0.33 | 13.2 |
| GLOBAL_DEBUFF | 9 | 2700 | +0.1 pp (±0.2) | -0.68 | 13.6% | +0.7 pp | -5.45 | 13.1 |
| BLESSING | 1 | 300 | +0.0 pp (±0.0) | -0.24 | 9.4% | +0.0 pp | -2.81 | 13.7 |
| TRANSFORM | 1 | 300 | +2.0 pp (±0.0) | +0.32 | 88.4% | +2.5 pp | +0.40 | 4.6 |
| RESET | 1 | 300 | +0.2 pp (±0.0) | -0.33 | 12.1% | +1.5 pp | -2.88 | 13.2 |
| CLEAR_SKY | 1 | 300 | +0.3 pp (±0.0) | -0.59 | 9.0% | +4.0 pp | -7.12 | 14.4 |
| BACKLASH | 1 | 300 | +0.0 pp (±0.0) | -0.39 | 4.7% | +0.0 pp | -8.92 | 14.5 |
| PHOENIX_PACT | 1 | 300 | +0.0 pp (±0.0) | -1.01 | 8.8% | +0.0 pp | -12.63 | 15.0 |

#### Por tipo de Pokémon

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| bug | 42 | 12600 | -1.3 pp (±0.7) | -1.06 | 63.9% | -2.3 pp | -1.81 | 7.0 |
| dark | 12 | 3600 | -2.2 pp (±0.7) | -1.53 | 42.9% | -5.5 pp | -3.88 | 9.9 |
| dragon | 13 | 3900 | -0.3 pp (±0.7) | -0.74 | 42.2% | -0.8 pp | -1.91 | 9.6 |
| electric | 26 | 7800 | -1.4 pp (±0.5) | -0.99 | 55.7% | -2.7 pp | -1.93 | 8.1 |
| fairy | 8 | 2400 | -2.7 pp (±1.6) | -1.48 | 65.2% | -4.6 pp | -2.50 | 6.7 |
| fighting | 15 | 4500 | -1.1 pp (±0.6) | -0.89 | 63.7% | -1.9 pp | -1.53 | 7.2 |
| fire | 31 | 9300 | -0.6 pp (±0.4) | -0.65 | 43.2% | -1.6 pp | -1.64 | 9.3 |
| ghost | 14 | 4200 | -0.4 pp (±0.7) | -0.56 | 47.8% | -1.0 pp | -1.26 | 8.8 |
| grass | 46 | 13800 | -1.1 pp (±0.5) | -1.22 | 59.0% | -2.1 pp | -2.25 | 7.6 |
| ground | 21 | 6300 | -3.0 pp (±0.9) | -2.97 | 54.3% | -6.1 pp | -6.00 | 8.2 |
| ice | 15 | 4500 | -1.7 pp (±0.7) | -1.49 | 51.6% | -3.5 pp | -3.15 | 8.8 |
| normal | 72 | 21600 | -3.9 pp (±0.4) | -3.71 | 64.9% | -6.6 pp | -6.24 | 6.8 |
| poison | 24 | 7200 | -1.8 pp (±0.9) | -1.04 | 62.3% | -3.1 pp | -1.83 | 7.4 |
| psychic | 30 | 9000 | -1.2 pp (±0.6) | -0.88 | 46.2% | -2.8 pp | -2.07 | 9.3 |
| rock | 27 | 8100 | -2.8 pp (±0.7) | -2.50 | 49.1% | -6.3 pp | -5.55 | 8.9 |
| steel | 14 | 4200 | -3.3 pp (±1.0) | -2.80 | 39.5% | -9.1 pp | -7.68 | 10.2 |
| water | 83 | 24900 | -0.5 pp (±0.4) | -0.49 | 56.8% | -1.0 pp | -0.95 | 7.9 |

#### Por tamaño del área de influencia

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2 casillas | 135 | 40500 | -2.8 pp (±0.3) | -2.42 | 88.7% | -3.5 pp | -3.02 | 4.4 |
| 3 casillas | 80 | 24000 | +0.2 pp (±0.4) | +0.17 | 75.8% | +0.2 pp | +0.25 | 5.6 |
| 4 casillas | 154 | 46200 | -3.1 pp (±0.3) | -2.68 | 55.1% | -6.1 pp | -5.26 | 7.8 |
| 5 casillas | 124 | 37200 | -0.1 pp (±0.0) | -0.27 | 8.7% | -1.3 pp | -3.38 | 13.9 |

#### Por región

| Grupo | Cartas | Partidas pareadas | Aporte al % de victoria | Aporte al margen (pts) | Se juega (si la roba) | Aporte cuando se juega | Margen cuando se juega | Turno medio de juego |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Kanto (1-151) | 151 | 45300 | -1.7 pp (±0.3) | -1.51 | 57.7% | -3.3 pp | -2.86 | 7.8 |
| Johto (152-251) | 100 | 30000 | -2.1 pp (±0.4) | -1.71 | 56.3% | -4.2 pp | -3.33 | 8.0 |
| Hoenn (252-386) | 135 | 40500 | -1.6 pp (±0.3) | -1.51 | 60.4% | -3.0 pp | -2.74 | 7.5 |
| Sinnoh (387-493) | 107 | 32100 | -1.5 pp (±0.3) | -1.44 | 46.3% | -3.5 pp | -3.38 | 9.2 |

### Cartas sueltas (forzada)

##### Coste 1: mejores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Metapod (#11) | 3 | - | +13.5 pp | +8.16 | 84.2% | 4.2 |
| Krabby (#98) | 5 | - | +9.7 pp | +5.75 | 87.2% | 4.2 |
| Nincada (#290) | 2 | - | +9.2 pp | +4.80 | 88.3% | 4.3 |
| Shedinja (#292) | 5 | - | +9.0 pp | +8.25 | 88.2% | 4.6 |
| Gastly (#92) | 5 | - | +8.5 pp | +7.52 | 88.8% | 4.4 |
| Lombre (#271) | 3 | - | +7.0 pp | +5.14 | 88.7% | 4.0 |
| Carvanha (#318) | 5 | - | +6.8 pp | +3.89 | 86.4% | 4.4 |
| Shroomish (#285) | 2 | - | +6.7 pp | +2.04 | 90.7% | 4.2 |

##### Coste 1: peores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Stunky (#434) | 3 | - | -11.8 pp | -5.78 | 88.8% | 4.2 |
| Seel (#86) | 2 | - | -11.0 pp | -5.70 | 88.9% | 3.9 |
| Togepi (#175) | 2 | - | -10.7 pp | -6.89 | 89.2% | 3.9 |
| Drowzee (#96) | 2 | - | -10.3 pp | -8.23 | 86.7% | 4.2 |
| Mantyke (#458) | 3 | - | -9.5 pp | -5.69 | 88.7% | 4.3 |
| Gulpin (#316) | 2 | - | -9.5 pp | -5.60 | 85.7% | 4.7 |
| Larvitar (#246) | 3 | - | -9.0 pp | -6.05 | 90.3% | 3.8 |
| Nidoran ♀ (#29) | 2 | - | -8.5 pp | -3.18 | 87.5% | 4.6 |

##### Coste 2: mejores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Croconaw (#159) | 4 | - | +4.7 pp | +2.12 | 57.8% | 8.2 |
| Ludicolo (#272) | 5 | ROW_COMMANDER 2 | +4.2 pp | +2.76 | 57.7% | 7.8 |
| Seviper (#336) | 5 | DEBUFF_ENEMIES 2 | +4.0 pp | -0.12 | 56.4% | 7.2 |
| Hitmontop (#237) | 5 | SELF_SURGE 1 | +3.5 pp | +2.12 | 56.6% | 7.5 |
| Relicanth (#369) | 5 | BUFF_ALLIES 2 | +3.3 pp | +1.92 | 57.3% | 7.4 |
| Sharpedo (#319) | 6 | SMITE 1 | +3.2 pp | +2.16 | 56.8% | 7.7 |
| Seadra (#117) | 5 | - | +3.0 pp | +1.26 | 56.7% | 8.1 |
| Rotom (#479) | 5 | SELF_SURGE 1 | +3.0 pp | +0.73 | 58.6% | 7.1 |

##### Coste 2: peores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Furret (#162) | 4 | - | -13.3 pp | -8.27 | 60.2% | 7.4 |
| Sandslash (#28) | 5 | - | -12.8 pp | -8.89 | 64.3% | 7.3 |
| Gligar (#207) | 4 | - | -11.8 pp | -8.70 | 55.6% | 7.5 |
| Skarmory (#227) | 4 | - | -11.0 pp | -8.24 | 61.1% | 7.2 |
| Onix (#95) | 2 | - | -11.0 pp | -10.40 | 59.4% | 7.4 |
| Bibarel (#400) | 4 | - | -10.8 pp | -8.15 | 57.7% | 7.2 |
| Persian (#53) | 4 | - | -10.5 pp | -6.59 | 61.4% | 7.6 |
| Metang (#375) | 4 | - | -10.3 pp | -6.34 | 53.0% | 7.4 |

##### Coste 3: mejores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Magnezone (#462) | 7 | GLOBAL_DEBUFF 1 | +0.7 pp | -0.05 | 6.6% | 13.6 |
| Garchomp (#445) | 7 | SMITE 3 | +0.7 pp | +0.02 | 6.6% | 12.8 |
| Salamence (#373) | 7 | ROW_COMMANDER 3 | +0.5 pp | +0.46 | 8.7% | 12.8 |
| Celebi (#251) | 5 | ROW_COMMANDER 3 | +0.3 pp | +0.09 | 10.2% | 14.2 |
| Latios (#381) | 7 | DRAIN 3 | +0.3 pp | -0.17 | 10.0% | 13.2 |
| Shaymin (#492) | 5 | SELF_SURGE 2 | +0.3 pp | +0.54 | 6.1% | 13.1 |
| Exeggutor (#103) | 6 | BUFF_ALLIES 2 | +0.3 pp | +0.01 | 7.2% | 14.2 |
| Dialga (#483) | 8 | SMITE 4 | +0.3 pp | -0.06 | 10.2% | 14.3 |

##### Coste 3: peores 8

| Carta | Poder | Habilidad | Aporte | Margen | Se juega | Turno |
|---|---:|---|---:|---:|---:|---:|
| Registeel (#379) | 4 | GLOBAL_BUFF 2 | -1.0 pp | -0.22 | 10.1% | 13.9 |
| Manaphy (#490) | 5 | GLOBAL_BUFF 2 | -0.7 pp | -0.22 | 7.9% | 12.6 |
| Honchkrow (#430) | 6 | DEBUFF_ENEMIES 2 | -0.7 pp | -0.68 | 8.6% | 14.9 |
| Gyarados (#130) | 6 | BUFF_ALLIES 2 | -0.7 pp | -0.40 | 10.1% | 15.2 |
| Rampardos (#409) | 8 | BUFF_ALLIES 2 | -0.7 pp | -0.27 | 7.7% | 15.0 |
| Dusknoir (#477) | 5 | DRAIN 2 | -0.7 pp | -0.80 | 7.2% | 14.2 |
| Cradily (#346) | 4 | DRAIN 2 | -0.7 pp | -0.65 | 4.7% | 12.9 |
| Politoed (#186) | 5 | GLOBAL_DEBUFF 1 | -0.7 pp | -0.84 | 8.9% | 12.7 |

### Habilidades únicas y handicaps (forzada)

| Carta | Poder | Habilidad | Aporte | Margen | Se juega (si la roba) | Turno | Destruye rivales | Destruye propias | Mejoras / debilitaciones por partida jugada |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| Mew (#151) | 3 | BLESSING 2 | +0.0 pp (±4.1) | -0.24 | 9.4% | 13.7 | 0.00 | 0.00 | 4.3 / 0.0 |
| Ditto (#132) | 2 | TRANSFORM 1 | +2.0 pp (±4.1) | +0.32 | 88.4% | 4.6 | 0.02 | 0.00 | 0.1 / 0.1 |
| Arceus (#493) | 11 | RESET 2 | +0.2 pp (±4.1) | -0.33 | 12.1% | 13.2 | 0.65 | 0.85 | 0.0 / 0.0 |
| Rayquaza (#384) | 11 | CLEAR_SKY 3 | +0.3 pp (±4.1) | -0.59 | 9.0% | 14.4 | 0.00 | 6.00 | 0.0 / 0.0 |
| Mewtwo (#150) | 11 | BACKLASH 1 | +0.0 pp (±4.1) | -0.39 | 4.7% | 14.5 | 0.00 | 0.08 | 0.0 / 0.0 |
| Ho-Oh (#250) | 11 | PHOENIX_PACT 1 | +0.0 pp (±4.1) | -1.01 | 8.8% | 15.0 | 0.00 | 1.00 | 0.0 / 0.0 |

### Valores atípicos (forzada)

3 de 493 cartas se salen más de 3 errores estándar de la media (con 493 cartas se esperarían ~1 por puro azar).

| Carta | Coste | Poder | Habilidad | Aporte | Error | Margen |
|---|---:|---:|---|---:|---:|---:|
| Metapod (#11) | 1 | 3 | - | +13.5 pp | ±4.1 | +8.16 |
| Sandslash (#28) | 2 | 5 | - | -12.8 pp | ±4.1 | -8.89 |
| Furret (#162) | 2 | 4 | - | -13.3 pp | ±4.1 | -8.27 |

## 6. Evolución

Probadas con **dos copias** (id e id#2) en lugar de una carta del mismo coste, comparadas con el mazo base. La pareja ocupa 2 huecos del mazo; evolucionar es jugar la segunda copia sobre la primera en el tablero.

- Parejas probadas: **229** cartas, 68700 pares de partidas. Aporte medio de llevar la pareja: **+5.0 pp** (±0.4), margen +4.47.
- Las mismas cartas con **una sola copia**: -0.2 pp (±0.2), margen -0.08.
- Evoluciones hechas en total: **26676** (una cada 2.6 partidas con pareja).

| Grupo | Cartas | Aporte de la pareja | Margen | Evoluciones por partida | Se juega (si la roba) |
|---|---:|---:|---:|---:|---:|
| Coste 1 | 178 | +5.6 pp (±0.5) | +4.84 | 0.42 | 92.0% |
| Coste 2 | 48 | +2.9 pp (±0.6) | +3.36 | 0.29 | 39.3% |
| Coste 3 | 3 | -0.2 pp (±0.2) | -0.08 | 0.02 | 2.9% |

- Parejas en las que no llegó a producirse **ninguna** evolución: **0**.

**Parejas que más aportan**

| Carta | Coste | Poder | Aporte pareja | Evoluciones por partida | Se juega |
|---|---:|---:|---:|---:|---:|
| Kakuna (#14) | 1 | 3 | +22.8 pp | 0.35 | 95.9% |
| Metapod (#11) | 1 | 3 | +20.0 pp | 0.38 | 94.9% |
| Flaaffy (#180) | 1 | 4 | +19.7 pp | 0.42 | 94.9% |
| Nidorina (#30) | 1 | 3 | +18.8 pp | 0.50 | 93.8% |
| Krabby (#98) | 1 | 5 | +18.7 pp | 0.20 | 95.9% |
| Carvanha (#318) | 1 | 5 | +18.7 pp | 0.19 | 96.2% |
| Tentacool (#72) | 1 | 3 | +18.5 pp | 0.32 | 94.2% |
| Exeggcute (#102) | 1 | 3 | +17.7 pp | 0.58 | 96.9% |
| Grimer (#88) | 1 | 4 | +17.3 pp | 0.28 | 95.3% |
| Nidorino (#33) | 1 | 4 | +17.2 pp | 0.31 | 96.6% |

**Parejas que menos aportan**

| Carta | Coste | Poder | Aporte pareja | Evoluciones por partida | Se juega |
|---|---:|---:|---:|---:|---:|
| Ralts (#280) | 1 | 2 | -8.2 pp | 0.47 | 91.2% |
| Kabuto (#140) | 1 | 4 | -7.7 pp | 0.43 | 90.1% |
| Skitty (#300) | 1 | 2 | -6.8 pp | 0.47 | 83.7% |
| Hoothoot (#163) | 1 | 2 | -6.8 pp | 0.49 | 84.2% |
| Baltoy (#343) | 1 | 2 | -6.3 pp | 0.50 | 79.9% |
| Nosepass (#299) | 1 | 2 | -5.7 pp | 0.53 | 76.5% |
| Pidgey (#16) | 1 | 2 | -5.7 pp | 0.40 | 83.4% |
| Zigzagoon (#263) | 1 | 2 | -5.7 pp | 0.50 | 84.7% |
| Hoppip (#187) | 1 | 2 | -5.5 pp | 0.46 | 85.4% |
| Gligar (#207) | 2 | 4 | -4.8 pp | 0.19 | 21.0% |

## 7. Cartas que la IA casi no juega

171 cartas se juegan en menos de una de cada cuatro partidas en las que se roban (coste 1: 0 de 186; coste 2: 38 de 174; coste 3: 133 de 133).
