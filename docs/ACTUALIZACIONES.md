# Actualizaciones automáticas de la APK (Capgo)

> **Estado antes de la 1.0.0:** este canal **no está firmado**. La app acepta el paquete que anuncie el servidor sin comprobar una firma propia del proyecto (`capacitor.config.ts` no lleva clave pública), así que quien controle la cuenta de Capgo puede publicar código que se ejecuta en todos los móviles. Además, según su web oficial, Capgo no tiene plan gratuito permanente (prueba de 14 días y después pago por uso desde 5 $): si dejas de pagar, la app sigue funcionando con la última versión instalada, pero ya no recibe más. **Decidido para la 1.0.0:** se mantiene como está (el juego se comparte entre amigos, sin tiendas). Si algún día se reparte a más gente, lo recomendable es quitarla y repartir cada versión como APK nueva, o protegerla con verificación en dos pasos en la cuenta de Capgo. Mientras tanto, no publiques desde un equipo que no sea de confianza. Si se publica un paquete, su versión tiene que ser mayor que la 1.0.0 (por ejemplo 1.0.1) para que la APK actual lo reciba.

Con el plugin `@capgo/capacitor-updater`, quien ya tenga la APK recibe cada versión nueva del juego **sin descargar nada**: la app la baja sola al abrirse. Solo hace falta repartir **una última APK** que lleve el plugin; a partir de ahí, las versiones nuevas se publican con un comando.

## Cómo le llega al jugador

1. Abre el juego: la app comprueba si hay versión nueva (`src/liveUpdate.ts`), la descarga y **la activa al momento**, con un reinicio rápido de la app. No hace falta salir y volver a entrar.
2. Cada versión se intenta una sola vez: si una versión nueva no llega a arrancar (no avisa de que está lista en 10 segundos), el plugin vuelve solo a la anterior y la app no insiste con esa misma.
3. Sin red o sin versión nueva, no pasa nada: se sigue con la que hay.
4. Como respaldo, el modo `atBackground` del plugin sigue activo en `capacitor.config.ts`.

La APK 0.9 solo recibe esta lógica a partir del bundle 0.10.2: la primera vez que se pasa a ese bundle hace falta el ciclo antiguo (abrir, esperar unos segundos, salir y volver a entrar).

Solo se actualiza el juego (la parte web). Cambios nativos (plugins, permisos, icono, versión de Android) siguen necesitando una APK nueva. Las reglas de Firebase no dependen de esto: al publicarlas valen para todos al instante.

## Montaje inicial (una sola vez)

1. La cuenta de Capgo ya está creada, y la app `com.anomdev.sangrededragon` y el canal `production` ya están registrados en la organización MoguSoft. El CLI ya tiene la sesión iniciada en este equipo (en `~/.capgo`).
   - En otro equipo, o si la sesión caduca, inicia sesión con `npx @capgo/cli@latest login <TU_CLAVE>` (la clave está en el panel de Capgo).
   - Si el CLI falla con `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` (red de empresa que intercepta HTTPS), ejecútalo con la variable `NODE_OPTIONS=--use-system-ca`.
2. Genera la APK con el plugin dentro y repártela a todos (esta es la única que tienen que instalar a mano):
   ```
   npm run android:sync
   ```
   y compila la APK como siempre desde Android Studio o Gradle.

## Publicar una versión nueva

1. **Sube la versión** en `package.json` (campo `version`). El CLI usa ese número como versión del bundle y no deja repetir una.
   - Tiene que ser **mayor** que la de la APK (`versionName` en `android/app/build.gradle`); si no, Capgo no la ofrece a esa APK. Con una APK 0.9, los bundles son 0.9.1, 0.9.2, 0.10.0...
2. Publica:
   ```
   npm run live:upload
   ```
   Compila el juego (`dist-web`) y lo sube al canal `production`.
3. Los jugadores lo reciben la próxima vez que abran el juego.

## Notas

- Cambia la versión del bundle en cada subida; el resto sale solo de `capacitor.config.ts`.
- Para probar antes de repartir, crea un canal aparte (`channel add pruebas`) y sube con `--channel pruebas`.
- Una versión mala se retira desde el panel de Capgo (pestaña de bundles) o se sube otra con la corrección.
- La versión web de Firebase Hosting y las actualizaciones de la APK son independientes: hay que publicar en los dos sitios si usas los dos.
- Con el modo actual (`atBackground`), la app descarga el paquete entero en cada versión (algo más de 1 MB). Sirve de sobra para un grupo de amigos; si creciera, se puede subir con `--delta` para bajar solo los archivos que cambian.
