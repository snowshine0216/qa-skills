import { expect } from 'vitest'
import { clientFixture, latch, waitFor } from './sync/fixtures/client.mjs'
import { localSource, catalog, member, post, settled, startRequest } from './sync/fixtures/local.mjs'
import { edit, submit } from './record-repair3-fixture.mjs'
export { edit, submit, post, waitFor }
export const correction = '/api/record-identities/v1-jira%3A1/corrections'
export const status = ui => ui.document.getElementById('record-status').textContent
export const detail = ui => ui.document.getElementById('record-detail').textContent
export const value = ui => ui.document.getElementById('correction-value').value
export const reason = ui => ui.document.getElementById('correction-reason').value
export const refresh = ui => ui.document.dispatchEvent(new ui.dom.window.Event('qa-sync-saved'))
export const durable = async ui => (await (await fetch(`${ui.url}/api/records`)).json()).records[0]
export async function setup(cleanup) {
  const ui = await clientFixture(); cleanup.push(ui.close)
  catalog(ui, [localSource(ui, 'A', [member('1')]), localSource(ui, 'C',
    [member('1', { outcome: 'ai-verify-blocked' })], { observedAt: '2026-10-29T02:00:00Z' }),
  localSource(ui, 'B', [member('2')])])
  await ui.start(true); ui.dates()
  await sync(ui, 'A', 1)
  return ui
}
export async function sync(ui, id, revision) {
  ui.choose([id]); await ui.click(); await settled(ui.url)
  await waitFor(() => detail(ui).includes(`revision ${revision}`), `rendered revision ${revision}`)
}
export async function independent(ui, extra = {}) {
  const result = await post(ui.url, correction, { action: 'correct', value: 'ai-verify-pass',
    reason: 'independent correction', expectedRevision: 1, mutationId: 'independent', ...extra })
  expect(result.status).toBe(200)
  return result.body
}
export function hold(ui, path = correction, fail = false) {
  const gate = latch(); const actual = ui.dom.window.fetch
  const captures = []; let once = true
  ui.dom.window.fetch = async (input, options) => {
    const response = await actual(input, options)
    if (input !== path || !once) return response
    once = false
    const data = await response.json()
    captures.push({ data, status: response.status, body: options?.body && JSON.parse(options.body) })
    await gate.promise
    if (fail) throw new Error('BEFORE_COMMIT_TRANSPORT_FAILURE')
    return { ok: response.ok, status: response.status, json: async () => data }
  }
  return { captures, release: gate.release,
    ready: () => waitFor(() => captures.length === 1, 'real response captured') }
}
export async function save(ui, action = 'correct') {
  edit(ui.dom, 'ai-verify-pass', action === 'clear' ? 'clear reason' : 'original correction')
  if (action === 'clear') ui.document.getElementById('clear-correction').click()
  else submit(ui.dom)
}
export async function saved(ui, action = 'correct') {
  await waitFor(() => status(ui).startsWith(action === 'clear' ? 'Cleared' : 'Saved'), 'durable acknowledgement')
}
export async function assertCurrent(ui, revision, cleared = false) {
  const current = await durable(ui)
  expect(current.revision).toBe(revision)
  expect(current.rawValue).toBe('ai-verify-blocked')
  expect(current.effectiveValue).toBe(cleared ? 'ai-verify-blocked' : 'ai-verify-pass')
  expect(current.conflict.active).toBe(!cleared)
  expect(detail(ui)).toContain(`revision ${revision}`)
  expect(detail(ui)).toContain(current.evidence.sourceSha256)
  expect(detail(ui)).toContain(current.evidence.sourceId)
  expect(detail(ui)).toContain('ai-verify-blocked')
  expect(ui.document.querySelector('.record-conflict') !== null).toBe(!cleared)
  expect(current.summary.passed).toBe(cleared ? 0 : 1) // Preserve legacy record-level compatibility.
  expect(current.rtt.qualification.state).toBe('qualified')
  expect(ui.document.getElementById('record-detail').querySelector('.qualification').textContent).toContain('Canonical Jira site')
  expect(ui.document.querySelectorAll('.correction-history li')).toHaveLength(cleared ? 2 : 1)
  expect(ui.document.getElementById('correction-form').hasAttribute('aria-busy')).toBe(false)
}
export async function intake(ui, id, mutationId) {
  await post(ui.url, '/api/sync-attempts', startRequest({ sourceIds: [id], mutationId }))
  await settled(ui.url)
}
