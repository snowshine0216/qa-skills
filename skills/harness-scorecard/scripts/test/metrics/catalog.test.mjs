import { describe, expect, it } from 'vitest'
import { CATALOG, SOURCES, catalogEntry } from '../../lib/metrics/catalog.mjs'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'

describe('metric catalog registry', () => {
  it('has unique ids and only known kinds, stages, sources and dimensions', () => {
    const ids = CATALOG.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    CATALOG.forEach((entry) => {
      expect(['rate', 'count', 'ratio', 'total', 'duration']).toContain(entry.kind)
      expect([1, 2, 3]).toContain(entry.stage)
      ;[...entry.requiredSources, ...entry.optionalSources].forEach((s) => expect(SOURCES).toContain(s))
      entry.dims.forEach((d) => expect(['project', 'view', 'job', 'model', 'week', 'feature', 'pipeline']).toContain(d))
      if (entry.kind !== 'count') expect(['higher', 'lower']).toContain(entry.better)
    })
  })

  it('covers every per-skill scorecard cell named in METRICS-CATALOG §2 plus the Stage 2 cost metrics', () => {
    const expected = [
      'review.coverage', 'review.prod-precision', 'review.unchecked-prod', 'review.prod-recall-observed', 'misclassified',
      'hand.conclusive', 'hand.product-precision', 'hand.product-recall-observed', 'fallback',
      'defect.precision', 'defect.count', 'defect.recall', 'defect.discovery-coverage',
      'fix.success', 'fix.precision', 'fix.false-fix', 'fix.unauthorized',
      'fixdirect.success', 'fixdirect.precision', 'fixdirect.false-fix', 'fixdirect.unauthorized',
      'plan.approved', 'plan.coverage.precision', 'plan.coverage.recall',
      'run.detection.precision', 'run.detection.recall-observed',
      'author.merged', 'author.first-ci-green', 'author.contract-coverage',
      'verify.decided', 'verify.fallback', 'verify.precision', 'verify.coverage', 'escape.rate',
    ]
    const cost = ['fix', 'fixdirect', 'plan', 'author', 'run', 'review', 'hand', 'verify']
      .flatMap((skill) => ['cost.coverage', 'cost.per-success', 'tokens.per-success', 'cost.per-run', 'time.active-per-success', 'time.active-per-run'].map((m) => `${m}:${skill}`))
    // By function (SPEC-by-function): totals per function and the turnarounds.
    const byFunction = ['automation-review', 'rtt-verify', 'new-feature-test'].flatMap((fn) => [`cost.total:${fn}`, `time.active-total:${fn}`])
    const turnaround = ['turnaround.hand-verdict', 'turnaround.fix-merge:fix', 'turnaround.fix-merge:fixdirect', 'turnaround.verify', 'turnaround.author-merge']
    expect(CATALOG.map((e) => e.id).sort()).toEqual([...expected, ...cost, ...byFunction, ...turnaround].sort())
  })

  it('catalogEntry throws on an unknown id', () => {
    expect(() => catalogEntry('nope')).toThrow('UNKNOWN_METRIC')
  })

  it('every implemented metric function has a catalog entry (no metric outside the catalog)', () => {
    Object.keys(METRIC_FUNCTIONS).forEach((id) => expect(() => catalogEntry(id)).not.toThrow())
  })

  it('every catalog id has a metric function (no catalog entry without code)', () => {
    expect(Object.keys(METRIC_FUNCTIONS).sort()).toEqual(CATALOG.map((e) => e.id).sort())
  })
})
