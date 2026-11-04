import { JSDOM } from 'jsdom'
import { readFileSync, rmSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { DatabaseSync } from 'node:sqlite'
import { startServer } from '../../../../lib/dashboard/server.mjs'
import { readLocalSource } from '../../../../lib/dashboard/sync/local.mjs'
import { localFixture, localSource, catalog, member } from './local.mjs'
import { waitFor } from '../../record-repair3-fixture.mjs'
export { waitFor }
export const asset = name => readFileSync(new URL(`../../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
export const latch = () => { let release; const promise = new Promise(resolve => { release = resolve }); return { promise, release } }
export async function clientFixture({ failing = false } = {}) {
  const fixture = localFixture()
  const sources = [localSource(fixture, ' A 源 ', [member('1')]), localSource(fixture, 'B', [member('2')])]
  catalog(fixture, sources)
  const reads = []
  const held = new Map()
  const running = await startServer({ ...fixture, port: 0, sync: { readSource: async input => {
    const id = input.captured.descriptor.id
    reads.push(id)
    if (held.has(id)) await held.get(id).promise
    if (failing) throw new Error('INJECTED_READ_FAILURE')
    return readLocalSource(input)
  } } })
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: `${running.url}/?start=2026-10-27&end=2026-10-27` })
  const calls = []
  const fault = { lose: 0, list: null }
  const pendingIO = new Set()
  const track = promise => {
    pendingIO.add(promise)
    promise.then(() => pendingIO.delete(promise), () => pendingIO.delete(promise))
    return promise
  }
  const actualFetch = async (path, options) => {
    const body = options?.body ? JSON.parse(options.body) : null
    const response = await fetch(new URL(path, running.url), options)
    calls.push({ path, body, status: response.status })
    if (body && fault.lose > 0) { fault.lose -= 1; calls.at(-1).receipt = await response.json(); throw new Error('COMMITTED_RESPONSE_LOST') }
    if (!body && path === '/api/sync-attempts' && fault.list) return fault.list(response)
    return response
  }
  dom.window.fetch = (path, options) => track(actualFetch(path, options)).then(response => ({
    ok: response.ok, status: response.status, json: () => track(response.json()),
  }))
  const drain = async () => {
    for (let count = 0; count < 100; count += 1) {
      await Promise.allSettled([...pendingIO])
      await new Promise(resolve => setImmediate(resolve))
      if (!pendingIO.size) return
    }
    throw new Error('CLIENT_IO_DID_NOT_DRAIN')
  }
  const execute = names => { for (const name of names) runInContext(asset(name), dom.getInternalVMContext()) }
  const start = async (all = false) => {
    execute(all ? [...asset('index.html').matchAll(/src="\/assets\/([^"]+)"/g)].map(match => match[1]) :
      ['calendar-state.js', 'sync/summary.js', 'sync/api.js', 'sync/view.js', 'sync/controller.js'])
    await waitFor(() => dom.window.document.getElementById('sync-history').hasAttribute('data-signature'), 'history startup')
  }
  const document = dom.window.document
  const dates = (start = '2026-10-01', end = '2026-10-27') => {
    document.getElementById('syncStart').value = start; document.getElementById('syncEnd').value = end
  }
  const choose = ids => { for (const input of document.querySelectorAll('#sync-source-choices input')) input.checked = ids.includes(input.value) }
  const click = async (retry = false) => {
    const before = calls.filter(call => call.body).length
    document.getElementById(retry ? 'sync-retry' : 'sync-action').click()
    await waitFor(() => calls.filter(call => call.body).length > before, 'POST')
    await waitFor(() => !document.getElementById('sync-action').disabled, 'submission settlement')
  }
  const select = id => {
    document.getElementById('sync-history').value = id
    document.getElementById('sync-history').dispatchEvent(new dom.window.Event('change'))
  }
  const sql = query => { const db = new DatabaseSync(fixture.appDbPath); try { return db.prepare(query).all() } finally { db.close() } }
  const close = async () => {
    for (const gate of held.values()) gate.release()
    await drain()
    dom.window.dispatchEvent(new dom.window.Event('pagehide'))
    await new Promise(resolve => running.server.close(resolve))
    await drain()
    dom.window.dispatchEvent(new dom.window.Event('pagehide'))
    dom.window.close(); rmSync(fixture.root, { recursive: true, force: true })
  }
  return { ...fixture, ...running, dom, document, calls, fault, reads, held, start, execute, dates, choose, click, select, sql, close }
}
