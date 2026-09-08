import { describe, expect, it } from 'vitest'
import { reportQueue } from '../../lib/review/metrics.mjs'

describe('reportQueue', () => {
  it('keeps explicit denominators and withholds population accuracy for convenience or purposive CDA queues', () => {
    const report = reportQueue({
      selected: [{ key: 'R-1' }, { key: 'E-1' }],
      pending: [{ key: 'M-1', owner: 'duty', reason: 'outage', age: 3 }],
      automationCoverage: { count: 4, denominator: 20 },
      sourceUnknownShare: { count: 2, denominator: 20 },
      conflictShare: { count: 1, denominator: 20 },
    })
    expect(report.selected).toEqual({ count: 2, denominator: 3 })
    expect(report.pending).toEqual({ count: 1, denominator: 3 })
    expect(report.automationCoverage).toEqual({ count: 4, denominator: 20 })
    expect(report.sourceUnknownShare).toEqual({ count: 2, denominator: 20 })
    expect(report.conflictShare).toEqual({ count: 1, denominator: 20 })
    expect(report.populationAccuracy).toBeNull()

    const audit = reportQueue({
      selected: [{ key: 'A-1' }],
      pending: [],
      automationCoverage: { count: 0, denominator: 1 },
      sourceUnknownShare: { count: 0, denominator: 1 },
      conflictShare: { count: 0, denominator: 1 },
      samplingDesign: { method: 'probability-audit' },
    })
    expect(audit.populationAccuracy).toEqual({ estimable: true, n: 1 })
  })
})
