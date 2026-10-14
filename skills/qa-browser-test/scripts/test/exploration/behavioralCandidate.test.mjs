import { describe, expect, it } from 'vitest'
import {
  BEHAVIORAL_CANDIDATE_FIELD,
  behavioralCandidateContractProse,
  behavioralCandidateShapeExample,
  inspectBehavioralCandidates,
  projectBehavioralCandidates,
} from '../../lib/exploration/behavioralCandidate.mjs'
import { renderC2ProbesBlock, renderInvariantAssertionsBlock } from '../../lib/scenario-execution/executorProbes.mjs'
import { behavioralCandidateOutputBlock, resultShapeJson,
  scenarioOutputBlock } from '../../lib/scenario-execution/scenarioOutputContract.mjs'

const fingerprint = 'a'.repeat(64)
const candidate = (overrides = {}) => ({
  schema_version: 'qbt-behavioral-candidate/v1',
  source: 'invariant',
  oracle: { description: 'A moved selector stays targeted', source_ref: 'requirements/BCIN-9446#R3' },
  expected_behavior: 'The selector remains targeted after the move',
  observed_behavior: 'The selector became untargeted after the move',
  reproduction_steps: ['Open the dashboard', 'Move the selector into the target panel'],
  evidence_refs: ['scenarios/scenario-01/attempts/2/screenshots/behavior.png'],
  execution: {
    run_id: 'run-1', unit_kind: 'scenario', unit_id: 'scenario-01',
    generation: 2, source_fingerprint: fingerprint,
  },
  scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'] },
  confirmation: 'candidate',
  inv_id: 'inv-targeting',
  ...overrides,
})

const context = {
  runId: 'run-1', unitKind: 'scenario', unitId: 'scenario-01', generation: 2,
  sourceFingerprint: fingerprint,
  evidencePrefix: 'scenarios/scenario-01/attempts/2/',
  scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: ['fixture-7'] },
}

describe('behavioral candidate contract', () => {
  it('accepts the sourced candidate variant and retains its exact identity', () => {
    const inspected = inspectBehavioralCandidates({ [BEHAVIORAL_CANDIDATE_FIELD]: [candidate()] }, context)
    expect(inspected.failures).toEqual([])
    expect(inspected.candidates).toEqual([candidate()])
    expect(inspected.candidates[0].execution).toMatchObject({ generation: 2, source_fingerprint: fingerprint })
  })

  it('keeps legacy absence compatible but rejects a malformed present field', () => {
    expect(inspectBehavioralCandidates({}, context)).toEqual({ rawCount: 0, candidates: [], failures: [] })
    expect(inspectBehavioralCandidates({ behavioral_candidates: 'invalid' }, context).failures)
      .toEqual([expect.objectContaining({ code: 'BEHAVIORAL_CANDIDATE_FIELD_MALFORMED' })])
    expect(inspectBehavioralCandidates({ behavioral_candidates: null }, context).failures)
      .toEqual([expect.objectContaining({ code: 'BEHAVIORAL_CANDIDATE_FIELD_MALFORMED' })])
  })

  it.each([
    ['executor confirmation', { confirmation: 'confirmed' }],
    ['missing oracle source', { oracle: { description: 'A moved selector stays targeted' } }],
    ['unknown source', { source: 'network' }],
    ['empty steps', { reproduction_steps: [] }],
    ['foreign evidence', { evidence_refs: ['scenarios/scenario-02/attempts/1/evidence.png'] }],
    ['stale generation', { execution: { ...candidate().execution, generation: 1 } }],
    ['forged scope', { scope: { ...candidate().scope, account: 'other' } }],
  ])('rejects %s before publication', (_label, overrides) => {
    const inspected = inspectBehavioralCandidates({ behavioral_candidates: [candidate(overrides)] }, context)
    expect(inspected.candidates).toEqual([])
    expect(inspected.failures).toHaveLength(1)
    expect(inspected.failures[0]).toMatchObject({ code: 'BEHAVIORAL_CANDIDATE_MALFORMED', candidate_index: 0 })
  })

  it('projects validated candidates without changing their behavioral variant', () => {
    const result = { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [candidate()] }
    expect(projectBehavioralCandidates(result, context)).toEqual(result)
    expect(() => projectBehavioralCandidates({ ...result,
      behavioral_candidates: [candidate({ confirmation: 'confirmed' })],
    }, context)).toThrow(expect.objectContaining({ code: 'BEHAVIORAL_CANDIDATE_INVALID' }))
  })

  it('publishes prose and a parseable example that cannot claim confirmation', () => {
    const prose = behavioralCandidateContractProse()
    for (const field of ['behavioral_candidates', 'oracle', 'expected_behavior', 'observed_behavior',
      'reproduction_steps', 'evidence_refs', 'execution', 'scope', 'confirmation']) {
      expect(prose).toContain(field)
    }
    expect(prose).toMatch(/active execution\s+control/)
    const example = behavioralCandidateShapeExample().replace(/<[^>]*>/g, '0')
    const parsed = JSON.parse(`{${example.replace(/,\s*$/, '')}}`)
    expect(parsed.behavioral_candidates[0].confirmation).toBe('candidate')
    expect(parsed.behavioral_candidates[0].execution).toHaveProperty('source_fingerprint')
  })
})

describe('behavioral prompt transport', () => {
  const outputArgs = { scenarioId: 'scenario-01', outputDir: '/run', errorCodes: ['OTHER'] }

  it('uses behavioral_candidates for C1/C2 and keeps defect_candidates for C3', () => {
    expect(renderInvariantAssertionsBlock([
      { inv_id: 'inv-1', invariant_text: 'Targeting persists', runtime_predicate: 'always' },
    ])).toContain('behavioral_candidates[]')
    expect(renderC2ProbesBlock({ undoRedo: true })).toContain('behavioral_candidates[]')
    const output = scenarioOutputBlock({ ...outputArgs, behavioralCandidates: true, defectCandidates: true })
    expect(output).toContain('"behavioral_candidates"')
    expect(output).toContain('"defect_candidates"')
  })

  it('renders the persisted unsupported C2 reason without inventing probes', () => {
    const block = renderC2ProbesBlock({ disabledReason: 'playwright capability unavailable' })
    expect(block).toContain('C2')
    expect(block).toContain('playwright capability unavailable')
    expect(block).not.toMatch(/Undo \/ redo then assert restore/)
  })

  it('keeps the behavioral landing zone opt-in and its enabled JSON shape parseable', () => {
    expect(scenarioOutputBlock(outputArgs)).not.toContain(BEHAVIORAL_CANDIDATE_FIELD)
    const shape = resultShapeJson('scenario-01', '', false, true)
    const parsed = JSON.parse(shape.slice(shape.indexOf('```json') + 7, shape.lastIndexOf('```'))
      .replace(/<[^>]*>/g, '0'))
    expect(parsed.behavioral_candidates).toHaveLength(1)
  })

  it('renders its standalone fenced example as exact JSON', () => {
    const block = behavioralCandidateOutputBlock({ scenarioId: 'scenario-01',
      evidencePrefix: 'scenarios/scenario-01/screenshots' })
    const fenced = block.match(/```json\n([\s\S]*?)\n```/)?.[1]
    expect(() => JSON.parse(fenced)).not.toThrow()
    expect(JSON.parse(fenced).behavioral_candidates[0].generation).toBeUndefined()
    expect(JSON.parse(fenced).behavioral_candidates[0].execution.generation).toBe(1)
  })
})
