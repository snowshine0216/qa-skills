import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '.claude/skills/**', '.claude/worktrees/**', '.github/**'],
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
