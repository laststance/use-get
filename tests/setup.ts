/**
 * Vitest setup file.
 *
 * Runs in the browser context before each test file. We reset the
 * module-level axios instance to its defaults so test cross-pollination
 * can't happen — configureClient mutations are global state.
 */
import { afterEach } from 'vitest'

import { configureClient } from '../src/client'

afterEach(() => {
  // Reset to defaults between tests. Any test that installs a mock adapter
  // is responsible for starting fresh after this hook runs.
  configureClient()
})
