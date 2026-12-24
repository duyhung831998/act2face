import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// The sample corner as one HTML file, for looking at graphics and movement.
export default defineConfig({ define: { 'import.meta.env.VITE_SOLO': '"1"', 'import.meta.env.VITE_MAU': '"1"' }, plugins: [viteSingleFile(), { name: 'title', transformIndexHtml: (h) => h.replace('<title>Kẻ Phá Hoại</title>', '<title>Góc mẫu Hàng khô</title>').replace(/<meta name="claude:search"[^>]*>/, '<meta name="claude:search" content="Góc mẫu đồ họa của game Kẻ Phá Hoại: khu Hàng khô với ánh sáng, nhân vật, cú ngã và hàng hóa làm mới.">') }], build: { outDir: 'dist-mau', assetsInlineLimit: 1e8 } });
