import { it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync, rmSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { fixture, providerPackage, issue, comment, eventId } from './fixtures/provider.mjs'
import { post, settled, startRequest } from '../sync/fixtures/local.mjs'
import { waitFor } from '../record-repair3-fixture.mjs'

it('range evidence selects its actual correction owner and keeps another owner’s draft', async () => {
  const f = fixture(providerPackage([issue(), issue([comment('other', '27')], 'pass', '99', 'NEW-99')]))
  const running = await startServer({ ...f, port: 0, sync: { rtt: f.rtt } })
  let dom
  try {
    await post(running.url, '/api/sync-attempts', startRequest()); await settled(running.url)
    const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
    dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only', url: `${running.url}/?start=2026-10-27&end=2026-10-27` })
    dom.window.fetch = (path, options) => fetch(new URL(path, running.url), options)
    for (const match of asset('index.html').matchAll(/src="\/assets\/([^"]+)"/g)) {
      if (!match[1].startsWith('sync/')) runInContext(asset(match[1]), dom.getInternalVMContext())
    }
    const document = dom.window.document
    await waitFor(() => document.querySelectorAll('#rtt-range [data-record-id]').length === 2)
    await waitFor(() => document.querySelectorAll('#record-list [data-record-id]').length === 2 && document.querySelector('main').getAttribute('aria-busy') === 'false')
    const field = document.getElementById('correction-reason')
    field.value = 'Keep original owner draft'; field.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    const other = [...document.querySelectorAll('#rtt-range [data-record-id]')].find(button => decodeURIComponent(button.dataset.recordId) !== eventId('e2'))
    other.click()
    expect(document.getElementById('record-detail').textContent).toContain('NEW-99')
    expect(field.value).toBe('')
    document.querySelector(`#record-list [data-record-id="${encodeURIComponent(eventId('e2'))}"]`).click()
    expect(field.value).toBe('Keep original owner draft')
  } finally {
    dom?.window.dispatchEvent(new dom.window.Event('pagehide')); dom?.window.close()
    await new Promise(resolve => running.server.close(resolve)); rmSync(f.root, { recursive: true, force: true })
  }
})
