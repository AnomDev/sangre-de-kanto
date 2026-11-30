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
