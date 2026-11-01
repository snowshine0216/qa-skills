import { it, expect } from 'vitest'
import { renameSync } from 'node:fs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { scenario, search, calendar, pr1, reopen } from './fixtures/current-policy.mjs'
import { providerRows } from './fixtures.mjs'
import { digest } from '../../../lib/dashboard/sync/contract.mjs'
const counts = (value, k, fixed, total) => {
  for (const measures of [value.pr.span, ...value.pr.days]) {
    expect(measures.confirmationCoverage).toMatchObject({ k, n: 5 })
    expect(measures.tcFixRate).toMatchObject({ k: fixed, n: total })
  }
}
it.each([false, true])('retains actual latest new-owner answer after omission, then later omission; stale=%s', async stale => {
  await scenario(async ({ sync, transport, append, bytes, dbPath, evidence }) => {
    const initial = (await sync('initial')).calendar, original = pr1(initial)
    transport.approvedReviewer = 'new-owner'; transport.searchPage = search('outage')
    counts((await sync('policy-only')).calendar, 0, 0, 0)
    const next = await append({ reviewer: 'new-owner', ...(stale ? { factsDigest: 'stale' } : {}) })
    const expected = bytes(); transport.searchPage = search('all')
    const acknowledged = (await sync('new-answer')).calendar
    counts(acknowledged, stale ? 0 : 1, stale ? 0 : 3, stale ? 0 : 4)
    expect(pr1(acknowledged).confirmation).toMatchObject({ state: stale ? 'stale' : 'confirmed', revision: next.revisionId, recordedAt: next.recordedAt, answer: next.snapshot })
    expect(pr1(acknowledged).confirmationHistory).toEqual([...original.confirmationHistory,
      { snapshot: next.snapshot, revisionId: next.revisionId, recordedAt: next.recordedAt, actor: next.actor, digest: next.digest }])
    expect(pr1(acknowledged).suggestionHistory).toEqual(original.suggestionHistory)
    transport.searchPage = search('empty')
    const omitted = (await sync('later-omission')).calendar
    counts(omitted, stale ? 0 : 1, stale ? 0 : 3, stale ? 0 : 4)
    for (const field of ['facts', 'observedAt', 'confirmationHistory', 'suggestionHistory', 'confirmation']) expect(pr1(omitted)[field]).toEqual(pr1(acknowledged)[field])
    expect(bytes()).toEqual(expected); expect(reopen(dbPath)).toEqual(evidence())
  })
}, NODE_TIMEOUT_MS + 5000)
it.each(['synthetic-owner', 'new-owner', null])('terminal failed capture qualifies policy only; %s', async reviewer => {
  await scenario(async ({ sync, transport, evidence, bytes }) => {
    const initial = (await sync('initial')).calendar, original = bytes(), sourceIds = evidence().sources.map(source => source.id)
    transport.approvedReviewer = reviewer
    Object.defineProperty(transport, 'searchPage', { configurable: true, get() { throw new Error('SYNTHETIC_READ_FAILED') } })
    const result = await sync('failed-primary')
    expect(result.attempt.state).toBe('failed')
    expect(result.attempt.sources[0].receipt.reason).toBe('SYNTHETIC_READ_FAILED')
    counts(result.calendar, reviewer === 'synthetic-owner' ? 4 : 0, reviewer === 'synthetic-owner' ? 4 : 0, reviewer === 'synthetic-owner' ? 6 : 0)
    expect(evidence().sources.map(source => source.id)).toEqual(sourceIds)
    for (const field of ['facts', 'observedAt', 'confirmationHistory', 'suggestionHistory']) expect(pr1(result.calendar)[field]).toEqual(pr1(initial)[field])
    expect(bytes()).toEqual(original)
  })
})
it('cannot mint prior population, facts, answer or histories from failed or complete-empty captures', async () => {
  await scenario(async ({ sync, transport, evidence }) => {
    Object.defineProperty(transport, 'searchPage', { configurable: true, get() { throw new Error('SYNTHETIC_READ_FAILED') } })
    expect((await sync('failed-no-prior')).attempt.state).toBe('failed')
    expect(evidence()).toMatchObject({ records: [], sources: [] })
    Object.defineProperty(transport, 'searchPage', { configurable: true, value: search('empty'), writable: true })
    const empty = await sync('empty-no-prior')
    expect(empty.calendar.pr.span.confirmationCoverage).toMatchObject({ k: 0, n: 0 })
    expect(evidence().records).toEqual([])
  })
})
it('keeps a real family gap through omission and clears it only on actual restoration, with exact reopen', async () => {
  await scenario(async ({ sync, transport, sourceRoot, dbPath, evidence }) => {
    const initial = (await sync('initial')).calendar
    renameSync(sourceRoot, sourceRoot + '.saved')
    const outage = (await sync('ledger-outage')).calendar
    counts(outage, 4, 4, 6)
    expect(pr1(outage).confirmation.readGap).toBe('PR_SOURCE_LEDGER_UNAVAILABLE')
    transport.searchPage = search('empty')
    expect(pr1((await sync('omitted')).calendar).confirmation.readGap).toBe('PR_SOURCE_LEDGER_UNAVAILABLE')
    renameSync(sourceRoot + '.saved', sourceRoot); transport.searchPage = search('all')
    const restored = (await sync('restored')).calendar
    counts(restored, 4, 4, 6)
    expect(pr1(restored).confirmation.readGap).toBeUndefined()
    for (const field of ['facts', 'observedAt', 'confirmationHistory', 'suggestionHistory']) expect(pr1(restored)[field]).toEqual(pr1(initial)[field])
    expect(reopen(dbPath)).toEqual(evidence())
  })
}, NODE_TIMEOUT_MS + 5000)
function rebinding(value, change) {
  const input = structuredClone(value), run = input.records[0].prRead.policyCandidates.at(-1)
  const oldId = run.receipt.source.id, source = input.sources.find(source => source.id === oldId)
  const descriptor = structuredClone(run.captured.descriptor)
  change(descriptor); source.envelope.prEvidence.acquisition = descriptor
  const sha256 = digest(source.envelope.prEvidence), id = 'github-pr:' + sha256, path = 'synthetic/' + sha256 + '.json'
  Object.assign(source, { id, path, sha256 }); Object.assign(source.envelope, { id, path, sha256 })
  for (const record of input.records) {
    const current = record.prRead.policyCandidates.at(-1)
    current.captured.descriptor = structuredClone(descriptor); current.captured.fingerprint = digest(descriptor)
    Object.assign(current.receipt, { source: { ...current.receipt.source, id, path, sha256 }, actualScope: structuredClone(descriptor) })
  }
  return input
}
it('pure bound-capture projection distinguishes selection-only metadata from authority scope without allowing new public queries', async () => {
  await scenario(async ({ sync, transport, evidence }) => {
    await sync('initial'); transport.approvedReviewer = 'new-owner'; transport.searchPage = search('empty'); await sync('policy')
    const value = evidence(), before = structuredClone(value)
    for (const field of ['trackingStart', 'definitions']) {
      const changed = rebinding(value, d => { d[field] = field === 'definitions' ? [] : 'selection-only' })
      counts(calendar(changed), 0, 0, 0)
    }
    for (const field of ['mode', 'repository', 'contract', 'reader', 'root']) {
      const changed = rebinding(value, d => { if (field === 'reader' || field === 'root') d.sourceReader[field === 'reader' ? 'id' : 'root'] = 'unrelated'; else d[field] = 'unrelated' })
      counts(calendar(changed), 4, 4, 6)
    }
    expect(value).toEqual(before)
  })
})
it('malformed capture, output and lineage cannot revoke a genuine selected answer or grant new authority', async () => {
  await scenario(async ({ sync, transport, evidence }) => {
    await sync('initial'); transport.approvedReviewer = 'new-owner'; transport.searchPage = search('empty'); await sync('policy')
    const changes = [r => { r.captured = null }, r => { r.captured.fingerprint = '0'.repeat(64) },
      r => { r.sourceKey = 'foreign' }, r => { r.captured.adapter = 'local' }, r => { r.captured.descriptor.type = 'local' },
      r => { r.receipt.source.path = 'wrong' }, r => { r.receipt.source.id = 'wrong' }, r => { r.receipt.source.sha256 = '0'.repeat(64) },
      r => { r.receipt.actualScope = {} }, r => { r.parentAttemptId = 'missing' }, r => { r.parentAttemptId = r.attemptId },
      r => { r.generation = 1 }, r => { r.state = 'queued' }, r => { r.state = 'running' }, r => { r.state = 'superseded' }]
    for (const change of changes) {
      const input = structuredClone(evidence())
      for (const record of input.records) change(record.prRead.policyCandidates.at(-1))
      counts(calendar(input), 4, 4, 6)
    }
  })
})

it('requalifies the same selected latest answer when genuine current policy matches again without changing fact or answer clocks', async () => {
  await scenario(async ({ sync, transport }) => {
    const original = pr1((await sync('initial')).calendar)
    transport.approvedReviewer = 'new-owner'
    transport.searchPage = Object.assign(async () => ({ total_count: 5,
      items: providerRows().map(pr => ({ ...pr, updated_at: '2026-10-30T06:00:00Z' })) }), { pullDetail: search('all').pullDetail })
    const excluded = (await sync('later-facts')).calendar
    expect(pr1(excluded).confirmation).toMatchObject({ state: 'unavailable', gap: 'HUMAN_REVIEWER_REQUIRED' })
    transport.approvedReviewer = 'synthetic-owner'; transport.searchPage = search('empty')
    const restored = (await sync('restored-policy')).calendar
    counts(restored, 4, 4, 6)
    expect(pr1(restored).observedAt).toBe('2026-10-30T06:00:00Z')
    expect(pr1(restored).confirmation).toMatchObject({ state: 'confirmed', answer: original.confirmation.answer,
      revision: original.confirmation.revision, recordedAt: original.confirmation.recordedAt })
  })
})
