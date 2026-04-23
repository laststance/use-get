/**
 * Vitest Browser Mode config (Vitest v4+).
 *
 * Why Browser Mode and not JSDOM:
 *   - React 19's `use()` hook + Suspense + useTransition rely on scheduler
 *     behavior that JSDOM does not fully emulate. A real browser gives us
 *     accurate timing, AbortController, and Promise microtask ordering.
 *   - We intentionally target only chromium to keep CI fast. The library has
 *     no browser-specific code paths, so cross-browser parity is unnecessary.
 *
 * Note: Vitest v4 introduced `@vitest/browser-playwright` as a separate
 *       package. `provider` is now a function call, not a string literal.
 */
import react from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    browser: {
      enabled: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
      // Headless in CI; set HEADED=1 env to see the actual browser when debugging.
      headless: !process.env.HEADED,
    },
    globals: true,
    // MSW handlers and other browser-env setup live here.
    setupFiles: ['./tests/setup.ts'],
  },
})
