import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '.claude/skills/**', '.claude/worktrees/**', '.github/**'],
    // Points every suite's parity map at a temp shard dir unless it sets one
    // itself — the committed shards are never a test's write target.
    setupFiles: ['./test-setup/parity-map-isolation.mjs', './test-setup/dispatch-credentials.mjs'],
    testTimeout: 30000,
    hookTimeout: 30000,
    // Cap workers so bash-heavy tests don't saturate CPUs and cause spawnSync kills
    poolOptions: {
      threads: {
        maxThreads: 6,
      },
    },
  }
})
