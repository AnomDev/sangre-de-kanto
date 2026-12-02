import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  /* Rutas relativas: funciona en la raíz de un dominio (Netlify), en una subcarpeta o abierto desde un servidor estático local. */
  base: './',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        /*
         * Fragmentos estables: React y Firebase cambian poco, así que el navegador los guarda aunque el juego se actualice. Firebase solo se pide
         * al iniciar sesión o abrir el multijugador (ver `lazyCloud.ts` y `useAuth.ts`); un invitado no lo descarga.
         */
        manualChunks(id) {
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) return 'firebase';
          if (id.includes('node_modules/react')) return 'react';
          return undefined;
        },
      },
    },
  },
});
