import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '.', testMatch: 'no-progress-groups.browser.test.mjs', workers: 1,
  outputDir: '/Users/xuyin/Documents/Repository/qa-skills/output/playwright/qe-grouped-live-20261026/test-results',
  reporter: 'list', timeout: 15000,
  use: { browserName: 'chromium', reducedMotion: 'reduce' },
})
