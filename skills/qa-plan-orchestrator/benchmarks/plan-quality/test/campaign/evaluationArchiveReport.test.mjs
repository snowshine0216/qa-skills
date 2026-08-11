import { describe, expect, it } from 'vitest'
import { createExactEvaluator } from '../../lib/campaign/exactChecks.mjs'
import { createSemanticArchive } from '../../lib/campaign/semanticArchive.mjs'
import { createReconciler } from '../../lib/campaign/reconciliation.mjs'
import { buildCampaignReport } from '../../lib/campaign/reportBuilder.mjs'
import { repetitionStatus } from '../../lib/campaign/reportRepository.mjs'
import { deriveReconciliationProjection, receiptFromSnapshot } from '../../lib/campaign/reconciliationProjection.mjs'

const digest = 'a'.repeat(64)
const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 })
const coordinate = path => ({ path, digest, line: 1, ordinal: 1, title: 'scenario' })
const generatedOnly = [{ id: 'generated:0001', kind: 'generated', judges: [], unsupported: true, disposition: 'missing' }]
const judgeFor = kind => kind === 'golden' ? 'generated-vs-golden' : kind === 'defect' ? 'generated-vs-defects' : null
const scoreAttempt = ({ identity: value, rows, contamination = 0 }) => {
  const exactRows = rows.map(({ disposition, ...row }) => ({ ...row, priority: row.priority ?? 'P0', status: disposition === 'covered_exact' ? 'covered' : 'missing', judges: judgeFor(row.kind) ? [judgeFor(row.kind)] : [], post_cutoff: row.post_cutoff === true, unsupported: row.unsupported === true, generated_coordinate: coordinate(`/plan/${row.id}`), answer_coordinate: row.kind === 'generated' ? null : coordinate(`/answer/${row.id}`), support_coordinates: [], support_refs: [] }))
  const judges = [...new Set(exactRows.flatMap(row => row.judges))]
  const snapshots = judges.flatMap(judge => [1, 2].map(run => {
    const role = judge === 'generated-vs-golden' ? 'qa-plan-comparator' : 'qa-gap-analyzer'
    const verdicts = Object.fromEntries(exactRows.filter(row => row.judges.includes(judge)).map(row => [row.id, rows.find(source => source.id === row.id).disposition === 'missing' ? 'missing' : 'covered']))
    return { validation: { schema_version: 1, reader: 'semantic-archive-reader', current_bytes: true }, receipt: { schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity: value, judge, run, role, created: true, no_replace: true, destination: `/archive/${value.lane}/${value.trial}/${judge}/${run}`, source: `/source/${value.lane}/${value.trial}/${judge}/${run}`, source_digest: digest, destination_digest: digest, artifact: { path: `/archive/${judge}/${run}/result.json`, digest } }, directoryDigest: digest, results: { role, verdicts } }
  }))
  const reconciliationRows = exactRows.map(row => deriveReconciliationProjection({ identity: value, exact: row, semantic_receipts: row.kind === 'generated' ? [] : snapshots.filter(snapshot => snapshot.receipt.judge === row.judges[0]).map(snapshot => receiptFromSnapshot({ snapshot, id: row.id })) }))
  return { identity: value, exact: { status: 'valid', rows: exactRows, measurements: { contamination_count: contamination } }, semantic_snapshots: snapshots, reconciliation: { status: 'valid', rows: reconciliationRows } }
}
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
describe('semantic archive', () => {
  it('uses the named role and produces two independent no-replace archives per judge', async () => {
    const calls = []
    const service = createSemanticArchive({ canonical_gap_miner_root: '/gap-miner', archive_root: '/archive', realpath: async path => path,
      exists: async () => false,
      dispatch: async call => { calls.push(call); return { role: call.role, output_directory: call.canonical_directory } },
      archiveDirectoryNoReplace: async ({ source, destination }) => ({ source, destination, source_digest: digest, destination_digest: digest, created: true, no_replace: true }),
      hashDirectory: async () => digest,
    })
    const result = await service.runJudgePair({ identity, judge: 'generated-vs-golden' })
    expect(calls.map(call => call.role)).toEqual(['qa-plan-comparator', 'qa-plan-comparator'])
    expect(result.archives).toHaveLength(2)
    expect(new Set(result.archives.map(row => row.destination)).size).toBe(2)
  })

  it('refuses a pre-existing canonical directory before dispatch', async () => {
    const service = createSemanticArchive({ canonical_gap_miner_root: '/gap-miner', archive_root: '/archive', realpath: async path => path, exists: async () => true, dispatch: async () => { throw new Error('must not dispatch') }, archiveDirectoryNoReplace: async () => ({}), hashDirectory: async () => digest })
    await expect(service.runJudgePair({ identity, judge: 'generated-vs-defects' })).rejects.toThrow(/pre-existing canonical/i)
  })

  it('selects qa-gap-analyzer for the dedicated-defect judge', async () => {
    const roles = []
    const service = createSemanticArchive({ canonical_gap_miner_root: '/gap-miner', archive_root: '/archive', realpath: async path => path,
      exists: async () => false,
      dispatch: async call => { roles.push(call.role); return { role: call.role, output_directory: call.canonical_directory } },
      archiveDirectoryNoReplace: async ({ source, destination }) => ({ source, destination, source_digest: digest, destination_digest: digest, created: true, no_replace: true }),
      hashDirectory: async () => digest,
    })
    await service.runJudgePair({ identity, judge: 'generated-vs-defects' })
    expect(roles).toEqual(['qa-gap-analyzer', 'qa-gap-analyzer'])
  })
})

describe('reconciliation and report', () => {
  const semantic = (verdict, path, judge = 'golden', run = 1) => ({ schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', verdict, artifact: coordinate(path), judge: judge === 'golden' ? 'generated-vs-golden' : 'generated-vs-defects', run, role: judge === 'golden' ? 'qa-plan-comparator' : 'qa-gap-analyzer', identity, source: `/judge-source/${judge}/${run}`, destination: `/judge-archive/${judge}/${run}`, source_digest: digest, destination_digest: digest, created: true, no_replace: true, receipt: { source: `/judge-source/${judge}/${run}`, destination: `/judge-archive/${judge}/${run}`, source_digest: digest, destination_digest: digest, created: true, no_replace: true } })
  const archive = (input, receipt) => ({ receipt: receipt(input), results: { verdicts: { [input.id]: receipt(input).verdict } } })
  const reconciler = (exact, receipt = ({ judge, run }) => semantic(judge === 'generated-vs-golden' ? 'covered' : 'missing', `/judge/${judge}/${run}`, judge === 'generated-vs-golden' ? 'golden' : 'defect', run)) => createReconciler({ readExactReceipt: async () => exact, readSemanticArchive: async input => archive(input, receipt) })
  it('uses only the five allowed dispositions and excludes uncertain and invalid rows from denominators', async () => {
    const exact = { status: 'valid', identity, rows: [
        { id: 'exact', kind: 'golden', priority: 'P0', status: 'covered', generated_coordinate: coordinate('/plan'), judges: ['generated-vs-golden'] },
        { id: 'semantic', status: 'missing', generated_coordinate: coordinate('/plan/semantic'), judges: ['generated-vs-golden'] },
        { id: 'missing', status: 'missing', generated_coordinate: coordinate('/plan/missing'), judges: ['generated-vs-golden'] },
        { id: 'uncertain', status: 'missing', generated_coordinate: coordinate('/plan/uncertain'), judges: ['generated-vs-golden'] },
      ] }
    const result = await reconciler(exact, ({ run, id }) => semantic(id === 'exact' || id === 'missing' ? 'missing' : id === 'uncertain' && run === 2 ? 'missing' : 'covered', `/judge/${id}/${run}`, 'golden', run)).reconcile({ identity, exact_receipt: 'trusted' })
    expect(result.rows.map(row => row.disposition)).toEqual(['covered_exact', 'covered_semantic', 'missing', 'needs_human_review'])
    expect(result.rows[0]).toMatchObject({ kind: 'golden', priority: 'P0' })
    expect(result.denominators).toEqual({ eligible: 3, covered: 2, missing: 1 })
    const invalid = await reconciler({ status: 'invalid', identity, rows: [{ id: 'bad', status: 'missing', judges: ['generated-vs-golden'] }] }).reconcile({ identity, exact_receipt: 'trusted' })
    expect(invalid.rows[0].disposition).toBe('invalid')
    expect(invalid.denominators.eligible).toBe(0)
  })

  it('reconciles structurally valid generated rows exactly without semantic archives', async () => {
    const exact = { status: 'valid', identity, rows: [
      { id: 'golden-1', kind: 'golden', priority: 'P0', status: 'covered', generated_coordinate: coordinate('/plan/generated'), answer_coordinate: coordinate('/golden'), support_coordinates: [coordinate('/plan/generated')], judges: ['generated-vs-golden'] },
      { id: 'generated:0001', kind: 'generated', priority: 'P0', status: 'covered', unsupported: false, generated_coordinate: coordinate('/plan/generated'), answer_coordinate: coordinate('/golden'), support_coordinates: [coordinate('/golden')], support_refs: [{ kind: 'golden', id: 'golden-1', answer_coordinate: coordinate('/golden') }], judges: [] },
      { id: 'generated:0002', kind: 'generated', priority: 'P1', status: 'missing', unsupported: true, generated_coordinate: { ...coordinate('/plan/missing'), ordinal: 2 }, answer_coordinate: null, support_coordinates: [], support_refs: [], judges: [] },
    ] }
    const result = await reconciler(exact).reconcile({ identity, exact_receipt: 'trusted' })
    expect(result).toMatchObject({ status: 'valid', rows: [{ disposition: 'covered_exact' }, { disposition: 'covered_exact', semantic_receipts: [] }, { disposition: 'missing', semantic_receipts: [] }] })
  })

  it('marks malformed generated coordinates or support refs invalid', async () => {
    const exact = { status: 'valid', identity, rows: [{ id: 'generated:0001', kind: 'generated', status: 'covered', unsupported: false, generated_coordinate: coordinate('/plan/generated'), answer_coordinate: coordinate('/golden'), support_coordinates: [coordinate('/golden')], support_refs: [], judges: [] }] }
    const result = await reconciler(exact).reconcile({ identity, exact_receipt: 'trusted' })
    expect(result).toMatchObject({ status: 'invalid', rows: [{ disposition: 'invalid' }] })
  })

  it('renders separately linked exact and semantic evidence and makes invalid/disagreement prominent', async () => {
    const reconciliation = await reconciler({ status: 'invalid', identity, rows: [{ id: 'bad', status: 'missing', answer_coordinate: coordinate('/golden'), judges: ['generated-vs-golden'] }] }).reconcile({ identity, exact_receipt: 'trusted' })
    const report = buildCampaignReport({ exact: evaluator(exactInput()).evaluate({ identity }), reconciliation, semantic_archives: [] })
    expect(report.markdown).toContain('## Exact evidence')
    expect(report.markdown).toContain('## Semantic evidence')
    expect(report.markdown).toContain('**INVALID**')
    expect(report.markdown).toContain('[/missing-evidence/reconciliation-bad.json]')
  })

  it('computes the approved aggregate metrics and a digest-bound JSON report', () => {
    const attempts = [
      scoreAttempt({ identity: { ...identity, trial: 1 }, rows: [
        { id: 'g-p0', kind: 'golden', priority: 'P0', disposition: 'covered_exact' },
        { id: 'g-p1', kind: 'golden', priority: 'P1', disposition: 'covered_semantic' },
        { id: 'd-post', kind: 'defect', post_cutoff: true, priority: 'P1', disposition: 'missing' },
        { id: 'generated:0001', kind: 'generated', unsupported: true, disposition: 'missing' },
      ] }),
      scoreAttempt({ identity: { ...identity, trial: 2 }, contamination: 1, rows: [
        { id: 'g-p0', kind: 'golden', priority: 'P0', disposition: 'covered_exact' },
        { id: 'g-p1', kind: 'golden', priority: 'P1', disposition: 'missing' },
      ] }),
      scoreAttempt({ identity: { ...identity, trial: 3 }, rows: [
        { id: 'g-p0', kind: 'golden', priority: 'P0', disposition: 'covered_exact' },
        { id: 'g-p1', kind: 'golden', priority: 'P1', disposition: 'covered_semantic' },
      ] }),
      scoreAttempt({ identity: { ...identity, lane: 'design_shadow', trial: 1 }, rows: [
        { id: 'g-p0', kind: 'golden', priority: 'P0', disposition: 'missing' },
        { id: 'g-p1', kind: 'golden', priority: 'P1', disposition: 'covered_semantic' },
      ] }),
    ]
    const report = buildCampaignReport({ attempts, scope: { campaign: identity.campaign, case_id: identity.case_id } })
    expect(report.json.metrics).toMatchObject({ golden_recall: expect.any(Number), p0_recall: expect.any(Number), p1_recall: expect.any(Number), post_cutoff_defect_recall: 0, exact_credit: expect.any(Number), semantic_credit: expect.any(Number), unsupported_rate: expect.any(Number), contamination_count: 1, judge_disagreement: 0, primary_variance: expect.any(Number), design_shadow_delta: expect.any(Number) })
    expect(report.markdown).toContain('Golden recall')
    expect(report.digest).toMatch(/^[0-9a-f]{64}$/)
  })

  it('does not invent a design-shadow delta before a shadow attempt exists', () => {
    const attempts = [scoreAttempt({ identity, rows: [{ id: 'g', kind: 'golden', disposition: 'covered_exact' }] })]
    expect(buildCampaignReport({ attempts }).json.metrics.design_shadow_delta).toBeNull()
  })

  it('escalates design-shadow repetitions on a primary disposition delta', () => {
    const attempts = [
      scoreAttempt({ identity, rows: [{ id: 'g', kind: 'golden', disposition: 'covered_exact' }] }),
      scoreAttempt({ identity: { ...identity, lane: 'design_shadow' }, rows: [{ id: 'g', kind: 'golden', disposition: 'missing' }] }),
    ]
    const config = { cases: [identity.case_id], lanes: ['cutoff_clean', 'design_shadow'], laneTrialCount: lane => lane === 'cutoff_clean' ? 1 : 1, laneMaxTrialCount: lane => lane === 'design_shadow' ? 3 : 1 }
    expect(repetitionStatus({ attempts, config, case_id: identity.case_id }).rows.find(row => row.lane === 'design_shadow')).toMatchObject({ escalated: true, required: 3, complete: false })
  })

  it('rejects caller-fabricated exact rows with incompatible judge contracts', async () => {
    const exact = { status: 'valid', identity, rows: [{ id: 'both', status: 'missing', generated_coordinate: coordinate('/plan/both'), judges: ['generated-vs-golden', 'generated-vs-defects'] }] }
    const result = await reconciler(exact, ({ judge, run }) => semantic(judge === 'generated-vs-golden' ? 'covered' : 'missing', `/judge/${judge}/${run}`, judge === 'generated-vs-golden' ? 'golden' : 'defect', run)).reconcile({ identity, exact_receipt: 'trusted', exact })
    expect(result.rows[0].disposition).toBe('invalid')
    const duplicate = await reconciler(exact, ({ judge, run }) => ({ ...semantic('covered', '/dup', judge === 'generated-vs-golden' ? 'golden' : 'defect', run), run: 1 })).reconcile({ identity, exact_receipt: 'trusted' })
    expect(duplicate.rows[0].disposition).toBe('invalid')
  })

  it('captures identity before receipt-reader awaits so caller mutation cannot split provenance', async () => {
    const mutable = { ...identity }
    const exact = { status: 'valid', identity, rows: [{ id: 'race', status: 'missing', generated_coordinate: coordinate('/plan/race'), judges: ['generated-vs-golden'] }] }
    const service = createReconciler({
      readExactReceipt: async () => { mutable.attempt = 2; return exact },
      readSemanticArchive: async ({ identity: captured, judge, run, id }) => ({ receipt: { ...semantic('covered', `/judge/race/${run}`, 'golden', run), identity: captured }, results: { verdicts: { [id]: 'covered' } } }),
    })
    const result = await service.reconcile({ identity: mutable, exact_receipt: 'trusted' })
    expect(result.rows[0].disposition).toBe('covered_semantic')
    expect(result.rows[0].semantic_receipts.every(receipt => receipt.identity.attempt === 1)).toBe(true)
    expect(result.rows[0].identity.attempt).toBe(1)
  })
})
