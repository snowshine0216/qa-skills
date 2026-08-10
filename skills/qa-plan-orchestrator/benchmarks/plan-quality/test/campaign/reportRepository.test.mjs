import { describe, expect, it } from 'vitest'
import { classifyAttempts, eligibleRows } from '../../lib/campaign/attemptEligibility.mjs'
import { buildCampaignReport } from '../../lib/campaign/reportBuilder.mjs'
import { repetitionStatus } from '../../lib/campaign/reportRepository.mjs'
import { deriveReconciliationProjection, receiptFromSnapshot } from '../../lib/campaign/reconciliationProjection.mjs'

const identity = (attempt, overrides = {}) => ({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt, ...overrides })
const coordinate = path => ({ path, digest: 'a'.repeat(64), line: 1, ordinal: 1, title: 'scenario' })
const snapshotVerdict = (row, run) => row.disposition === 'missing' ? 'missing' : row.disposition === 'needs_human_review' && run === 2 ? 'missing' : 'covered'
const snapshotsFor = (value, rows) => [...new Set(rows.filter(row => ['golden', 'defect'].includes(row.kind)).flatMap(row => row.judges ?? ['generated-vs-golden']))].flatMap(judge => [1, 2].map(run => ({ validation: { schema_version: 1, reader: 'semantic-archive-reader', current_bytes: true }, receipt: { schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity: value, judge, run, role: judge === 'generated-vs-golden' ? 'qa-plan-comparator' : 'qa-gap-analyzer', created: true, no_replace: true, destination: `/archive/${judge}/${run}`, source: `/source/${judge}/${run}`, source_digest: 'a'.repeat(64), destination_digest: 'a'.repeat(64), artifact: { path: `/archive/${judge}/${run}/result.json`, digest: 'a'.repeat(64) } }, directoryDigest: 'a'.repeat(64), results: { role: judge === 'generated-vs-golden' ? 'qa-plan-comparator' : 'qa-gap-analyzer', verdicts: Object.fromEntries(rows.filter(row => row.judges?.includes(judge)).map(row => [row.id, snapshotVerdict(row, run)])) } })))
const normalized = row => ({
  ...row, priority: row.priority ?? 'P0', post_cutoff: row.post_cutoff === true,
  unsupported: row.unsupported === true, generated_coordinate: row.generated_coordinate ?? coordinate(`/plan/${row.id}`),
  answer_coordinate: Object.hasOwn(row, 'answer_coordinate') ? row.answer_coordinate : row.kind === 'generated' ? null : coordinate(`/answer/${row.id}`),
  support_coordinates: row.support_coordinates ?? [], support_refs: row.support_refs ?? [],
})
const reconciliationRow = (row, value, snapshots) => deriveReconciliationProjection({
  identity: value, exact: row,
  semantic_receipts: row.kind === 'generated' ? [] : snapshots.filter(snapshot => snapshot.receipt.judge === row.judges[0]).toSorted((left, right) => left.receipt.run - right.receipt.run).map(snapshot => receiptFromSnapshot({ snapshot, id: row.id })),
})
const attempt = (number, { exact = 'valid', reconciliation = 'valid', snapshots, rows = [{ id: 'generated:0001', kind: 'generated', status: 'missing', judges: [], unsupported: true, disposition: 'missing' }], ...overrides } = {}) => {
  const value = identity(number, overrides.identity)
  const exactRows = rows.map(({ disposition: _disposition, ...row }) => normalized(row))
  const currentSnapshots = snapshots ?? snapshotsFor(value, rows)
  return { ...overrides, identity: value, exact: { status: exact, rows: exactRows, measurements: { contamination_count: number } }, reconciliation: { status: reconciliation, rows: exactRows.map(row => reconciliationRow(row, value, currentSnapshots)) }, semantic_snapshots: currentSnapshots }
}
const golden = disposition => ({ id: 'golden-1', kind: 'golden', priority: 'P0', status: disposition === 'covered_exact' ? 'covered' : 'missing', judges: ['generated-vs-golden'], disposition })

describe('attempt score eligibility', () => {
  it('chooses the lowest valid attempt and excludes later duplicates', () => {
    const attempts = classifyAttempts([
      attempt(1, { exact: 'invalid' }),
      attempt(2, { rows: [golden('covered_exact')] }),
      attempt(3, { rows: [golden('missing')] }),
    ])
    expect(attempts).toMatchObject([
      { score_eligible: false, canonical_status: 'ineligible' },
      { score_eligible: true, canonical_status: 'canonical' },
      { score_eligible: true, canonical_status: 'noncanonical_duplicate' },
    ])
    expect(Object.isFrozen(attempts)).toBe(true)
  })

  it.each([
    ['invalid reconciliation', { reconciliation: 'invalid' }],
    ['incomplete semantic snapshots', { snapshots: [{ complete: false }] }],
    ['tampered semantic snapshots', { snapshots: [{ current_byte_valid: false }] }],
  ])('excludes %s from scores', (_label, overrides) => {
    expect(classifyAttempts([attempt(1, overrides)])[0].score_eligible).toBe(false)
  })

  it.each([
    ['empty exact rows', []],
    ['unknown exact row kind', [{ id: 'unknown-1', kind: 'unknown', judges: [] }]],
  ])('rejects %s', (_label, rows) => {
    expect(classifyAttempts([attempt(1, { rows })])[0].score_eligible).toBe(false)
  })

  it('accepts generated-only exact evidence without semantic snapshots', () => {
    const rows = [{ id: 'generated:0001', kind: 'generated', status: 'missing', judges: [], unsupported: true, disposition: 'missing' }]
    expect(classifyAttempts([attempt(1, { rows })])[0]).toMatchObject({ score_eligible: true, canonical_status: 'canonical' })
  })

  it('rejects a Golden reconciliation substituted for generated-only exact evidence', () => {
    const value = attempt(1)
    value.reconciliation.rows = [{ ...value.reconciliation.rows[0], id: 'golden-1', kind: 'golden', unsupported: false, disposition: 'covered_exact' }]
    const classified = classifyAttempts([value])[0]
    expect(classified).toMatchObject({ score_eligible: false, canonical_status: 'ineligible' })
    expect(eligibleRows(classified, 'golden_recall')).toEqual([])
    expect(buildCampaignReport({ attempts: [value] }).json.metrics).toMatchObject({ golden_recall: 0, exact_credit: 0 })
    const config = { cases: ['BCVE-6124'], lanes: ['cutoff_clean'], laneTrialCount: () => 1, laneMaxTrialCount: () => 1 }
    expect(repetitionStatus({ attempts: [value], config, case_id: 'BCVE-6124' }).complete).toBe(false)
  })

  it('rejects a reconciliation row that omits required derived projection evidence', () => {
    const value = attempt(1, { rows: [golden('covered_exact')] })
    delete value.reconciliation.rows[0].evidence_artifact
    expect(classifyAttempts([value])[0]).toMatchObject({
      score_eligible: false,
      canonical_status: 'ineligible',
    })
  })

  it('rejects a covered semantic row with a forged legacy semantic alias and omits it from the report', () => {
    const value = attempt(1, { rows: [golden('covered_semantic')] })
    value.reconciliation.rows[0].semantic = [{ ...value.reconciliation.rows[0].semantic_receipts[0], verdict: undefined, destination: '/forged' }]

    expect(classifyAttempts([value])[0]).toMatchObject({
      score_eligible: false,
      canonical_status: 'ineligible',
    })
    expect(JSON.stringify(buildCampaignReport({ attempts: [value] }).json)).not.toContain('/forged')
  })

  it.each(['identity', 'priority', 'post_cutoff', 'unsupported', 'generated_coordinate', 'answer_coordinate', 'support_coordinates', 'support_refs', 'evidence_artifact', 'exact', 'semantic_receipts', 'disposition'])('rejects a reconciliation row missing mandatory projection field %s', field => {
    const value = attempt(1, { rows: [golden('covered_exact')] })
    delete value.reconciliation.rows[0][field]
    expect(classifyAttempts([value])[0].score_eligible).toBe(false)
  })

  it.each([
    ['evidence artifact', row => { row.evidence_artifact.path = '/forged-evidence' }],
    ['semantic receipt', row => { row.semantic_receipts[0].verdict = 'missing' }],
    ['answer coordinate', row => { row.answer_coordinate.path = '/forged-answer' }],
  ])('rejects tampered reconciliation %s projection', (_label, mutate) => {
    const value = attempt(1, { rows: [golden('covered_exact')] })
    mutate(value.reconciliation.rows[0])
    expect(classifyAttempts([value])[0].score_eligible).toBe(false)
  })

  it.each([
    ['extra row', value => value.reconciliation.rows.push({ ...value.reconciliation.rows[0], id: 'generated:0002', exact: { ...value.exact.rows[0], id: 'generated:0002' } })],
    ['missing row', value => { value.reconciliation.rows = [] }],
    ['duplicate row', value => value.reconciliation.rows.push(structuredClone(value.reconciliation.rows[0]))],
    ['duplicate exact row', value => value.exact.rows.push(structuredClone(value.exact.rows[0]))],
    ['kind swap', value => { value.reconciliation.rows[0].kind = 'golden' }],
    ['id swap', value => { value.reconciliation.rows[0].id = 'generated:0002' }],
  ])('rejects reconciliation ledger %s', (_label, mutate) => {
    const value = attempt(1)
    mutate(value)
    expect(classifyAttempts([value])[0].score_eligible).toBe(false)
  })

  it.each([
    ['identity', row => { row.identity.attempt = 2 }],
    ['priority', row => { row.priority = 'P1' }],
    ['post-cutoff', row => { row.post_cutoff = true }],
    ['generated coordinate', row => { row.generated_coordinate.path = '/changed-plan.md' }],
    ['support coordinates', row => { row.support_coordinates.push(coordinate('/extra-support')) }],
    ['support refs', row => { row.support_refs.push({ kind: 'golden', id: 'g', answer_coordinate: coordinate('/answer') }) }],
    ['unsupported', row => { row.unsupported = false }],
    ['embedded exact', row => { row.exact.id = 'generated:0002' }],
    ['exact status', row => { row.disposition = 'covered_exact' }],
    ['generated disposition', row => { row.disposition = 'covered_semantic' }],
  ])('rejects reconciliation projection mismatch: %s', (_label, mutate) => {
    const value = attempt(1, { rows: [{ id: 'generated:0001', kind: 'generated', priority: 'P0', post_cutoff: false, status: 'missing', generated_coordinate: coordinate('/plan.md'), support_coordinates: [], support_refs: [], judges: [], unsupported: true, disposition: 'missing' }] })
    Object.assign(value.reconciliation.rows[0], { generated_coordinate: structuredClone(value.exact.rows[0].generated_coordinate), support_coordinates: [], support_refs: [] })
    mutate(value.reconciliation.rows[0])
    expect(classifyAttempts([value])[0].score_eligible).toBe(false)
  })

  it.each([
    ['reader validation marker', snapshot => { delete snapshot.validation }],
    ['archive issuer', snapshot => { snapshot.receipt.issuer = 'forged' }],
    ['archive status', snapshot => { snapshot.receipt.status = 'pending' }],
    ['judge identity', snapshot => { snapshot.receipt.judge = 'forged-judge' }],
  ])('rejects forged semantic snapshot %s', (_label, mutate) => {
    const value = attempt(1, { rows: [golden('covered_exact')] })
    mutate(value.semantic_snapshots[0])
    expect(classifyAttempts([value])[0].score_eligible).toBe(false)
  })

  it.each([
    ['directory digest drift', value => { value.semantic_snapshots[0].directoryDigest = 'b'.repeat(64) }],
    ['result role drift', value => { value.semantic_snapshots[0].results.role = 'qa-gap-analyzer' }],
    ['noncanonical verdict', value => { value.semantic_snapshots[0].results.verdicts['golden-1'] = 'invalid' }],
    ['Golden defect judge', value => {
      value.exact.rows[0].judges = ['generated-vs-defects']
      value.semantic_snapshots.forEach(snapshot => { snapshot.receipt.judge = 'generated-vs-defects'; snapshot.receipt.role = 'qa-gap-analyzer'; snapshot.receipt.destination = snapshot.receipt.destination.replace('generated-vs-golden', 'generated-vs-defects'); snapshot.receipt.source = snapshot.receipt.source.replace('generated-vs-golden', 'generated-vs-defects'); snapshot.results.role = 'qa-gap-analyzer' })
    }],
  ])('rejects incoherent semantic snapshot %s', (_label, mutate) => {
    const value = attempt(1, { rows: [golden('covered_exact')] })
    mutate(value)
    expect(classifyAttempts([value])[0].score_eligible).toBe(false)
  })
})

describe('metric-specific eligibility', () => {
  it('excludes human review from recall but retains it for disagreement', () => {
    const attempts = classifyAttempts([attempt(1, { rows: [golden('covered_exact'), { ...golden('needs_human_review'), id: 'golden-2' }] })])
    const report = buildCampaignReport({ attempts })
    expect(report.json.metrics.golden_recall).toBe(1)
    expect(report.json.metrics.judge_disagreement).toBe(1)
  })

  it('uses generated rows only for unsupported rate', () => {
    const rows = [{ id: 'g', kind: 'generated', status: 'missing', judges: [], unsupported: true, disposition: 'missing' }, golden('missing')]
    const selected = classifyAttempts([attempt(1, { rows })])
    expect(eligibleRows(selected[0], 'unsupported_rate')).toEqual([selected[0].reconciliation.rows[0]])
    expect(buildCampaignReport({ attempts: selected }).json.metrics.unsupported_rate).toBe(1)
  })

  it('keeps contamination diagnostic across all exact-read attempts', () => {
    const attempts = classifyAttempts([attempt(1, { exact: 'invalid' }), attempt(2)])
    expect(buildCampaignReport({ attempts }).json.metrics.contamination_count).toBe(3)
  })

  it('uses canonical eligible trial identities for repetition only', () => {
    const attempts = classifyAttempts([attempt(1, { exact: 'invalid' }), attempt(2), attempt(3), attempt(1, { identity: { trial: 2 } })])
    const config = { cases: ['BCVE-6124'], lanes: ['cutoff_clean'], laneTrialCount: () => 2, laneMaxTrialCount: () => 2 }
    expect(repetitionStatus({ attempts, config, case_id: 'BCVE-6124' }).rows[0]).toMatchObject({ observed: 2, complete: true })
  })

  it('catches the production break where an arbitrary later trial satisfies a missing configured trial identity', () => {
    const attempts = classifyAttempts([attempt(1, { identity: { trial: 2 } }), attempt(1, { identity: { trial: 3 } })])
    const config = { cases: ['BCVE-6124'], lanes: ['cutoff_clean'], laneTrialCount: () => 2, laneMaxTrialCount: () => 2 }
    expect(repetitionStatus({ attempts, config, case_id: 'BCVE-6124' }).rows[0]).toMatchObject({ observed: 2, required_trials: [1, 2], complete: false })
  })

  it('returns null design-shadow delta unless both lanes have canonical eligible rows', () => {
    const attempts = classifyAttempts([attempt(1), attempt(1, { identity: { lane: 'design_shadow' }, snapshots: [{ complete: false }] })])
    expect(buildCampaignReport({ attempts }).json.metrics.design_shadow_delta).toBeNull()
  })

  it('keeps ineligible and duplicate attempts visible in JSON and Markdown', () => {
    const attempts = classifyAttempts([attempt(1, { exact: 'invalid' }), attempt(2), attempt(3)])
    const report = buildCampaignReport({ attempts })
    expect(report.json.attempts.map(value => value.canonical_status)).toEqual(['ineligible', 'canonical', 'noncanonical_duplicate'])
    expect(report.markdown).toContain('## Attempt ledger')
    expect(report.markdown).toContain('noncanonical_duplicate')
  })

})
