import { afterEach, expect, it } from 'vitest'
import { ui, tick } from './fixtures/ui.mjs'

// M2: the main surface carries range, Sync and one status line. Source list, attempt history,
// Retry and Backfill live in a drawer that starts closed; storage wording stays inside it.
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
const finished = { attemptId: '3361c0b0-0e3d-48d4-9358-13621fbf3512', revision: 31, state: 'partial',
  parentAttemptId: null, createdAt: '2026-11-04T01:50:49Z', finishedAt: '2026-11-04T01:56:50Z',
  request: { syncStart: '2026-10-29', syncEnd: '2026-11-04', requestedSources: [
    { sourceKey: 'k1', descriptor: { id: 'jira-rtt-verification' } },
    { sourceKey: 'k2', descriptor: { id: 'github-automation-prs' } }] },
  sources: [{ sourceKey: 'k1', state: 'partial', receipt: { reason: 'RTT_SEARCH_INCOMPLETE', observedAt: '2026-11-04T01:56:00Z' } },
    { sourceKey: 'k2', state: 'succeeded', receipt: { observedAt: '2026-11-04T01:55:00Z' } }] }
async function page() {
  const { dom, document } = ui(async path => ({ ok: true, json: async () => path === '/api/sync-catalog'
    ? { sources: [{ id: 'jira-rtt-verification', defaultSelected: true },
      { id: 'audit-supplement-20261026', defaultSelected: false, reason: 'RETAINED_FILE' }] }
    : { attempts: [finished] } }))
  opened.push(dom)
  await tick(); await tick()
  return { dom, document }
}
const mainSurfaceText = document => {
  const clone = document.body.cloneNode(true)
  clone.querySelector('#sync-drawer')?.remove()
  return clone.textContent
}

it('shows one status line in the bar and keeps the drawer closed by default', async () => {
  const { document } = await page()
  const line = document.getElementById('sync-summary')
  expect(line.closest('.sync-bar')).not.toBeNull()
  expect(line.textContent).toMatch(/^Synced \S+ · 1\/2 OK · 1 needs attention/)
  const drawer = document.getElementById('sync-drawer')
  expect(drawer.hidden).toBe(true)
  for (const id of ['sync-source-choices', 'sync-history', 'sync-retry', 'sync-backfill', 'sync-receipts', 'sync-status'])
    expect(drawer.contains(document.getElementById(id)), id).toBe(true)
})

it('opens and closes the drawer from the status line', async () => {
  const { document } = await page()
  const toggle = document.getElementById('sync-drawer-toggle')
  expect(toggle.getAttribute('aria-controls')).toBe('sync-drawer')
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  toggle.click()
  expect(document.getElementById('sync-drawer').hidden).toBe(false)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  toggle.click()
  expect(document.getElementById('sync-drawer').hidden).toBe(true)
})

it('keeps UUIDs, revisions and storage wording off the main surface', async () => {
  const { document } = await page()
  const text = mainSurfaceText(document)
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/)
  expect(text).not.toMatch(/revision \d|persisted|durable receipts?/i)
  expect(document.getElementById('sync-drawer').textContent).toContain('3361c0b0-0e3d-48d4-9358-13621fbf3512')
})

it('names sources in words in the drawer and keeps the raw ID inspectable', async () => {
  const { document } = await page()
  const labels = [...document.querySelectorAll('#sync-source-choices label')]
  expect(labels.map(label => label.querySelector('.sync-source-name').textContent))
    .toEqual(['Jira · RTT verification', 'Legacy file · audit supplement Oct 26'])
  expect(labels[1].querySelector('input').value).toBe('audit-supplement-20261026')
  expect(labels[1].title).toBe('audit-supplement-20261026')
  expect([...document.querySelectorAll('#sync-receipts h3')].map(node => node.textContent))
    .toEqual(['Jira · RTT verification', 'GitHub · automation PRs'])
})
