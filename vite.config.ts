import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
const version = /bc-([\d.]+)/.exec(readFileSync('public/sw.js', 'utf8'))?.[1] ?? '';
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { target: 'es2022', sourcemap: false, rollupOptions: { input: { main: 'index.html', admin: 'admin.html', admin2: 'admin2.html' } } },
  test: { environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 60000 }
});
