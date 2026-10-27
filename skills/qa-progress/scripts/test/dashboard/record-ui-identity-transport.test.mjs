import { afterEach, expect, it } from 'vitest'
import { readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { bootRecordUi, createRecordFixture, edit, launchFixture, selectKey, submit,
  verificationItem, waitFor } from './record-repair3-fixture.mjs'

const cleanup = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose()
})

const identities = [
  ['CR', 'jira:a\rb'],
  ['LF', 'jira:a\nb'],
  ['CRLF', 'jira:a\r\nb'],
  ['TAB', 'jira:a\tb'],
  ['QUOTES', `jira:a"'&<>b`],
  ['SPACES', ' jira: spaced '],
  ['UNICODE', `jira:${String.fromCodePoint(0x1f642)}${String.fromCodePoint(0xfffd)}中文`],
  ['PERCENT', 'jira:%0D%0A%25%E4%B8%AD'],
  ['SOLO-CR', 'jira:solo\rrecord'],
]

function expectSelected(dom, key) {
  expect(dom.window.document.querySelector('#record-detail h3')?.textContent).toBe(key)
  expect(dom.window.document.getElementById('correction-form').hidden).toBe(false)
}

async function expectRevision(running, id, expected) {
  const response = await fetch(`${running.url}/api/records/${encodeURIComponent(id)}`)
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject(expected)
}

it('preserves every admitted opaque identity through selection, correction, reload, and clear', async () => {
  const items = identities.map(([key, id], index) => verificationItem(id, key, `provider-${index}`))
  const fixture = await createRecordFixture(items, 'record-ui-identity')
  cleanup.push(fixture.dispose)
  const running = await launchFixture(fixture)
  cleanup.push(running.dispose)
  const dom = await bootRecordUi(running)
  cleanup.push(() => dom.window.close())

  for (const [key] of identities) {
    selectKey(dom, key)
    expectSelected(dom, key)
  }

  const crId = identities[0][1]
  selectKey(dom, 'CR')
  edit(dom, 'ai-verify-pass', 'Correct CR identity 😀�中文.\nKeep this line.')
  submit(dom)
  await waitFor(() => dom.window.document.getElementById('record-status').textContent.includes('Saved'), 'save')
  await expectRevision(running, crId, { key: 'CR', revision: 2, effectiveValue: 'ai-verify-pass',
    history: [{ reason: 'Correct CR identity 😀�中文.\nKeep this line.' }] })
  await expectRevision(running, identities[1][1], { key: 'LF', revision: 1,
    effectiveValue: 'ai-verify-failed', history: [] })
  await expectRevision(running, identities[2][1], { key: 'CRLF', revision: 1,
    effectiveValue: 'ai-verify-failed', history: [] })

  const reopened = await bootRecordUi(running)
  cleanup.push(() => reopened.window.close())
  selectKey(reopened, 'CR')
  expectSelected(reopened, 'CR')
  edit(reopened, 'ai-verify-pass', 'Clear exact CR record.')
  reopened.window.document.getElementById('clear-correction').click()
  await waitFor(() => reopened.window.document.getElementById('record-status').textContent.includes('Cleared'), 'clear')
  await expectRevision(running, crId, { key: 'CR', revision: 3, effectiveValue: 'ai-verify-failed',
    history: [{ action: 'correct' }, { action: 'clear', reason: 'Clear exact CR record.' }] })
  expect(readRetainedRecord({ dbPath: fixture.dbPath, recordId: identities[1][1] })).toMatchObject({
    key: 'LF', revision: 1, history: [],
  })
})
