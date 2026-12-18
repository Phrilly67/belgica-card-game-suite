import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'es2022', sourcemap: false },
  test: { environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 60000 }
});
