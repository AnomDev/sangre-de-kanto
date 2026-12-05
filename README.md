<div align="center">

# ⚔️ Sangre de Kanto 🃏

### Juego táctico de cartas por turnos con los **493 Pokémon** de Kanto, Johto, Hoenn y Sinnoh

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
| 🎴 **493 cartas** | Cada Pokémon de las cuatro primeras generaciones (Kanto, Johto, Hoenn y Sinnoh) es una carta con su coste, su poder, su tipo, su área de influencia y, a veces, una habilidad. |
| 🤖 **IA integrada** | Juega contra el ordenador **sin conexión a internet**: la IA es un algoritmo del propio juego, no un servicio externo. |
| 🌐 **Multijugador online** | Salas con código, lobby público y **apuestas de cartas**, sobre Firebase y sin servidor propio. |
| 🧬 **Evoluciones y Ditto** | Evoluciona a tus Pokémon en el tablero (y elige la forma de Eevee y compañía) y transforma a Ditto en cualquier carta. |
| 🎁 **Colección** | Cada victoria te da una carta y las partidas pueden darte **dinero**. Completa la Pokédex en **El Rastro** (cambiando cartas o pagando con tu dinero) y arma tu mazo. |
| 📦 **Sobre diario** | Cada 8 horas, con tu cuenta, puedes **cortar un sobre «Booster pack»** de 5 cartas deslizando el dedo por su borde. Las cartas poderosas se desvelan con su propia animación. |
| 📊 **Estadísticas** | Partidas, rachas, victoria más abultada, Pokémon más utilizado y mucho más. |
| 🌍 **Español e inglés** | Cambia de idioma en **Ajustes**, al instante y sin perder la partida. |
| 🏆 **Ranking** | Elige tu nombre de entrenador (una sola vez, para siempre) y compite por las victorias. |
| 🔊 **Sonido** | Efectos sintetizados y el grito de cada Pokémon, a un volumen bajo para que no tape nada. Se silencia con el botón del altavoz o con la tecla **M**. |
| 📱 **Hecho para el móvil** | Táctil, rápido y con zonas seguras: arrastra las cartas con el dedo. |
| 📦 **App Android (APK)** | Se empaqueta con Capacitor para instalarla en el móvil como una app más. Última versión: [`SangreDeKanto-1.0.0.apk`](https://github.com/AnomDev/sangre-de-kanto/releases/download/v1.0.0/SangreDeKanto-1.0.0.apk) (la APK es solo el instalador: el juego **se actualiza solo** al abrirlo con internet, [cómo funciona](docs/ACTUALIZACIONES.md)). |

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
- El **coste** (1 a 3) decide la rareza: 🥉 bronce, 🥈 plata y 🥇 oro. Los legendarios y singulares (las aves, los perros, los Regis, Mewtwo, Mew, Lugia, Rayquaza, Arceus...) llevan un marco holográfico 🌈.
- Hay **45 áreas de influencia** distintas, agrupadas en 5 familias según el tipo. Las cartas más caras alcanzan más casillas.
- **Evolucionar nunca te deja peor:** una evolución siempre tiene más poder, al menos el mismo coste y un área igual o mayor que su forma anterior.

### 🧬 Evoluciones
Juega una segunda copia de un Pokémon sobre el que ya tienes en el tablero y **evoluciona** sin pagar peones. Una animación de siluetas, como en los juegos clásicos, transforma la carta.

- **Bebés:** Pichu, Cleffa, Igglybuff, Togepi, Tyrogue... son cartas de coste 1 que evolucionan hacia delante (Pichu → Pikachu → Raichu). No hay evoluciones hacia atrás.
- **Varias formas:** Eevee (5 formas), Tyrogue, Gloom, Poliwhirl, Slowpoke, Wurmple, Nincada y Clamperl pueden evolucionar a más de una. Al jugar la segunda copia aparece un panel y **tú eliges la forma**.

### 🧪 Habilidades
Se ejecutan al jugar la carta. Quince tipos distintos:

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
| 🌀 Retroceso | **Mewtwo**: baja a tus propias cartas de las otras filas (handicap) |
| 🌟 Bendición | **Mew**: sube a tus cartas de las otras filas |
| 🌤️ Cielo despejado | **Rayquaza**: destruye tus cartas de las 3 columnas más cercanas a ti (handicap) |
| 🔥 Pacto del fénix | **Ho-Oh**: sacrifica tu carta más fuerte y entrega su casilla al rival (handicap) |
| 🌌 Génesis | **Arceus**: si vas perdiendo, reinicia el tablero (handicap) |

Las evoluciones finales de las líneas de tres etapas y los legendarios y singulares tienen habilidades a medida, las más potentes del juego.

### 👑 Cartas de élite

Cuatro cartas tienen **11 de poder** (las demás llegan a 8), pero su habilidad es **el precio de ese poder**: casi siempre te perjudica a ti.

| Carta | Poder | Handicap |
|---|:---:|---|
| 🧬 **Mewtwo** | 11 | Tus cartas de las **otras filas** pierden 1 de poder (a 0, se destruyen). Solo cabe una copia por mazo. |
| 🔥 **Ho-Oh** | 11 | Se **sacrifica tu carta más fuerte** del tablero y su casilla pasa a tu rival. |
| 🐉 **Rayquaza** | 11 | Se destruyen tus demás cartas de las **3 columnas más cercanas a ti**, las que se rellenan primero. |
| ✨ **Arceus** | 11 o 4 | Si al jugarla **vas perdiendo alguna fila**, **reinicia el tablero**: destruye todas las cartas de coste 2 o 3, tuyas y rivales, y se queda con 4. Si no, conserva su 11. |

Cuándo la juegas importa más que si la juegas: con el tablero vacío el handicap no cuesta nada, y con muchas cartas tuyas en mesa duele. **Mew** hace lo contrario (poder 3, pero sube el de tus cartas de las otras filas) y **Slaking** crece con tu ejército.

<br>

## 🗂️ Tu colección

<table>
<tr>
<td width="50%">

### 🎁 Premios
Cada **victoria** te da una carta: la probabilidad depende de su coste y de lo que ya tengas, y una *garantía anti mala suerte* asegura que, tarde o temprano, caiga una carta poco común. **La IA escala contigo:** al principio es más torpe y mejora a medida que completas la Pokédex.

### 📦 Sobre diario
Con la sesión iniciada, cada **8 horas** (con el reloj del servidor) puedes abrir un sobre de **5 cartas**. No se acumulan: si no lo abres, sigue habiendo uno solo esperando.

- **Se abre cortando:** desliza el dedo (o el ratón) en horizontal por el borde de arriba del sobre; una línea luminosa sigue al dedo y, al recorrer casi todo el ancho, el sobre se abre y salen las cartas. También hay un botón para abrirlo sin cortar.
- **Reglas de las cartas:** las cuatro primeras salen como un premio de victoria; la última tiene algo más de probabilidad de ser poderosa (coste 3, legendarias y singulares), sin que sea lo normal.
- **Cartas poderosas:** la carta tiembla y se ilumina con rayos, gira despacio, se desvela poco a poco y estalla con un anillo de luz y confeti.
- **Cuenta de pruebas:** la cuenta `admin` abre sobres sin esperar, para poder probar esta mecánica.

### 🔨 Constructor de mazos
Un mazo lleva **15 cartas** (7 de coste 1, 5 de coste 2 y 3 de coste 3) y **como máximo 2 copias iguales**. En tu colección, en cambio, puedes tener todas las copias que quieras. **Con la sesión iniciada, tu mazo se guarda en tu cuenta** y lo tienes en cualquier dispositivo.

### 🔄 El Rastro
Cambia tus cartas repetidas por las que te faltan, o págalas con el **dinero** que dan las partidas contra la IA (cuantos más movimientos y más diferencia de puntos al ganar, más dinero). Los precios están en **euros (€)** y dependen del coste, el poder, el **área de influencia**, la habilidad y lo rara que es la carta. Puedes **elegir varias cartas, y varias copias de la misma**, en un solo cambio para aprovechar el valor de una carta cara. Cambiar siempre pierde un 20 % de valor, así que no se puede ganar dando vueltas.

</td>
<td width="50%">

<img src="docs/img/mazos.jpg" alt="Constructor de mazos con cartas de coste 3 y sus marcos dorados">

</td>
</tr>
</table>

<div align="center">
<img src="docs/img/tienda.jpg" alt="El Rastro" width="560">
</div>

<br>

## 🌐 Multijugador online

- 🚪 **Salas con código** de 5 letras o **lobby público** de salas abiertas.
- 🎲 **Apuestas:** pacta cuántas cartas se juegan y, si ganas, **eliges las que se lleva el perdedor**. Se juega sin poder quedarte sin mazo.
- 👤 **Cuentas con correo y contraseña:** tu colección, tu mazo y tus estadísticas se guardan en la nube y las tienes en cualquier dispositivo.
- 🏷️ **Nombre de entrenador:** lo eliges **una sola vez** y queda ligado a tu cuenta para siempre (no se puede cambiar ni repetir el de otro). Lo garantizan las reglas de Firebase, no solo la pantalla.
- 🏆 **Ranking:** los 100 con más victorias, con su posición, victorias, empates y derrotas, la **Pokédex** (cartas que han tenido alguna vez) y los **euros gastados en El Rastro**. Si no estás entre los 100, tu fila sale en el último hueco con tu puesto real.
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

Datos calculados directamente con el código del juego (`src/game/pokemonCards.ts` y `src/game/drops.ts`) sobre las **493 cartas**. Si cambias las habilidades o los premios, hay que regenerarlas.

<details>
<summary><b>☠️ Cartas con debuff al rival (92 de 493)</b></summary>

**92 de 493 cartas (18,7 %)** tienen una habilidad que quita poder a las cartas del rival al jugarlas. En todos los casos, una carta que llega a 0 de poder se destruye.

| Debuff | Qué hace | Cartas |
|---|---|---:|
| 🥀 Debilitar | Resta poder a las cartas rivales dentro de su área de influencia | 26 |
| 💥 Ráfaga | Resta poder a **todas** las cartas rivales de su fila, estén donde estén | 20 |
| ⚡ Golpe certero | Resta poder a la carta rival más fuerte del tablero | 22 |
| 🩸 Drenar | Como el golpe certero, y la propia carta gana ese mismo poder | 15 |
| ☠️ Calamidad | Resta poder a **todas** las cartas rivales del tablero | 9 |

#### 🥀 Debilitar (26)

Resta poder a las cartas rivales dentro de su área de influencia.

| Poder que resta | Cartas |
|:---:|---|
| **-3** | Muk `#89`, Drifblim `#426`, Mismagius `#429`, Drapion `#452` |
| **-2** | Arbok `#24`, Golbat `#42`, Haunter `#93`, Weezing `#110`, Misdreavus `#200`, Swalot `#317`, Seviper `#336`, Claydol `#344`, Banette `#354`, Dusclops `#356`, Honchkrow `#430`, Skuntank `#435`, Spiritomb `#442`, Toxicroak `#454` |
| **-1** | Ariados `#168`, Murkrow `#198`, Sneasel `#215`, Magcargo `#219`, Sableye `#302`, Cacturne `#332`, Absol `#359`, Glalie `#362` |

#### 💥 Ráfaga (20)

Resta poder a **todas** las cartas rivales de su fila, estén donde estén.

| Poder que resta | Cartas |
|:---:|---|
| **-3** | Articuno `#144`, Suicune `#245`, Regice `#378`, Palkia `#484` |
| **-2** | Charizard `#6`, Typhlosion `#157`, Ampharos `#181`, Scizor `#212`, Swampert `#260`, Armaldo `#348`, Luxray `#405`, Rhyperior `#464`, Electivire `#466` |
| **-1** | Pidgeot `#18`, Octillery `#224`, Donphan `#232`, Beautifly `#267`, Swellow `#277`, Pelipper `#279`, Exploud `#295` |

#### ⚡ Golpe certero (22)

Resta poder a la carta rival más fuerte del tablero.

| Poder que resta | Cartas |
|:---:|---|
| **-4** | Zapdos `#145`, Raikou `#243`, Groudon `#383`, Dialga `#483` |
| **-3** | Blastoise `#9`, Nidoking `#34`, Feraligatr `#160`, Kingdra `#230`, Regirock `#377`, Garchomp `#445`, Azelf `#482` |
| **-2** | Beedrill `#15`, Steelix `#208`, Dustox `#269`, Empoleon `#395`, Weavile `#461`, Magmortar `#467`, Gallade `#475` |
| **-1** | Sharpedo `#319`, Camerupt `#323`, Crawdaunt `#342`, Huntail `#367` |

#### 🩸 Drenar (15)

Como el golpe certero, y la propia carta gana ese mismo poder.

| Poder que resta | Cartas |
|:---:|---|
| **-4** | Moltres `#146`, Entei `#244` |
| **-3** | Gengar `#94`, Tyranitar `#248`, Metagross `#376`, Latios `#381`, Heatran `#485`, Darkrai `#491` |
| **-2** | Nidoqueen `#31`, Victreebel `#71`, Crobat `#169`, Shiftry `#275`, Cradily `#346`, Porygon-Z `#474`, Dusknoir `#477` |

#### ☠️ Calamidad (9)

Resta poder a **todas** las cartas rivales del tablero.

| Poder que resta | Cartas |
|:---:|---|
| **-2** | Lugia `#249`, Kyogre `#382`, Giratina `#487` |
| **-1** | Vileplume `#45`, Politoed `#186`, Houndoom `#229`, Walrein `#365`, Roserade `#407`, Magnezone `#462` |

> Ditto no cuenta como carta con debuff, pero al transformarse copia la habilidad de la carta que elijas y puede lanzar cualquiera de estas.

</details>

<details>
<summary><b>🎁 Probabilidad de premio de cada carta (493)</b></summary>

Cada **victoria** da una carta. Primero se sortea el **coste** y después una carta de ese coste:

| Coste | Probabilidad del coste | Cartas de ese coste | Reparto medio por carta |
|:---:|---:|---:|---:|
| 1 | 70 % | 186 | 0,376 % |
| 2 | 25 % | 174 | 0,144 % |
| 3 | 5 % | 133 | 0,038 % |

Dentro de cada coste, las cartas más potentes o legendarias llevan un multiplicador que las hace más raras (por ejemplo, Mewtwo, Kyogre, Groudon, Rayquaza y Deoxys valen 0,1; Porygon, 2). La tabla muestra la probabilidad de cada carta en un premio normal.

- **Las cartas que aún no tienes salen ×1,5 más a menudo** que las que ya tienes, para que la colección avance. La tabla es la de quien las tiene todas o no tiene ninguna; con una colección a medias, las tuyas bajan un poco y las que te faltan suben.
- **Garantía anti mala suerte:** cada victoria sin carta de coste 2 o 3 suma 1 punto (cada derrota suma 0,5 y cada empate 0,25). Al llegar a **5** puntos, la siguiente carta es de coste 2 o 3 seguro; al llegar a **15**, de coste 3 seguro. En ese caso las probabilidades se reparten solo entre esas cartas.

| Nº | Carta | Coste | Probabilidad |
|---:|---|:---:|---:|
| 1 | Bulbasaur | 1 | 0,383 % |
| 2 | Ivysaur | 2 | 0,143 % |
| 3 | Venusaur | 3 | 0,049 % |
| 4 | Charmander | 1 | 0,383 % |
| 5 | Charmeleon | 2 | 0,143 % |
| 6 | Charizard | 3 | 0,049 % |
| 7 | Squirtle | 1 | 0,383 % |
| 8 | Wartortle | 2 | 0,143 % |
| 9 | Blastoise | 3 | 0,049 % |
| 10 | Caterpie | 1 | 0,383 % |
| 11 | Metapod | 1 | 0,383 % |
| 12 | Butterfree | 2 | 0,143 % |
| 13 | Weedle | 1 | 0,383 % |
| 14 | Kakuna | 1 | 0,383 % |
| 15 | Beedrill | 2 | 0,143 % |
| 16 | Pidgey | 1 | 0,383 % |
| 17 | Pidgeotto | 1 | 0,383 % |
| 18 | Pidgeot | 2 | 0,143 % |
| 19 | Rattata | 1 | 0,383 % |
| 20 | Raticate | 2 | 0,143 % |
| 21 | Spearow | 1 | 0,383 % |
| 22 | Fearow | 2 | 0,143 % |
| 23 | Ekans | 1 | 0,383 % |
| 24 | Arbok | 2 | 0,143 % |
| 25 | Pikachu | 1 | 0,383 % |
| 26 | Raichu | 2 | 0,143 % |
| 27 | Sandshrew | 1 | 0,383 % |
| 28 | Sandslash | 2 | 0,143 % |
| 29 | Nidoran ♀ | 1 | 0,383 % |
| 30 | Nidorina | 1 | 0,383 % |
| 31 | Nidoqueen | 3 | 0,049 % |
| 32 | Nidoran ♂ | 1 | 0,383 % |
| 33 | Nidorino | 1 | 0,383 % |
| 34 | Nidoking | 3 | 0,049 % |
| 35 | Clefairy | 1 | 0,383 % |
| 36 | Clefable | 2 | 0,143 % |
| 37 | Vulpix | 1 | 0,383 % |
| 38 | Ninetales | 3 | 0,049 % |
| 39 | Jigglypuff | 1 | 0,383 % |
| 40 | Wigglytuff | 2 | 0,143 % |
| 41 | Zubat | 1 | 0,383 % |
| 42 | Golbat | 2 | 0,143 % |
| 43 | Oddish | 1 | 0,383 % |
| 44 | Gloom | 2 | 0,143 % |
| 45 | Vileplume | 2 | 0,143 % |
| 46 | Paras | 1 | 0,383 % |
| 47 | Parasect | 2 | 0,143 % |
| 48 | Venonat | 1 | 0,383 % |
| 49 | Venomoth | 2 | 0,143 % |
| 50 | Diglett | 1 | 0,383 % |
| 51 | Dugtrio | 2 | 0,143 % |
| 52 | Meowth | 1 | 0,383 % |
| 53 | Persian | 2 | 0,143 % |
| 54 | Psyduck | 1 | 0,383 % |
| 55 | Golduck | 3 | 0,049 % |
| 56 | Mankey | 1 | 0,383 % |
| 57 | Primeape | 2 | 0,143 % |
| 58 | Growlithe | 1 | 0,383 % |
| 59 | Arcanine | 3 | 0,049 % |
| 60 | Poliwag | 1 | 0,383 % |
| 61 | Poliwhirl | 2 | 0,143 % |
| 62 | Poliwrath | 3 | 0,049 % |
| 63 | Abra | 1 | 0,383 % |
| 64 | Kadabra | 2 | 0,143 % |
| 65 | Alakazam | 3 | 0,049 % |
| 66 | Machop | 1 | 0,383 % |
| 67 | Machoke | 2 | 0,143 % |
| 68 | Machamp | 3 | 0,049 % |
| 69 | Bellsprout | 1 | 0,383 % |
| 70 | Weepinbell | 2 | 0,143 % |
| 71 | Victreebel | 2 | 0,143 % |
| 72 | Tentacool | 1 | 0,383 % |
| 73 | Tentacruel | 3 | 0,049 % |
| 74 | Geodude | 1 | 0,383 % |
| 75 | Graveler | 2 | 0,143 % |
| 76 | Golem | 3 | 0,049 % |
| 77 | Ponyta | 2 | 0,143 % |
| 78 | Rapidash | 3 | 0,049 % |
| 79 | Slowpoke | 1 | 0,383 % |
| 80 | Slowbro | 2 | 0,143 % |
| 81 | Magnemite | 1 | 0,383 % |
| 82 | Magneton | 2 | 0,143 % |
| 83 | Farfetch'd | 1 | 0,383 % |
| 84 | Doduo | 1 | 0,383 % |
| 85 | Dodrio | 2 | 0,143 % |
| 86 | Seel | 1 | 0,383 % |
| 87 | Dewgong | 2 | 0,143 % |
| 88 | Grimer | 1 | 0,383 % |
| 89 | Muk | 3 | 0,049 % |
| 90 | Shellder | 1 | 0,383 % |
| 91 | Cloyster | 3 | 0,049 % |
| 92 | Gastly | 1 | 0,383 % |
| 93 | Haunter | 2 | 0,143 % |
| 94 | Gengar | 3 | 0,049 % |
| 95 | Onix | 2 | 0,143 % |
| 96 | Drowzee | 1 | 0,383 % |
| 97 | Hypno | 2 | 0,143 % |
| 98 | Krabby | 1 | 0,383 % |
| 99 | Kingler | 2 | 0,143 % |
| 100 | Voltorb | 1 | 0,383 % |
| 101 | Electrode | 2 | 0,143 % |
| 102 | Exeggcute | 1 | 0,383 % |
| 103 | Exeggutor | 3 | 0,049 % |
| 104 | Cubone | 1 | 0,383 % |
| 105 | Marowak | 2 | 0,143 % |
| 106 | Hitmonlee | 2 | 0,143 % |
| 107 | Hitmonchan | 2 | 0,143 % |
| 108 | Lickitung | 2 | 0,143 % |
| 109 | Koffing | 1 | 0,383 % |
| 110 | Weezing | 2 | 0,143 % |
| 111 | Rhyhorn | 1 | 0,383 % |
| 112 | Rhydon | 2 | 0,143 % |
| 113 | Chansey | 2 | 0,143 % |
| 114 | Tangela | 2 | 0,143 % |
| 115 | Kangaskhan | 2 | 0,143 % |
| 116 | Horsea | 1 | 0,383 % |
| 117 | Seadra | 2 | 0,143 % |
| 118 | Goldeen | 1 | 0,383 % |
| 119 | Seaking | 2 | 0,143 % |
| 120 | Staryu | 1 | 0,383 % |
| 121 | Starmie | 3 | 0,049 % |
| 122 | Mr. Mime | 2 | 0,143 % |
| 123 | Scyther | 3 | 0,049 % |
| 124 | Jynx | 2 | 0,143 % |
| 125 | Electabuzz | 2 | 0,143 % |
| 126 | Magmar | 3 | 0,049 % |
| 127 | Pinsir | 3 | 0,049 % |
| 128 | Tauros | 2 | 0,143 % |
| 129 | Magikarp | 1 | 0,383 % |
| 130 | Gyarados | 3 | 0,049 % |
| 131 | Lapras | 3 | 0,049 % |
| 132 | Ditto | 1 | 0,383 % |
| 133 | Eevee | 1 | 0,383 % |
| 134 | Vaporeon | 3 | 0,049 % |
| 135 | Jolteon | 3 | 0,049 % |
| 136 | Flareon | 3 | 0,049 % |
| 137 | Porygon | 2 | 0,287 % |
| 138 | Omanyte | 1 | 0,383 % |
| 139 | Omastar | 3 | 0,049 % |
| 140 | Kabuto | 1 | 0,383 % |
| 141 | Kabutops | 3 | 0,049 % |
| 142 | Aerodactyl | 3 | 0,049 % |
| 143 | Snorlax | 3 | 0,049 % |
| 144 | Articuno | 3 | 0,015 % |
| 145 | Zapdos | 3 | 0,015 % |
| 146 | Moltres | 3 | 0,015 % |
| 147 | Dratini | 1 | 0,230 % |
| 148 | Dragonair | 2 | 0,143 % |
| 149 | Dragonite | 3 | 0,020 % |
| 150 | Mewtwo | 3 | 0,005 % |
| 151 | Mew | 3 | 0,007 % |
| 152 | Chikorita | 1 | 0,383 % |
| 153 | Bayleef | 2 | 0,143 % |
| 154 | Meganium | 3 | 0,049 % |
| 155 | Cyndaquil | 1 | 0,383 % |
| 156 | Quilava | 2 | 0,143 % |
| 157 | Typhlosion | 3 | 0,049 % |
| 158 | Totodile | 1 | 0,383 % |
| 159 | Croconaw | 2 | 0,143 % |
| 160 | Feraligatr | 3 | 0,049 % |
| 161 | Sentret | 1 | 0,383 % |
| 162 | Furret | 2 | 0,143 % |
| 163 | Hoothoot | 1 | 0,383 % |
| 164 | Noctowl | 2 | 0,143 % |
| 165 | Ledyba | 1 | 0,383 % |
| 166 | Ledian | 2 | 0,143 % |
| 167 | Spinarak | 1 | 0,383 % |
| 168 | Ariados | 2 | 0,143 % |
| 169 | Crobat | 3 | 0,049 % |
| 170 | Chinchou | 1 | 0,383 % |
| 171 | Lanturn | 2 | 0,143 % |
| 172 | Pichu | 1 | 0,383 % |
| 173 | Cleffa | 1 | 0,383 % |
| 174 | Igglybuff | 1 | 0,383 % |
| 175 | Togepi | 1 | 0,383 % |
| 176 | Togetic | 2 | 0,143 % |
| 177 | Natu | 1 | 0,383 % |
| 178 | Xatu | 2 | 0,143 % |
| 179 | Mareep | 1 | 0,383 % |
| 180 | Flaaffy | 1 | 0,383 % |
| 181 | Ampharos | 3 | 0,049 % |
| 182 | Bellossom | 2 | 0,143 % |
| 183 | Marill | 1 | 0,383 % |
| 184 | Azumarill | 2 | 0,143 % |
| 185 | Sudowoodo | 2 | 0,143 % |
| 186 | Politoed | 3 | 0,049 % |
| 187 | Hoppip | 1 | 0,383 % |
| 188 | Skiploom | 1 | 0,383 % |
| 189 | Jumpluff | 2 | 0,143 % |
| 190 | Aipom | 1 | 0,383 % |
| 191 | Sunkern | 1 | 0,383 % |
| 192 | Sunflora | 2 | 0,143 % |
| 193 | Yanma | 2 | 0,143 % |
| 194 | Wooper | 1 | 0,383 % |
| 195 | Quagsire | 2 | 0,143 % |
| 196 | Espeon | 3 | 0,049 % |
| 197 | Umbreon | 3 | 0,049 % |
| 198 | Murkrow | 2 | 0,143 % |
| 199 | Slowking | 2 | 0,143 % |
| 200 | Misdreavus | 2 | 0,143 % |
| 201 | Unown | 1 | 0,383 % |
| 202 | Wobbuffet | 2 | 0,143 % |
| 203 | Girafarig | 2 | 0,143 % |
| 204 | Pineco | 1 | 0,383 % |
| 205 | Forretress | 2 | 0,143 % |
| 206 | Dunsparce | 2 | 0,143 % |
| 207 | Gligar | 2 | 0,143 % |
| 208 | Steelix | 3 | 0,049 % |
| 209 | Snubbull | 1 | 0,383 % |
| 210 | Granbull | 2 | 0,143 % |
| 211 | Qwilfish | 2 | 0,143 % |
| 212 | Scizor | 3 | 0,049 % |
| 213 | Shuckle | 3 | 0,049 % |
| 214 | Heracross | 3 | 0,049 % |
| 215 | Sneasel | 2 | 0,143 % |
| 216 | Teddiursa | 1 | 0,383 % |
| 217 | Ursaring | 3 | 0,049 % |
| 218 | Slugma | 1 | 0,383 % |
| 219 | Magcargo | 2 | 0,143 % |
| 220 | Swinub | 1 | 0,383 % |
| 221 | Piloswine | 2 | 0,143 % |
| 222 | Corsola | 2 | 0,143 % |
| 223 | Remoraid | 1 | 0,383 % |
| 224 | Octillery | 2 | 0,143 % |
| 225 | Delibird | 1 | 0,383 % |
| 226 | Mantine | 2 | 0,143 % |
| 227 | Skarmory | 2 | 0,143 % |
| 228 | Houndour | 1 | 0,383 % |
| 229 | Houndoom | 3 | 0,049 % |
| 230 | Kingdra | 3 | 0,049 % |
| 231 | Phanpy | 1 | 0,383 % |
| 232 | Donphan | 3 | 0,049 % |
| 233 | Porygon2 | 3 | 0,049 % |
| 234 | Stantler | 2 | 0,143 % |
| 235 | Smeargle | 1 | 0,383 % |
| 236 | Tyrogue | 1 | 0,383 % |
| 237 | Hitmontop | 2 | 0,143 % |
| 238 | Smoochum | 1 | 0,383 % |
| 239 | Elekid | 1 | 0,383 % |
| 240 | Magby | 1 | 0,383 % |
| 241 | Miltank | 2 | 0,143 % |
| 242 | Blissey | 3 | 0,049 % |
| 243 | Raikou | 3 | 0,015 % |
| 244 | Entei | 3 | 0,015 % |
| 245 | Suicune | 3 | 0,015 % |
| 246 | Larvitar | 1 | 0,230 % |
| 247 | Pupitar | 2 | 0,143 % |
| 248 | Tyranitar | 3 | 0,020 % |
| 249 | Lugia | 3 | 0,007 % |
| 250 | Ho-Oh | 3 | 0,007 % |
| 251 | Celebi | 3 | 0,007 % |
| 252 | Treecko | 1 | 0,383 % |
| 253 | Grovyle | 2 | 0,143 % |
| 254 | Sceptile | 3 | 0,049 % |
| 255 | Torchic | 1 | 0,383 % |
| 256 | Combusken | 2 | 0,143 % |
| 257 | Blaziken | 3 | 0,049 % |
| 258 | Mudkip | 1 | 0,383 % |
| 259 | Marshtomp | 2 | 0,143 % |
| 260 | Swampert | 3 | 0,049 % |
| 261 | Poochyena | 1 | 0,383 % |
| 262 | Mightyena | 2 | 0,143 % |
| 263 | Zigzagoon | 1 | 0,383 % |
| 264 | Linoone | 2 | 0,143 % |
| 265 | Wurmple | 1 | 0,383 % |
| 266 | Silcoon | 1 | 0,383 % |
| 267 | Beautifly | 2 | 0,143 % |
| 268 | Cascoon | 1 | 0,383 % |
| 269 | Dustox | 2 | 0,143 % |
| 270 | Lotad | 1 | 0,383 % |
| 271 | Lombre | 1 | 0,383 % |
| 272 | Ludicolo | 2 | 0,143 % |
| 273 | Seedot | 1 | 0,383 % |
| 274 | Nuzleaf | 1 | 0,383 % |
| 275 | Shiftry | 2 | 0,143 % |
| 276 | Taillow | 1 | 0,383 % |
| 277 | Swellow | 2 | 0,143 % |
| 278 | Wingull | 1 | 0,383 % |
| 279 | Pelipper | 2 | 0,143 % |
| 280 | Ralts | 1 | 0,383 % |
| 281 | Kirlia | 1 | 0,383 % |
| 282 | Gardevoir | 3 | 0,049 % |
| 283 | Surskit | 1 | 0,383 % |
| 284 | Masquerain | 2 | 0,143 % |
| 285 | Shroomish | 1 | 0,383 % |
| 286 | Breloom | 2 | 0,143 % |
| 287 | Slakoth | 1 | 0,383 % |
| 288 | Vigoroth | 2 | 0,143 % |
| 289 | Slaking | 3 | 0,020 % |
| 290 | Nincada | 1 | 0,383 % |
| 291 | Ninjask | 2 | 0,143 % |
| 292 | Shedinja | 1 | 0,230 % |
| 293 | Whismur | 1 | 0,383 % |
| 294 | Loudred | 1 | 0,383 % |
| 295 | Exploud | 2 | 0,143 % |
| 296 | Makuhita | 1 | 0,383 % |
| 297 | Hariyama | 2 | 0,143 % |
| 298 | Azurill | 1 | 0,383 % |
| 299 | Nosepass | 1 | 0,383 % |
| 300 | Skitty | 1 | 0,383 % |
| 301 | Delcatty | 2 | 0,143 % |
| 302 | Sableye | 2 | 0,143 % |
| 303 | Mawile | 2 | 0,143 % |
| 304 | Aron | 1 | 0,383 % |
| 305 | Lairon | 2 | 0,143 % |
| 306 | Aggron | 3 | 0,049 % |
| 307 | Meditite | 1 | 0,383 % |
| 308 | Medicham | 2 | 0,143 % |
| 309 | Electrike | 1 | 0,383 % |
| 310 | Manectric | 2 | 0,143 % |
| 311 | Plusle | 2 | 0,143 % |
| 312 | Minun | 2 | 0,143 % |
| 313 | Volbeat | 2 | 0,143 % |
| 314 | Illumise | 2 | 0,143 % |
| 315 | Roselia | 2 | 0,143 % |
| 316 | Gulpin | 1 | 0,383 % |
| 317 | Swalot | 2 | 0,143 % |
| 318 | Carvanha | 1 | 0,383 % |
| 319 | Sharpedo | 2 | 0,143 % |
| 320 | Wailmer | 2 | 0,143 % |
| 321 | Wailord | 3 | 0,049 % |
| 322 | Numel | 1 | 0,383 % |
| 323 | Camerupt | 2 | 0,143 % |
| 324 | Torkoal | 2 | 0,143 % |
| 325 | Spoink | 1 | 0,383 % |
| 326 | Grumpig | 2 | 0,143 % |
| 327 | Spinda | 1 | 0,383 % |
| 328 | Trapinch | 1 | 0,383 % |
| 329 | Vibrava | 1 | 0,230 % |
| 330 | Flygon | 3 | 0,049 % |
| 331 | Cacnea | 1 | 0,383 % |
| 332 | Cacturne | 2 | 0,143 % |
| 333 | Swablu | 1 | 0,383 % |
| 334 | Altaria | 2 | 0,143 % |
| 335 | Zangoose | 2 | 0,143 % |
| 336 | Seviper | 2 | 0,143 % |
| 337 | Lunatone | 2 | 0,143 % |
| 338 | Solrock | 2 | 0,143 % |
| 339 | Barboach | 1 | 0,383 % |
| 340 | Whiscash | 2 | 0,143 % |
| 341 | Corphish | 1 | 0,383 % |
| 342 | Crawdaunt | 2 | 0,143 % |
| 343 | Baltoy | 1 | 0,383 % |
| 344 | Claydol | 3 | 0,049 % |
| 345 | Lileep | 1 | 0,383 % |
| 346 | Cradily | 3 | 0,049 % |
| 347 | Anorith | 1 | 0,383 % |
| 348 | Armaldo | 3 | 0,049 % |
| 349 | Feebas | 1 | 0,383 % |
| 350 | Milotic | 3 | 0,049 % |
| 351 | Castform | 2 | 0,143 % |
| 352 | Kecleon | 2 | 0,143 % |
| 353 | Shuppet | 1 | 0,383 % |
| 354 | Banette | 2 | 0,143 % |
| 355 | Duskull | 1 | 0,383 % |
| 356 | Dusclops | 2 | 0,143 % |
| 357 | Tropius | 2 | 0,143 % |
| 358 | Chimecho | 2 | 0,143 % |
| 359 | Absol | 2 | 0,143 % |
| 360 | Wynaut | 1 | 0,383 % |
| 361 | Snorunt | 1 | 0,383 % |
| 362 | Glalie | 2 | 0,143 % |
| 363 | Spheal | 1 | 0,383 % |
| 364 | Sealeo | 2 | 0,143 % |
| 365 | Walrein | 3 | 0,049 % |
| 366 | Clamperl | 1 | 0,383 % |
| 367 | Huntail | 2 | 0,143 % |
| 368 | Gorebyss | 2 | 0,143 % |
| 369 | Relicanth | 2 | 0,143 % |
| 370 | Luvdisc | 1 | 0,383 % |
| 371 | Bagon | 1 | 0,230 % |
| 372 | Shelgon | 2 | 0,143 % |
| 373 | Salamence | 3 | 0,020 % |
| 374 | Beldum | 1 | 0,230 % |
| 375 | Metang | 2 | 0,143 % |
| 376 | Metagross | 3 | 0,020 % |
| 377 | Regirock | 3 | 0,015 % |
| 378 | Regice | 3 | 0,015 % |
| 379 | Registeel | 3 | 0,015 % |
| 380 | Latias | 3 | 0,012 % |
| 381 | Latios | 3 | 0,012 % |
| 382 | Kyogre | 3 | 0,005 % |
| 383 | Groudon | 3 | 0,005 % |
| 384 | Rayquaza | 3 | 0,005 % |
| 385 | Jirachi | 3 | 0,007 % |
| 386 | Deoxys | 3 | 0,005 % |
| 387 | Turtwig | 1 | 0,383 % |
| 388 | Grotle | 2 | 0,143 % |
| 389 | Torterra | 3 | 0,049 % |
| 390 | Chimchar | 1 | 0,383 % |
| 391 | Monferno | 2 | 0,143 % |
| 392 | Infernape | 3 | 0,049 % |
| 393 | Piplup | 1 | 0,383 % |
| 394 | Prinplup | 2 | 0,143 % |
| 395 | Empoleon | 3 | 0,049 % |
| 396 | Starly | 1 | 0,383 % |
| 397 | Staravia | 1 | 0,383 % |
| 398 | Staraptor | 2 | 0,143 % |
| 399 | Bidoof | 1 | 0,383 % |
| 400 | Bibarel | 2 | 0,143 % |
| 401 | Kricketot | 1 | 0,383 % |
| 402 | Kricketune | 2 | 0,143 % |
| 403 | Shinx | 1 | 0,383 % |
| 404 | Luxio | 1 | 0,383 % |
| 405 | Luxray | 3 | 0,049 % |
| 406 | Budew | 1 | 0,383 % |
| 407 | Roserade | 3 | 0,049 % |
| 408 | Cranidos | 1 | 0,230 % |
| 409 | Rampardos | 3 | 0,020 % |
| 410 | Shieldon | 1 | 0,383 % |
| 411 | Bastiodon | 3 | 0,049 % |
| 412 | Burmy | 1 | 0,383 % |
| 413 | Wormadam | 2 | 0,143 % |
| 414 | Mothim | 2 | 0,143 % |
| 415 | Combee | 1 | 0,383 % |
| 416 | Vespiquen | 2 | 0,143 % |
| 417 | Pachirisu | 2 | 0,143 % |
| 418 | Buizel | 1 | 0,383 % |
| 419 | Floatzel | 3 | 0,049 % |
| 420 | Cherubi | 1 | 0,383 % |
| 421 | Cherrim | 2 | 0,143 % |
| 422 | Shellos | 1 | 0,383 % |
| 423 | Gastrodon | 2 | 0,143 % |
| 424 | Ambipom | 2 | 0,143 % |
| 425 | Drifloon | 1 | 0,383 % |
| 426 | Drifblim | 3 | 0,049 % |
| 427 | Buneary | 1 | 0,383 % |
| 428 | Lopunny | 2 | 0,143 % |
| 429 | Mismagius | 3 | 0,049 % |
| 430 | Honchkrow | 3 | 0,049 % |
| 431 | Glameow | 1 | 0,383 % |
| 432 | Purugly | 2 | 0,143 % |
| 433 | Chingling | 1 | 0,383 % |
| 434 | Stunky | 1 | 0,383 % |
| 435 | Skuntank | 2 | 0,143 % |
| 436 | Bronzor | 1 | 0,383 % |
| 437 | Bronzong | 3 | 0,049 % |
| 438 | Bonsly | 1 | 0,383 % |
| 439 | Mime Jr. | 1 | 0,383 % |
| 440 | Happiny | 1 | 0,383 % |
| 441 | Chatot | 2 | 0,143 % |
| 442 | Spiritomb | 2 | 0,143 % |
| 443 | Gible | 1 | 0,230 % |
| 444 | Gabite | 2 | 0,143 % |
| 445 | Garchomp | 3 | 0,020 % |
| 446 | Munchlax | 1 | 0,383 % |
| 447 | Riolu | 1 | 0,383 % |
| 448 | Lucario | 3 | 0,049 % |
| 449 | Hippopotas | 1 | 0,383 % |
| 450 | Hippowdon | 3 | 0,049 % |
| 451 | Skorupi | 1 | 0,383 % |
| 452 | Drapion | 3 | 0,049 % |
| 453 | Croagunk | 1 | 0,383 % |
| 454 | Toxicroak | 2 | 0,143 % |
| 455 | Carnivine | 2 | 0,143 % |
| 456 | Finneon | 1 | 0,383 % |
| 457 | Lumineon | 2 | 0,143 % |
| 458 | Mantyke | 1 | 0,383 % |
| 459 | Snover | 1 | 0,383 % |
| 460 | Abomasnow | 2 | 0,143 % |
| 461 | Weavile | 3 | 0,049 % |
| 462 | Magnezone | 3 | 0,049 % |
| 463 | Lickilicky | 3 | 0,049 % |
| 464 | Rhyperior | 3 | 0,049 % |
| 465 | Tangrowth | 3 | 0,049 % |
| 466 | Electivire | 3 | 0,049 % |
| 467 | Magmortar | 3 | 0,049 % |
| 468 | Togekiss | 3 | 0,049 % |
| 469 | Yanmega | 3 | 0,049 % |
| 470 | Leafeon | 3 | 0,049 % |
| 471 | Glaceon | 3 | 0,049 % |
| 472 | Gliscor | 3 | 0,049 % |
| 473 | Mamoswine | 3 | 0,049 % |
| 474 | Porygon-Z | 3 | 0,030 % |
| 475 | Gallade | 3 | 0,049 % |
| 476 | Probopass | 3 | 0,049 % |
| 477 | Dusknoir | 3 | 0,049 % |
| 478 | Froslass | 2 | 0,143 % |
| 479 | Rotom | 2 | 0,143 % |
| 480 | Uxie | 3 | 0,015 % |
| 481 | Mesprit | 3 | 0,015 % |
| 482 | Azelf | 3 | 0,015 % |
| 483 | Dialga | 3 | 0,005 % |
| 484 | Palkia | 3 | 0,005 % |
| 485 | Heatran | 3 | 0,012 % |
| 486 | Regigigas | 3 | 0,007 % |
| 487 | Giratina | 3 | 0,007 % |
| 488 | Cresselia | 3 | 0,012 % |
| 489 | Phione | 2 | 0,057 % |
| 490 | Manaphy | 3 | 0,007 % |
| 491 | Darkrai | 3 | 0,007 % |
| 492 | Shaymin | 3 | 0,007 % |
| 493 | Arceus | 3 | 0,005 % |

</details>

<br>

## 🧪 Pruebas

```bash
npm test                 # pruebas del motor, la IA, la economía, la nube y las reglas de Firebase (TypeScript, tests/*.test.ts)
npm run test:legacy      # suite antigua de 386 cartas (parte de ella ya no aplica a las 493)
npm run sim:elite -- blind 1 3000 salida.txt   # simula las cartas de élite (blind: jugarlas en cuanto se puede; ia: solo si a la IA le compensa)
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
├── index.css      mesa, casillas y adaptación al tamaño
└── theme.css      marcos, rarezas, ambiente, menú y animaciones
scripts/           generador de los datos embebidos de la Pokédex
android/           proyecto Android (Capacitor) para generar el APK
assets/            icono y pantalla de inicio de la app Android
public/            sprites de 96 px de los 493 Pokémon, iconos y manifiesto de la web
releases/          últimos APK compilados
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
