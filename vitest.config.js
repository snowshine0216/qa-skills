import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '.claude/skills/**', '.claude/worktrees/**', '.github/**'],
    testTimeout: 30000,
  }
})
