import { expect } from 'vitest'
import { setup, save, saved, sync, status, detail, durable, waitFor } from './record-correction-order-fixture.mjs'
export * from './record-correction-order-fixture.mjs'
export const clearButton = ui => ui.document.getElementById('clear-correction')
export const writes = ui => ui.calls.filter(call => call.path.includes('/corrections'))
export async function uncertainClear(cleanup, { refresh = true } = {}) {
  const ui = await setup(cleanup)
  await save(ui); await saved(ui)
  ui.fault.lose = 1
  await save(ui, 'clear')
  await waitFor(() => status(ui).includes('COMMITTED_RESPONSE_LOST'))
  expect((await durable(ui)).revision).toBe(3)
  if (refresh) await sync(ui, 'C', 4)
  return ui
}
export async function retryClear(ui) {
  expect(clearButton(ui).disabled).toBe(false)
  clearButton(ui).click()
  await saved(ui, 'clear')
}
export async function assertCleared(ui, revision = 4) {
  const current = await durable(ui)
  expect(current.revision).toBe(revision)
  expect(current.effectiveValue).toBe('ai-verify-blocked')
  expect(current.rawValue).toBe('ai-verify-blocked')
  expect(current.history.map(row => [row.action, row.revision])).toEqual([['correct', 2], ['clear', 3]])
  expect(current.conflict.active).toBe(false)
  expect(detail(ui)).toContain(`revision ${revision}`)
  expect(detail(ui)).toContain(current.evidence.sourceSha256)
  expect(ui.document.querySelectorAll('.correction-history li')).toHaveLength(2)
  expect(ui.document.querySelector('.record-conflict')).toBeNull()
  expect(current.summary.blocked).toBe(1) // Legacy record-level compatibility; not a proved issue total.
  expect(current.rtt.qualification.state).toBe('qualified')
  expect(ui.document.getElementById('record-detail').querySelector('.qualification').textContent).toContain('Canonical Jira site')
  expect(ui.sql('SELECT count(*) AS n FROM retained_correction_history')[0].n).toBe(2)
  return current
}

// Delivery-only faults consume a real committed response before obscuring it.
export function obscureClearDelivery(ui, outcome) {
  const actual = ui.dom.window.fetch; const receipts = []; let once = true
  ui.dom.window.fetch = async (path, options) => {
    const response = await actual(path, options)
    if (!once || !path.includes('/corrections')) return response
    once = false
    const receipt = await response.json(); receipts.push({ status: response.status, receipt })
    if (outcome === 'transport') throw new Error('DELIVERY_UNKNOWN')
    if (outcome === 'json') return { ok: true, status: 200, json: async () => { throw new Error('JSON_UNKNOWN') } }
    const status = outcome === '503' ? 503 : outcome === 'unknown400' ? 400 : 409
    const error = outcome === '503' ? 'SAVE_UNAVAILABLE' : outcome === 'unknown400' ? 'UNRECOGNIZED' : 'INVALID_REASON'
    return { ok: false, status, json: async () => ({ error, retryable: outcome !== '503' }) }
  }
  return receipts
}
