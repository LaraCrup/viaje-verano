import { defineConfig, devices } from '@playwright/test'

// E2E en viewport de celular contra el dev server + Supabase LOCAL.
// La app se tiene que construir apuntando a Supabase local (ver README, "Tests").
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3100',
    trace: 'retain-on-failure',
    // Los tests crean datos: aunque el .env apunte al proyecto real, el navegador no puede llegar.
    launchOptions: { args: ['--host-resolver-rules=MAP *.supabase.co ~NOTFOUND'] },
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
  },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 14'], browserName: 'chromium' } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
  ],
})
