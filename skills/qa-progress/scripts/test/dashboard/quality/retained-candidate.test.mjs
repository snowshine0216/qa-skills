import { afterEach, expect, test } from 'vitest'
import { qualityFixture } from './fixtures/native.mjs'
import { correctRetainedRecord } from '../../../lib/dashboard/record-store.mjs'
import { retainedCorrectedCandidate } from '../../../lib/dashboard/quality/retained-candidate.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
async function ambiguous() {
  const f = qualityFixture(cleanup)
  await f.add(1, 'false-alarm', '2026-10-27T00:00:00Z'); await f.sync('first')
  const row = f.evidence().records.find(row => row.kind === 'feature-candidate')
  correctRetainedRecord({ dbPath: f.appDbPath, recordId: row.id, expectedRevision: row.revision,
    mutationId: 'owner', reason: 'native correction', value: { verdict: 'real', reason: 'owner' } })
  await f.add(1, 'needs-info', '2026-11-01T00:00:00Z'); await f.sync('second')
  const { records, sources } = f.evidence()
  return { record: records.find(item => item.id === row.id), sources }
}
// Inputs originate at the native Sync seam; mutations test the pure consumer's refusal of unsafe DTOs.
test('only common native cohort facts survive; all raw report references remain and inputs are immutable', async () => {
  const input = await ambiguous(), before = structuredClone(input)
  const result = retainedCorrectedCandidate(input.record, input.sources)
  expect(result).toMatchObject({ value: { verdict: 'real' }, sourceHash: null, findingSource: null,
    qualification: 'CANDIDATE_OBSERVATION_AMBIGUOUS', rawSelection: { state: 'ambiguous' } })
  expect(result.sourceReferences).toHaveLength(2)
  expect(new Set(result.sourceReferences.map(row => row.reportHash)).size).toBe(2)
  expect(input).toEqual(before)
})
test('missing/forged native binding, any changed immutable/native fact, unknown order and inactive corrections exclude', async () => {
  const input = await ambiguous()
  const changes = [
    x => { x.sources = [] },
    x => { x.sources[0].sha256 = '0'.repeat(64) },
    x => { x.sources[0].envelope.featureEvidence.recordIds = [] },
    x => { x.sources[0].envelope.inputs = [] },
    x => { x.record.history.at(-1).action = 'clear' },
    x => { x.record.history.at(-1).value.verdict = 'duplicate' },
    x => { x.record.selection.candidates = [] },
    ...['namespace','run','id','finding','findingSource','findingHash','firstRecordedAt','technicalAssessment','severity','jira'].map(key =>
      x => { x.record.sourceRevisions[0].item.candidate[key] = 'changed' }),
    x => { x.record.sourceRevisions[0].item.observedAt = null },
    x => { x.record.sourceRevisions[0].item.kind = 'feature-execution' },
    x => { x.record.sourceRevisions[0].item.candidate.proof.format = 'forged' },
    x => { x.record.sourceRevisions[0].item.candidate.proven = false },
    x => { x.record.sourceRevisions[0].item.candidate.lineage.originalCandidate = { run: 'other', id: 'DC-1' } },
    x => { x.record.sourceRevisions[0].item.candidate.lineage.validationEvidence = [{ path: 'unbound', sha256: '0'.repeat(64) }] },
    x => { x.record.sourceRevisions.unshift({ ...structuredClone(x.record.sourceRevisions[0]), revision: -1,
      item: { ...x.record.sourceRevisions[0].item, candidate: { ...x.record.sourceRevisions[0].item.candidate, jira: 'hidden reassociation' } } }) }
  ]
  for (const change of changes) {
    const altered = structuredClone(input); change(altered)
    expect(retainedCorrectedCandidate(altered.record, altered.sources)).toBeNull()
  }
})
