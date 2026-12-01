<div align="center">

# ⚔️ Sangre de Kanto 🃏

### Juego táctico de cartas por turnos con los **386 Pokémon** de Kanto, Johto y Hoenn

*Conquista el tablero, gana las filas, evoluciona a tus Pokémon y consigue nuevas cartas en cada victoria.*

<br>

![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Realtime%20DB-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Netlify](https://img.shields.io/badge/Netlify-listo-00C7B7?style=for-the-badge&logo=netlify&logoColor=white)

<br>

<img src="docs/img/partida.jpg" alt="Una partida en curso: tablero de 3 filas por 5 columnas y la mano de cartas" width="860">

</div>

<br>

## ✨ Lo más destacado

| | |
|---|---|
| 🎴 **386 cartas** | Cada Pokémon de las tres primeras generaciones (Kanto, Johto y Hoenn) es una carta con su coste, su poder, su tipo, su área de influencia y, a veces, una habilidad. |
| 🤖 **IA integrada** | Juega contra el ordenador **sin conexión a internet**: la IA es un algoritmo del propio juego, no un servicio externo. |
| 🌐 **Multijugador online** | Salas con código, lobby público y **apuestas de cartas**, sobre Firebase y sin servidor propio. |
| 🧬 **Evoluciones y Ditto** | Evoluciona a tus Pokémon en el tablero (y elige la forma de Eevee y compañía) y transforma a Ditto en cualquier carta. |
| 🎁 **Colección** | Cada victoria te da una carta. Completa la Pokédex, cámbiala en la tienda y arma tu mazo. |
| 📊 **Estadísticas** | Partidas, rachas, victoria más abultada, Pokémon más utilizado y mucho más. |
| 🌍 **Español e inglés** | Cambia de idioma en **Ajustes**, al instante y sin perder la partida. |
| 🏆 **Ranking** | Elige tu nombre de entrenador (una sola vez, para siempre) y compite por las victorias. |
| 🔊 **Sonido** | Efectos sintetizados y el grito de cada Pokémon, a un volumen bajo para que no tape nada. Se silencia con el botón del altavoz o con la tecla **M**. |
| 📱 **Hecho para el móvil** | Táctil, rápido y con zonas seguras: arrastra las cartas con el dedo. |
| 📦 **App Android (APK)** | Se empaqueta con Capacitor para instalarla en el móvil como una app más. |

<br>

## 🕹️ Cómo se juega

El tablero tiene **3 filas × 5 columnas**. Tú empiezas en el extremo izquierdo y la IA, o tu rival, en el derecho.

1. 🟦 **Conquista casillas.** Cada casilla tuya guarda hasta **3 peones**. Una carta de coste *N* solo se puede colocar en una casilla tuya con al menos *N* peones.
2. 🎯 **Expande tu influencia.** Al jugar una carta, su *área de influencia* conquista casillas vecinas, refuerza las tuyas y puede **robar las del rival**.
3. 💪 **Gana filas.** En cada fila gana quien sume **más poder** y **puntúa ese poder**. Un empate no puntúa.
4. 🏁 **Termina la partida.** Acaba cuando los dos pasáis seguidos. Gana quien tiene más puntos.

<table>
<tr>
<td width="50%"><img src="docs/img/menu.jpg" alt="Menú principal con las opciones de juego"><br><sub align="center">🏠 Menú principal</sub></td>
<td width="50%"><img src="docs/img/resumen.jpg" alt="Resumen de fin de partida con el desglose por filas"><br><sub align="center">🏆 Resumen de la partida: puntos por fila</sub></td>
</tr>
</table>

<div align="center">

<img src="docs/img/mano.jpg" alt="La mano de cartas, con el diagrama del área de influencia de cada carta" width="760">

*Cada carta enseña su coste (peones), su poder, su tipo, su habilidad y un diagrama con las casillas que alcanza.*

</div>

### 🔥 Tipos
Los **18 tipos** (con Acero y Siniestro) se enfrentan entre sí. En cada fila, tus cartas con ventaja sobre las rivales ganan poder (hasta +2), las que están en desventaja lo pierden y las de tipos afines se refuerzan entre sí.

### 🎴 Cartas, rarezas y áreas
- El **coste** (1 a 3) decide la rareza: 🥉 bronce, 🥈 plata y 🥇 oro. Los 21 legendarios y singulares (las aves, los perros, los Regis, Mewtwo, Mew, Lugia, Rayquaza...) llevan un marco holográfico 🌈.
- Hay **45 áreas de influencia** distintas, agrupadas en 5 familias según el tipo. Las cartas más caras alcanzan más casillas.
- **Evolucionar nunca te deja peor:** una evolución siempre tiene más poder, al menos el mismo coste y un área igual o mayor que su forma anterior.

### 🧬 Evoluciones
Juega una segunda copia de un Pokémon sobre el que ya tienes en el tablero y **evoluciona** sin pagar peones. Una animación de siluetas, como en los juegos clásicos, transforma la carta.

- **Bebés:** Pichu, Cleffa, Igglybuff, Togepi, Tyrogue... son cartas de coste 1 que evolucionan hacia delante (Pichu → Pikachu → Raichu). No hay evoluciones hacia atrás.
- **Varias formas:** Eevee (5 formas), Tyrogue, Gloom, Poliwhirl, Slowpoke, Wurmple, Nincada y Clamperl pueden evolucionar a más de una. Al jugar la segunda copia aparece un panel y **tú eliges la forma**.

### 🧪 Habilidades
Se ejecutan al jugar la carta. Diez tipos distintos:

| Habilidad | Efecto |
|---|---|
| 🚩 Estandarte | Sube el poder de tus cartas dentro de su área |
| 🥀 Debilitar | Baja el poder de las cartas rivales de su área (a 0, se destruyen) |
| 🎖️ Comandante | Sube a todas tus demás cartas de su fila |
| 💥 Ráfaga | Baja a **todas** las cartas rivales de su fila |
| 🎶 Himno | Sube a **todas** tus demás cartas del tablero |
| ☠️ Calamidad | Baja a **todas** las cartas rivales del tablero |
| ⚡ Golpe certero | Cae sobre la carta rival más fuerte |
| 🩸 Drenar | Como el golpe, y roba ese poder |
| 😤 Furia | Crece por cada carta tuya en el tablero |
| 🪞 Transformación | **Ditto** se convierte en la carta del tablero que elijas |

Las evoluciones finales de las líneas de tres etapas y los 21 legendarios y singulares tienen habilidades a medida, las más potentes del juego.

<br>

## 🗂️ Tu colección

<table>
<tr>
<td width="50%">

### 🎁 Premios
Cada **victoria** te da una carta: la probabilidad depende de su coste y de lo que ya tengas, y una *garantía anti mala suerte* asegura que, tarde o temprano, caiga una carta poco común. **La IA escala contigo:** al principio es más torpe y mejora a medida que completas la Pokédex.

### 🔨 Constructor de mazos
Un mazo lleva **15 cartas** (7 de coste 1, 5 de coste 2 y 3 de coste 3) y **como máximo 2 copias iguales**. En tu colección, en cambio, puedes tener todas las copias que quieras. **Con la sesión iniciada, tu mazo se guarda en tu cuenta** y lo tienes en cualquier dispositivo.

### 🔄 Tienda de trueque
Cambia tus cartas repetidas por las que te faltan. Los precios están en **euros (€)** y dependen del coste, el poder, el **área de influencia**, la habilidad y lo rara que es la carta. Puedes **elegir varias cartas, y varias copias de la misma**, en un solo cambio para aprovechar el valor de una carta cara. Cambiar siempre pierde un 20 % de valor, así que no se puede ganar dando vueltas.

</td>
<td width="50%">

<img src="docs/img/mazos.jpg" alt="Constructor de mazos con cartas de coste 3 y sus marcos dorados">

</td>
</tr>
</table>

<div align="center">
<img src="docs/img/tienda.jpg" alt="Tienda de trueque" width="560">
</div>

<br>

## 🌐 Multijugador online

- 🚪 **Salas con código** de 5 letras o **lobby público** de salas abiertas.
- 🎲 **Apuestas:** pacta cuántas cartas se juegan y, si ganas, **eliges las que se lleva el perdedor**. Se juega sin poder quedarte sin mazo.
- 👤 **Cuentas con correo y contraseña:** tu colección, tu mazo y tus estadísticas se guardan en la nube y las tienes en cualquier dispositivo.
- 🏷️ **Nombre de entrenador:** lo eliges **una sola vez** y queda ligado a tu cuenta para siempre (no se puede cambiar ni repetir el de otro). Lo garantizan las reglas de Firebase, no solo la pantalla.
- 🏆 **Ranking:** los 100 con más victorias, con su posición, victorias, empates y derrotas, la **Pokédex** (cartas que han tenido alguna vez) y los **euros gastados en trueques**.
- 🔌 **Funciona en redes difíciles:** si tu red cuelga los WebSockets, usa automáticamente el modo alternativo de *long polling*.
- 🛡️ **Sin servidor propio:** todo se apoya en Firebase y en las reglas de su base de datos ([`database.rules.json`](database.rules.json)).

<br>

## 📊 Estadísticas

Con la sesión iniciada, en **Cuenta** (debajo de *Cerrar sesión*) tienes un panel con tus números:

<div align="center">
<img src="docs/img/estadisticas.jpg" alt="Panel de estadísticas con victorias, rachas, partidas destacadas y Pokémon más utilizado" width="420">
</div>

🎮 partidas · 📈 % de victorias · 🔥 rachas · 🥇 **victoria más abultada** y 🥀 **derrota más abultada** (con fecha) · ⭐ **Pokémon más utilizado** y podio · ✨ evoluciones · ➕➖ puntos · 🤖🌐 modalidades · 💰 apuestas · 📚 colección.

<br>

## 📱 Hecho para jugar desde el móvil

<div align="center">
<img src="docs/img/movil-menu.jpg" alt="Menú en el móvil" width="200">&nbsp;
<img src="docs/img/movil-partida.jpg" alt="Partida en el móvil" width="200">&nbsp;
<img src="docs/img/movil-mano.jpg" alt="Mano de cartas en el móvil" width="200">&nbsp;
<img src="docs/img/movil-estadisticas.jpg" alt="Estadísticas en el móvil" width="200">
</div>

- 👆 Arrastra las cartas con el dedo, con zonas táctiles de al menos 44 px.
- ⚡ Arranque en **medio segundo** incluso con CPU lenta: la Pokédex va embebida (sin descargar nada) y Firebase se carga solo cuando hace falta.
- 🎞️ Animaciones ligeras, que se desactivan con «reducir movimiento».
- 🕶️ Respeta las zonas seguras y funciona en horizontal.
- ↩️ En la app Android, el botón **atrás** del móvil retrocede de pantalla en lugar de cerrar la aplicación (en el menú principal hay que pulsarlo dos veces para salir).

## 📋 Tablas de cartas

Datos calculados directamente con el código del juego (`src/game/pokemonCards.ts` y `src/game/drops.ts`) sobre las **386 cartas**. Si cambias las habilidades o los premios, hay que regenerarlas.

<details>
<summary><b>☠️ Cartas con debuff al rival (69 de 386)</b></summary>

**69 de 386 cartas (17,9 %)** tienen una habilidad que quita poder a las cartas del rival al jugarlas. En todos los casos, una carta que llega a 0 de poder se destruye.

| Debuff | Qué hace | Cartas |
|---|---|---:|
| 🥀 Debilitar | Resta poder a las cartas rivales dentro de su área de influencia | 19 |
| 💥 Ráfaga | Resta poder a **todas** las cartas rivales de su fila, estén donde estén | 16 |
| ⚡ Golpe certero | Resta poder a la carta rival más fuerte del tablero | 15 |
| 🩸 Drenar | Como el golpe certero, y la propia carta gana ese mismo poder | 12 |
| ☠️ Calamidad | Resta poder a **todas** las cartas rivales del tablero | 7 |

#### 🥀 Debilitar (19)

Resta poder a las cartas rivales dentro de su área de influencia.

| Poder que resta | Cartas |
|:---:|---|
| **-3** | Muk `#89` |
| **-2** | Arbok `#24`, Golbat `#42`, Haunter `#93`, Weezing `#110`, Misdreavus `#200`, Swalot `#317`, Seviper `#336`, Claydol `#344`, Banette `#354`, Dusclops `#356` |
| **-1** | Ariados `#168`, Murkrow `#198`, Sneasel `#215`, Magcargo `#219`, Sableye `#302`, Cacturne `#332`, Absol `#359`, Glalie `#362` |

#### 💥 Ráfaga (16)

Resta poder a **todas** las cartas rivales de su fila, estén donde estén.

| Poder que resta | Cartas |
|:---:|---|
| **-3** | Articuno `#144`, Suicune `#245`, Regice `#378` |
| **-2** | Charizard `#6`, Typhlosion `#157`, Ampharos `#181`, Scizor `#212`, Swampert `#260`, Armaldo `#348` |
| **-1** | Pidgeot `#18`, Octillery `#224`, Donphan `#232`, Beautifly `#267`, Swellow `#277`, Pelipper `#279`, Exploud `#295` |

#### ⚡ Golpe certero (15)

Resta poder a la carta rival más fuerte del tablero.

| Poder que resta | Cartas |
|:---:|---|
| **-4** | Zapdos `#145`, Raikou `#243`, Groudon `#383` |
| **-3** | Blastoise `#9`, Nidoking `#34`, Feraligatr `#160`, Kingdra `#230`, Regirock `#377` |
| **-2** | Beedrill `#15`, Steelix `#208`, Dustox `#269` |
| **-1** | Sharpedo `#319`, Camerupt `#323`, Crawdaunt `#342`, Huntail `#367` |

#### 🩸 Drenar (12)

Como el golpe certero, y la propia carta gana ese mismo poder.

| Poder que resta | Cartas |
|:---:|---|
| **-4** | Moltres `#146`, Entei `#244`, Rayquaza `#384` |
| **-3** | Gengar `#94`, Tyranitar `#248`, Metagross `#376`, Latios `#381` |
| **-2** | Nidoqueen `#31`, Victreebel `#71`, Crobat `#169`, Shiftry `#275`, Cradily `#346` |

#### ☠️ Calamidad (7)

Resta poder a **todas** las cartas rivales del tablero.

| Poder que resta | Cartas |
|:---:|---|
| **-2** | Mewtwo `#150`, Lugia `#249`, Kyogre `#382` |
| **-1** | Vileplume `#45`, Politoed `#186`, Houndoom `#229`, Walrein `#365` |

> Ditto no cuenta como carta con debuff, pero al transformarse copia la habilidad de la carta que elijas y puede lanzar cualquiera de estas.

</details>

<details>
<summary><b>🎁 Probabilidad de premio de cada carta (386)</b></summary>

Cada **victoria** da una carta. Primero se sortea el **coste** y después una carta de ese coste:

| Coste | Probabilidad del coste | Cartas de ese coste | Reparto medio por carta |
|:---:|---:|---:|---:|
| 1 | 70 % | 151 | 0,464 % |
| 2 | 25 % | 148 | 0,169 % |
| 3 | 5 % | 87 | 0,057 % |

Dentro de cada coste, las cartas más potentes o legendarias llevan un multiplicador que las hace más raras (por ejemplo, Mewtwo, Kyogre, Groudon, Rayquaza y Deoxys valen 0,1; Porygon, 2). La tabla muestra la probabilidad de cada carta en un premio normal.

- **Las cartas que aún no tienes salen ×1,5 más a menudo** que las que ya tienes, para que la colección avance. La tabla es la de quien las tiene todas o no tiene ninguna; con una colección a medias, las tuyas bajan un poco y las que te faltan suben.
- **Garantía anti mala suerte:** cada victoria sin carta de coste 2 o 3 suma 1 punto (cada derrota suma 0,5 y cada empate 0,25). Al llegar a **5** puntos, la siguiente carta es de coste 2 o 3 seguro; al llegar a **15**, de coste 3 seguro. En ese caso las probabilidades se reparten solo entre esas cartas.

| Nº | Carta | Coste | Probabilidad |
|---:|---|:---:|---:|
| 1 | Bulbasaur | 1 | 0,471 % |
| 2 | Ivysaur | 2 | 0,168 % |
| 3 | Venusaur | 3 | 0,074 % |
| 4 | Charmander | 1 | 0,471 % |
| 5 | Charmeleon | 2 | 0,168 % |
| 6 | Charizard | 3 | 0,074 % |
| 7 | Squirtle | 1 | 0,471 % |
| 8 | Wartortle | 2 | 0,168 % |
| 9 | Blastoise | 3 | 0,074 % |
| 10 | Caterpie | 1 | 0,471 % |
| 11 | Metapod | 1 | 0,471 % |
| 12 | Butterfree | 2 | 0,168 % |
| 13 | Weedle | 1 | 0,471 % |
| 14 | Kakuna | 1 | 0,471 % |
| 15 | Beedrill | 2 | 0,168 % |
| 16 | Pidgey | 1 | 0,471 % |
| 17 | Pidgeotto | 1 | 0,471 % |
| 18 | Pidgeot | 2 | 0,168 % |
| 19 | Rattata | 1 | 0,471 % |
| 20 | Raticate | 2 | 0,168 % |
| 21 | Spearow | 1 | 0,471 % |
| 22 | Fearow | 2 | 0,168 % |
| 23 | Ekans | 1 | 0,471 % |
| 24 | Arbok | 2 | 0,168 % |
| 25 | Pikachu | 1 | 0,471 % |
| 26 | Raichu | 2 | 0,168 % |
| 27 | Sandshrew | 1 | 0,471 % |
| 28 | Sandslash | 2 | 0,168 % |
| 29 | Nidoran ♀ | 1 | 0,471 % |
| 30 | Nidorina | 1 | 0,471 % |
| 31 | Nidoqueen | 3 | 0,074 % |
| 32 | Nidoran ♂ | 1 | 0,471 % |
| 33 | Nidorino | 1 | 0,471 % |
| 34 | Nidoking | 3 | 0,074 % |
| 35 | Clefairy | 1 | 0,471 % |
| 36 | Clefable | 2 | 0,168 % |
| 37 | Vulpix | 1 | 0,471 % |
| 38 | Ninetales | 3 | 0,074 % |
| 39 | Jigglypuff | 1 | 0,471 % |
| 40 | Wigglytuff | 2 | 0,168 % |
| 41 | Zubat | 1 | 0,471 % |
| 42 | Golbat | 2 | 0,168 % |
| 43 | Oddish | 1 | 0,471 % |
| 44 | Gloom | 2 | 0,168 % |
| 45 | Vileplume | 2 | 0,168 % |
| 46 | Paras | 1 | 0,471 % |
| 47 | Parasect | 2 | 0,168 % |
| 48 | Venonat | 1 | 0,471 % |
| 49 | Venomoth | 2 | 0,168 % |
| 50 | Diglett | 1 | 0,471 % |
| 51 | Dugtrio | 2 | 0,168 % |
| 52 | Meowth | 1 | 0,471 % |
| 53 | Persian | 2 | 0,168 % |
| 54 | Psyduck | 1 | 0,471 % |
| 55 | Golduck | 3 | 0,074 % |
| 56 | Mankey | 1 | 0,471 % |
| 57 | Primeape | 2 | 0,168 % |
| 58 | Growlithe | 1 | 0,471 % |
| 59 | Arcanine | 3 | 0,074 % |
| 60 | Poliwag | 1 | 0,471 % |
| 61 | Poliwhirl | 2 | 0,168 % |
| 62 | Poliwrath | 3 | 0,074 % |
| 63 | Abra | 1 | 0,471 % |
| 64 | Kadabra | 2 | 0,168 % |
| 65 | Alakazam | 3 | 0,074 % |
| 66 | Machop | 1 | 0,471 % |
| 67 | Machoke | 2 | 0,168 % |
| 68 | Machamp | 3 | 0,074 % |
| 69 | Bellsprout | 1 | 0,471 % |
| 70 | Weepinbell | 2 | 0,168 % |
| 71 | Victreebel | 2 | 0,168 % |
| 72 | Tentacool | 1 | 0,471 % |
| 73 | Tentacruel | 3 | 0,074 % |
| 74 | Geodude | 1 | 0,471 % |
| 75 | Graveler | 2 | 0,168 % |
| 76 | Golem | 3 | 0,074 % |
| 77 | Ponyta | 2 | 0,168 % |
| 78 | Rapidash | 3 | 0,074 % |
| 79 | Slowpoke | 1 | 0,471 % |
| 80 | Slowbro | 2 | 0,168 % |
| 81 | Magnemite | 1 | 0,471 % |
| 82 | Magneton | 2 | 0,168 % |
| 83 | Farfetch'd | 1 | 0,471 % |
| 84 | Doduo | 1 | 0,471 % |
| 85 | Dodrio | 2 | 0,168 % |
| 86 | Seel | 1 | 0,471 % |
| 87 | Dewgong | 2 | 0,168 % |
| 88 | Grimer | 1 | 0,471 % |
| 89 | Muk | 3 | 0,074 % |
| 90 | Shellder | 1 | 0,471 % |
| 91 | Cloyster | 3 | 0,074 % |
| 92 | Gastly | 1 | 0,471 % |
| 93 | Haunter | 2 | 0,168 % |
| 94 | Gengar | 3 | 0,074 % |
| 95 | Onix | 2 | 0,168 % |
| 96 | Drowzee | 1 | 0,471 % |
| 97 | Hypno | 2 | 0,168 % |
| 98 | Krabby | 1 | 0,471 % |
| 99 | Kingler | 2 | 0,168 % |
| 100 | Voltorb | 1 | 0,471 % |
| 101 | Electrode | 2 | 0,168 % |
| 102 | Exeggcute | 1 | 0,471 % |
| 103 | Exeggutor | 3 | 0,074 % |
| 104 | Cubone | 1 | 0,471 % |
| 105 | Marowak | 2 | 0,168 % |
| 106 | Hitmonlee | 2 | 0,168 % |
| 107 | Hitmonchan | 2 | 0,168 % |
| 108 | Lickitung | 2 | 0,168 % |
| 109 | Koffing | 1 | 0,471 % |
| 110 | Weezing | 2 | 0,168 % |
| 111 | Rhyhorn | 1 | 0,471 % |
| 112 | Rhydon | 2 | 0,168 % |
| 113 | Chansey | 2 | 0,168 % |
| 114 | Tangela | 2 | 0,168 % |
| 115 | Kangaskhan | 2 | 0,168 % |
| 116 | Horsea | 1 | 0,471 % |
| 117 | Seadra | 2 | 0,168 % |
| 118 | Goldeen | 1 | 0,471 % |
| 119 | Seaking | 2 | 0,168 % |
| 120 | Staryu | 1 | 0,471 % |
| 121 | Starmie | 3 | 0,074 % |
| 122 | Mr. Mime | 2 | 0,168 % |
| 123 | Scyther | 3 | 0,074 % |
| 124 | Jynx | 2 | 0,168 % |
| 125 | Electabuzz | 2 | 0,168 % |
| 126 | Magmar | 3 | 0,074 % |
| 127 | Pinsir | 3 | 0,074 % |
| 128 | Tauros | 2 | 0,168 % |
| 129 | Magikarp | 1 | 0,471 % |
| 130 | Gyarados | 3 | 0,074 % |
| 131 | Lapras | 3 | 0,074 % |
| 132 | Ditto | 1 | 0,471 % |
| 133 | Eevee | 1 | 0,471 % |
| 134 | Vaporeon | 3 | 0,074 % |
| 135 | Jolteon | 3 | 0,074 % |
| 136 | Flareon | 3 | 0,074 % |
| 137 | Porygon | 2 | 0,336 % |
| 138 | Omanyte | 1 | 0,471 % |
| 139 | Omastar | 3 | 0,074 % |
| 140 | Kabuto | 1 | 0,471 % |
| 141 | Kabutops | 3 | 0,074 % |
| 142 | Aerodactyl | 3 | 0,074 % |
| 143 | Snorlax | 3 | 0,074 % |
| 144 | Articuno | 3 | 0,022 % |
| 145 | Zapdos | 3 | 0,022 % |
| 146 | Moltres | 3 | 0,022 % |
| 147 | Dratini | 1 | 0,283 % |
| 148 | Dragonair | 2 | 0,168 % |
| 149 | Dragonite | 3 | 0,030 % |
| 150 | Mewtwo | 3 | 0,007 % |
| 151 | Mew | 3 | 0,011 % |
| 152 | Chikorita | 1 | 0,471 % |
| 153 | Bayleef | 2 | 0,168 % |
| 154 | Meganium | 3 | 0,074 % |
| 155 | Cyndaquil | 1 | 0,471 % |
| 156 | Quilava | 2 | 0,168 % |
| 157 | Typhlosion | 3 | 0,074 % |
| 158 | Totodile | 1 | 0,471 % |
| 159 | Croconaw | 2 | 0,168 % |
| 160 | Feraligatr | 3 | 0,074 % |
| 161 | Sentret | 1 | 0,471 % |
| 162 | Furret | 2 | 0,168 % |
| 163 | Hoothoot | 1 | 0,471 % |
| 164 | Noctowl | 2 | 0,168 % |
| 165 | Ledyba | 1 | 0,471 % |
| 166 | Ledian | 2 | 0,168 % |
| 167 | Spinarak | 1 | 0,471 % |
| 168 | Ariados | 2 | 0,168 % |
| 169 | Crobat | 3 | 0,074 % |
| 170 | Chinchou | 1 | 0,471 % |
| 171 | Lanturn | 2 | 0,168 % |
| 172 | Pichu | 1 | 0,471 % |
| 173 | Cleffa | 1 | 0,471 % |
| 174 | Igglybuff | 1 | 0,471 % |
| 175 | Togepi | 1 | 0,471 % |
| 176 | Togetic | 2 | 0,168 % |
| 177 | Natu | 1 | 0,471 % |
| 178 | Xatu | 2 | 0,168 % |
| 179 | Mareep | 1 | 0,471 % |
| 180 | Flaaffy | 1 | 0,471 % |
| 181 | Ampharos | 3 | 0,074 % |
| 182 | Bellossom | 2 | 0,168 % |
| 183 | Marill | 1 | 0,471 % |
| 184 | Azumarill | 2 | 0,168 % |
| 185 | Sudowoodo | 2 | 0,168 % |
| 186 | Politoed | 3 | 0,074 % |
| 187 | Hoppip | 1 | 0,471 % |
| 188 | Skiploom | 1 | 0,471 % |
| 189 | Jumpluff | 2 | 0,168 % |
| 190 | Aipom | 1 | 0,471 % |
| 191 | Sunkern | 1 | 0,471 % |
| 192 | Sunflora | 2 | 0,168 % |
| 193 | Yanma | 2 | 0,168 % |
| 194 | Wooper | 1 | 0,471 % |
| 195 | Quagsire | 2 | 0,168 % |
| 196 | Espeon | 3 | 0,074 % |
| 197 | Umbreon | 3 | 0,074 % |
| 198 | Murkrow | 2 | 0,168 % |
| 199 | Slowking | 2 | 0,168 % |
| 200 | Misdreavus | 2 | 0,168 % |
| 201 | Unown | 1 | 0,471 % |
| 202 | Wobbuffet | 2 | 0,168 % |
| 203 | Girafarig | 2 | 0,168 % |
| 204 | Pineco | 1 | 0,471 % |
| 205 | Forretress | 2 | 0,168 % |
| 206 | Dunsparce | 2 | 0,168 % |
| 207 | Gligar | 2 | 0,168 % |
| 208 | Steelix | 3 | 0,074 % |
| 209 | Snubbull | 1 | 0,471 % |
| 210 | Granbull | 2 | 0,168 % |
| 211 | Qwilfish | 2 | 0,168 % |
| 212 | Scizor | 3 | 0,074 % |
| 213 | Shuckle | 3 | 0,074 % |
| 214 | Heracross | 3 | 0,074 % |
| 215 | Sneasel | 2 | 0,168 % |
| 216 | Teddiursa | 1 | 0,471 % |
| 217 | Ursaring | 3 | 0,074 % |
| 218 | Slugma | 1 | 0,471 % |
| 219 | Magcargo | 2 | 0,168 % |
| 220 | Swinub | 1 | 0,471 % |
| 221 | Piloswine | 2 | 0,168 % |
| 222 | Corsola | 2 | 0,168 % |
| 223 | Remoraid | 1 | 0,471 % |
| 224 | Octillery | 2 | 0,168 % |
| 225 | Delibird | 1 | 0,471 % |
| 226 | Mantine | 2 | 0,168 % |
| 227 | Skarmory | 2 | 0,168 % |
| 228 | Houndour | 1 | 0,471 % |
| 229 | Houndoom | 3 | 0,074 % |
| 230 | Kingdra | 3 | 0,074 % |
| 231 | Phanpy | 1 | 0,471 % |
| 232 | Donphan | 3 | 0,074 % |
| 233 | Porygon2 | 3 | 0,074 % |
| 234 | Stantler | 2 | 0,168 % |
| 235 | Smeargle | 1 | 0,471 % |
| 236 | Tyrogue | 1 | 0,471 % |
| 237 | Hitmontop | 2 | 0,168 % |
| 238 | Smoochum | 1 | 0,471 % |
| 239 | Elekid | 1 | 0,471 % |
| 240 | Magby | 1 | 0,471 % |
| 241 | Miltank | 2 | 0,168 % |
| 242 | Blissey | 3 | 0,074 % |
| 243 | Raikou | 3 | 0,022 % |
| 244 | Entei | 3 | 0,022 % |
| 245 | Suicune | 3 | 0,022 % |
| 246 | Larvitar | 1 | 0,283 % |
| 247 | Pupitar | 2 | 0,168 % |
| 248 | Tyranitar | 3 | 0,030 % |
| 249 | Lugia | 3 | 0,011 % |
| 250 | Ho-Oh | 3 | 0,011 % |
| 251 | Celebi | 3 | 0,011 % |
| 252 | Treecko | 1 | 0,471 % |
| 253 | Grovyle | 2 | 0,168 % |
| 254 | Sceptile | 3 | 0,074 % |
| 255 | Torchic | 1 | 0,471 % |
| 256 | Combusken | 2 | 0,168 % |
| 257 | Blaziken | 3 | 0,074 % |
| 258 | Mudkip | 1 | 0,471 % |
| 259 | Marshtomp | 2 | 0,168 % |
| 260 | Swampert | 3 | 0,074 % |
| 261 | Poochyena | 1 | 0,471 % |
| 262 | Mightyena | 2 | 0,168 % |
| 263 | Zigzagoon | 1 | 0,471 % |
| 264 | Linoone | 2 | 0,168 % |
| 265 | Wurmple | 1 | 0,471 % |
| 266 | Silcoon | 1 | 0,471 % |
| 267 | Beautifly | 2 | 0,168 % |
| 268 | Cascoon | 1 | 0,471 % |
| 269 | Dustox | 2 | 0,168 % |
| 270 | Lotad | 1 | 0,471 % |
| 271 | Lombre | 1 | 0,471 % |
| 272 | Ludicolo | 2 | 0,168 % |
| 273 | Seedot | 1 | 0,471 % |
| 274 | Nuzleaf | 1 | 0,471 % |
| 275 | Shiftry | 2 | 0,168 % |
| 276 | Taillow | 1 | 0,471 % |
| 277 | Swellow | 2 | 0,168 % |
| 278 | Wingull | 1 | 0,471 % |
| 279 | Pelipper | 2 | 0,168 % |
| 280 | Ralts | 1 | 0,471 % |
| 281 | Kirlia | 1 | 0,471 % |
| 282 | Gardevoir | 3 | 0,074 % |
| 283 | Surskit | 1 | 0,471 % |
| 284 | Masquerain | 2 | 0,168 % |
| 285 | Shroomish | 1 | 0,471 % |
| 286 | Breloom | 2 | 0,168 % |
| 287 | Slakoth | 1 | 0,471 % |
| 288 | Vigoroth | 2 | 0,168 % |
| 289 | Slaking | 3 | 0,030 % |
| 290 | Nincada | 1 | 0,471 % |
| 291 | Ninjask | 2 | 0,168 % |
| 292 | Shedinja | 1 | 0,283 % |
| 293 | Whismur | 1 | 0,471 % |
| 294 | Loudred | 1 | 0,471 % |
| 295 | Exploud | 2 | 0,168 % |
| 296 | Makuhita | 1 | 0,471 % |
| 297 | Hariyama | 2 | 0,168 % |
| 298 | Azurill | 1 | 0,471 % |
| 299 | Nosepass | 1 | 0,471 % |
| 300 | Skitty | 1 | 0,471 % |
| 301 | Delcatty | 2 | 0,168 % |
| 302 | Sableye | 2 | 0,168 % |
| 303 | Mawile | 2 | 0,168 % |
| 304 | Aron | 1 | 0,471 % |
| 305 | Lairon | 2 | 0,168 % |
| 306 | Aggron | 3 | 0,074 % |
| 307 | Meditite | 1 | 0,471 % |
| 308 | Medicham | 2 | 0,168 % |
| 309 | Electrike | 1 | 0,471 % |
| 310 | Manectric | 2 | 0,168 % |
| 311 | Plusle | 2 | 0,168 % |
| 312 | Minun | 2 | 0,168 % |
| 313 | Volbeat | 2 | 0,168 % |
| 314 | Illumise | 2 | 0,168 % |
| 315 | Roselia | 2 | 0,168 % |
| 316 | Gulpin | 1 | 0,471 % |
| 317 | Swalot | 2 | 0,168 % |
| 318 | Carvanha | 1 | 0,471 % |
| 319 | Sharpedo | 2 | 0,168 % |
| 320 | Wailmer | 2 | 0,168 % |
| 321 | Wailord | 3 | 0,074 % |
| 322 | Numel | 1 | 0,471 % |
| 323 | Camerupt | 2 | 0,168 % |
| 324 | Torkoal | 2 | 0,168 % |
| 325 | Spoink | 1 | 0,471 % |
| 326 | Grumpig | 2 | 0,168 % |
| 327 | Spinda | 1 | 0,471 % |
| 328 | Trapinch | 1 | 0,471 % |
| 329 | Vibrava | 1 | 0,283 % |
| 330 | Flygon | 3 | 0,074 % |
| 331 | Cacnea | 1 | 0,471 % |
| 332 | Cacturne | 2 | 0,168 % |
| 333 | Swablu | 1 | 0,471 % |
| 334 | Altaria | 2 | 0,168 % |
| 335 | Zangoose | 2 | 0,168 % |
| 336 | Seviper | 2 | 0,168 % |
| 337 | Lunatone | 2 | 0,168 % |
| 338 | Solrock | 2 | 0,168 % |
| 339 | Barboach | 1 | 0,471 % |
| 340 | Whiscash | 2 | 0,168 % |
| 341 | Corphish | 1 | 0,471 % |
| 342 | Crawdaunt | 2 | 0,168 % |
| 343 | Baltoy | 1 | 0,471 % |
| 344 | Claydol | 3 | 0,074 % |
| 345 | Lileep | 1 | 0,471 % |
| 346 | Cradily | 3 | 0,074 % |
| 347 | Anorith | 1 | 0,471 % |
| 348 | Armaldo | 3 | 0,074 % |
| 349 | Feebas | 1 | 0,471 % |
| 350 | Milotic | 3 | 0,074 % |
| 351 | Castform | 2 | 0,168 % |
| 352 | Kecleon | 2 | 0,168 % |
| 353 | Shuppet | 1 | 0,471 % |
| 354 | Banette | 2 | 0,168 % |
| 355 | Duskull | 1 | 0,471 % |
| 356 | Dusclops | 2 | 0,168 % |
| 357 | Tropius | 2 | 0,168 % |
| 358 | Chimecho | 2 | 0,168 % |
| 359 | Absol | 2 | 0,168 % |
| 360 | Wynaut | 1 | 0,471 % |
| 361 | Snorunt | 1 | 0,471 % |
| 362 | Glalie | 2 | 0,168 % |
| 363 | Spheal | 1 | 0,471 % |
| 364 | Sealeo | 2 | 0,168 % |
| 365 | Walrein | 3 | 0,074 % |
| 366 | Clamperl | 1 | 0,471 % |
| 367 | Huntail | 2 | 0,168 % |
| 368 | Gorebyss | 2 | 0,168 % |
| 369 | Relicanth | 2 | 0,168 % |
| 370 | Luvdisc | 1 | 0,471 % |
| 371 | Bagon | 1 | 0,283 % |
| 372 | Shelgon | 2 | 0,168 % |
| 373 | Salamence | 3 | 0,030 % |
| 374 | Beldum | 1 | 0,283 % |
| 375 | Metang | 2 | 0,168 % |
| 376 | Metagross | 3 | 0,030 % |
| 377 | Regirock | 3 | 0,022 % |
| 378 | Regice | 3 | 0,022 % |
| 379 | Registeel | 3 | 0,022 % |
| 380 | Latias | 3 | 0,019 % |
| 381 | Latios | 3 | 0,019 % |
| 382 | Kyogre | 3 | 0,007 % |
| 383 | Groudon | 3 | 0,007 % |
| 384 | Rayquaza | 3 | 0,007 % |
| 385 | Jirachi | 3 | 0,011 % |
| 386 | Deoxys | 3 | 0,007 % |

</details>

<br>

## 🚀 Empezar

Necesitas **Node.js 22.18 o superior**.

```bash
git clone https://github.com/AnomDev/sangre-de-kanto.git
cd sangre-de-kanto
npm ci
npm run dev
```

Abre la dirección que indica Vite. **El modo contra la IA, el constructor de mazos y la tienda funcionan ya, sin configurar nada y sin conexión.** Para el multijugador y las cuentas hace falta un proyecto de Firebase (siguiente apartado).

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compila a `dist/` (rutas relativas: sirve en cualquier sitio) |
| `npm run android:sync` | Compila el juego y lo copia al proyecto Android (ver más abajo) |
| `npm run preview` | Sirve lo compilado |
| `npm run typecheck` | Comprueba los tipos |
| `npm test` | Todas las pruebas automáticas |

<details>
<summary><b>🔥 Configurar Firebase (multijugador y cuentas)</b></summary>

<br>

1. Crea un proyecto en la [consola de Firebase](https://console.firebase.google.com/) y añade una **aplicación web**.
2. En **Authentication → Método de acceso**, activa **Correo electrónico/contraseña** (deja desactivado el vínculo por correo).
3. En **Realtime Database**, crea la base de datos y, en la pestaña **Reglas**, publica el contenido de [`database.rules.json`](database.rules.json).
4. Copia `.env.example` como `.env` y rellena las siete variables `VITE_FIREBASE_*` con los datos de tu aplicación web.
5. Vuelve a ejecutar `npm run dev` (o `npm run build`): las variables se incorporan al compilar.

> 🔑 Estas claves **no son secretos**: identifican el proyecto pero no lo protegen. Lo que protege los datos son las reglas de la base de datos. Aun así, `.env` está en `.gitignore` y no se sube al repositorio.

</details>

<details>
<summary><b>🌍 Publicarlo en Netlify</b></summary>

<br>

El repositorio incluye [`netlify.toml`](netlify.toml): conéctalo a Netlify y se compila solo en cada *push* a `main` (`npm run build`, carpeta `dist`).

Como el `.env` no se sube, define las siete variables `VITE_FIREBASE_*` en **Site configuration → Environment variables**. Sin ellas el juego se publica igualmente, pero sin cuentas ni multijugador.

</details>

<details>
<summary><b>📦 Crear la app Android (APK)</b></summary>

<br>

El juego se empaqueta con [Capacitor](https://capacitorjs.com/): la carpeta [`android/`](android) es un proyecto de Android Studio/Gradle que carga la compilación web dentro de la app. El identificador es `com.anomdev.sangrededragon` y el nombre que ve el usuario, **Sangre de Kanto**.

**Requisitos:** JDK 21 y el SDK de Android (plataforma 36 y *build-tools* 36). Indica la ruta del SDK en `android/local.properties` (`sdk.dir=...`, no se sube) o con `ANDROID_HOME`.

```bash
npm ci
npm run android:sync                      # compila la web y la copia a android/
cd android
./gradlew assembleRelease                # genera app/build/outputs/apk/release/app-release.apk
```

Para que el APK de *release* salga **firmado** (hace falta para poder instalarlo), crea tu propia clave y un `android/keystore.properties` con este formato. Ambos están en `.gitignore`: **nunca los subas**.

```bash
keytool -genkeypair -keystore android/mi-clave.keystore -alias sangre -keyalg RSA -keysize 2048 -validity 10000
```

```properties
# android/keystore.properties
storeFile=mi-clave.keystore
storePassword=...
keyAlias=sangre
keyPassword=...
```

- 🔁 **Actualizar:** sube `versionCode` y `versionName` en `android/app/build.gradle`, ejecuta `npm run android:sync` y vuelve a compilar. Una versión nueva solo se instala encima de la anterior si está firmada con **la misma clave**: guarda una copia de la tuya.
- 🎨 **Icono y pantalla de inicio:** salen de [`assets/`](assets) con `npx capacitor-assets generate --android`.
- 📥 **APK listos:** en [`releases/`](releases) está la última versión compilada. En el móvil hay que permitir «Instalar apps desconocidas» y puede aparecer un aviso de Play Protect, porque no se publica en Play Store.
- 🔑 La APK lleva dentro la configuración de Firebase del `.env` con el que se compiló (no son secretos; ver más arriba). Si compilas sin `.env`, la app funciona pero sin cuentas ni multijugador.

</details>

<br>

## 🧪 Pruebas

```bash
npm test                 # cientos de pruebas del motor, la IA, la nube, las reglas de Firebase y la interfaz
npm run test:navegador   # recorrido completo en un Chromium real (necesita Playwright)
npm run test:ditto       # Ditto y las evoluciones, en un navegador real
npm run capturas         # capturas de todas las pantallas, en escritorio y móvil
npm run balance          # simulador de balance de premios y dificultad
```

Las pruebas de navegador necesitan Playwright: `npm i -D playwright && npx playwright install chromium`. Compilan una copia del juego con un Firebase **inventado** y bloquean la red, así que no tocan tu proyecto.

Las reglas de Firebase también se prueban: un pequeño simulador ([`tests/fixtures/rules-engine.mjs`](tests/fixtures/rules-engine.mjs)) recorre crear sala, unirse, jugar y abandonar con colecciones distintas.

<br>

## 🧱 Estructura del proyecto

```text
src/
├── game/          motor puro en TypeScript (sin React ni DOM): reglas, IA, tipos, evoluciones,
│                  colección, premios, tienda, apuestas y estadísticas
├── components/    tablero, mano, menú, constructor de mazos, tienda, ajustes, cuenta y panel de KPIs
├── hooks/         partida, premios, colección, cuenta, animaciones y adaptación a pantallas
├── online/        multijugador con Firebase: salas, lobby, sincronización y cuentas
├── audio/         efectos sintetizados, gritos de los Pokémon y silencio
├── i18n/          idiomas: t(), diccionario inglés y selector (español / inglés)
├── services/      descarga de la Pokédex por red (ya no se usa al arrancar, sigue probada)
├── index.css      mesa, casillas y adaptación al tamaño
└── theme.css      marcos, rarezas, ambiente, menú y animaciones
scripts/           generador de los datos embebidos de la Pokédex
android/           proyecto Android (Capacitor) para generar el APK
assets/            icono y pantalla de inicio de la app Android
releases/          último APK compilado
tests/             pruebas automáticas, recorridos de navegador y utilidades
docs/              documentación técnica del diseño y capturas
database.rules.json  reglas de seguridad de Firebase Realtime Database
```

El motor (`src/game/`) no depende de la interfaz: se ejecuta directamente con Node, y por eso se puede probar y simular sin navegador.

📖 **Documentación técnica detallada** (reglas, balance, formato de datos en Firebase, decisiones de diseño): [`docs/DISENO.md`](docs/DISENO.md).

<br>

## ⚖️ Aviso legal

Sangre de Kanto es un **proyecto de aficionados, sin ánimo de lucro y sin relación con Nintendo, Game Freak, Creatures ni The Pokémon Company**. *Pokémon* y los nombres de los Pokémon son marcas de sus propietarios. Las ilustraciones se cargan desde el repositorio público de sprites de [PokéAPI](https://github.com/PokeAPI/sprites) y no se incluyen en este repositorio. La mecánica está inspirada en *Queen's Blood*, el minijuego de *Final Fantasy VII Rebirth*.

<div align="center">

<br>

**Hecho con ❤️ y muchas partidas**

</div>
