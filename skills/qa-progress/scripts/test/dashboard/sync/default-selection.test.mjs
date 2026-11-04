import { afterEach, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { defaultSelection } from '../../../lib/dashboard/sync/default-selection.mjs'
import { clientFixture, asset } from './fixtures/client.mjs'
import { settled } from './fixtures/local.mjs'

// M1: a retained file source is pinned by SHA-256, so once it is retained a re-read cannot add anything. It stays
// registered (history) but is unticked in the default Sync set; live provider capabilities stay ticked.
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
const file = (id, sha256) => ({ id, type: 'daily-report', path: `${id}.json`, sha256 })

it('M1 unticks only file sources already retained at the same bytes', () => {
  const retained = [{ id: 'daily-report:old', sha256: 'a'.repeat(64) }]
  expect(defaultSelection([
    file('daily-report:old', 'a'.repeat(64)), file('daily-report:old', 'b'.repeat(64)), file('fresh', 'c'.repeat(64)),
    { id: 'jira-rtt-verification', type: 'jira-rtt-capability' },
  ], retained)).toEqual([
    { id: 'daily-report:old', defaultSelected: false, reason: 'RETAINED_FILE' },
    { id: 'daily-report:old', defaultSelected: true },
    { id: 'fresh', defaultSelected: true },
    { id: 'jira-rtt-verification', defaultSelected: true },
  ])
})

it('M1 the Sync catalog marks retained legacy files unticked after they are read once', async () => {
  const ui = await clientFixture(); cleanup.push(ui.close); await ui.start(); ui.dates()
  const before = await (await fetch(`${ui.url}/api/sync-catalog`)).json()
  expect(before.sources.map(source => source.defaultSelected)).toEqual([true, true])
  await ui.click(); await settled(ui.url)
  const after = await (await fetch(`${ui.url}/api/sync-catalog`)).json()
  expect(after.sources.map(source => [source.id, source.defaultSelected])).toEqual([[' A 源 ', false], ['B', false]])
})

it('M1 the Sync panel renders unticked legacy sources and a Backfill choice', () => {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  try {
    dom.window.eval(asset('sync/view.js'))
    dom.window.qaSyncView.sourceChoices([{ id: 'daily-report:old', defaultSelected: false, reason: 'RETAINED_FILE' },
      { id: 'jira-rtt-verification', defaultSelected: true }])
    const inputs = [...dom.window.document.querySelectorAll('#sync-source-choices input')]
    expect(inputs.map(input => [input.value, input.checked])).toEqual([['daily-report:old', false], ['jira-rtt-verification', true]])
    expect(dom.window.document.querySelector('#sync-source-choices').textContent).toContain('already retained')
    expect(dom.window.document.getElementById('sync-backfill').checked).toBe(false)
  } finally { dom.window.close() }
})

it('M1 Backfill is sent only when ticked', async () => {
  const ui = await clientFixture(); cleanup.push(ui.close); await ui.start(); ui.dates()
  await ui.click(); await settled(ui.url)
  ui.document.getElementById('sync-backfill').checked = true
  ui.choose([' A 源 ']); await ui.click(); await settled(ui.url)
  const posts = ui.calls.filter(call => call.body)
  expect(posts[0].body).not.toHaveProperty('backfill')
  expect(posts[1].body.backfill).toBe(true)
})
