import { defineConfig } from 'vitest/config';

// Workers do not inherit the page's policy, so the server sends it too.
const headers = { 'Content-Security-Policy': "connect-src 'self' blob: data:" };

export default defineConfig({
  build: { target: 'es2023', chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  server: { headers },
  preview: { headers },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
