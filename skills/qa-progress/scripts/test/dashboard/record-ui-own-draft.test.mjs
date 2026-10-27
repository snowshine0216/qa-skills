import { afterEach, expect, it } from 'vitest'
import { readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { bootRecordUi, createRecordFixture, edit, launchFixture, selectKey, submit,
  verificationItem, waitFor } from './record-repair3-fixture.mjs'

const cleanup = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose()
})

const cases = [
  ['PROTO', '__proto__', 'ai-verify-failed'],
  ['CONSTRUCTOR', 'constructor', 'ai-verify-blocked'],
  ['TOSTRING', 'toString', 'ai-verify-pass'],
  ['OWN', 'hasOwnProperty', 'ai-verify-failed'],
  ['NEIGHBOR', 'ordinary-neighbor', 'ai-verify-blocked'],
]

const read = (fixture, id) => readRetainedRecord({ dbPath: fixture.dbPath, recordId: id })

function expectEditor(dom, value, reason) {
  const document = dom.window.document
  expect(document.getElementById('correction-value').value).toBe(value)
  expect(document.getElementById('correction-reason').value).toBe(reason)
}

function prepareIndependentDrafts(dom) {
  for (const [key, , outcome] of cases) {
    selectKey(dom, key)
    expectEditor(dom, outcome, '')
  }
  selectKey(dom, 'PROTO')
  edit(dom, 'ai-verify-pass', 'Retry the prototype-named record 😀�中文.')
  selectKey(dom, 'CONSTRUCTOR')
  edit(dom, 'ai-verify-failed', 'Independent constructor draft.')
  selectKey(dom, 'PROTO')
  expectEditor(dom, 'ai-verify-pass', 'Retry the prototype-named record 😀�中文.')
}

async function retryPrototypeSave(dom, fixture) {
  const postBodies = []
  const actualFetch = dom.window.fetch
  dom.window.fetch = (input, options) => {
    if (options?.method === 'POST') postBodies.push(JSON.parse(options.body))
    return actualFetch(input, options)
  }
  submit(dom)
  await waitFor(() => dom.window.document.getElementById('record-status').textContent.includes('Save failed'),
    'failed save')
  expectEditor(dom, 'ai-verify-pass', 'Retry the prototype-named record 😀�中文.')
  expect(read(fixture, '__proto__')).toMatchObject({ revision: 1, history: [] })
  submit(dom)
  await waitFor(() => dom.window.document.getElementById('record-status').textContent.startsWith('Saved'),
    'successful retry')
  expect(postBodies[1].mutationId).toBe(postBodies[0].mutationId)
}

async function clearPrototypeAndSaveConstructor(dom, fixture) {
  edit(dom, 'ai-verify-pass', 'Clear only the prototype-named record.')
  dom.window.document.getElementById('clear-correction').click()
  await waitFor(() => dom.window.document.getElementById('record-status').textContent.startsWith('Cleared'),
    'prototype clear')
  expect(read(fixture, '__proto__')).toMatchObject({ revision: 3, effectiveValue: 'ai-verify-failed',
    history: [{ action: 'correct' }, { action: 'clear' }] })
  selectKey(dom, 'CONSTRUCTOR')
  expectEditor(dom, 'ai-verify-failed', 'Independent constructor draft.')
  submit(dom)
  await waitFor(() => dom.window.document.getElementById('record-status').textContent.startsWith('Saved'),
    'constructor save')
}

it('uses only own draft keys for inherited IDs and preserves retry, save, clear, and neighbors', async () => {
  const items = cases.map(([key, id, outcome], index) => ({
    ...verificationItem(id, key, `own-key-${index}`), outcome,
  }))
  const fixture = await createRecordFixture(items, 'record-ui-own-draft')
  cleanup.push(fixture.dispose)
  let failNext = true
  const running = await launchFixture(fixture, { recordFault: point => {
    if (point === 'before-commit' && failNext) {
      failNext = false
      throw new Error('INJECTED_FIRST_SAVE_FAILURE')
    }
  } })
  cleanup.push(running.dispose)
  const dom = await bootRecordUi(running)
  cleanup.push(() => dom.window.close())

  prepareIndependentDrafts(dom)
  await retryPrototypeSave(dom, fixture)
  expect(read(fixture, '__proto__')).toMatchObject({ revision: 2, effectiveValue: 'ai-verify-pass',
    history: [{ reason: 'Retry the prototype-named record 😀�中文.' }] })
  await clearPrototypeAndSaveConstructor(dom, fixture)
  expect(read(fixture, 'constructor')).toMatchObject({ revision: 2, effectiveValue: 'ai-verify-failed',
    history: [{ reason: 'Independent constructor draft.' }] })
  for (const id of ['toString', 'hasOwnProperty', 'ordinary-neighbor']) {
    expect(read(fixture, id)).toMatchObject({ revision: 1, history: [] })
  }
})
