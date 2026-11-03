import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords } from '../../lib/dashboard/record-store.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const cleanup = []
afterEach(async () => {
  for (const item of cleanup.splice(0)) await item()
})

async function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-record-http-')))
  const dbPath = join(root, 'metrics.sqlite')
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/source.json',
    observedAt: '2026-10-27T03:00:00Z', items: [{ id: 'jira:3001', key: 'SYN-3001', stream: 'rtt',
      kind: 'verification', outcome: 'ai-verify-failed', eventTime: '2026-10-27T01:00:00Z',
      sourceRef: 'evidence/SYN-3001.json', metadata: { issueId: '3001' } }] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(root, 'source.json'), bytes)
  await admitApplicationRecords({ root, dbPath, sources: [
    { id: 'retained-verification', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
  ] })
  cleanup.push(async () => rmSync(root, { recursive: true, force: true }))
  return { root, appDbPath: dbPath }
}

async function ambiguousFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-record-http-ambiguous-')))
  const dbPath = join(root, 'metrics.sqlite')
  const entries = ['pass', 'blocked'].map((name, index) => {
    const outcome = index ? 'ai-verify-blocked' : 'ai-verify-pass'
    const data = { schema: 'qa-progress-review-items/v1', sourceRef: name,
      observedAt: '2026-10-27T03:00:00Z', items: [{ id: 'jira:ambiguous', key: 'SYN-A', stream: 'rtt',
        kind: 'verification', title: 'Ambiguous verification', outcome,
        observedAt: '2026-10-27T03:00:00Z', eventTime: '2026-10-27T01:00:00Z',
        sourceRef: `evidence/${name}.json`, metadata: { issueId: 'ambiguous' } }] }
    const bytes = JSON.stringify(data)
    writeFileSync(join(root, `${name}.json`), bytes)
    return { id: name, type: 'item-snapshot', path: `${name}.json`, sha256: sha256(bytes) }
  })
  await admitApplicationRecords({ root, dbPath, sources: entries })
  cleanup.push(async () => rmSync(root, { recursive: true, force: true }))
  return { root, appDbPath: dbPath }
}

async function launch(options) {
  const running = await startServer({ port: 0, ...options })
  cleanup.push(async () => new Promise(resolve => running.server.close(resolve)))
  return running
}

async function json(response) {
  return { status: response.status, headers: response.headers, body: await response.json() }
}

it('saves a correction through the loopback API and recovers it after a backend restart', async () => {
  const options = await fixture()
  const first = await launch(options)
  const initial = await json(await fetch(`${first.url}/api/records/jira%3A3001`))
  expect(initial.body).toMatchObject({ revision: 1, effectiveValue: 'ai-verify-failed' })

  const saved = await json(await fetch(`${first.url}/api/records/jira%3A3001/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: first.url },
    body: JSON.stringify({ action: 'correct', expectedRevision: 1, mutationId: 'http-pass-3001',
      value: 'ai-verify-pass', reason: 'Verified in the deployed build.' }),
  }))
  expect(saved).toMatchObject({ status: 200, body: { revision: 2, rawValue: 'ai-verify-failed',
    effectiveValue: 'ai-verify-pass' } })
  expect(saved.headers.get('cache-control')).toBe('no-store')
  await new Promise(resolve => first.server.close(resolve))

  const restarted = await launch(options)
  expect((await json(await fetch(`${restarted.url}/api/records/jira%3A3001`))).body).toEqual(saved.body)
})

it('returns a retryable save failure only after the injected transaction rolls back', async () => {
  const options = await fixture()
  const failed = await launch({ ...options, recordFault: point => {
    if (point === 'before-commit') throw new Error('INJECTED_COMMIT_FAILURE')
  } })
  const mutation = { action: 'correct', expectedRevision: 1, mutationId: 'retry-http-3001',
    value: 'ai-verify-pass', reason: 'Verified in the deployed build.' }
  const response = await json(await fetch(`${failed.url}/api/records/jira%3A3001/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: failed.url },
    body: JSON.stringify(mutation),
  }))
  expect(response).toMatchObject({ status: 503, body: { error: 'SAVE_UNAVAILABLE', retryable: true } })
  expect((await json(await fetch(`${failed.url}/api/records/jira%3A3001`))).body).toMatchObject({
    revision: 1, effectiveValue: 'ai-verify-failed', history: [],
  })
  await new Promise(resolve => failed.server.close(resolve))

  const retried = await launch(options)
  expect(await json(await fetch(`${retried.url}/api/records/jira%3A3001/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: retried.url },
    body: JSON.stringify(mutation),
  }))).toMatchObject({ status: 200, body: { revision: 2, effectiveValue: 'ai-verify-pass' } })
})

it('lists real admitted records and protects replay and stale-write semantics over HTTP', async () => {
  const options = await fixture()
  const running = await launch(options)
  const listed = await json(await fetch(`${running.url}/api/records`))
  expect(listed).toMatchObject({ status: 200, body: { records: [
    { id: 'jira:3001', rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-failed' },
  ] } })
  const mutation = { action: 'correct', expectedRevision: 1, mutationId: 'http-idempotent',
    value: 'ai-verify-pass', reason: 'Verified in the deployed build.' }
  const save = () => fetch(`${running.url}/api/records/jira%3A3001/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify(mutation),
  })
  expect((await json(await save())).body.history).toHaveLength(1)
  expect((await json(await save())).body.history).toHaveLength(1)

  const stale = await json(await fetch(`${running.url}/api/records/jira%3A3001/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify({ ...mutation, mutationId: 'http-stale', value: 'ai-verify-blocked' }),
  }))
  expect(stale).toMatchObject({ status: 409, body: { error: 'STALE_REVISION',
    current: { revision: 2, effectiveValue: 'ai-verify-pass' } } })

  const hostile = await json(await fetch(`${running.url}/api/records/jira%3A3001/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://hostile.invalid' },
    body: JSON.stringify({ ...mutation, mutationId: 'hostile' }),
  }))
  expect(hostile).toMatchObject({ status: 403, body: { error: 'INVALID_ORIGIN' } })

  const missingReason = await json(await fetch(`${running.url}/api/records/jira%3A3001/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify({ action: 'clear', expectedRevision: 2, mutationId: 'missing-reason', reason: '   ' }),
  }))
  expect(missingReason).toMatchObject({ status: 400, body: { error: 'REASON_REQUIRED' } })

  expect((await json(await fetch(`${running.url}/api/records/jira%3A3001`))).body).toMatchObject({
    revision: 2, history: [expect.objectContaining({ mutationId: 'http-idempotent' })],
  })
})

it('persists effective-dated targets through the loopback API and exposes segmented history', async () => {
  const options = await fixture()
  const running = await launch(options)
  const save = body => fetch(`${running.url}/api/targets`, { method: 'POST',
    headers: { 'content-type': 'application/json', origin: running.url }, body: JSON.stringify(body) })
  const first = await json(await save({ metricId: 'rtt-outcomes', unit: 'qualifying issues in selected range', effectiveDate: '2026-10-15', value: 0, expectedRevision: 0, mutationId: 'target-1', reason: 'Baseline' }))
  expect(first).toMatchObject({ status: 200, body: { revision: 1, value: 0 } })
  const second = await json(await save({ metricId: 'rtt-outcomes', unit: 'qualifying issues in selected range', effectiveDate: '2026-10-20', value: 0.8, expectedRevision: 0, mutationId: 'target-2', reason: 'New target' }))
  expect(second.body.value).toBe(0.8)
  expect((await json(await fetch(`${running.url}/api/targets?metricId=rtt-outcomes`))).body.targets).toHaveLength(2)
  expect((await json(await fetch(`${running.url}/api/targets/rtt-outcomes/2026-10-25`))).body).toMatchObject({ effectiveDate: '2026-10-20', value: 0.8 })
  expect((await json(await fetch(`${running.url}/api/targets`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://hostile.invalid' }, body: JSON.stringify({ metricId: 'rtt-outcomes', unit: 'qualifying issues in selected range', effectiveDate: '2026-10-25', value: 0.9, expectedRevision: 0, mutationId: 'hostile-target', reason: 'Nope' }) }))).status).toBe(403)
})

it('returns the same qualified ambiguous projection from list, GET, mutation, and stale responses', async () => {
  const running = await launch(await ambiguousFixture())
  const listed = (await json(await fetch(`${running.url}/api/records`))).body.records[0]
  const read = (await json(await fetch(`${running.url}/api/records/jira%3Aambiguous`))).body
  expect(listed).toMatchObject({ selection: { state: 'ambiguous' }, eligibility: { code: 'SOURCE_ORDER_AMBIGUOUS' },
    rawValue: null, eventTime: '2026-10-27T01:00:00Z', summary: { timed: 0, untimed: 0, excluded: 1 } })
  expect(read).toEqual(listed)
  const saved = (await json(await fetch(`${running.url}/api/records/jira%3Aambiguous/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify({ action: 'correct', expectedRevision: 2, mutationId: 'ambiguous-http',
      value: 'ai-verify-pass', reason: 'Owner outcome only.' }),
  }))).body
  expect(saved).toMatchObject({ revision: 3, selection: { state: 'ambiguous' },
    effectiveValue: 'ai-verify-pass', summary: { passed: 0, excluded: 1 } })
  const stale = await json(await fetch(`${running.url}/api/records/jira%3Aambiguous/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify({ action: 'correct', expectedRevision: 2, mutationId: 'ambiguous-stale',
      value: 'ai-verify-blocked', reason: 'Stale owner outcome.' }),
  }))
  expect(stale).toMatchObject({ status: 409, body: { current: { revision: 3,
    selection: { state: 'ambiguous' }, effectiveValue: 'ai-verify-pass' } } })
})
