// skills/locale-test/scripts/test/report.test.mjs
import { describe, it, expect } from 'vitest'
import { renderLocaleReport } from '../lib/report.mjs'

const params = {
  locale: { locale: 'nl-BE', language: 'Dutch (Belgium)', user: 'testuser', numberFormat: '1.234.567,89', dateFormat: 'DD/MM/YYYY', datetimeFormat: 'DD/MM/YYYY HH:mm:ss' },
  dashboard: { name: 'Test Dashboard', id: 'DASH123' },
  inputs: { numberValue: '1.234.567,89', dateValue: '15/03/2024', datetimeValue: '15/03/2024 14:30:00' },
  validation: {
    passed: true,
    checks: [
      { name: 'Library home language', passed: true, detail: 'Dutch labels observed' },
      { name: 'Number output format', passed: true, detail: 'Matched 1.234.567,89' },
    ],
    findings: [],
  },
  runDate: '2026-05-11T10:00:00Z',
  screenshotDir: 'screenshots',
}

describe('renderLocaleReport', () => {
  it('includes locale and language in header', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('nl-BE')
    expect(md).toContain('Dutch (Belgium)')
  })

  it('shows PASSED when validation passed', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('PASSED')
  })

  it('shows FAILED when validation failed', () => {
    const failed = { ...params, validation: { ...params.validation, passed: false, findings: ['Number format wrong'] } }
    const md = renderLocaleReport(failed)
    expect(md).toContain('FAILED')
  })

  it('includes all 5 screenshot links', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('01-library-home.png')
    expect(md).toContain('05-result-closeup.png')
  })

  it('includes prompt inputs table', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('1.234.567,89')
    expect(md).toContain('15/03/2024')
  })

  it('includes validation checks table', () => {
    const md = renderLocaleReport(params)
    expect(md).toContain('Library home language')
    expect(md).toContain('Dutch labels observed')
  })

  it('includes findings section', () => {
    const failed = { ...params, validation: { ...params.validation, passed: false, findings: ['Number format mismatch'] } }
    const md = renderLocaleReport(failed)
    expect(md).toContain('Number format mismatch')
  })
})
