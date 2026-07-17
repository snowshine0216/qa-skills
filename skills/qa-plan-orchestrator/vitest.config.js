import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**'],
    // Must mirror the root config: without this, a run started from this directory
    // resolves the parity map to the COMMITTED shards and phase-2.5 subprocess tests
    // write real shards over operator decisions. Guarded by parityMapIsolation.test.mjs.
    // capability-fetch-isolation.mjs mirrors the same guard for Task 4's
    // default-on capability-fetch lane (subprocess/process.env inheritance).
    setupFiles: ['../../test-setup/parity-map-isolation.mjs', '../../test-setup/capability-fetch-isolation.mjs'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
})
