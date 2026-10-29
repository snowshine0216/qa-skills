import { expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync, existsSync } from 'node:fs'
import { runInContext } from 'node:vm'

const assetUrl = name => new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url)
const asset = name => readFileSync(assetUrl(name), 'utf8')
const tick = () => new Promise(resolve => setTimeout(resolve, 10))
function ui(fetchOverride) {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1:8117/' })
  const calls = []
  dom.window.fetch = async (path, options) => {
    const body = options?.body ? JSON.parse(options.body) : null
    calls.push({ path, body })
    if (body) return { ok: true, json: async () => ({ attemptId: 'persisted', revision: 1, state: 'queued',
      request: { ...body, requestedSources: [] }, sources: [] }) }
    return { ok: true, json: async () => path === '/api/sync-catalog' ? {
      sources: [{ id: ' .. 源 " < > ' }], adapter: 'Retained local evidence',
    } : { attempts: [] } }
  }
  if (fetchOverride) dom.window.fetch = fetchOverride
  for (const name of ['calendar-state.js', 'sync/api.js', 'sync/view.js', 'sync/controller.js']) {
    if (existsSync(assetUrl(name))) runInContext(asset(name), dom.getInternalVMContext())
  }
  return { dom, document: dom.window.document, calls }
}

it('enables actual local Sync independently of an invalid view, preserving opaque selected IDs and captured date drafts', async () => {
  const { dom, document, calls } = ui()
  await tick()
  document.getElementById('start').value = '2026-10-29'
  document.getElementById('end').value = '2026-10-01'
  document.getElementById('syncStart').value = '2026-10-01'
  document.getElementById('syncEnd').value = '2026-10-27'
  const button = document.getElementById('sync-action')
  expect(button.disabled).toBe(false)
  button.click()
  await tick()
  expect(calls.find(call => call.path === '/api/sync-attempts' && call.body)?.body).toMatchObject({
    syncStart: '2026-10-01', syncEnd: '2026-10-27', sourceIds: [' .. 源 " < > '],
  })
  expect(document.getElementById('start').value).toBe('2026-10-29')
  dom.window.close()
})

it('ignores an old list response that arrives after a new persisted primary request', async () => {
  let releaseOld
  let lists = 0
  const attempt = { attemptId: 'new-persisted', state: 'succeeded', revision: 3,
    request: { syncStart: '2026-10-01', syncEnd: '2026-10-27', requestedSources: [] }, sources: [] }
  const old = new Promise(resolve => { releaseOld = resolve })
  const { dom, document } = ui(async (path, options) => {
    if (path === '/api/sync-catalog') return { ok: true, json: async () => ({ sources: [{ id: 'A' }] }) }
    if (options?.body) return { ok: true, json: async () => attempt }
    lists += 1
    return lists === 1 ? old : { ok: true, json: async () => ({ attempts: [attempt] }) }
  })
  await tick()
  document.getElementById('syncStart').value = '2026-10-01'
  document.getElementById('syncEnd').value = '2026-10-27'
  document.getElementById('sync-action').click()
  await tick()
  releaseOld({ ok: true, json: async () => ({ attempts: [] }) })
  await tick()
  expect(document.getElementById('sync-history').value).toBe('new-persisted')
  dom.window.close()
})

it('keeps an inspected source receipt and keyboard focus while another source progresses', async () => {
  const { dom, document } = ui()
  await tick()
  const attempt = { attemptId: 'A', state: 'running', revision: 3,
    request: { syncStart: '2026-10-01', syncEnd: '2026-10-27', requestedSources: [
      { sourceKey: 'one', descriptor: { id: 'one' } }, { sourceKey: 'two', descriptor: { id: 'two' } },
    ] }, sources: [
      { sourceKey: 'one', state: 'succeeded', receipt: { retainedItems: 1, inRequestedRangeItems: 1,
        untimedIds: [], excludedIds: [], observedAt: '2026-10-28T00:00:00Z' } },
      { sourceKey: 'two', state: 'running', receipt: null },
    ] }
  dom.window.qaSyncView.render(attempt)
  const details = document.querySelector('#sync-receipts details')
  details.open = true
  const summary = details.querySelector('summary')
  summary.focus()
  dom.window.qaSyncView.render({ ...attempt, revision: 4,
    sources: [attempt.sources[0], { ...attempt.sources[1], state: 'failed', receipt: { reason: 'INJECTED' } }] })
  expect(document.activeElement).toBe(summary)
  expect(details.open).toBe(true)
  dom.window.close()
})
