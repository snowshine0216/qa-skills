import { describe, expect, it } from 'vitest'
import { buildScenario2SummaryPrompt } from '../lib/build-scenario2-summary-prompt.mjs'

describe('buildScenario2SummaryPrompt', () => {
  it('lists reports and both Scenario 2 objects', () => {
    const prompt = buildScenario2SummaryPrompt({
      localeResults: [{ locale: 'zh-CN', language: 'Chinese (Simplified)', reportPath: '/tmp/zh-CN/report.md' }],
      objects: {
        dashboardAuthoring: { name: 'D11_Dash_Auth' },
        reportAuthoring: { name: 'R01_Year/Dat/Cost/Rev' },
        libraryToolbar: { name: 'D20_Bookmark+Share' },
      },
      outputDir: '/tmp/scenario2',
    })

    expect(prompt).toContain('/tmp/zh-CN/report.md')
    expect(prompt).toContain('D11_Dash_Auth')
    expect(prompt).toContain('R01_Year/Dat/Cost/Rev')
    expect(prompt).toContain('D20_Bookmark+Share')
    expect(prompt).toContain('/tmp/scenario2/summary.md')
    expect(prompt).toContain('Pass/Fail Matrix')
    expect(prompt).toContain('Failures')
    expect(prompt).toContain('Aggregated Findings')
    expect(prompt).toContain('Dashboard Authoring')
    expect(prompt).toContain('Report Prompt')
    expect(prompt).toContain('Library Home blades')
    expect(prompt).toContain('Bookmark/Share toolbar')
    expect(prompt).toContain('exactly 34 checks')
    expect(prompt).toContain('derive')
  })
})
