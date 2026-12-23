import { defineConfig } from '@playwright/test';

const port = 4317;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 2,
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${port}`,
    // Small, because 3D without a GPU is slow.
    viewport: { width: 960, height: 640 },
    // Uses the installed browser. Set PW_CHANNEL=msedge to test in Edge.
    channel: process.env.PW_CHANNEL ?? 'chrome',
    // Lets WebGL run in software on machines without a GPU.
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `node node_modules/vite/bin/vite.js --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
  },
});
