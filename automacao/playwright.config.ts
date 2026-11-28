import { defineConfig } from '@playwright/test';

const port = process.env.FUNCTIONAL_TEST_PORT || '4318';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.funcional.spec.ts',
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: 'chromium',
    headless: true
  },
  webServer: {
    command: 'npm run bff',
    url: `http://127.0.0.1:${port}/api/produtos`,
    reuseExistingServer: false,
    env: { PORT: port, HOST: '127.0.0.1' },
    timeout: 30000
  }
});
