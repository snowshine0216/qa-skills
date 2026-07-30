// §2 of leftovers-after-dashboard-enhancements.md: the dashboard badged a report
// "committed" that disagreed with its own trace.
//
// The two facts this module owns, and they are different facts: whether a
// committed report's ORIGIN can be established from the file at all (`generated_at`
// is stamped by generateRunReport, which since 0.15.75.0 stamps by default), and
// whether its numbers still AGREE with the trace beside it. The old freshness
// check answered neither — an mtime comparison says the file was touched after the
// trace, which a hand-written or copied report passes trivially.
import { describe, it, expect } from 'vitest'
import { reportProvenance } from '../dashboard/reportProvenance.mjs'

const violation = (type, stage, attempt = 1) => ({ type, gate: stage, stage, attempt, index: 0, detail: 'x' })

const report = ({ generatedAt = '2026-07-30T00:00:00.000Z', status = 'finalized', verdict = 'pass', violations = [], schema = 3 } = {}) => ({
  report_schema_version: schema,
  generated_at: generatedAt,
  run: { status },
  completeness: { verdict, evaluated: verdict !== 'not_yet_evaluated', reason: null, violations },
})

describe('reportProvenance', () => {
  it('reads a stamped report as stamped', () => {
    const provenance = reportProvenance({ committed: report(), recomputed: report() })
    expect(provenance.stamped).toBe(true)
    expect(provenance.comparable).toBe(true)
    expect(provenance.agrees).toBe(true)
    expect(provenance.differences).toEqual([])
  })

  // The 4 of 5 committed reports on disk, all written before 0.15.75.0. A null is
  // NOT positive evidence of hand-editing — an earlier wording of this comment
  // claimed it was. It narrows the file to "written before the writers stamped by
  // default, or not written by generateRunReport at all", and those reports were
  // deliberately never retro-filled. `agrees` is what tells the two apart.
  it('reads a null generated_at as unstamped, whatever the numbers say', () => {
    const provenance = reportProvenance({ committed: report({ generatedAt: null }), recomputed: report() })
    expect(provenance.stamped).toBe(false)
    expect(provenance.agrees).toBe(true)
  })

  it('reads an empty or blank stamp as unstamped too', () => {
    expect(reportProvenance({ committed: report({ generatedAt: '' }), recomputed: report() }).stamped).toBe(false)
    expect(reportProvenance({ committed: report({ generatedAt: '   ' }), recomputed: report() }).stamped).toBe(false)
  })

  // The pilot's actual failure at #493's branch point: `pass / 0` on screen,
  // `fail / 4` when recomputed from the same trace.
  it('names the verdict and the violation count when they disagree', () => {
    const provenance = reportProvenance({
      committed: report({ verdict: 'pass', violations: [] }),
      recomputed: report({
        verdict: 'fail',
        violations: [violation('untraced_stage', 'phase1'), violation('unclosed_stage', 'phase2')],
      }),
    })

    expect(provenance.comparable).toBe(true)
    expect(provenance.agrees).toBe(false)
    expect(provenance.differences).toEqual([
      { field: 'completeness.verdict', committed: 'pass', recomputed: 'fail' },
      { field: 'completeness.violations', committed: 0, recomputed: 2 },
      {
        field: 'completeness.violation_types',
        committed: [],
        recomputed: ['unclosed_stage@phase2::1', 'untraced_stage@phase1::1'],
      },
    ])
  })

  // Same count, different violations. A count-only comparison would call this
  // agreement, which is the shape a partially-migrated report has.
  it('catches a same-count violation set that is not the same set', () => {
    const provenance = reportProvenance({
      committed: report({ verdict: 'fail', violations: [violation('untraced_stage', 'phase1')] }),
      recomputed: report({ verdict: 'fail', violations: [violation('unclosed_stage', 'phase1')] }),
    })

    expect(provenance.agrees).toBe(false)
    expect(provenance.differences.map((d) => d.field)).toEqual(['completeness.violation_types'])
  })

  it('catches a schema version the reducer no longer writes', () => {
    const provenance = reportProvenance({ committed: report({ schema: 2 }), recomputed: report({ schema: 3 }) })
    expect(provenance.differences).toEqual([
      { field: 'report_schema_version', committed: 2, recomputed: 3 },
    ])
  })

  // The one honest non-answer. checkCompleteness takes the run's STATUS, and an
  // in_progress run is not evaluated at all, so a report written while the run
  // was live and recomputed after it went stale legitimately differs. Calling
  // that a disagreement would fire on the passage of time and train a reader to
  // ignore the badge.
  it('declines to compare when the run’s status has changed since the report was written', () => {
    const provenance = reportProvenance({
      committed: report({ status: 'in_progress', verdict: 'not_yet_evaluated' }),
      recomputed: report({ status: 'stale', verdict: 'fail', violations: [violation('unclosed_stage', 'phase2')] }),
    })

    expect(provenance.comparable).toBe(false)
    expect(provenance.agrees).toBeNull()
    expect(provenance.differences).toEqual([])
    expect(provenance.reason).toContain('in_progress')
    expect(provenance.reason).toContain('stale')
  })

  it('declines to compare when either side is absent', () => {
    for (const args of [{ committed: null, recomputed: report() }, { committed: report(), recomputed: null }]) {
      const provenance = reportProvenance(args)
      expect(provenance.comparable).toBe(false)
      expect(provenance.agrees).toBeNull()
      expect(provenance.reason).toBeTruthy()
    }
  })

  it('survives a report missing the fields it compares, rather than throwing at the edge', () => {
    const provenance = reportProvenance({ committed: {}, recomputed: {} })
    expect(provenance.stamped).toBe(false)
    expect(provenance.comparable).toBe(true)
    expect(provenance.agrees).toBe(true)
  })

  it('takes no arguments at all without throwing', () => {
    expect(reportProvenance().comparable).toBe(false)
  })
})
