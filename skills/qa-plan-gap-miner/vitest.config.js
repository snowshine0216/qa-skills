import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**'],
    // Mirrors the root config. This skill has no parity-map tests today, but it
    // spawns the orchestrator's runPhase in subprocesses, which inherit this env.
    setupFiles: ['../../test-setup/parity-map-isolation.mjs', '../../test-setup/capability-fetch-isolation.mjs'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
})
