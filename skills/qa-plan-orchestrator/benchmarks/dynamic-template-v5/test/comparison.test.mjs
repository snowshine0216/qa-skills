import { describe, expect, it } from 'vitest'

const scenario = (index) => `        * <P${index % 4}> Scenario ${String(index).padStart(2, '0')}`
const control = [
  '# Feature QA Plan (BCIN-8194)',
  ...Array.from({ length: 53 }, (_, index) => scenario(index + 1)),
  '        * Category-only bullet without priority',
  '        * <P3> [explicit-exclusion] Metadata row that is not executable',
].join('\n')

const loadSubject = async () => import('../lib/comparison.mjs')

describe('semantic comparison denominator', () => {
  it('extracts exactly 53 executable priority scenarios and excludes metadata', async () => {
    const { extractPriorityScenarios } = await loadSubject()
    const rows = extractPriorityScenarios(control)
    expect(rows).toHaveLength(53)
    expect(rows[0]).toMatchObject({ priority: 'P1', title: 'Scenario 01' })
    expect(rows.at(-1)).toMatchObject({ priority: 'P1', title: 'Scenario 53' })
  })

  it('calculates full/partial/missing/skipped and weighted retention over non-skipped rows', async () => {
    const { summarizeVerdicts } = await loadSubject()
    const verdicts = [
      ...Array.from({ length: 12 }, (_, index) => ({ reference_id: `S-${index}`, verdict: 'full' })),
      ...Array.from({ length: 24 }, (_, index) => ({ reference_id: `P-${index}`, verdict: 'partial' })),
      ...Array.from({ length: 13 }, (_, index) => ({ reference_id: `M-${index}`, verdict: 'missing' })),
      ...Array.from({ length: 4 }, (_, index) => ({ reference_id: `K-${index}`, verdict: 'skipped' })),
    ]
    expect(summarizeVerdicts(verdicts)).toEqual({
      reference_scenarios: 53, full: 12, partial: 24, missing: 13, skipped: 4,
      weighted_retention: 24 / 49,
    })
  })

  it('rejects an incomplete, duplicate, or unknown semantic adjudication', async () => {
    const { validateVerdicts } = await loadSubject()
    const refs = [{ id: 'S001' }, { id: 'S002' }]
    expect(validateVerdicts([{ reference_id: 'S001', verdict: 'full' }], refs).ok).toBe(false)
    expect(validateVerdicts([{ reference_id: 'S001', verdict: 'full' }, { reference_id: 'S001', verdict: 'partial' }], refs).ok).toBe(false)
    expect(validateVerdicts([{ reference_id: 'S001', verdict: 'invented' }, { reference_id: 'S002', verdict: 'full' }], refs).ok).toBe(false)
  })
})
