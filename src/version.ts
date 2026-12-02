/** Versión del juego, la de `package.json` (la inyecta Vite al compilar; en pruebas sin Vite queda vacía). Cambia con cada paquete de Capgo, no solo con cada APK. */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
