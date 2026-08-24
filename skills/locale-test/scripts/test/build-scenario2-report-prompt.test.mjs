import { describe, expect, it } from 'vitest'
import { buildScenario2ReportPrompt } from '../lib/build-scenario2-report-prompt.mjs'

describe('buildScenario2ReportPrompt', () => {
  it('defines the same per-locale presentation contract as Scenario 1', () => {
    const prompt = buildScenario2ReportPrompt({
      locale: { locale: 'en-US', language: 'English (United States)', user: 'administrator' },
      objects: {
        dashboardAuthoring: { name: 'D11_Dash_Auth' },
        reportAuthoring: { name: 'R01_Year/Dat/Cost/Rev' },
        libraryToolbar: { name: 'D20_Bookmark+Share' },
      },
      paths: {
        inputs: '/tmp/en-US/inputs.json',
        extracted: '/tmp/en-US/extracted-output.json',
        validation: '/tmp/en-US/validation.json',
        report: '/tmp/en-US/report.md',
        screenshots: '/tmp/en-US/screenshots',
      },
      runDate: '2026-08-13T12:00:00.000Z',
      browserMode: 'Headless Off',
    })

    expect(prompt).toContain('en-US (English (United States))')
    expect(prompt).toContain('administrator')
    expect(prompt).toContain('Headless Off')
    expect(prompt).toContain('D11_Dash_Auth')
    expect(prompt).toContain('R01_Year/Dat/Cost/Rev')
    expect(prompt).toContain('D20_Bookmark+Share')
    expect(prompt).toContain('Validation Results')
    expect(prompt).toContain('Screenshot Evidence')
    expect(prompt).toContain('Findings')
    expect(prompt).toContain('every check')
    expect(prompt).toContain('Library Home blades')
    expect(prompt).toContain('bookmark/share toolbar')
    expect(prompt).toContain('grid 1 datetime and metric')
    expect(prompt).toContain('grid 2 datetime only')
    expect(prompt).toContain('Report Authoring panels and Filter metric value')
    expect(prompt).not.toContain('Report Authoring panels and Filter values')
    expect(prompt).toContain('exactly 34 checks')
    expect(prompt).toContain('/tmp/en-US/report.md')
  })
})
