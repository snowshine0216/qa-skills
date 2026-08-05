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

  it('normalizes every leading trace tag before matching gap-miner scenario titles', async () => {
    const { extractPriorityScenarios, verdictsFromGapMiner } = await loadSubject()
    const references = extractPriorityScenarios('* <P0> [source:jira] [AC2,AC3] Tagged scenario')
    expect(references[0].title).toBe('Tagged scenario')
    expect(verdictsFromGapMiner({
      references,
      comparison: { already_covered: [{ scenario_in_reference: 'Tagged scenario' }] },
    })[0].verdict).toBe('full')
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

  it('normalizes gap-miner rows onto only executable control scenarios', async () => {
    const { extractPriorityScenarios, verdictsFromGapMiner } = await loadSubject()
    const references = extractPriorityScenarios(control)
    const comparison = {
      missing_scenarios: [
        { section_in_reference: `Layer > ${references[0].title}`, verdict: 'missing' },
        { section_in_reference: `Layer > ${references[1].title}`, verdict: 'partially_covered' },
        { section_in_reference: 'Category-only bullet without priority', verdict: 'missing' },
      ],
      already_covered: references.slice(2, 52).map(({ title }) => ({ scenario_in_reference: `Layer > ${title}` })),
      skipped_in_reference: [{ scenario_in_reference: `Layer > ${references[52].title}`, reason_to_skip: 'source-backed exclusion' }],
    }
    const verdicts = verdictsFromGapMiner({ references, comparison })
    expect(verdicts).toHaveLength(53)
    expect(verdicts.slice(0, 3).map(({ verdict }) => verdict)).toEqual(['missing', 'partial', 'full'])
    expect(verdicts.at(-1).verdict).toBe('skipped')
  })

  it('summarizes a three-trial cohort with medians, ranges, and telemetry source counts', async () => {
    const { summarizeCohort } = await loadSubject()
    const trial = (id, overrides = {}) => ({
      trial_id: id,
      source_snapshot_sha256: 'source-sha',
      template_sha256: 'template-sha',
      verification_ok: true,
      calls_used: 3,
      wall_clock_ms: 200,
      tokens_total: 20,
      token_source: 'estimated',
      unmeasured_calls: 0,
      comparison: {
        target_passed: true,
        summary: { full: 31, partial: 17, missing: 3, skipped: 2, weighted_retention: 0.75 },
      },
      ...overrides,
    })
    const result = summarizeCohort([
      trial('v5-repeat-1', { calls_used: 2, wall_clock_ms: 100, tokens_total: 10, token_source: 'exact', comparison: { target_passed: true, summary: { full: 30, partial: 18, missing: 4, skipped: 1, weighted_retention: 0.7 } } }),
      trial('v5-repeat-2'),
      trial('v5-repeat-3', { calls_used: 4, wall_clock_ms: 300, tokens_total: 30, comparison: { target_passed: true, summary: { full: 32, partial: 16, missing: 2, skipped: 3, weighted_retention: 0.8 } } }),
    ])
    expect(result.ok).toBe(true)
    expect(result.metrics.weighted_retention).toEqual({ median: 0.75, min: 0.7, max: 0.8 })
    expect(result.metrics.missing).toEqual({ median: 3, min: 2, max: 4 })
    expect(result.metrics.wall_clock_ms).toEqual({ median: 200, min: 100, max: 300 })
    expect(result.metrics.calls_used).toEqual({ median: 3, min: 2, max: 4 })
    expect(result.metrics.tokens_total).toEqual({ median: 20, min: 10, max: 30 })
    expect(result.token_sources).toEqual({ exact: 1, estimated: 2 })
  })

  it('fails a cohort when a trial changes identity, misses target, breaches budget, or has unmeasured calls', async () => {
    const { summarizeCohort } = await loadSubject()
    const base = {
      source_snapshot_sha256: 'source-sha', template_sha256: 'template-sha', verification_ok: true,
      calls_used: 2, wall_clock_ms: 100, tokens_total: 10, token_source: 'estimated', unmeasured_calls: 0,
      comparison: { target_passed: true, summary: { full: 30, partial: 18, missing: 4, skipped: 1, weighted_retention: 0.7 } },
    }
    const result = summarizeCohort([
      { ...base, trial_id: 'v5-repeat-1' },
      { ...base, trial_id: 'v5-repeat-2', template_sha256: 'changed', calls_used: 5 },
      { ...base, trial_id: 'v5-repeat-3', unmeasured_calls: 1, comparison: { ...base.comparison, target_passed: false } },
    ])
    expect(result.ok).toBe(false)
    expect(result.violations).toEqual(expect.arrayContaining([
      expect.stringContaining('template identity mismatch'),
      expect.stringContaining('call budget exceeded'),
      expect.stringContaining('semantic target failed'),
      expect.stringContaining('unmeasured calls'),
    ]))
  })
})
