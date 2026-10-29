import { afterEach, expect, it } from 'vitest'
import { clientFixture, latch, waitFor } from './sync/fixtures/client.mjs'
import { post, settled, startRequest } from './sync/fixtures/local.mjs'
import { edit, submit } from './record-repair3-fixture.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
async function setup() {
  const ui = await clientFixture(); cleanup.push(ui.close)
  ui.execute(['render.js', 'record-view.js', 'record-ui.js'])
  return ui
}
const refresh = ui => ui.document.dispatchEvent(new ui.dom.window.Event('qa-sync-saved'))
const count = ui => ui.document.querySelectorAll('#record-list [data-record-id]').length
const records = async ui => (await (await fetch(`${ui.url}/api/records`)).json()).records

it.each(['success', 'failure'])('rejects obsolete startup %s after Sync renders its actual new rows', async outcome => {
  const ui = await clientFixture(); cleanup.push(ui.close)
  const gate = latch(); let loads = 0
  const actual = ui.dom.window.fetch
  ui.dom.window.fetch = async (path, options) => {
    const response = await actual(path, options)
    if (path !== '/api/records' || ++loads !== 1) return response
    await gate.promise
    if (outcome === 'failure') throw new Error('OLD_READ_FAILURE')
    return response
  }
  ui.execute(['render.js', 'record-view.js', 'record-ui.js'])
  try {
    await waitFor(() => loads === 1)
    await post(ui.url, '/api/sync-attempts', startRequest()); await settled(ui.url)
    refresh(ui); await waitFor(() => count(ui) === 2)
    gate.release(); await new Promise(resolve => setTimeout(resolve, 20))
    expect(count(ui)).toBe(2)
    expect(ui.document.getElementById('record-status').textContent).not.toContain('OLD_READ_FAILURE')
  } finally { gate.release() }
})

it.each(['success', 'conflict'])('older list cannot undo local correction %s and replacement read retains new Sync rows', async outcome => {
  const ui = await setup()
  await post(ui.url, '/api/sync-attempts', startRequest({ sourceIds: [' A 源 '] })); await settled(ui.url)
  refresh(ui); await waitFor(() => count(ui) === 1)
  edit(ui.dom, 'ai-verify-pass', 'Owner correction')
  const gate = latch(); let captured = false
  const actual = ui.dom.window.fetch
  ui.dom.window.fetch = async (path, options) => {
    const response = await actual(path, options)
    if (path === '/api/records' && !captured) { captured = true; await gate.promise }
    return response
  }
  refresh(ui); await waitFor(() => captured)
  if (outcome === 'conflict') {
    await post(ui.url, '/api/record-identities/v1-jira%3A1/corrections', {
      action: 'correct', value: 'ai-verify-pass', reason: 'Other acknowledged correction', expectedRevision: 1, mutationId: 'other-save',
    })
  }
  submit(ui.dom)
  await waitFor(() => ui.document.getElementById('record-status').textContent.includes(outcome === 'success' ? 'Saved' : 'STALE_REVISION'))
  await post(ui.url, '/api/sync-attempts', startRequest({ mutationId: 'newB', sourceIds: ['B'] })); await settled(ui.url)
  try {
    gate.release()
    await waitFor(() => count(ui) === 2, 'replacement list admits B')
    expect(ui.document.getElementById('record-detail').textContent).toContain('ai-verify-pass')
    expect(ui.document.getElementById('record-detail').textContent).toContain('revision 2')
    expect((await records(ui)).find(record => record.id === 'jira:1').revision).toBe(2)
  } finally { gate.release() }
})

it('keeps failed correction mutation and expected revision across a fresh source list and preserves current read errors', async () => {
  const ui = await setup()
  await post(ui.url, '/api/sync-attempts', startRequest({ sourceIds: [' A 源 '] })); await settled(ui.url)
  refresh(ui); await waitFor(() => count(ui) === 1)
  const actual = ui.dom.window.fetch; const bodies = []; let fail = true
  ui.dom.window.fetch = async (path, options) => {
    if (options?.body) {
      bodies.push(JSON.parse(options.body))
      if (fail) { fail = false; return { ok: false, status: 503, json: async () => ({ error: 'SAVE_UNAVAILABLE' }) } }
    }
    return actual(path, options)
  }
  edit(ui.dom, 'ai-verify-pass', 'Keep uncertain correction'); submit(ui.dom)
  await waitFor(() => ui.document.getElementById('record-status').textContent.includes('SAVE_UNAVAILABLE'))
  await post(ui.url, '/api/record-identities/v1-jira%3A1/corrections', {
    action: 'correct', value: 'ai-verify-blocked', reason: 'Other write', expectedRevision: 1, mutationId: 'other',
  })
  refresh(ui); await waitFor(() => ui.document.getElementById('record-detail').textContent.includes('revision 2'))
  submit(ui.dom); await waitFor(() => bodies.length === 2)
  await waitFor(() => /Saved|STALE_REVISION/.test(ui.document.getElementById('record-status').textContent))
  expect(bodies[1]).toEqual(bodies[0])
  await waitFor(() => ui.document.getElementById('record-status').textContent.includes('STALE_REVISION'))
  expect(ui.document.getElementById('correction-reason').value).toBe('Keep uncertain correction')
  ui.dom.window.fetch = async () => { throw new Error('CURRENT_READ_FAILURE') }
  refresh(ui); await waitFor(() => ui.document.getElementById('record-status').textContent.includes('CURRENT_READ_FAILURE'))
  expect(count(ui)).toBe(1)
})
