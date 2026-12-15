import { defineConfig, devices } from '@playwright/test';

/**
 * Testes de ponta a ponta do app no navegador (docs/TESTES_E2E.md).
 * A API é simulada dentro do navegador (e2e/mock-api.ts): nada chega ao banco.
 */
const PORT = 5190;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Endereço falso: toda chamada é atendida pelo mock dentro do navegador.
    env: { VITE_API_URL: 'http://api.e2e.test', VITE_LANDING_URL: 'http://landing.e2e.test', VITE_API_SERVERLESS: 'true' },
  },
});
