import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', 'skills/ppt-agent/**', '.claude/worktrees/**', '.github/**'],
    testTimeout: 30000,
  }
})
