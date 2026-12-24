import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// One self-contained HTML file: practice against bots, no server needed.
export default defineConfig({ define: { 'import.meta.env.VITE_SOLO': '"1"' }, plugins: [viteSingleFile()], build: { outDir: 'dist-solo', assetsInlineLimit: 1e8 } });
