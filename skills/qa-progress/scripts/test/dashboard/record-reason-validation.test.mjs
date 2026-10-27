import { afterEach, expect, it } from 'vitest'
import { clearRetainedCorrection, correctRetainedRecord, readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { createRecordFixture, launchFixture, verificationItem } from './record-repair3-fixture.mjs'

const cleanup = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose()
})

const nul = String.fromCharCode(0)
const high = String.fromCharCode(0xd800)
const low = String.fromCharCode(0xdc00)
const invalidReasons = [nul, `prefix${nul}suffix`, `high${high}`, `low${low}`]
const validReason = '  First\rline\nsecond\r\nthird 🙂�中文  '
const trimmedValidReason = 'First\rline\nsecond\r\nthird 🙂�中文'

async function fixture(name) {
  const created = await createRecordFixture([
    verificationItem('jira:reason', 'REASON', 'reason'),
    verificationItem('jira:clear', 'CLEAR', 'clear'),
    verificationItem('jira:neighbor', 'NEIGHBOR', 'neighbor'),
  ], name)
  cleanup.push(created.dispose)
  return created
}

const read = (created, recordId) => readRetainedRecord({ dbPath: created.dbPath, recordId })

function expectInvalidReason(run) {
  expect(run).toThrowError(expect.objectContaining({ code: 'INVALID_REASON' }))
}

it('rejects lossy reasons before direct correction or clear and leaves mutation identities reusable', async () => {
  const created = await fixture('reason-direct')
  correctRetainedRecord({ dbPath: created.dbPath, recordId: 'jira:clear', expectedRevision: 1,
    mutationId: 'prepare-clear', value: 'ai-verify-pass', reason: 'Prepare a retained correction.' })
  const beforeReason = JSON.stringify(read(created, 'jira:reason'))
  const beforeClear = JSON.stringify(read(created, 'jira:clear'))
  const beforeNeighbor = JSON.stringify(read(created, 'jira:neighbor'))

  for (const reason of invalidReasons) {
    expectInvalidReason(() => correctRetainedRecord({ dbPath: created.dbPath, recordId: 'jira:reason',
      expectedRevision: 1, mutationId: 'reusable-correct', value: 'ai-verify-pass', reason }))
    expectInvalidReason(() => clearRetainedCorrection({ dbPath: created.dbPath, recordId: 'jira:clear',
      expectedRevision: 2, mutationId: 'reusable-clear', reason }))
    expect(JSON.stringify(read(created, 'jira:reason'))).toBe(beforeReason)
    expect(JSON.stringify(read(created, 'jira:clear'))).toBe(beforeClear)
    expect(JSON.stringify(read(created, 'jira:neighbor'))).toBe(beforeNeighbor)
  }

  const corrected = correctRetainedRecord({ dbPath: created.dbPath, recordId: 'jira:reason',
    expectedRevision: 1, mutationId: 'reusable-correct', value: 'ai-verify-pass', reason: validReason })
  expect(corrected).toMatchObject({ revision: 2, history: [{ mutationId: 'reusable-correct',
    reason: trimmedValidReason }] })
  expect(correctRetainedRecord({ dbPath: created.dbPath, recordId: 'jira:reason', expectedRevision: 1,
    mutationId: 'reusable-correct', value: 'ai-verify-pass', reason: validReason })).toEqual(corrected)

  const cleared = clearRetainedCorrection({ dbPath: created.dbPath, recordId: 'jira:clear',
    expectedRevision: 2, mutationId: 'reusable-clear', reason: validReason })
  expect(cleared).toMatchObject({ revision: 3, history: [
    { mutationId: 'prepare-clear' }, { mutationId: 'reusable-clear', reason: trimmedValidReason },
  ] })
  expect(read(created, 'jira:clear')).toEqual(cleared)
  expect(JSON.stringify(read(created, 'jira:neighbor'))).toBe(beforeNeighbor)
})

async function post(running, recordId, body) {
  const response = await fetch(`${running.url}/api/records/${encodeURIComponent(recordId)}/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

it('returns a non-retryable HTTP 400 for lossy correction and clear reasons without partial writes', async () => {
  const created = await fixture('reason-http')
  correctRetainedRecord({ dbPath: created.dbPath, recordId: 'jira:clear', expectedRevision: 1,
    mutationId: 'prepare-http-clear', value: 'ai-verify-pass', reason: 'Prepare HTTP clear.' })
  const running = await launchFixture(created)
  cleanup.push(running.dispose)
  const snapshots = ['jira:reason', 'jira:clear', 'jira:neighbor']
    .map(id => [id, JSON.stringify(read(created, id))])

  for (const reason of invalidReasons) {
    expect(await post(running, 'jira:reason', { action: 'correct', expectedRevision: 1,
      mutationId: 'http-reusable-correct', value: 'ai-verify-pass', reason }))
      .toEqual({ status: 400, body: { error: 'INVALID_REASON' } })
    expect(await post(running, 'jira:clear', { action: 'clear', expectedRevision: 2,
      mutationId: 'http-reusable-clear', reason }))
      .toEqual({ status: 400, body: { error: 'INVALID_REASON' } })
    snapshots.forEach(([id, snapshot]) => expect(JSON.stringify(read(created, id))).toBe(snapshot))
  }

  const corrected = await post(running, 'jira:reason', { action: 'correct', expectedRevision: 1,
    mutationId: 'http-reusable-correct', value: 'ai-verify-pass', reason: validReason })
  expect(corrected).toMatchObject({ status: 200, body: { revision: 2,
    history: [{ mutationId: 'http-reusable-correct', reason: trimmedValidReason }] } })
  expect(await post(running, 'jira:reason', { action: 'correct', expectedRevision: 1,
    mutationId: 'http-reusable-correct', value: 'ai-verify-pass', reason: validReason })).toEqual(corrected)

  expect(await post(running, 'jira:clear', { action: 'clear', expectedRevision: 2,
    mutationId: 'http-reusable-clear', reason: validReason })).toMatchObject({ status: 200, body: {
    revision: 3, effectiveValue: 'ai-verify-failed', history: [{}, { reason: trimmedValidReason }],
  } })
  expect(read(created, 'jira:reason')).toEqual(corrected.body)
  expect(JSON.stringify(read(created, 'jira:neighbor'))).toBe(snapshots[2][1])
})
