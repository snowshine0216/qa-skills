import { expect, it } from 'vitest'
import { ui, tick } from './fixtures/ui.mjs'

const running = { attemptId: 'already-running', revision: 2, state: 'running', parentAttemptId: null,
  request: { syncStart: '2026-10-29', syncEnd: '2026-11-04', requestedSources: [] }, sources: [] }

it('explains an already-running Sync, selects it and keeps polling instead of reporting an unacknowledged draft', async () => {
  const calls = []
  const { dom, document } = ui(async (path, options) => {
    const body = options?.body ? JSON.parse(options.body) : null
    calls.push({ path, body })
    if (body) return { ok: false, json: async () => ({ error: 'ATTEMPT_IN_PROGRESS', current: running }) }
    if (path === '/api/sync-catalog') return { ok: true, json: async () => ({ sources: [{ id: 'jira-rtt-verification' }] }) }
    return { ok: true, json: async () => ({ attempts: calls.some(call => call.body) ? [running] : [] }) }
  })
  await tick()
  document.getElementById('syncStart').value = '2026-11-01'
  document.getElementById('syncEnd').value = '2026-11-04'
  document.getElementById('sync-action').click()
  await tick(); await tick()
  const status = document.getElementById('sync-status').textContent
  expect(status).toContain('A Sync is already running for 2026-10-29 – 2026-11-04')
  expect(status).not.toContain('not acknowledged')
  expect(document.getElementById('sync-history').value).toBe('already-running')
  const listReads = calls.filter(call => call.path === '/api/sync-attempts' && !call.body).length
  expect(listReads).toBeGreaterThan(1)
  dom.window.close()
})
