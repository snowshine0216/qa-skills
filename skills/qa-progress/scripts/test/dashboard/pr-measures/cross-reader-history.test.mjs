import { it, expect } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { digest } from '../../../lib/dashboard/sync/contract.mjs'
import { projectPrEvidence } from '../../../lib/dashboard/pr-measures/normalize.mjs'
import { scenario, detail, calendar, reopen, ledgerBytes, rows } from './fixtures/cross-reader-history.mjs'
import { appendFamily } from './fixtures/history-cases.mjs'
import { acquiredPrSelection, trustedPrRecord } from '../../../lib/dashboard/pr-measures/provenance.mjs'
import { qualifiedPr } from '../../../lib/dashboard/pr-measures/retained.mjs'
import { retainedPrs } from '../../../lib/dashboard/pr-measures/last-good.mjs'
const ids = [1, 2, 3, 4, 5].map(number => `pr:["mstr-kiai/web-dossier",${number}]`)
const ordered = value => Array.isArray(value) ? value.map(ordered).sort((a, b) =>
  canonicalJson(a).localeCompare(canonicalJson(b))) : value && typeof value === 'object' ?
  Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, key === 'suggestionHistory' || key === 'confirmationHistory' || key === 'history' ? entry : ordered(entry)])) : value
function components(value, foreign) {
  expect(value.pr.days.map(day => day.date)).toEqual(['2026-10-30'])
  for (const measures of [value.pr.span, ...value.pr.days]) {
    expect(measures.recordIds).toEqual(ids)
    expect(measures.confirmationCoverage).toMatchObject({ k: foreign ? 3 : 4, n: 5 })
    expect(measures.tcFixRate).toMatchObject({ k: 1, n: foreign ? 2 : 3 })
    expect(measures.aiFix).toMatchObject({ count: foreign ? 1 : 2, assistance: { k: 0, n: foreign ? 1 : 2 } })
    expect(measures.newAutomation).toMatchObject({ count: 1, assistance: { k: 1, n: 1 } })
    expect(measures.other).toBe(1)
    expect(measures.exclusions.map(row => row.recordId)).toEqual(foreign ? [ids[0], ids[4]] : [ids[4]])
  }
  expect(value.pr.membershipUncertain).toEqual([])
}
function originals(input, initial, appended) {
  const record = input.records.find(record => record.id === ids[0])
  expect(record.sourceRevisions).toHaveLength(2)
  for (const [index, revision] of record.sourceRevisions.entries()) {
    const source = input.sources.find(source => source.id === revision.sourceId)
    expect({ id: source.id, path: source.path, sha256: source.sha256 }).toEqual({
      id: revision.sourceId, path: revision.sourcePath, sha256: revision.sourceSha256 })
    expect(digest(source.envelope.prEvidence)).toBe(source.sha256)
    const run = record.prRead.provenance.find(run => run.receipt?.source?.id === source.id)
    expect(run.receipt.actualScope).toEqual(source.envelope.prEvidence.acquisition)
    expect(projectPrEvidence(source.envelope.prEvidence).items.find(item => item.id === record.id)).toEqual(revision.item)
    const pr = revision.item.pr, prefix = detail(initial)
    expect(pr.facts).toEqual(prefix.facts); expect(pr.observedAt).toEqual(prefix.observedAt)
    expect(pr.suggestionHistory).toEqual(prefix.suggestionHistory)
    expect(pr.confirmationHistory.slice(0, 1)).toEqual(prefix.confirmationHistory)
    if (index === 1) expect(pr.confirmationHistory[1]).toEqual({ snapshot: appended.snapshot,
      revisionId: appended.revisionId, recordedAt: appended.recordedAt, actor: appended.actor, digest: appended.digest })
    else expect(pr.confirmationHistory).toEqual(prefix.confirmationHistory)
  }
  return record
}
it.each(['same', 'root', 'reader'])('keeps actual %s capture succession within its bound reader scope and exact raw histories', async scope => {
  await scenario(scope, async context => {
    const { initial, appended, sync, evidence, dbPath, transport, sourceRoot } = context
    expect(initial.pr.span.confirmationCoverage).toMatchObject({ k: 4, n: 5 })
    expect(initial.pr.span.tcFixRate).toMatchObject({ k: 4, n: 6 })
    const beforeA = ledgerBytes(sourceRoot), beforeB = ledgerBytes(transport.sourceRoot)
    const current = await sync('appended-b'), input = evidence(), record = originals(input, initial, appended)
    expect(ledgerBytes(sourceRoot)).toEqual(beforeA); expect(ledgerBytes(transport.sourceRoot)).toEqual(beforeB)
    components(current, scope !== 'same')
    const pr = detail(current)
    expect(pr.facts).toEqual(detail(initial).facts); expect(pr.observedAt).toEqual(detail(initial).observedAt)
    if (scope === 'same') {
      expect(record.selection.state).toBe('latest')
      expect(pr.confirmation).toMatchObject({ state: 'confirmed', revision: appended.revisionId, recordedAt: appended.recordedAt, answer: appended.snapshot })
      expect(pr.confirmationHistory).toEqual(record.sourceRevisions[1].item.pr.confirmationHistory)
    } else {
      expect(record.selection).toMatchObject({ state: 'ambiguous', currentRevision: null })
      expect(record.evidence).toBeNull()
      expect(record.selection.candidates).toHaveLength(2)
      expect(pr.evidence).toBeNull()
      expect(pr.confirmation).toMatchObject({ state: 'ambiguous', answer: null, revision: null, recordedAt: null })
      expect(pr.confirmationHistory).toEqual(detail(initial).confirmationHistory)
      expect(pr.historySelection.confirmation).toMatchObject({ state: 'ambiguous', sources: [] })
      expect(pr.historySelection.confirmation.candidates.map(candidate => candidate.history)).toEqual(record.sourceRevisions.map(row => row.item.pr.confirmationHistory))
    }
    expect(pr.suggestionHistory).toEqual(detail(initial).suggestionHistory)
    expect(pr.historySelection.suggestion.state).toBe('complete')
    const reversed = { ...input, sources: [...input.sources].reverse(), records: input.records.map(row => ({
      ...row, sourceRevisions: [...row.sourceRevisions].reverse() })) }
    expect(ordered(calendar(reversed).pr)).toEqual(ordered(current.pr))
    expect(reopen(dbPath)).toEqual(input)
    expect(calendar(reopen(dbPath))).toEqual(current)
  })
}, NODE_TIMEOUT_MS * 2 + 5000)
it.each([0, 2])('keeps within-scope succession beside a foreign branch and compares surviving fixed=%s answers', async fixed => {
  await scenario('root', async ({ initial, appended, sync, evidence, sourceRoot, transport }) => {
    const foreign = await sync('foreign-branch')
    components(foreign, true)
    await appendFamily(sourceRoot, 'confirmation', 1,
      { confirmed: { ...appended.snapshot.confirmed, tcsFixedCount: fixed } }, 'synthetic-append')
    transport.sourceRoot = sourceRoot
    const current = await sync('a-actual-successor'), input = evidence(), record = input.records[0], pr = detail(current)
    expect(record.sourceRevisions).toHaveLength(3)
    expect(record.selection.candidates.map(row => row.revision).sort()).toEqual([2, 3])
    expect(record.selection.state).toBe(fixed === 0 ? 'equivalent-latest' : 'ambiguous')
    components(current, fixed !== 0)
    expect(pr.confirmation.state).toBe(fixed === 0 ? 'confirmed' : 'ambiguous')
    expect(pr.historySelection.confirmation.state).toBe(fixed === 0 ? 'complete' : 'ambiguous')
    expect(pr.confirmationHistory).toEqual(fixed === 0 ? record.sourceRevisions[1].item.pr.confirmationHistory : detail(initial).confirmationHistory)
    const reversed = { ...input, sources: [...input.sources].reverse(), records: input.records.map(row => ({
      ...row, sourceRevisions: [...row.sourceRevisions].reverse() })) }
    expect(ordered(calendar(reversed).pr)).toEqual(ordered(current.pr))
  })
})
it('binds every equivalent contender in either order and preserves original candidate and row claims (pure permutations of captures)', async () => {
  await scenario('root', async ({ sync, evidence }) => {
    await sync('equivalent-contenders'); const original = evidence()
    for (const index of [0, 1]) for (const reverse of [false, true]) for (const field of ['id', 'path', 'sha256', 'capture', 'item']) {
      const input = structuredClone(original), record = input.records.find(row => row.id === ids[1])
      const candidate = record.selection.candidates[index], source = input.sources.find(source => source.id === candidate.sourceId)
      if (field === 'capture') record.prRead.provenance.find(run => run.receipt.source.id === source.id).captured.fingerprint = '0'.repeat(64)
      else if (field === 'item') source.envelope.prEvidence.entries[1].facts.title = 'damaged-exact-source-entry'
      else source[field] = 'damaged-actual-' + field
      if (reverse) { input.sources.reverse(); record.sourceRevisions.reverse() }
      const before = structuredClone(input)
      for (const selected of [acquiredPrSelection(record.id, rows(record), input.sources, record.prRead), trustedPrRecord(record, input.sources).selection]) {
        expect(selected).toMatchObject({ state: 'unavailable', currentRevision: null, evidence: null })
        expect(selected.candidates).toHaveLength(2)
      }
      expect(qualifiedPr(record, input.sources).bound).toBe(false)
      expect(retainedPrs(input).some(pr => pr.number === 2)).toBe(false)
      expect(input).toEqual(before)
    }
    for (const index of [0, 1]) for (const field of ['sourceId', 'sourcePath', 'sourceSha256']) {
      const input = structuredClone(original), record = input.records[0]
      record.selection.candidates[index][field] = 'damaged-original-claim'
      expect(trustedPrRecord(record, input.sources).selection.state).toBe('unavailable')
      expect(qualifiedPr(record, input.sources).bound).toBe(false)
      const raw = structuredClone(original.records[0]); raw.sourceRevisions[index][field] = 'damaged-original-row'
      const selected = acquiredPrSelection(raw.id, rows(raw), original.sources, raw.prRead)
      expect(selected).toMatchObject({ state: 'ambiguous', currentRevision: null })
      expect(selected.candidates).toHaveLength(2)
    }
  })
})
