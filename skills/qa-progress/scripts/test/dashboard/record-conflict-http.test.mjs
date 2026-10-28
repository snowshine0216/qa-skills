import { afterEach, expect, it } from 'vitest'
import { admitApplicationRecords } from '../../lib/dashboard/record-store.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { createConflictFixture, recordSource } from './fixtures/record-conflict.mjs'

const cleanup = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose()
})

const json = async response => ({ status: response.status, body: await response.json() })

async function postCorrection(running, body) {
  return json(await fetch(`${running.url}/api/records/jira%3A1/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify(body),
  }))
}

it('projects resolved source review consistently through mutation, list, GET, and stale responses', async () => {
  const f = createConflictFixture('conflict-http')
  cleanup.push(() => f.dispose())
  const first = recordSource(f, { id: 'failed-a', outcome: 'ai-verify-failed',
    observedAt: '2026-10-27T02:00:00Z', title: 'First title' })
  const second = recordSource(f, { id: 'failed-b', outcome: 'ai-verify-failed',
    observedAt: '2026-10-27T02:00:00Z', title: 'Different title' })
  await admitApplicationRecords({ ...f, sources: [first, second] })
  const running = await startServer({ root: f.root, appDbPath: f.dbPath, port: 0 })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))

  expect(await postCorrection(running, { action: 'correct', expectedRevision: 2,
    mutationId: 'http-owner-pass', value: 'ai-verify-pass', reason: 'Owner pass.' }))
    .toMatchObject({ status: 200, body: { revision: 3, selection: { state: 'ambiguous' } } })
  const newer = recordSource(f, { id: 'newer-blocked', outcome: 'ai-verify-blocked',
    observedAt: '2026-10-27T03:00:00Z', title: 'Resolved title' })
  await admitApplicationRecords({ ...f, sources: [newer] })

  const expected = { revision: 4, rawValue: 'ai-verify-blocked', effectiveValue: 'ai-verify-pass',
    conflict: { active: true, reason: 'raw-value-changed', baselineRawValue: 'ai-verify-failed' },
    summary: { passed: 1, excluded: 0 } }
  const listed = (await json(await fetch(`${running.url}/api/records`))).body.records[0]
  const read = (await json(await fetch(`${running.url}/api/records/jira%3A1`))).body
  expect(listed).toMatchObject(expected)
  expect(read).toEqual(listed)
  expect(await postCorrection(running, { action: 'correct', expectedRevision: 3,
    mutationId: 'http-stale-review', value: 'ai-verify-blocked', reason: 'Stale review.' }))
    .toMatchObject({ status: 409, body: { error: 'STALE_REVISION', current: expected } })
})
