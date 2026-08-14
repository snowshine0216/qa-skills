import { describe, expect, it } from 'vitest'
import { buildClosedDefectRecord } from '../../lib/knowledge/record.mjs'
import { renderClosedSummary } from '../../lib/knowledge/summary.mjs'
import { INPUT } from './fixtures.mjs'

describe('closed summary', () => {
  it('names the closure identity and omits raw customer text', () => {
    const summary = renderClosedSummary(buildClosedDefectRecord(INPUT))
    expect(summary).toMatch(/BCDA-10880/)
    expect(summary).toMatch(/lifecycleGeneration:\s*1/)
    expect(summary).not.toContain('Customer Acme reports a failure in production.')
  })
})
