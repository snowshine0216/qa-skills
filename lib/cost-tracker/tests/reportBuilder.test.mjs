import { describe, it, expect } from 'vitest'
import { renderReportMarkdown } from '../reportBuilder.mjs'

const report = {
  run_id: 'BCIN-2681',
  started_at: '2026-04-18T00:00:00.000Z',
  ended_at: '2026-04-18T00:02:00.000Z',
  duration_ms: 120000,
  stages: [
    { stage: 'dep', attempt: 1, started_at: '2026-04-18T00:00:00.000Z', ended_at: '2026-04-18T00:00:30.000Z',
      duration_ms: 30000, tokens: { input: 100, output: 50, cache_read: 0, cache_creation: 0 }, tokens_source: 'usage.json' },
    { stage: 'plan', attempt: 1, started_at: '2026-04-18T00:00:30.000Z', ended_at: '2026-04-18T00:02:00.000Z',
      duration_ms: 90000, tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 }, tokens_source: 'not_reported' },
  ],
  totals: {
    duration_ms: 120000,
    input_tokens: 100, output_tokens: 50, cache_read_tokens: 0, cache_creation_tokens: 0,
    tokens_covered_stages: 1, tokens_missing_stages: 1,
  },
}

describe('renderReportMarkdown', () => {
  it('contains the run id, total duration, and coverage ratio', () => {
    const md = renderReportMarkdown(report)
    expect(md).toContain('BCIN-2681')
    expect(md).toContain('2m 0s')
    expect(md).toMatch(/Token coverage.*1\s*\/\s*2/)
  })

  it('has one table row per stage with duration and source', () => {
    const md = renderReportMarkdown(report)
    expect(md).toMatch(/\| dep \|.*30s.*usage\.json/)
    expect(md).toMatch(/\| plan \|.*1m 30s.*not_reported/)
  })

  it('totals row sums tokens', () => {
    const md = renderReportMarkdown(report)
    expect(md).toMatch(/Total input tokens.*100/)
    expect(md).toMatch(/Total output tokens.*50/)
  })
})
