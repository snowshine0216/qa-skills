import { describe, it, expect } from 'vitest'
import { formatCostReportPromptLines } from '../../lib/run-reporting/costReportPromptLines.mjs'

const PATHS = {
  qbtCostJson: '/tmp/runs/R1/cost_report.json',
  qbtCostMd: '/tmp/runs/R1/cost_report.md',
  strategyTestCostReport: '/tmp/strategy-test/runs/R1/cost_report.json',
  strategyTestRunDir: '/tmp/strategy-test/runs/R1',
}

describe('formatCostReportPromptLines', () => {
  it('lists nested knowledge-session cost as secondary, not billed browser time', () => {
    const { costReportEntry, costReportRef } = formatCostReportPromptLines({
      ...PATHS,
      costReportAvailable: true,
    })
    expect(costReportEntry).toContain('/tmp/strategy-test/runs/R1/cost_report.json')
    expect(costReportEntry).toContain('/tmp/strategy-test/runs/R1/cost_report.md')
    expect(costReportRef).toMatch(/not billed browser time/i)
  })

  it('emits one unavailability note when the nested cost report is missing', () => {
    const { costReportEntry, costReportRef } = formatCostReportPromptLines({
      ...PATHS,
      costReportAvailable: false,
    })
    expect(costReportEntry).toContain('cost_report.json unavailable')
    expect((costReportEntry.match(/cost_report\.json unavailable/g) || []).length).toBe(1)
    expect(costReportRef).toContain('strategy-test cost report not available')
    expect(costReportEntry).not.toContain('/tmp/strategy-test/runs/R1/cost_report.json')
  })
})
