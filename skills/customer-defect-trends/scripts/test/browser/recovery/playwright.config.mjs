import { defineConfig } from '@playwright/test'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const outputRoot = process.env.CDT_RECOVERY_BROWSER_OUTPUT
  ?? resolve('output/customer-defect-trends/recovery/s0/playwright')

export default defineConfig({
  testDir: here,
  testMatch: '*.spec.mjs',
  outputDir: resolve(outputRoot, 'artifacts'),
  reporter: [['list'], ['json', { outputFile: resolve(outputRoot, 'report.json') }]],
  use: { trace: 'on' },
  workers: 1,
  forbidOnly: true,
  projects: [
    { name: 'recovery-desktop', use: { viewport: { width: 1440, height: 1000 } } },
    { name: 'recovery-mobile', use: { viewport: { width: 390, height: 844 } } },
  ],
})
