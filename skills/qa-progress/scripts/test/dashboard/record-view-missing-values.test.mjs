import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

// M1b: the record list and the open record say what is missing in words, never "Unavailable".
const asset = name => readFileSync(new URL(`../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
function view() {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' })
  opened.push(dom)
  for (const name of ['render.js', 'record-view.js']) dom.window.eval(asset(name))
  return dom.window.qaRecordView
}
const pr = { id: 'pr:["mstr-kiai/web-dossier",25151]', key: 'web-dossier#25151', stream: 'pr', kind: 'pull-request',
  revision: 2, rawValue: null, effectiveValue: null, eventTime: null, history: [], evidence: {}, conflict: { active: false } }

it('a record with no outcome lists as No outcome recorded', () => {
  const html = view().selectionButton(pr, null)
  expect(html).toContain('No outcome recorded')
  // M2: revision numbers stay off the main surface; the open record keeps it under Record facts.
  expect(html).not.toMatch(/revision/i)
  expect(html).not.toContain('Unavailable')
})

it('an untimed record says its time is not recorded', () => {
  const html = view().detailHtml(pr)
  expect(html).toContain('Not recorded — excluded from timed totals')
  expect(html).not.toContain('Unavailable')
})

it.each([
  ['pull request', pr],
  ['RCA membership', { ...pr, id: 'rca:BCIN-1', key: 'BCIN-1', stream: 'rca', kind: 'rca-candidate', sourceRevisions: [] }],
])('the open %s keeps its revision behind a closed Record facts disclosure', (_, record) => {
  const document = new JSDOM(`<article>${view().detailHtml(record)}</article>`).window.document
  const header = document.querySelector('.record-title')
  const facts = header.querySelector('details.record-facts')
  expect(facts.open).toBe(false)
  expect(facts.textContent).toContain('revision 2')
  const visible = header.cloneNode(true)
  visible.querySelector('details.record-facts').remove()
  expect(visible.textContent).not.toMatch(/revision/i)
})
