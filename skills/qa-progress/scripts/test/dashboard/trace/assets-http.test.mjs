import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { localFixture } from '../sync/fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

const TRACE_ASSETS = ['glossary.js', 'format.js', 'record-trace.js', 'source-trace.js', 'exclusion-filter.js', 'controller.js', 'trace.css']

it('M3: serves every trace asset and the page loads them', async () => {
  const f = localFixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const running = await startServer({ ...f, port: 0 })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  for (const name of TRACE_ASSETS) {
    const response = await fetch(`${running.url}/assets/trace/${name}`)
    expect(response.status, name).toBe(200)
    expect(response.headers.get('content-type')).toContain(name.endsWith('.css') ? 'text/css' : 'text/javascript')
  }
  const page = await (await fetch(`${running.url}/`)).text()
  for (const name of TRACE_ASSETS) expect(page, name).toContain(`/assets/trace/${name}`)
  expect(page.indexOf('/assets/trace/record-trace.js')).toBeLessThan(page.indexOf('/assets/layout/evidence-table.js'))
  expect(page.indexOf('/assets/trace/controller.js')).toBeGreaterThan(page.indexOf('/assets/sync/view.js'))
})
