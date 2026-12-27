import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  timeout: 30000,
  reporter: 'line',
  outputDir: path.join(os.tmpdir(), 'roomify-auth-e2e-results'),
  use: { baseURL: 'http://127.0.0.1:5175', browserName: 'chromium', trace: 'off', screenshot: 'off', video: 'off' },
  webServer: [
    { command: 'node e2e/server.cjs', url: 'http://127.0.0.1:4310/api/v1/health',
      // SMTP points at the in-memory sink that tv1-testcases.spec.js starts on 4325.
      env: { NODE_ENV: 'test', SMTP_HOST: '127.0.0.1', SMTP_PORT: '4325', SMTP_SECURE: 'false',
        SMTP_USER: 'sink', SMTP_PASSWORD: 'sink', SMTP_FROM: 'roomify@example.test',
        FRONTEND_URL: 'http://127.0.0.1:5175',
        // Storage calls are answered by e2e/server.cjs; no real key is used.
        TEST_SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_e2e-stub' }, reuseExistingServer: false },
    { command: 'npm run dev -- --host 127.0.0.1 --port 5175 --strictPort',
      url: 'http://127.0.0.1:5175', env: { API_PROXY_TARGET: 'http://127.0.0.1:4310' }, reuseExistingServer: false },
  ],
});
