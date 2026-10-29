import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

it('renders the server winner set, contribution labels and range-relative meaning without a browser proof selector', () => {
  const dom = new JSDOM('<div id="rtt-range"></div>', { runScripts: 'outside-only' })
  dom.window.eval(readFileSync(new URL('../../../lib/dashboard/assets/calendar-json-display.js', import.meta.url), 'utf8'))
  dom.window.eval(readFileSync(new URL('../../../lib/dashboard/assets/rtt/view.js', import.meta.url), 'utf8'))
  dom.window.qaRttView.render({ meaning: 'latest verification per issue in the selected range',
    components: { pass: 1, failed: 0, blocked: 0 }, completeTotal: null,
    reasons: [{ outcome: 'pass', code: 'not-reproducible', count: 1, recordIds: ['winner'] }], gaps: [],
    details: [{ recordId: 'winner', key: 'NEW-2', eventTime: '2026-10-27T02:00:00Z', selection: 'selected',
      outcome: 'pass', effectiveOutcome: 'pass', code: 'not-reproducible', gaps: [], proofRefs: [],
      identity: { aliases: [{ key: 'OLD-1' }, { key: 'NEW-2' }] } },
    { recordId: 'old', key: 'OLD-1', selection: 'earlier-in-range', outcome: 'failed', gaps: [], proofRefs: [] }] }, dom.window.document)
  expect(dom.window.document.body.textContent).toContain('latest verification per issue in the selected range')
  expect(dom.window.document.body.textContent).toContain('Expanding the range can move')
  expect(dom.window.document.body.textContent).toContain('earlier-in-range')
  expect(dom.window.document.body.textContent).toContain('not-reproducible')
  expect(dom.window.document.querySelector('[data-record-id="winner"]')).not.toBeNull()
})

it('uses the server effective reason separately from original reason for a corrected event', () => {
  const dom = new JSDOM('<div id="rtt-range"></div>', { runScripts: 'outside-only' })
  dom.window.eval(readFileSync(new URL('../../../lib/dashboard/assets/calendar-json-display.js', import.meta.url), 'utf8'))
  dom.window.eval(readFileSync(new URL('../../../lib/dashboard/assets/rtt/view.js', import.meta.url), 'utf8'))
  dom.window.qaRttView.render({ meaning: 'latest verification per issue in the selected range',
    components: { pass: 0, failed: 0, blocked: 1 }, reasons: [], gaps: [], details: [{ key: 'SYN-99',
      recordId: 'winner', outcome: 'pass', code: 'not-reproducible', effectiveOutcome: 'blocked',
      effectiveCode: null, gaps: [], selection: 'selected', proofRefs: [] }] }, dom.window.document)
  expect(dom.window.document.querySelector('.rtt-event summary').textContent).toContain('Effective blocked')
  expect(dom.window.document.querySelector('.rtt-event').textContent).toContain('Original outcome pass · not-reproducible')
})
