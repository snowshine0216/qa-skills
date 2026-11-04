import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { localFixture } from '../sync/fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

const QUEUE_ASSETS = ['forms.js', 'view.js', 'api.js', 'controller.js', 'queue.css']

it('M4: serves every queue asset, loads them in order, and places the queue before the evidence table', async () => {
  const f = localFixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const running = await startServer({ ...f, port: 0 })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  for (const name of QUEUE_ASSETS) {
    const response = await fetch(`${running.url}/assets/queue/${name}`)
    expect(response.status, name).toBe(200)
    expect(response.headers.get('content-type')).toContain(name.endsWith('.css') ? 'text/css' : 'text/javascript')
  }
  const page = await (await fetch(`${running.url}/`)).text()
  for (const name of QUEUE_ASSETS) expect(page, name).toContain(`/assets/queue/${name}`)
  expect(page.indexOf('/assets/queue/forms.js')).toBeLessThan(page.indexOf('/assets/queue/view.js'))
  expect(page.indexOf('/assets/queue/view.js')).toBeLessThan(page.indexOf('/assets/calendar-view.js'))
  expect(page.indexOf('/assets/queue/controller.js')).toBeGreaterThan(page.indexOf('/assets/targets/api.js'))
  expect(page.indexOf('id="confirmation-queue"')).toBeLessThan(page.indexOf('id="daily-groups"'))
  expect(page.indexOf('id="trends"')).toBeLessThan(page.indexOf('id="confirmation-queue"'))
})
