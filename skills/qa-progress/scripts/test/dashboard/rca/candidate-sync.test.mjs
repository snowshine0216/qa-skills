import { admitSources } from '../../../lib/dashboard/index.mjs'
import { startAttempt } from '../../../lib/dashboard/sync/start.mjs'
import { markRunning, completeSource } from '../../../lib/dashboard/sync/transition.mjs'
import { registerExecutor, closeExecutor } from '../../../lib/dashboard/sync/owner.mjs'
import { afterEach, expect, it } from 'vitest'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { fixture, capture, sourcePackage, scope } from './fixtures/candidates.mjs'
import { post, settled } from '../sync/fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
it('first candidate Sync acquires two real package pages and commits evidence with its durable receipt, then reopens', async () => {
  const f = fixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const bytes = JSON.stringify(sourcePackage(scope)); writeFileSync(join(f.root, 'package.json'), bytes)
  const sync = { rtt: null, github: null, rca: { mode: 'replay', site: 'https://synthetic.atlassian.net',
    package: { path: 'package.json', sha256: sha256(bytes) }, observedAt: '2026-10-28T04:00:00Z' } }
  const running = await startServer({ ...f, port: 0, sync }); cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  const catalog = await (await fetch(`${running.url}/api/sync-catalog`)).json()
  expect(catalog.sources).toContainEqual({ id: 'jira-rca-candidates', defaultSelected: true })
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).records).toEqual([])
  const body = { mutationId: 'first', syncStart: '2026-10-25', syncEnd: '2026-10-27', sourceIds: ['jira-rca-candidates'] }
  expect((await post(running.url, '/api/sync-attempts', body)).status).toBe(202)
  const [done] = await settled(running.url)
  expect(done.state, JSON.stringify(done)).toBe('succeeded')
  expect(done.sources[0].receipt).toMatchObject({ acquisitionMode: 'replay', captureStatus: 'complete', compatibility: 'pending' })
  const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
  expect(evidence.records.map(record => record.id)).toEqual(['rca-candidate:1'])
  expect(evidence.sources[0].envelope.rcaEvidence.coverage.pages).toHaveLength(2)
  const api = await (await fetch(`${running.url}/api/calendar?start=2026-10-25&end=2026-10-27`)).json()
  expect(api.rca.membership.scopes[0].members.map(item => item.id)).toEqual(['rca-candidate:1'])
  expect(api.rca.stages.status).toBe('unavailable')
  await new Promise(resolve => running.server.close(resolve)); cleanup.pop()
  const reopened = await startServer({ ...f, port: 0, sync }); cleanup.push(() => new Promise(resolve => reopened.server.close(resolve)))
  expect((await post(reopened.url, '/api/sync-attempts', body)).status).toBe(202)
  expect((await settled(reopened.url))[0]).toEqual(done)
  expect((await (await fetch(`${reopened.url}/api/records`)).json()).records).toEqual(evidence.records)
})
it('partial refetch retries captured dates with a new linked capture and preserves successful evidence', async () => {
  const f = fixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  let partial = true, at = '2026-10-28T04:00:00Z'; const requests = []
  const rca = { mode: 'live', site: 'https://synthetic.atlassian.net', request: async (_config, method, path, body) => {
    requests.push({ method, path, body })
    if (body.nextPageToken && partial) throw Object.assign(new Error('denied'), { status: 403 })
    return body.nextPageToken ? { issues: [] } : { issues: [{ id: '1', key: 'SYN-1', fields: {
      summary: 'Synthetic candidate', resolutiondate: '2026-10-26T04:00:00Z' } }], nextPageToken: 'second' }
  } }
  const running = await startServer({ ...f, port: 0, sync: { rtt: null, github: null, rca, clock: () => at } })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  await post(running.url, '/api/sync-attempts', { mutationId: 'partial', syncStart: '2026-10-25', syncEnd: '2026-10-27', sourceIds: ['jira-rca-candidates'] })
  const [first] = await settled(running.url)
  expect(first.state).toBe('partial')
  partial = false; at = '2026-10-29T04:00:00Z'
  await post(running.url, '/api/sync-retries', { mutationId: 'retry', parentAttemptId: first.attemptId, expectedRevision: first.revision })
  const attempts = await settled(running.url), retry = attempts.find(attempt => attempt.parentAttemptId === first.attemptId)
  expect(retry.request).toMatchObject({ syncStart: '2026-10-25', syncEnd: '2026-10-27' })
  expect(retry.state).toBe('succeeded')
  expect(retry.sources[0].receipt.captureId).not.toBe(first.sources[0].receipt.captureId)
  expect(retry.sources[0].receipt.retryOfCaptureId).toBe(first.sources[0].receipt.captureId)
  expect(requests).toHaveLength(4)
  expect(requests.every(request => request.method === 'POST' && request.path === '/rest/api/3/search/jql' && request.body.fields.join(',') === 'summary,created,resolutiondate,status,resolution')).toBe(true)
})

it('a superseded immutable candidate acquisition admits no source or member after a newer failed request owns the source fence', async () => {
  const f = fixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const { descriptor } = await capture(f.root, 'immutable')
  const source = (await admitSources(f.root, [descriptor])).accepted[0]
  const context = { root: f.root, dbPath: f.appDbPath, executorId: 'fence-owner', clock: () => '2026-10-28T04:00:00Z', rtt: null, github: null,
    rca: { mode: 'live', site: 'https://synthetic.atlassian.net' } }
  registerExecutor(context)
  try {
    const body = { syncStart: '2026-10-25', syncEnd: '2026-10-27', sourceIds: ['jira-rca-candidates'] }
    const old = startAttempt(context, { ...body, mutationId: 'old' }).attempt
    const key = old.sources[0].sourceKey, oldRun = markRunning(context, old.attemptId, key)
    const newer = startAttempt(context, { ...body, syncEnd: '2026-10-26', mutationId: 'new' }).attempt
    const newRun = markRunning(context, newer.attemptId, key)
    completeSource(context, { attemptId: newer.attemptId, sourceKey: key, expectedRevision: newRun.revision, state: 'failed', receipt: { reason: 'JIRA_DENIED', retryable: true } })
    const result = completeSource(context, { attemptId: old.attemptId, sourceKey: key, expectedRevision: oldRun.revision, state: 'succeeded', source, receipt: { retainedItems: 1 } })
    expect(result.reason).toBe('NEWER_SOURCE_ATTEMPT')
    expect(readCalendarEvidence({ dbPath: f.appDbPath })).toEqual({ sources: [], records: [] })
  } finally { closeExecutor(context) }
})
it('candidate source, items and terminal receipt roll back together before commit', async () => {
  const f = fixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const { descriptor } = await capture(f.root, 'rollback')
  const source = (await admitSources(f.root, [descriptor])).accepted[0]
  const context = { root: f.root, dbPath: f.appDbPath, executorId: 'rollback-owner', clock: () => '2026-10-28T04:00:00Z', rtt: null, github: null,
    rca: { mode: 'live', site: 'https://synthetic.atlassian.net' } }
  registerExecutor(context)
  try {
    const attempt = startAttempt(context, { mutationId: 'rollback', syncStart: '2026-10-25', syncEnd: '2026-10-27', sourceIds: ['jira-rca-candidates'] }).attempt
    const key = attempt.sources[0].sourceKey, run = markRunning(context, attempt.attemptId, key)
    const operation = { attemptId: attempt.attemptId, sourceKey: key, expectedRevision: run.revision, state: 'succeeded', source, receipt: { retainedItems: 1 } }
    expect(() => completeSource({ ...context, fault: () => { throw new Error('BEFORE_COMMIT') } }, operation)).toThrow('BEFORE_COMMIT')
    expect(readCalendarEvidence({ dbPath: f.appDbPath })).toEqual({ sources: [], records: [] })
    completeSource(context, operation)
    expect(readCalendarEvidence({ dbPath: f.appDbPath }).records).toHaveLength(1)
  } finally { closeExecutor(context) }
})
it('retained candidate scopes bind the committed captured site and configuration, so a new site cannot retire another census', async () => {
  const f = fixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const bytes = JSON.stringify(sourcePackage(scope)); writeFileSync(join(f.root, 'package.json'), bytes)
  const rca = { mode: 'replay', site: 'https://first.example.test', package: { path: 'package.json', sha256: sha256(bytes) }, observedAt: '2026-10-28T04:00:00Z' }
  const running = await startServer({ ...f, port: 0, sync: { rtt: null, github: null, rca } })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  const body = { syncStart: '2026-10-25', syncEnd: '2026-10-27', sourceIds: ['jira-rca-candidates'] }
  await post(running.url, '/api/sync-attempts', { ...body, mutationId: 'first-site' }); await settled(running.url)
  rca.site = 'https://second.example.test'
  await post(running.url, '/api/sync-attempts', { ...body, mutationId: 'second-site' }); await settled(running.url)
  const view = await (await fetch(`${running.url}/api/calendar?start=2026-10-25&end=2026-10-27`)).json()
  expect(view.rca.membership.scopes.map(entry => entry.acquisition?.site).sort()).toEqual(['https://first.example.test','https://second.example.test'])
  expect(view.rca.membership.scopes.every(entry => entry.members.length === 1 && entry.lastComplete)).toBe(true)
})
