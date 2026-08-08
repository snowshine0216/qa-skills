import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: 'reviewCenter.browser.test.mjs',
  reporter: 'list',
  workers: 1,
  use: {
    ...devices['Desktop Chrome'],
    reducedMotion: 'reduce',
  },
})
