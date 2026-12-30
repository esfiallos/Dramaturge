// vite.config.ts
import { defineConfig } from 'vite';
import { resolve }      from 'path';
import pkg              from './package.json' with { type: 'json' };
import { projectFiles } from './dev/server/projectFiles.ts';
import { fileList }     from './dev/server/fileList.ts';


// En GitHub Pages el juego se sirve desde /Dramaturge/ (nombre del repo).
// En desarrollo y en un dominio propio se sirve desde /.
// La variable VITE_BASE permite sobreescribir esto si el repo tiene otro nombre
// o si se despliega en un dominio propio con CNAME.
const base = process.env.VITE_BASE ?? '/Dramaturge/';

export default defineConfig({

    appType: 'mpa',

    // Guardar desde el taller (solo en desarrollo) y lista de archivos para jugar sin conexión (solo al compilar).
    plugins: [projectFiles(), fileList()],

    // Versión visible en la portada; se cambia solo en package.json.
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },

    // En producción (build) se aplica el base para GitHub Pages.
    // En desarrollo (dev) siempre usa '/' para que las rutas locales funcionen.
    base: process.env.NODE_ENV === 'production' ? base : '/',

    server: {
        open: '/dev/editor.html', // npm run dev → abre el editor
        watch: { ignored: ['**/src-tauri/**'] }, // miles de archivos al compilar el escritorio
    },

    build: {
        rollupOptions: {
            input: {
                // Solo el entry de producción. /dev/ no se publica.
                main: resolve(__dirname, 'index.html'),
            },
        },
    },
});