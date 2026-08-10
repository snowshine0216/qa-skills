import { describe, expect, it } from 'vitest'
import { deriveReconciliationProjection, receiptFromSnapshot } from '../../lib/campaign/reconciliationProjection.mjs'

const digest = 'a'.repeat(64)
const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
const coordinate = path => ({ path, digest, line: 1, ordinal: 1, title: 'scenario' })
const rowFor = (kind, id, judge) => ({ id, kind, priority: 'P0', status: 'missing', post_cutoff: kind === 'defect', unsupported: false, generated_coordinate: coordinate(`/plan/${id}`), answer_coordinate: coordinate(`/answer/${id}`), support_coordinates: [], support_refs: [], judges: [judge] })
const receiptFor = verdict => ({ judge: 'generated-vs-golden', run: 1, verdict })
const snapshotFor = run => ({ validation: { schema_version: 1, reader: 'semantic-archive-reader', current_bytes: true }, receipt: { schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity, judge: 'generated-vs-golden', run, role: 'qa-plan-comparator', created: true, no_replace: true, destination: `/archive/${run}`, source: `/source/${run}`, source_digest: digest, destination_digest: digest, artifact: { path: `/archive/${run}/result.json`, digest } }, directoryDigest: digest, results: { role: 'qa-plan-comparator', verdicts: { 'golden-1': 'covered' } } })

describe('reconciliation projection derivation', () => {
  it.each([
    ['covered', ['covered', 'covered'], 'covered_semantic'],
    ['missing', ['missing', 'missing'], 'missing'],
    ['mixed', ['covered', 'missing'], 'needs_human_review'],
  ])('maps exact-missing Golden %s verdicts deterministically', (_label, verdicts, disposition) => {
    const row = rowFor('golden', 'golden-missing', 'generated-vs-golden')
    const projection = deriveReconciliationProjection({ identity, exact: row, semantic_receipts: verdicts.map(receiptFor) })
    expect(projection).toMatchObject({ disposition, exact: row, evidence_artifact: row.answer_coordinate })
  })

  it('maps exact-missing defect mixed verdicts to human review', () => {
    const row = rowFor('defect', 'defect-missing', 'generated-vs-defects')
    const receipts = [{ ...receiptFor('covered'), judge: 'generated-vs-defects' }, { ...receiptFor('missing'), judge: 'generated-vs-defects', run: 2 }]
    expect(deriveReconciliationProjection({ identity, exact: row, semantic_receipts: receipts }).disposition).toBe('needs_human_review')
  })

  it('recomputes report denominator instead of trusting stored reconciliation totals', async () => {
    const { buildCampaignReport } = await import('../../lib/campaign/reportBuilder.mjs')
    const exact = { ...rowFor('golden', 'golden-1', 'generated-vs-golden'), status: 'covered' }
    const semantic_snapshots = [snapshotFor(1), snapshotFor(2)]
    const semantic_receipts = semantic_snapshots.map(snapshot => receiptFromSnapshot({ snapshot, id: exact.id }))
    const attempt = { identity, exact: { status: 'valid', rows: [exact] }, reconciliation: { status: 'valid', denominators: { eligible: 99 }, rows: [deriveReconciliationProjection({ identity, exact, semantic_receipts })] }, semantic_snapshots }
    expect(buildCampaignReport({ attempts: [attempt] }).markdown).toContain('Score denominator: 1')
  })
})
