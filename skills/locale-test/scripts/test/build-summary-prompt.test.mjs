// skills/locale-test/scripts/test/build-summary-prompt.test.mjs
import { describe, it, expect } from 'vitest'
import { buildSummaryPrompt } from '../lib/build-summary-prompt.mjs'

const localeResults = [
  { locale: 'en-IE', language: 'English (Ireland)', passed: true, reportPath: '/tmp/output/locale-test/en-IE/report.md' },
  { locale: 'nl-BE', language: 'Dutch (Belgium)', passed: false, reportPath: '/tmp/output/locale-test/nl-BE/report.md' },
]
const dashboard = { id: 'DASH123', name: 'Test Dashboard' }
const outputDir = '/tmp/output/locale-test'

describe('buildSummaryPrompt', () => {
  it('includes dashboard name', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('Test Dashboard')
  })

  it('includes all locale codes', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('en-IE')
    expect(p).toContain('nl-BE')
  })

  it('includes pass/fail status for each locale', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('PASSED')
    expect(p).toContain('FAILED')
  })

  it('includes per-locale report paths', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('/tmp/output/locale-test/en-IE/report.md')
  })

  it('includes output path for summary.md', () => {
    const p = buildSummaryPrompt({ localeResults, dashboard, outputDir })
    expect(p).toContain('/tmp/output/locale-test/summary.md')
  })
})
