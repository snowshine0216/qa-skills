import { describe, expect, it } from 'vitest'
import { createExactEvaluator } from '../../lib/campaign/exactChecks.mjs'
import { createSemanticArchive } from '../../lib/campaign/semanticArchive.mjs'
import { createReconciler } from '../../lib/campaign/reconciliation.mjs'
import { buildCampaignReport } from '../../lib/campaign/reportBuilder.mjs'
import { repetitionStatus } from '../../lib/campaign/reportRepository.mjs'

const digest = 'a'.repeat(64)
const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 })
const coordinate = path => ({ path, digest, line: 1, ordinal: 1, title: 'scenario' })
const exactInput = () => ({
  identity, expected_identity: identity,
  sources: {
    input_lock: { identity, path: '/frozen/inputs.lock.json', digest },
    binding: { identity, path: '/trial/qpo-binding.json', digest, task_identity: identity, run_identity: identity, trace_identity: identity, plan_identity: identity, receipt_identity: identity, child_receipt_validation: { ok: true, failures: [] } },
  },
  digests: { expected: { lock: digest }, actual: { lock: digest }, coordinates: [coordinate('/frozen/lock.json')] },
  cutoff: { ok: true, coordinates: [coordinate('/frozen/cutoff.json')] },
  jira: { expected_keys: ['BCVE-6124'], searched_keys: ['BCVE-6124'], complete: true, coordinates: [coordinate('/frozen/jira.json')] },
  github: { complete: true, expected_keys: ['BCVE-6124'], searched_keys: ['BCVE-6124'], dispositions: [{ key: 'BCVE-6124', disposition: 'included', fetch_status: 'complete', terminal: true }], coordinates: [coordinate('/frozen/github.json')] },
  plan: { grammar_ok: true, coordinates: [coordinate('/trial/plan.md')] },
  golden: { expected_count: 1, accounted_count: 1, coordinates: [coordinate('/golden/obligations.json')] },
  defects: { expected_keys: ['BCVE-9001'], included_keys: ['BCVE-9001'], excluded_keys: [], coordinates: [coordinate('/defects/report.md')] },
  exact_coverage: [
    { id: 'golden-1', kind: 'golden', priority: 'P0', status: 'covered', generated_coordinate: coordinate('/trial/plan.md'), answer_coordinate: coordinate('/golden/obligations.json'), support_coordinates: [coordinate('/trial/plan.md')], judges: ['generated-vs-golden'] },
    { id: 'generated:0001', kind: 'generated', priority: 'P0', status: 'covered', unsupported: false, generated_coordinate: coordinate('/trial/plan.md'), answer_coordinate: coordinate('/golden/obligations.json'), support_coordinates: [coordinate('/golden/obligations.json')], support_refs: [{ kind: 'golden', id: 'golden-1', answer_coordinate: coordinate('/golden/obligations.json') }], judges: [] },
  ],
  contamination: { matches: [], coordinates: [coordinate('/trial/plan.md')] },
  design: { ok: true, coordinates: [coordinate('/frozen/figma.json')] },
  phases: { complete: true, coordinates: [coordinate('/trial/trace.json')] },
  model: { orchestrator_ok: true, children_ok: true, coordinates: [coordinate('/trial/receipts.json')] },
})
const evaluator = value => createExactEvaluator({ expectedIdentity: identity, frozenEvidence: value })

describe('exact evaluation', () => {
  it('returns frozen valid evidence only when every required pure check passes', () => {
    const result = evaluator(exactInput()).evaluate({ identity, cutoff: { ok: true } })
    expect(result.status).toBe('valid')
    expect(result.checks).toHaveLength(13)
    expect(result.evidence_coordinates).toHaveLength(13)
    expect(Object.isFrozen(result.checks)).toBe(true)
  })

  it('fails closed and preserves named evidence for digest, cutoff, GitHub, coordinates, contamination, phase, and model failures', () => {
    const input = exactInput()
    input.digests.actual.lock = 'b'.repeat(64)
    input.cutoff.ok = false
    input.github.dispositions[0].fetch_status = 'fetch_failed'
    input.exact_coverage[0].generated_coordinate = null
    input.contamination.matches = ['BCFR-4963']
    input.phases.complete = false
    input.model.children_ok = false
    const result = evaluator(input).evaluate({ identity })
    expect(result.status).toBe('invalid')
    expect(result.checks.filter(check => check.status === 'invalid').map(check => check.name)).toEqual(expect.arrayContaining(['input_digests', 'cutoff_isolation', 'github_dispositions', 'exact_coordinates', 'foreign_feature_contamination', 'phase_completeness', 'model_receipts']))
    expect(result.checks.every(check => check.evidence_coordinates.length > 0)).toBe(true)
  })

  it('rejects the remaining identity, Jira, grammar, Golden, defect, and design contract violations', () => {
    const cases = [
      ['feature_identity', value => { value.identity = { ...identity, attempt: 2 } }],
      ['jira_search_coverage', value => { value.jira.searched_keys = [] }],
      ['plan_grammar', value => { value.plan.grammar_ok = false }],
      ['golden_obligation_accounting', value => { value.golden.accounted_count = 0 }],
      ['defect_key_partition', value => { value.defects.included_keys = [] }],
      ['design_provenance', value => { value.design.ok = false }],
    ]
    for (const [name, mutate] of cases) {
      const value = exactInput()
      mutate(value)
      expect(evaluator(value).evaluate({ identity }).checks.find(check => check.name === name)?.status).toBe('invalid')
    }
  })

  it('rejects missing identities and ignores caller-provided favorable check flags', () => {
    const untrusted = exactInput(); untrusted.cutoff.ok = false
    expect(evaluator(untrusted).evaluate({ identity, cutoff: { ok: true } }).status).toBe('invalid')
    expect(evaluator(exactInput()).evaluate({}).status).toBe('invalid')
  })

  it('rejects cross-attempt phase/model coordinates even when caller booleans claim success', () => {
    const value = exactInput()
    value.sources.binding.run_identity = { ...identity, attempt: 2 }
    value.phases.identity = { ...identity, attempt: 2 }
    value.model.identity = { ...identity, attempt: 2 }
    value.model.child_receipt_validation = { ok: false, failures: ['foreign attempt'] }
    const result = evaluator(value).evaluate({ identity })
    expect(result.checks.find(check => check.name === 'phase_completeness')?.status).toBe('invalid')
    expect(result.checks.find(check => check.name === 'model_receipts')?.status).toBe('invalid')
  })

  it('rejects boolean-only self-attestation without campaign-owned lock and binding sources', () => {
    const value = exactInput(); delete value.sources
    expect(evaluator(value).evaluate({ identity }).status).toBe('invalid')
  })

  it.each([
    ['null answer coordinate on an answer row', value => { value.exact_coverage[0].answer_coordinate = null }],
    ['missing support coordinate on a covered answer row', value => { value.exact_coverage[0].support_coordinates = [] }],
    ['missing judge on an answer row', value => { value.exact_coverage[0].judges = [] }],
    ['unsupported answer status', value => { value.exact_coverage[0].status = 'unknown' }],
    ['duplicate answer row', value => { value.exact_coverage.push(structuredClone(value.exact_coverage[0])) }],
    ['unsorted generated support refs', value => {
      value.exact_coverage = [{ id: 'generated:1', kind: 'generated', priority: 'P0', status: 'covered', unsupported: false, generated_coordinate: coordinate('/trial/plan.md'), answer_coordinate: coordinate('/golden/obligations.json'), support_coordinates: [coordinate('/golden/obligations.json'), coordinate('/defects/report.md')], support_refs: [{ kind: 'golden', id: 'z', answer_coordinate: coordinate('/golden/obligations.json') }, { kind: 'defect', id: 'a', answer_coordinate: coordinate('/defects/report.md') }], judges: [] }]
    }],
    ['generated support/coordinate disagreement', value => {
      value.exact_coverage = [{ id: 'generated:1', kind: 'generated', priority: 'P0', status: 'covered', unsupported: false, generated_coordinate: coordinate('/trial/plan.md'), answer_coordinate: coordinate('/golden/obligations.json'), support_coordinates: [coordinate('/defects/report.md')], support_refs: [{ kind: 'golden', id: 'z', answer_coordinate: coordinate('/golden/obligations.json') }], judges: [] }]
    }],
    ['generated coordinate missing title', value => {
      value.exact_coverage = [{ id: 'generated:0001', kind: 'generated', priority: 'P0', status: 'missing', unsupported: true, generated_coordinate: { ...coordinate('/trial/plan.md'), title: '' }, answer_coordinate: null, support_coordinates: [], support_refs: [], judges: [] }]
    }],
    ['answer judge has wrong exact comparator', value => { value.exact_coverage[0].judges = ['generated-vs-defects'] }],
    ['answer support coordinate lacks ordinal', value => { delete value.exact_coverage[0].support_coordinates[0].ordinal }],
    ['answer generated coordinate is not first support', value => { value.exact_coverage[0].generated_coordinate = { ...coordinate('/trial/plan.md'), line: 2 } }],
    ['generated judges are not empty', value => { value.exact_coverage[1].judges = ['generated-vs-golden'] }],
    ['generated id ordinal disagrees with coordinate', value => { value.exact_coverage[1].id = 'generated:0002' }],
    ['answer support has no generated back-reference', value => { value.exact_coverage[0].support_coordinates.push({ ...coordinate('/trial/plan.md'), line: 2, ordinal: 2 }) }],
    ['generated reference has no answer support', value => { value.exact_coverage[0].support_coordinates = [] }],
    ['defect answer omits post-cutoff proof', value => {
      value.exact_coverage[0] = { ...value.exact_coverage[0], id: 'BCVE-9001', kind: 'defect', judges: ['generated-vs-defects'] }
      value.exact_coverage[1].support_refs[0] = { ...value.exact_coverage[1].support_refs[0], kind: 'defect', id: 'BCVE-9001' }
    }],
  ])('rejects exact coverage invariant: %s', (_label, mutate) => {
    const value = exactInput(); mutate(value)
    expect(evaluator(value).evaluate({ identity }).checks.find(check => check.name === 'exact_coordinates')?.status).toBe('invalid')
  })

  it('accepts generated references sorted only by kind and ID even when answer coordinates are not line-sorted', () => {
    const value = exactInput(); const generated = value.exact_coverage[1]
    const defectAnswer = { id: 'BCVE-9001', kind: 'defect', priority: 'P1', post_cutoff: true, status: 'covered', generated_coordinate: generated.generated_coordinate, answer_coordinate: { ...coordinate('/jira.json'), line: 9 }, support_coordinates: [generated.generated_coordinate], judges: ['generated-vs-defects'] }
    generated.support_refs = [
      { kind: 'defect', id: 'BCVE-9001', answer_coordinate: defectAnswer.answer_coordinate },
      { kind: 'golden', id: 'golden-1', answer_coordinate: value.exact_coverage[0].answer_coordinate },
    ]
    generated.answer_coordinate = defectAnswer.answer_coordinate
    generated.support_coordinates = generated.support_refs.map(row => row.answer_coordinate)
    value.exact_coverage.push(defectAnswer)
    expect(evaluator(value).evaluate({ identity }).checks.find(check => check.name === 'exact_coordinates')?.status).toBe('valid')
  })

  it('deduplicates GitHub dispositions by normalized Jira key instead of PR identity', () => {
    const value = exactInput()
    value.github.dispositions.push({ key: 'bcve-6124', pr: 9999, disposition: 'included', fetch_status: 'complete', terminal: true })
    expect(evaluator(value).evaluate({ identity }).checks.find(check => check.name === 'github_dispositions')?.status).toBe('invalid')
  })

  it('rejects dot identity segments before evidence or archive paths are constructed', async () => {
    expect(evaluator({ ...exactInput(), identity: { ...identity, lane: '.' } }).evaluate({ identity: { ...identity, lane: '.' } }).status).toBe('invalid')
    const service = createSemanticArchive({ canonical_gap_miner_root: '/gap-miner', archive_root: '/archive', realpath: async path => path, exists: async () => false, dispatch: async () => ({}), archiveDirectoryNoReplace: async () => ({}), hashDirectory: async () => digest })
    await expect(service.run({ identity: { ...identity, case_id: '..' }, judge: 'generated-vs-golden', run: 1 })).rejects.toThrow(/identity/i)
  })
})

const REDUCED_NAMES = [
  'feature_identity', 'input_digests', 'cutoff_isolation', 'jira_search_coverage', 'github_dispositions',
  'plan_grammar', 'golden_obligation_accounting', 'defect_key_partition', 'exact_coordinates',
  'foreign_feature_contamination', 'design_provenance', 'generator_completeness', 'generator_receipts',
]
const CURRENT_NAMES = [
  'feature_identity', 'input_digests', 'cutoff_isolation', 'jira_search_coverage', 'github_dispositions',
  'plan_grammar', 'golden_obligation_accounting', 'defect_key_partition', 'exact_coordinates',
  'foreign_feature_contamination', 'design_provenance', 'phase_completeness', 'model_receipts',
]
const reducedInput = () => {
  const value = exactInput()
  value.sources.binding = { identity, path: '/trial/generator-binding.json', digest }
  value.generator = { complete: true, receipts_ok: true, identity, coordinates: [coordinate('/trial/generator-binding.json')] }
  delete value.phases
  delete value.model
  return value
}
const reducedEvaluator = value => createExactEvaluator({ expectedIdentity: identity, frozenEvidence: value, checkNames: REDUCED_NAMES })

describe('reduced generator exact evaluation', () => {
  it('uses generator_completeness and generator_receipts instead of the Current QPO pair', () => {
    const result = reducedEvaluator(reducedInput()).evaluate({ identity })
    expect(result.status).toBe('valid')
    expect(result.checks.map(check => check.name)).toEqual(REDUCED_NAMES)
    expect(result.checks.some(check => check.name === 'phase_completeness' || check.name === 'model_receipts')).toBe(false)
  })

  it('does not require child receipts, phases, or model sources on the reduced name set', () => {
    const value = reducedInput()
    expect(value.sources.binding.child_receipt_validation).toBeUndefined()
    expect(value.phases).toBeUndefined()
    expect(value.model).toBeUndefined()
    expect(reducedEvaluator(value).evaluate({ identity }).status).toBe('valid')
  })

  it('ignores binding.ok and caller-supplied favorable generator flags', () => {
    const value = reducedInput()
    value.sources.binding.ok = true
    value.generator.complete = false
    value.generator.receipts_ok = false
    const result = reducedEvaluator(value).evaluate({ identity, generator: { complete: true, receipts_ok: true } })
    expect(result.status).toBe('invalid')
    expect(result.checks.find(check => check.name === 'generator_completeness')?.status).toBe('invalid')
    expect(result.checks.find(check => check.name === 'generator_receipts')?.status).toBe('invalid')
  })

  it('keeps the default evaluator on the Current QPO 13 names including child-receipt fail-closed', () => {
    expect(evaluator(exactInput()).evaluate({ identity }).checks.map(check => check.name)).toEqual(CURRENT_NAMES)
    const missingChild = exactInput()
    delete missingChild.sources.binding.child_receipt_validation
    expect(evaluator(missingChild).evaluate({ identity }).checks.find(check => check.name === 'feature_identity')?.status).toBe('invalid')
  })
})
