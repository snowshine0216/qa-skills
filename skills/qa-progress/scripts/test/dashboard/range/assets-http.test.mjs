import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { localFixture } from '../sync/fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

const RANGE_SCRIPTS = ['model.js', 'grid.js', 'popover.js', 'controller.js', 'drill.js']

it('M5: serves every asset the page references, the range scripts after the page state they drive', async () => {
  const f = localFixture(); cleanup.push(() => rmSync(f.root, { recursive: true, force: true }))
  const running = await startServer({ ...f, port: 0 })
  cleanup.push(() => new Promise(resolve => running.server.close(resolve)))
  const page = await (await fetch(`${running.url}/`)).text()
  const referenced = [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1])
  expect(referenced).toContain('/assets/range/range.css')
  for (const path of referenced) {
    const response = await fetch(`${running.url}${path}`)
    expect(response.status, path).toBe(200)
    expect(response.headers.get('content-type'), path).toContain(path.endsWith('.css') ? 'text/css' : 'text/javascript')
  }
  const at = name => page.indexOf(`/assets/range/${name}`)
  expect(RANGE_SCRIPTS.map(at).every(index => index > page.indexOf('/assets/dashboard.js'))).toBe(true)
  expect(RANGE_SCRIPTS.map(at)).toEqual([...RANGE_SCRIPTS.map(at)].sort((a, b) => a - b))
})
