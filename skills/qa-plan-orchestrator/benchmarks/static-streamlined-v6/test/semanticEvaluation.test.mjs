import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

const loadSubject = async () => import('../lib/semanticEvaluation.mjs').catch(() => ({
  extractReferenceRows: () => [],
  randomizeReferences: () => [],
  buildBlindEvaluationPrompt: () => 'module missing static-s4',
  validateEvaluatorOutput: () => ({ ok: false, violations: ['module missing'] }),
  conservativeSemanticJoin: () => ({ rows: [], agreement: 0 }),
  validateDistinctSeeds: () => ['module missing'],
}))

const verdictRows = (references, verdict) => references.map(({ reference_id }) => ({ reference_id, verdict, rationale: 'observable coverage checked' }))

describe('blind semantic evaluation', () => {
  it('extracts and deterministically randomizes exactly 53 reference rows with recorded seeds', async () => {
    const { extractReferenceRows, randomizeReferences } = await loadSubject()
    const control = await readFile(new URL('../fixtures/baselines/v4-control.md', import.meta.url), 'utf8')
    const references = extractReferenceRows(control)
    const first = randomizeReferences(references, 's4-repeat-1/evaluator-1')
    const again = randomizeReferences(references, 's4-repeat-1/evaluator-1')
    const second = randomizeReferences(references, 's4-repeat-1/evaluator-2')

    expect(references).toHaveLength(53)
    expect(new Set(references.map((row) => row.reference_id)).size).toBe(53)
    expect(first).toEqual(again)
    expect(first.map((row) => row.reference_id)).not.toEqual(second.map((row) => row.reference_id))
    expect(first.map((row) => row.reference_id).sort()).toEqual(references.map((row) => row.reference_id).sort())
  })

  it('blinds profile and arm identity from evaluator prompt inputs', async () => {
    const { buildBlindEvaluationPrompt } = await loadSubject()
    const prompt = buildBlindEvaluationPrompt({
      candidateText: '# Candidate\nprofile static-s4 static-s5 static-s6\narm_id: dynamic-template-v5',
      references: [{ reference_id: 'REF-001', priority: 'P0', title: 'Scenario one' }],
      evaluatorPrompt: 'Compare candidate coverage.', evaluatorRubric: 'full | partial | missing | skipped', seed: 'static-s4/evaluator-1',
      outputPath: '/tmp/qpo-evaluator-staging/01234567-89ab-cdef-0123-456789abcdef/result.json',
    })

    expect(prompt).toContain('REF-001')
    expect(prompt).not.toMatch(/static-s[456]|dynamic-template-v5|profile_id|arm_id/i)
    expect(prompt).not.toContain('candidate.md')
    expect(prompt).not.toContain('reference.md')
    expect(prompt).not.toContain('Read only these exact absolute benchmark inputs')
    expect(prompt).toContain('/tmp/qpo-evaluator-staging/01234567-89ab-cdef-0123-456789abcdef/result.json')
    expect(prompt).toContain('"agent_name": "qa-plan-comparator"')
    expect(prompt).toContain('"reasoning_effort": "high"')
  })

  it('requires one valid row per reference plus declared evaluator metadata', async () => {
    const { validateEvaluatorOutput } = await loadSubject()
    const references = Array.from({ length: 53 }, (_, index) => ({ reference_id: `REF-${String(index + 1).padStart(3, '0')}` }))
    const output = {
      evaluator_output_schema_version: 1,
      metadata: { agent_name: 'qa-plan-comparator', model_id: 'gpt-test', reasoning_effort: 'high' },
      verdicts: verdictRows(references, 'full'),
    }

    expect(validateEvaluatorOutput(output, references).violations).toEqual([])
    expect(validateEvaluatorOutput({ ...output, verdicts: output.verdicts.slice(1) }, references).violations)
      .toContain('expected exactly 53 evaluator rows, found 52')
    expect(validateEvaluatorOutput({ ...output, metadata: { ...output.metadata, model_id: '' } }, references).violations)
      .toContain('evaluator model_id is required')
  })

  it('joins conservatively, calculates exact agreement, and requires adjudication below 80%', async () => {
    const { conservativeSemanticJoin } = await loadSubject()
    const references = Array.from({ length: 53 }, (_, index) => ({ reference_id: `REF-${String(index + 1).padStart(3, '0')}` }))
    const left = verdictRows(references, 'full')
    const right = verdictRows(references, 'full').map((row, index) => (
      index < 11 ? { ...row, verdict: index === 0 ? 'partial' : 'missing' } : row
    ))
    const result = conservativeSemanticJoin(left, right, references)

    expect(result.rows[0].verdict).toBe('partial')
    expect(result.rows[1].verdict).toBe('missing')
    expect(result.summary).toMatchObject({ full: 42, partial: 1, missing: 10, skipped: 0 })
    expect(result.agreement).toBeCloseTo(42 / 53)
    expect(result.adjudication_required).toBe(true)
    expect(result.conservative_retention).toBeCloseTo(42.5 / 53)
  })

  it('rejects reused evaluator order seeds', async () => {
    const { validateDistinctSeeds } = await loadSubject()
    expect(validateDistinctSeeds(['seed-1', 'seed-2'])).toEqual([])
    expect(validateDistinctSeeds(['seed-1', 'seed-1'])).toContain('evaluator randomization seeds must be distinct')
  })
})
