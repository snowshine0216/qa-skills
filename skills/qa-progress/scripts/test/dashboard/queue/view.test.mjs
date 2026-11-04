import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

// M4 page: one "Needs your confirmation" list; every row has exactly one action.
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const SCRIPTS = ['calendar-json-display.js', 'trace/glossary.js', 'trace/format.js', 'trace/record-trace.js', 'queue/forms.js', 'queue/view.js']
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
function window() {
  const dom = new JSDOM('<!doctype html><body><section id="confirmation-queue"><div id="queue-list"></div></section></body>', { runScripts: 'outside-only' })
  opened.push(dom)
  for (const name of SCRIPTS) dom.window.eval(asset(name))
  return dom.window
}
const suggested = { kind: 'ai-fix', humanAssisted: true, tcsFixedCount: 3, tcsNotFixedCount: 1 }
const queue = {
  total: 4, groups: [
    { kind: 'pr-confirmation', label: 'Merged PRs awaiting your confirmation', count: 1, items: [{ id: 'pr:1', key: 'mstr-kiai/web-dossier#1', title: 'Fix it',
      url: 'https://github.com/mstr-kiai/web-dossier/pull/1', detail: 'Not counted until you confirm the kind of change.',
      action: { type: 'confirm', recordId: 'pr:1', repository: 'mstr-kiai/web-dossier', number: 1, factsDigest: 'f'.repeat(64), suggested, expectedRevision: 0 } }] },
    { kind: 'attribution-answer', label: 'Issues awaiting an AI-label answer', count: 1, note: 'Run `qa-progress confirm-batch`.',
      items: [{ id: 'attribution:BCIN-1', key: 'BCIN-1', detail: 'No owner answer yet.', action: { type: 'trace', trace: { kind: 'attribution', url: 'https://x/browse/BCIN-1', labels: [], gaps: [] } } }] },
    { kind: 'unset-target', label: 'Targets not set', count: 1, items: [{ id: 'target:rtt-outcomes', key: 'RTT verification', detail: 'No target.',
      action: { type: 'target', metricId: 'rtt-outcomes', unit: 'qualifying issues in selected range', effectiveDate: '2026-10-22' } }] },
    { kind: 'stale-correction', label: 'Corrections whose source value changed', count: 1, items: [{ id: 'rtt:K', key: 'K', detail: 'Changed.',
      action: { type: 'correct', recordId: 'rtt:K' } }] },
  ] }

describe('qaQueueView', () => {
  it('shows the total, one group per kind with its count, and exactly one action per row', () => {
    const win = window()
    win.qaQueueView.render({ queue }, win.document)
    const doc = win.document
    expect(doc.querySelector('#confirmation-queue h2').textContent).toBe('Needs your confirmation (4)')
    expect([...doc.querySelectorAll('.queue-group')].map(group => group.dataset.kind)).toEqual(['pr-confirmation', 'attribution-answer', 'unset-target', 'stale-correction'])
    expect(doc.querySelector('.queue-group[data-kind="pr-confirmation"] .queue-count').textContent).toBe('1')
    const rows = [...doc.querySelectorAll('.queue-item')]
    expect(rows.map(row => row.querySelectorAll('[data-queue-action]').length)).toEqual([1, 1, 1, 1])
    expect(rows.map(row => row.querySelector('[data-queue-action]').dataset.queueAction)).toEqual(['confirm', 'trace', 'target', 'correct'])
    expect(rows.map(row => row.querySelector('[data-queue-action] summary, button[data-queue-action]').textContent)).toEqual(['Confirm', 'Open trace', 'Set target', 'Correct'])
    expect(doc.querySelector('.queue-group[data-kind="attribution-answer"] .queue-note').textContent).toContain('qa-progress confirm-batch')
  })

  it('prefills the Confirm form from the suggestion and binds it to the shown facts', () => {
    const win = window()
    win.qaQueueView.render({ queue }, win.document)
    const form = win.document.querySelector('form.queue-confirm')
    expect(form.elements.kind.value).toBe('ai-fix')
    expect(form.elements.humanAssisted.checked).toBe(true)
    expect(form.elements.tcsFixedCount.value).toBe('3')
    expect(form.elements.tcsNotFixedCount.value).toBe('1')
    expect(win.qaQueueForms.confirmPayload(form)).toEqual({ recordId: 'pr:1', repository: 'mstr-kiai/web-dossier', number: 1, factsDigest: 'f'.repeat(64),
      expectedRevision: 0, value: { kind: 'ai-fix', humanAssisted: true, tcsFixedCount: 3, tcsNotFixedCount: 1 } })
  })

  it('leaves the kind unselected when the suggestion is unknown', () => {
    const win = window()
    const unknown = structuredClone(queue)
    unknown.groups[0].items[0].action.suggested = { kind: 'unknown', humanAssisted: false, tcsFixedCount: null, tcsNotFixedCount: null }
    win.qaQueueView.render({ queue: unknown }, win.document)
    const form = win.document.querySelector('form.queue-confirm')
    expect(form.elements.kind.value).toBe('')
    expect(form.elements.tcsFixedCount.value).toBe('')
  })

  it('reads the Set target form into a target save request', () => {
    const win = window()
    win.qaQueueView.render({ queue }, win.document)
    const form = win.document.querySelector('form.queue-target')
    form.elements.value.value = '20'
    form.elements.reason.value = 'Owner goal'
    expect(win.qaQueueForms.targetPayload(form)).toEqual({ metricId: 'rtt-outcomes', unit: 'qualifying issues in selected range',
      effectiveDate: '2026-10-22', value: 20, reason: 'Owner goal', expectedRevision: 0 })
  })

  it('says so when nothing needs the owner', () => {
    const win = window()
    win.qaQueueView.render({ queue: { total: 0, groups: [] } }, win.document)
    expect(win.document.querySelector('#confirmation-queue h2').textContent).toBe('Needs your confirmation (0)')
    expect(win.document.querySelector('#queue-list').textContent).toContain('Nothing needs your confirmation in this view.')
  })
})
