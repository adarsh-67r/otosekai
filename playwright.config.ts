import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  workers: 2, // more at once starves the audio and fakes a failure
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: {
      args: [
        '--mute-audio',
        '--autoplay-policy=no-user-gesture-required',
        '--use-angle=gl-egl',
        '--ignore-gpu-blocklist',
      ],
    },
  },
  webServer: {
    command: 'pnpm build && pnpm preview --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: false,
  },
});
