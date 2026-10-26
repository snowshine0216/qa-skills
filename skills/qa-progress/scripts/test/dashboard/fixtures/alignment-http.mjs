import { JSDOM } from 'jsdom'
import { runInContext } from 'node:vm'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rebuildIndex } from '../../../lib/dashboard/index.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'

export const observedAt = '2026-10-26T04:00:00Z'
export const eventTime = '2026-10-26T01:00:00Z'
export const item = (key, stream, extra = {}) => ({ id: key, key, stream, eventTime, kind: 'verification', metadata: {}, ...extra })
export const snapshot = items => ({ schema: 'qa-progress-review-items/v1', observedAt, sourceRef: 'fixture', items })
export const report = (details, items = []) => ({ schema: 'qa-progress-daily/v1', observedAt, sourceRef: 'frozen-daily', items,
  window: { start: '2026-10-26T00:00:00+08:00', end: '2026-10-27T00:00:00+08:00' },
  streams: [{ id: 'rtt', state: 'complete', handled: 1, succeeded: 0, failed: 1, blocked: 0, quality: 'Frozen report', details }] })

export async function idle(dom) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (dom.window.document.querySelector('main').getAttribute('aria-busy') === 'false') return
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw new Error('Dashboard did not settle')
}

export async function fixture(sources) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'alignment-shapes-')))
  const manifestSources = sources.map(([id, data]) => {
    const bytes = JSON.stringify(data), path = `${id}.json`
    writeFileSync(join(root, path), bytes)
    return { id, type: data.schema === 'qa-progress-daily/v1' ? 'daily-report' : 'item-snapshot', path, sha256: sha256(bytes) }
  })
  const dbPath = join(root, 'review.sqlite')
  const intake = await rebuildIndex({ root, dbPath, manifest: { schema: 'qa-progress-dashboard-intake/v1', sources: manifestSources } })
  const { server, url } = await startServer({ root, dbPath, port: 0 })
  const dom = new JSDOM(await (await fetch(url)).text(), { runScripts: 'outside-only', url })
  const requests = []
  dom.window.fetch = path => { requests.push(path); return fetch(new URL(path, url)) }
  for (const name of ['render.js', 'overview.js', 'dashboard.js']) {
    runInContext(await (await fetch(`${url}/assets/${name}`)).text(), dom.getInternalVMContext())
  }
  await idle(dom)
  return { dom, doc: dom.window.document, intake, requests, url,
    change: async (id, value) => {
      const control = dom.window.document.getElementById(id)
      control.value = value
      control.dispatchEvent(new dom.window.Event(id === 'search' ? 'input' : 'change', { bubbles: true }))
      await idle(dom)
    },
    close: async () => {
      dom.window.close()
      await new Promise(resolve => server.close(resolve))
      for (const source of manifestSources) {
        if (sha256(readFileSync(join(root, source.path))) !== source.sha256) throw new Error('Source mutated')
      }
      rmSync(root, { recursive: true, force: true })
    } }
}
