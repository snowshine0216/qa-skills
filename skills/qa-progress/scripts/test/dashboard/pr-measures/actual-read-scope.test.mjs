import { it, expect } from 'vitest'
import { renameSync } from 'node:fs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { calendar, reopen, search } from './fixtures/current-policy.mjs'
import { ledgerBytes } from './fixtures.mjs'
import { scenario, detail, searchAt, rebindLatest } from './fixtures/actual-read-scope.mjs'
const gap = 'PR_SOURCE_LEDGER_UNAVAILABLE'
const measures = ({ exclusions, ...components }) => components
const unchanged = (value, initial) => {
  expect(value.pr.days.length).toBeGreaterThan(0)
  expect(value.pr.days.map(measures)).toEqual(initial.pr.days.map(measures))
  expect(measures(value.pr.span)).toEqual(measures(initial.pr.span))
  expect(value.pr.span.exclusions.map(row => row.recordId)).toEqual(initial.pr.span.exclusions.map(row => row.recordId))
  for (const original of initial.pr.details) {
    const current = detail(value, original.number)
    for (const key of ['facts', 'observedAt', 'suggestionHistory', 'confirmationHistory']) {
      expect(current[key], `${original.number}:${key}`).toEqual(original[key])
    }
    for (const family of ['suggestion', 'confirmation']) {
      const selection = current.historySelection[family]
      expect(selection.state).toBe('complete')
      expect(selection.sources).toEqual(expect.arrayContaining(original.historySelection[family].sources))
      for (const candidate of selection.candidates) expect(candidate.history).toEqual(original[family + 'History'])
    }
    for (const key of ['answer', 'revision', 'recordedAt']) expect(current.confirmation[key]).toEqual(original.confirmation[key])
  }
}
const qualified = value => {
  for (const pr of value.pr.details.filter(pr => pr.number !== 5)) expect(pr.confirmation.readGap).toBe(gap)
  expect(detail(value, 5).confirmation).toMatchObject({ state: 'unavailable', answer: null, gap })
}
async function outage(context) {
  const initial = (await context.sync('initial-a')).calendar
  renameSync(context.sourceRoot, context.sourceRoot + '.saved')
  const failed = (await context.sync('outage-a')).calendar
  qualified(failed); unchanged(failed, initial)
  return initial
}
it.each(['root', 'reader'])('keeps selected A status and PR5 availability after foreign %s success, then actual A recovers', async scope => {
  await scenario(async context => {
    const { sync, sourceRoot, rootB, transport, evidence, dbPath } = context
    const initial = await outage(context), selectedA = calendar(evidence()).pr.details.map(pr => pr.evidence), beforeA = ledgerBytes(sourceRoot + '.saved'), beforeB = ledgerBytes(rootB)
    if (scope === 'root') transport.sourceRoot = rootB
    else { renameSync(sourceRoot + '.saved', sourceRoot); transport.readerId = 'another-real-reader' }
    transport.searchPage = searchAt('2026-10-30T04:00:00Z')
    const other = (await sync('foreign-success')).calendar
    qualified(other); unchanged(other, initial)
    expect(other.pr.details.map(pr => pr.evidence)).toEqual(selectedA)
    expect(evidence().records[0].prRead.state).toBe('succeeded')
    expect(evidence().records[0].prRead.sourceId).not.toBe(detail(other).evidence.sourceId)
    const { state, generation, readAt, sourceId, reason } = evidence().records[0].prRead
    // Each PR detail carries only the read status; the run history stays in the record store, not 231 copies.
    expect(detail(other).lastRead).toEqual({ state, generation, readAt, sourceId, reason })
    for (const pr of other.pr.details) expect(Object.keys(pr.lastRead).sort()).toEqual(['generation', 'readAt', 'reason', 'sourceId', 'state'])
    expect(reopen(dbPath)).toEqual(evidence()); expect(calendar(reopen(dbPath))).toEqual(other)
    expect(ledgerBytes(scope === 'root' ? sourceRoot + '.saved' : sourceRoot)).toEqual(beforeA)
    expect(ledgerBytes(rootB)).toEqual(beforeB)
    if (scope === 'root') renameSync(sourceRoot + '.saved', sourceRoot)
    transport.sourceRoot = sourceRoot; transport.readerId = 'synthetic-read-only-ledger'
    transport.searchPage = searchAt('2026-10-30T06:00:00Z')
    const restored = (await sync('actual-a-restored', { syncStart: '2026-10-29' })).calendar
    unchanged(restored, initial)
    for (const pr of restored.pr.details) expect(pr.confirmation.readGap).toBeUndefined()
    expect(detail(restored, 5).confirmation).toMatchObject({ state: 'none', answer: null })
    expect(reopen(dbPath)).toEqual(evidence()); expect(calendar(reopen(dbPath))).toEqual(restored)
  })
}, NODE_TIMEOUT_MS * 4 + 5000)
it('uses genuinely newer B facts and B read qualification while retaining raw A originals', async () => {
  await scenario(async context => {
    const initial = await outage(context), { transport, rootB, sync, evidence } = context
    transport.sourceRoot = rootB; transport.searchPage = searchAt('2026-10-30T07:00:00Z')
    const newer = (await sync('newer-b')).calendar, pr = detail(newer)
    expect(pr.observedAt).toBe('2026-10-30T07:00:00Z'); expect(pr.confirmation.readGap).toBeUndefined()
    const source = evidence().sources.find(source => source.id === pr.evidence.sourceId)
    expect(source.envelope.prEvidence.acquisition.sourceReader.root).toBe(rootB)
    expect(evidence().sources.some(source => source.id === detail(initial).evidence.sourceId)).toBe(true)
    for (const family of ['suggestion', 'confirmation']) {
      expect(pr[family + 'History']).toEqual(detail(initial)[family + 'History'])
      expect(pr.historySelection[family].state).toBe('complete')
    }
    expect(measures(newer.pr.span)).toEqual(measures(initial.pr.span)); expect(newer.pr.days.map(measures)).toEqual(initial.pr.days.map(measures))
  })
})
it('keeps actual gap through empty, omitted and failed reads plus reviewer-only policy recovery', async () => {
  await scenario(async context => {
    const initial = await outage(context), { sync, transport, sourceRoot } = context
    for (const mode of ['empty', 'omission', 'outage']) {
      transport.searchPage = search(mode)
      const current = (await sync('not-an-actual-read-' + mode)).calendar
      expect(detail(current).confirmation.readGap).toBe(gap)
      for (const family of ['suggestion', 'confirmation']) expect(detail(current)[family + 'History']).toEqual(detail(initial)[family + 'History'])
    }
    transport.searchPage = search('empty'); transport.approvedReviewer = 'new-owner'
    expect((await sync('changed-reviewer')).calendar.pr.span.confirmationCoverage).toMatchObject({ k: 0, n: 5 })
    transport.approvedReviewer = null
    expect((await sync('missing-reviewer')).calendar.pr.span.tcFixRate).toMatchObject({ k: 0, n: 0 })
    transport.approvedReviewer = 'synthetic-owner'
    const recoveredPolicy = (await sync('policy-recovered')).calendar
    expect(detail(recoveredPolicy).confirmation.readGap).toBe(gap)
    expect(recoveredPolicy.pr.span.confirmationCoverage).toMatchObject({ k: 4, n: 5 })
    renameSync(sourceRoot + '.saved', sourceRoot)
  })
})
it('rejects independently bound foreign descriptor reads without mutating inputs (pure capture controls, not public query API)', async () => {
  await scenario(async context => {
    const initial = await outage(context), { transport, rootB, sync, evidence } = context
    transport.sourceRoot = rootB; transport.searchPage = searchAt('2026-10-30T04:00:00Z')
    await sync('foreign-b'); const input = evidence(), original = structuredClone(input)
    for (const field of ['repository', 'mode', 'contract', 'definitions', 'query', 'selection', 'trackingStart']) {
      const changed = rebindLatest(input, descriptor => {
        descriptor.sourceReader.root = context.sourceRoot
        if (field === 'query') descriptor.definitions[0].query += ' different-query'
        else if (field === 'selection') descriptor.definitions[0].selection = { different: true }
        else descriptor[field] = field === 'definitions' ? [] : 'different-' + field
      })
      const value = calendar(changed)
      qualified(value); unchanged(value, initial)
    }
    expect(input).toEqual(original)
  })
})
it('keeps unanswered PR5 unavailable until its own scoped actual read succeeds', async () => {
  await scenario(async context => {
    await outage(context)
    context.transport.sourceRoot = context.rootB
    context.transport.searchPage = searchAt('2026-10-30T04:00:00Z')
    const other = (await context.sync('foreign-pr5')).calendar
    expect(detail(other, 5).confirmation).toMatchObject({ state: 'unavailable', gap, answer: null })
    expect(detail(other, 5).confirmationHistory).toEqual([])
    expect(detail(other, 5).suggestionHistory).toHaveLength(1)
  })
})
it('reviewer-only actual restoration replaces the ledger outage with exact reviewer quarantine while policy excludes answers', async () => {
  await scenario(async context => {
    const initial = await outage(context)
    renameSync(context.sourceRoot + '.saved', context.sourceRoot)
    context.transport.approvedReviewer = 'new-owner'
    const value = (await context.sync('reviewer-only-actual-restore')).calendar
    expect(value.pr.span.confirmationCoverage).toMatchObject({ k: 0, n: 5 })
    expect(value.pr.span.tcFixRate).toMatchObject({ k: 0, n: 0 })
    for (const original of initial.pr.details) {
      const current = detail(value, original.number)
      expect(current.confirmation.readGap).toBe(original.number < 5 ? 'HUMAN_REVIEWER_REQUIRED' : undefined)
      for (const key of ['facts', 'observedAt', 'suggestionHistory', 'confirmationHistory']) expect(current[key]).toEqual(original[key])
    }
  })
})
