import { expect, it } from 'vitest'
import { registerSources, appendIntake, rebuildDashboard, reviewPaths } from '../../../lib/dashboard/registry.mjs'
import { admitApplicationRecords, readRetainedRecord, listRetainedRecords,
  correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { withPrReadStatus } from '../../../lib/dashboard/records/pr-read-status.mjs'
import { scenario, supplied, id, calendar } from './fixtures/cross-kind-admission.mjs'
const pr = evidence => evidence.records.find(record => record.id === id)
function preserved(initial, value) {
  const before = calendar(initial), after = calendar(value)
  expect(after.pr.span).toEqual(before.pr.span)
  expect(before.pr.days.map(day => day.date)).toEqual(['2026-10-30'])
  expect(before.pr.days[0]).toMatchObject({ confirmationCoverage: { k: 4, n: 5 }, tcFixRate: { k: 4, n: 6 } })
  expect(before.pr.days[0].recordIds).toHaveLength(5)
  expect(after.pr.days).toEqual(before.pr.days)
  const meaning = details => details.map(({ lastRead, ...detail }) => detail)
  expect(meaning(after.pr.details)).toEqual(meaning(before.pr.details))
  expect(after.pr.details.map(detail => detail.lastRead.sourceId)).toEqual(
    before.pr.details.map(detail => detail.lastRead.sourceId))
  const expected = pr(initial), actual = pr(value)
  for (const field of ['kind', 'stream', 'key', 'identity', 'rawValue', 'effectiveValue',
    'eventTime', 'observedAt', 'evidence', 'eligibility', 'summary']) expect(actual[field]).toEqual(expected[field])
  expect(actual.selection.currentRevision).toBe(expected.selection.currentRevision)
  expect(actual.sourceRevisions).toHaveLength(expected.sourceRevisions.length + 1)
  expect(actual.sourceRevisions[0]).toEqual(expected.sourceRevisions[0])
}
it.each([
  ['later', 'job-outcome', '2026-10-30T09:00:00Z'],
  ['equal', 'job-outcome', '2026-10-30T04:00:00Z'],
  ['unknown', 'job-outcome', null],
  ['same-kind', 'pull-request', '2026-10-30T09:00:00Z'],
])('preserves acquired PR meaning, complete histories and population against %s local Sync', async (name, kind, clock) => {
  await scenario(async ({ root, dbPath, evidence, sync, ledgerBefore, ledgerNow }) => {
    await sync('genuine')
    const initial = evidence(), descriptor = supplied(root, { name, kind, clock })
    expect(calendar(initial).pr.span).toMatchObject({ confirmationCoverage: { k: 4, n: 5 }, tcFixRate: { k: 4, n: 6 } })
    expect((await registerSources({ root, sources: [descriptor] })).status).toBe('registered')
    expect((await sync('local', [descriptor.id])).state).toBe('succeeded')
    preserved(initial, evidence())
    expect(readRetainedRecord({ dbPath, recordId: id })).toEqual(pr(evidence()))
    await sync('replay')
    preserved(initial, evidence())
    expect(ledgerNow()).toEqual(ledgerBefore)
  })
})
it('establishes acquired domain after prior local correction, preserving historical replay and rejecting new HTTP mutations', async () => {
  await scenario(async ({ root, dbPath, evidence, sync }) => {
    const descriptor = supplied(root, { items: [{ id, key: 'LOCAL-1', kind: 'verification', stream: 'rtt',
      outcome: 'ai-verify-failed', eventTime: '2026-10-30T04:00:00Z', observedAt: '2026-10-30T09:00:00Z' }] })
    await appendIntake({ root, sources: [descriptor], appDbPath: dbPath })
    const mutation = { dbPath, recordId: id, expectedRevision: 1, mutationId: 'prior-local',
      value: 'ai-verify-pass', reason: 'Synthetic local verification.' }
    const corrected = correctRetainedRecord(mutation)
    await sync('genuine-after-local')
    const current = pr(evidence())
    expect(current).toMatchObject({ kind: 'pull-request', stream: 'script-fix', key: 'mstr-kiai/web-dossier#1',
      selection: { currentRevision: 2 }, history: [{ mutationId: 'prior-local', value: 'ai-verify-pass' }] })
    expect(current.effectiveValue).toEqual(current.rawValue)
    expect(current.rawValue.confirmation.answer.confirmed).toMatchObject({ tcsFixedCount: 3, tcsNotFixedCount: 1 })
    expect(correctRetainedRecord(mutation)).toEqual(corrected)
    expect(listRetainedRecords({ dbPath }).find(record => record.id === id)).toEqual(current)
    const running = await startServer({ root, appDbPath: dbPath, port: 0, sync: { rtt: null } })
    try {
      // The HTTP record carries the read status only; the store keeps the full read.
      expect(await (await fetch(running.url + '/api/records/' + encodeURIComponent(id))).json()).toEqual(withPrReadStatus(current))
      for (const action of ['correct', 'clear']) {
        const response = await fetch(running.url + '/api/records/' + encodeURIComponent(id) + '/corrections', {
          method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
          body: JSON.stringify({ action, expectedRevision: current.revision, mutationId: 'new-' + action,
            value: 'ai-verify-pass', reason: 'Must stay historical.' }),
        })
        expect(response.status).toBe(400)
        expect(await response.json()).toMatchObject({ error: 'UNSUPPORTED_VALUE' })
      }
      expect(pr(evidence())).toEqual(current)
    } finally { await new Promise(resolve => running.server.close(resolve)) }
  })
})
it('preserves mixed local-only PR-looking IDs, generic ambiguity, correction replay and rebuild', async () => {
  await scenario(async ({ root, dbPath, evidence }) => {
    const items = [id, 'jira:ordinary'].map(recordId => ({ id: recordId, key: recordId, stream: 'rtt',
      kind: 'verification', outcome: 'ai-verify-failed', eventTime: '2026-10-30T04:00:00Z', observedAt: null }))
    const descriptor = supplied(root, { items })
    await registerSources({ root, sources: [descriptor] })
    await admitApplicationRecords({ root, dbPath, sources: [descriptor] })
    expect(calendar(evidence()).pr.span.confirmationCoverage).toMatchObject({ k: 0, n: 0 })
    const mutation = { dbPath, recordId: id, expectedRevision: 1, mutationId: 'local-only',
      value: 'ai-verify-pass', reason: 'Supported local-only correction.' }
    const saved = correctRetainedRecord(mutation)
    expect(correctRetainedRecord(mutation)).toEqual(saved)
    expect(readRetainedRecord({ dbPath, recordId: id })).toEqual(saved)
    expect(listRetainedRecords({ dbPath })).toHaveLength(2)
    await rebuildDashboard({ root, dbPath: reviewPaths(root).dbPath })
    expect(readRetainedRecord({ dbPath, recordId: id })).toEqual(saved)
    const conflict = supplied(root, { name: 'conflict', items: [{ ...items[0], outcome: 'ai-verify-blocked' }] })
    await admitApplicationRecords({ root, dbPath, sources: [conflict] })
    expect(readRetainedRecord({ dbPath, recordId: id }).selection.state).toBe('ambiguous')
    const cleared = clearRetainedCorrection({ ...mutation, expectedRevision: 3, mutationId: 'clear-local' })
    expect(cleared.history).toHaveLength(2)
    expect(readRetainedRecord({ dbPath, recordId: id })).toEqual(cleared)
  })
})
it.each(['intake', 'application', 'catalog'])('preserves exact acquired histories against fork-looking local %s input', async route => {
  await scenario(async ({ root, dbPath, evidence, sync }) => {
    await sync('genuine')
    const initial = evidence(), original = pr(initial).sourceRevisions[0].item
    const forged = { ...original, key: 'LOCAL-FORK', kind: route === 'application' ? 'pull-request' : 'job-outcome',
      observedAt: null, pr: { ...original.pr, confirmationHistory: [{ revisionId: 'caller-fork',
        recordedAt: '2026-10-30T10:00:00Z', actor: 'synthetic-owner', digest: '0'.repeat(64),
        snapshot: { confirmed: { tcsFixedCount: 999, tcsNotFixedCount: 0 } } }] } }
    const descriptor = supplied(root, { name: route, items: [forged] })
    if (route === 'intake') await appendIntake({ root, sources: [descriptor], appDbPath: dbPath })
    if (route === 'application') await admitApplicationRecords({ root, dbPath, sources: [descriptor] })
    if (route === 'catalog') {
      await registerSources({ root, sources: [descriptor] })
      await sync('catalog-read', [descriptor.id])
    }
    preserved(initial, evidence())
    if (route === 'application') await registerSources({ root, sources: [descriptor] })
    await rebuildDashboard({ root, dbPath: reviewPaths(root).dbPath })
    preserved(initial, evidence())
  })
})
