import { afterEach, expect, it } from 'vitest'
import { readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { createRecordFixture, launchFixture, verificationItem } from './record-repair3-fixture.mjs'

const cleanup = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose()
})

const malformedComponents = ['%', '%ZZ', '%C3%28', '%ED%A0%80', '%F4%90%80%80']
const tokenPath = component => `/api/record-identities/v1-${component}`

async function responseJson(running, path, options) {
  const response = await fetch(`${running.url}${path}`, options)
  return { status: response.status, body: await response.json() }
}

it.each(malformedComponents)('rejects malformed identity transport %s without aliasing U+FFFD', async component => {
  const peerId = `peer:${String.fromCodePoint(0xfffd)}`
  const fixture = await createRecordFixture([verificationItem(peerId, 'PEER')], 'record-url-malformed')
  cleanup.push(fixture.dispose)
  const running = await launchFixture(fixture)
  cleanup.push(running.dispose)
  const before = readRetainedRecord({ dbPath: fixture.dbPath, recordId: peerId })

  const read = await responseJson(running, tokenPath(component))
  const write = await responseJson(running, `${tokenPath(component)}/corrections`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: running.url },
    body: JSON.stringify({ action: 'correct', expectedRevision: 1, mutationId: 'must-not-run',
      value: 'ai-verify-pass', reason: 'Malformed transport must not select a peer.' }),
  })

  expect(read).toEqual({ status: 400,
    body: { error: 'INVALID_RECORD_ID_ENCODING', retryable: false } })
  expect(write).toEqual({ status: 400,
    body: { error: 'INVALID_RECORD_ID_ENCODING', retryable: false } })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: peerId })).toEqual(before)
})
