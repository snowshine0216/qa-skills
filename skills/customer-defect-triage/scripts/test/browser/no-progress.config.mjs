import { defineConfig } from '@playwright/test'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const evidenceRoot = process.env.CDT_BROWSER_EVIDENCE_ROOT || tmpdir()
mkdirSync(evidenceRoot, { recursive: true })
const runRoot = mkdtempSync(join(evidenceRoot, 'no-progress-browser-'))

export default defineConfig({
  testDir: '.', testMatch: 'no-progress-groups.browser.test.mjs', workers: 1,
  outputDir: join(runRoot, 'test-results'),
  reporter: 'list', timeout: 15000,
  use: { browserName: 'chromium', reducedMotion: 'reduce' },
})
