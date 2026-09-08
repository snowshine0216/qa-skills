import { describe, expect, it } from 'vitest'
import {
  BATCH_STOP_REASONS,
} from '../../lib/investigation/schema.mjs'
import {
  advanceCase,
  bindRunPolicy,
  estimatePopulationRisk,
  summarizeBatch,
} from '../../lib/investigation/batch.mjs'
import { selectInvestigationBatch } from '../../lib/investigation/select.mjs'
import {
  VALID_LIMITS,
  eightRankedFamilies,
  freezeCases,
  investigationCase,
} from './fixtures/batch.mjs'

const snapshot = (value) => JSON.stringify(value)
const COUNT_KEYS = [
  'selected',
  'completed',
  'proven',
  'contradicted',
  'inconclusive',
  'blocked',
]

describe('estimatePopulationRisk and batch selection denominator', () => {
  it('QNT-10 Family-separated development/calibration/audit prevent leakage; purposive CDA cases cannot estimate population accuracy or risk', () => {
    const families = eightRankedFamilies()
    const selectedBatch = selectInvestigationBatch({ families })
    expect(selectedBatch.denominator).toBe('purposive-investigation')
    expect(selectedBatch.denominator).not.toMatch(/audit/i)
    expect(JSON.stringify(selectedBatch)).not.toMatch(/audit sample|population prevalence/i)

    const provenCases = freezeCases(
      selectedBatch.familyIds.map((familyId) => investigationCase({
        id: familyId,
        familyId,
        status: 'proven',
        stopped: true,
      })),
    )
    expect(provenCases).toHaveLength(5)
    const before = snapshot(provenCases)
    expect(estimatePopulationRisk({
      selected: selectedBatch.selected,
      cases: provenCases,
    })).toEqual({
      status: 'not-evaluable',
      reason: 'purposive-cda-not-population-sample',
      value: null,
    })
    expect(JSON.stringify(provenCases)).toBe(before)
  })
})

describe('bindRunPolicy', () => {
  it('refuses dispatch without numeric limits', () => {
    const selected = Object.freeze([{ familyId: 'fam-1' }])
    const before = snapshot(selected)
    const invalidLimits = [
      undefined,
      {},
      { source: 1, query: 1, attempt: 1 },
      { source: 1, query: 1, attempt: 1, timeMs: 0 },
      { source: 1, query: 1, attempt: 1, timeMs: -5 },
      { source: 1, query: 1, attempt: 1, timeMs: Number.POSITIVE_INFINITY },
      { source: 0, query: 1, attempt: 1, timeMs: 1 },
      { source: 1, query: -1, attempt: 1, timeMs: 1 },
      { source: 1, query: 1, attempt: 0, timeMs: 1 },
    ]
    for (const limits of invalidLimits) {
      expect(bindRunPolicy({ selected, limits })).toEqual({
        dispatch: false,
        reason: 'numeric-limits-required',
        selected,
      })
    }
    expect(JSON.stringify(selected)).toBe(before)
  })

  it('dispatches when numeric limits are declared and echoes stopReasons', () => {
    const selected = Object.freeze([{ familyId: 'fam-1' }])
    const limits = VALID_LIMITS
    const beforeSelected = snapshot(selected)
    const beforeLimits = snapshot(limits)
    const result = bindRunPolicy({ selected, limits })
    expect(result.dispatch).toBe(true)
    expect(result.selected).toEqual(selected)
    expect(result.limits).toEqual(limits)
    expect(result.stopReasons).toEqual([...BATCH_STOP_REASONS])
    expect(result.stopReasons).toEqual([
      'proof',
      'contradicted',
      'blocked',
      'budget-exhausted',
    ])
    expect(JSON.stringify(selected)).toBe(beforeSelected)
    expect(JSON.stringify(limits)).toBe(beforeLimits)
  })
})

describe('advanceCase', () => {
  it('stops on proof, contradicted, blocked, and budget-exhausted', () => {
    const investigationCaseInput = investigationCase()
    const before = snapshot(investigationCaseInput)
    for (const kind of BATCH_STOP_REASONS) {
      const nextAction = `after-${kind}`
      const result = advanceCase({
        investigationCase: investigationCaseInput,
        event: { kind, nextAction },
      })
      expect(result.status).toBe(kind)
      expect(result.stopped).toBe(true)
      expect(result.nextAction).toBe(nextAction)
      expect(result.id).toBe(investigationCaseInput.id)
    }
    expect(JSON.stringify(investigationCaseInput)).toBe(before)
  })

  it('rejects resume without new evidence, a changed hypothesis, or a budget extension', () => {
    const investigationCaseInput = investigationCase({
      status: 'stopped-without-progress',
      stopped: true,
    })
    const before = snapshot(investigationCaseInput)
    const denied = [
      { kind: 'resume' },
      { kind: 'resume', newEvidence: false, changedHypothesis: false, budgetExtension: 0 },
      { kind: 'resume', budgetExtension: Number.NaN },
    ]
    for (const event of denied) {
      expect(advanceCase({ investigationCase: investigationCaseInput, event })).toEqual({
        ...investigationCaseInput,
        resumed: false,
        reason: 'resume-not-allowed',
      })
    }
    expect(JSON.stringify(investigationCaseInput)).toBe(before)
  })

  it('resumes when new evidence, a changed hypothesis, or a budget extension is present', () => {
    const investigationCaseInput = investigationCase({
      status: 'stopped-without-progress',
      stopped: true,
    })
    const before = snapshot(investigationCaseInput)
    const allowed = [
      { kind: 'resume', newEvidence: true },
      { kind: 'resume', changedHypothesis: true },
      { kind: 'resume', budgetExtension: 15 },
    ]
    for (const event of allowed) {
      const result = advanceCase({ investigationCase: investigationCaseInput, event })
      expect(result.resumed).toBe(true)
      expect(result.status).not.toBe('stopped-without-progress')
      expect(result.stopped).toBe(false)
      expect(result.reason).not.toBe('resume-not-allowed')
    }
    expect(JSON.stringify(investigationCaseInput)).toBe(before)
  })
})

describe('summarizeBatch', () => {
  it('exposes named-denominator counts, requires review, and does not chain batches', () => {
    const selected = Object.freeze([
      { familyId: 'fam-1' },
      { familyId: 'fam-2' },
      { familyId: 'fam-3' },
      { familyId: 'fam-4' },
      { familyId: 'fam-5' },
    ])
    const cases = freezeCases([
      investigationCase({ id: 'c-proven', familyId: 'fam-1', status: 'proven' }),
      investigationCase({ id: 'c-proof', familyId: 'fam-2', status: 'proof', stopped: true }),
      investigationCase({ id: 'c-contradicted', familyId: 'fam-3', status: 'contradicted' }),
      investigationCase({ id: 'c-inconclusive', familyId: 'fam-4', status: 'inconclusive' }),
      investigationCase({ id: 'c-blocked', familyId: 'fam-5', status: 'blocked' }),
      investigationCase({ id: 'c-budget', familyId: 'fam-1', status: 'budget-exhausted' }),
      investigationCase({ id: 'c-open', familyId: 'fam-2', status: 'in-progress' }),
    ])
    const costs = Object.freeze({ source: 4, query: 8, attempt: 2, timeMs: 12_000 })
    const beforeSelected = snapshot(selected)
    const beforeCases = snapshot(cases)
    const beforeCosts = snapshot(costs)
    const summary = summarizeBatch({ selected, cases, costs })
    expect(summary.selected).toEqual({
      value: 5,
      denominator: 'purposive-investigation',
    })
    expect(summary.completed.value).toBe(6)
    expect(summary.proven.value).toBe(2)
    expect(summary.contradicted.value).toBe(1)
    expect(summary.inconclusive.value).toBe(1)
    expect(summary.blocked.value).toBe(1)
    for (const key of COUNT_KEYS) {
      expect(typeof summary[key].value).toBe('number')
      expect(typeof summary[key].denominator).toBe('string')
      expect(summary[key].denominator.length).toBeGreaterThan(0)
    }
    expect(summary.nextBatch).toBe('review-required')
    expect(summary.chain).toBe(false)
    expect(summary.populationRisk).toEqual({
      status: 'not-evaluable',
      reason: 'purposive-cda-not-population-sample',
      value: null,
    })
    expect(JSON.stringify(selected)).toBe(beforeSelected)
    expect(JSON.stringify(cases)).toBe(beforeCases)
    expect(JSON.stringify(costs)).toBe(beforeCosts)
  })
})
