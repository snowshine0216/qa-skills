import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

// M5: one range control — a two-month popover where a click on the start day and a click on the end day
// commit the range. It is a non-modal dialog that works from the keyboard alone (WAI-ARIA date grid).
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))

function mount({ start = '2026-10-22', end = '2026-11-04', today = '2026-11-04', quick = false } = {}) {
  const dom = new JSDOM(`<!doctype html><body><button id="trigger" type="button">Range</button>
    <div id="panel" hidden></div><p id="outside">outside</p></body>`, { runScripts: 'outside-only', pretendToBeVisual: true })
  opened.push(dom)
  for (const name of ['range/model.js', 'range/grid.js', 'range/popover.js']) dom.window.eval(asset(name))
  const doc = dom.window.document
  const commits = []
  const popover = dom.window.qaRangePopover.create({ document: doc, trigger: doc.getElementById('trigger'),
    panel: doc.getElementById('panel'), name: 'View', quick, today: () => today,
    read: () => ({ start, end }), commit: range => commits.push(range) })
  return { dom, doc, popover, commits }
}
const day = (doc, date) => doc.querySelector(`#panel [data-day="${date}"]`)
const key = (dom, target, name, extra = {}) =>
  target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra }))
const click = (dom, target) => target.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))

it('opens on the trigger with the month before the end and the end month, the current range marked', () => {
  const { dom, doc } = mount()
  click(dom, doc.getElementById('trigger'))
  const panel = doc.getElementById('panel')
  expect(panel.hidden).toBe(false)
  expect(panel.getAttribute('role')).toBe('dialog')
  expect(doc.getElementById('trigger').getAttribute('aria-expanded')).toBe('true')
  expect([...panel.querySelectorAll('.range-month h3')].map(node => node.textContent)).toEqual(['October 2026', 'November 2026'])
  expect(panel.querySelectorAll('[role="grid"]')).toHaveLength(2)
  expect(day(doc, '2026-10-22').classList.contains('range-start')).toBe(true)
  expect(day(doc, '2026-11-04').classList.contains('range-end')).toBe(true)
  expect(day(doc, '2026-10-30').closest('[role="gridcell"]').getAttribute('aria-selected')).toBe('true')
  expect(day(doc, '2026-10-21').closest('[role="gridcell"]').getAttribute('aria-selected')).toBe('false')
  expect(doc.activeElement).toBe(day(doc, '2026-11-04'))
  expect([...panel.querySelectorAll('[data-day]')].filter(node => node.tabIndex === 0)).toHaveLength(1)
})

it('commits after a start click and an end click, then closes and returns focus', () => {
  const { dom, doc, commits } = mount()
  click(dom, doc.getElementById('trigger'))
  click(dom, day(doc, '2026-10-27'))
  expect(commits).toEqual([])
  expect(doc.getElementById('panel').textContent).toContain('pick the end day')
  expect(day(doc, '2026-10-27').classList.contains('range-anchor')).toBe(true)
  click(dom, day(doc, '2026-10-29'))
  expect(commits).toEqual([{ start: '2026-10-27', end: '2026-10-29' }])
  expect(doc.getElementById('panel').hidden).toBe(true)
  expect(doc.getElementById('trigger').getAttribute('aria-expanded')).toBe('false')
  expect(doc.activeElement).toBe(doc.getElementById('trigger'))
})

it('previews the range under the pointer once the start is picked', () => {
  const { dom, doc } = mount()
  click(dom, doc.getElementById('trigger'))
  click(dom, day(doc, '2026-10-27'))
  day(doc, '2026-10-30').dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true }))
  expect(['2026-10-27', '2026-10-28', '2026-10-30'].map(date => day(doc, date).classList.contains('in-preview')))
    .toEqual([true, true, true])
  expect(day(doc, '2026-10-31').classList.contains('in-preview')).toBe(false)
})

it('moves focus with arrows, Home/End and PageUp, and picks with Enter on the focused day', () => {
  const { dom, doc, commits } = mount()
  click(dom, doc.getElementById('trigger'))
  key(dom, doc.activeElement, 'ArrowLeft')
  expect(doc.activeElement.dataset.day).toBe('2026-11-03')
  key(dom, doc.activeElement, 'ArrowUp')
  expect(doc.activeElement.dataset.day).toBe('2026-10-27')
  key(dom, doc.activeElement, 'Home')
  expect(doc.activeElement.dataset.day).toBe('2026-10-26')
  key(dom, doc.activeElement, 'End')
  expect(doc.activeElement.dataset.day).toBe('2026-11-01')
  key(dom, doc.activeElement, 'PageUp')
  expect(doc.activeElement.dataset.day).toBe('2026-10-01')
  key(dom, doc.activeElement, 'PageUp')
  expect(doc.activeElement.dataset.day).toBe('2026-09-01')
  expect([...doc.querySelectorAll('#panel .range-month h3')].map(node => node.textContent)).toEqual(['August 2026', 'September 2026'])
  key(dom, doc.activeElement, 'Enter')
  key(dom, doc.activeElement, 'ArrowRight')
  key(dom, doc.activeElement, 'Enter')
  expect(commits).toEqual([{ start: '2026-09-01', end: '2026-09-02' }])
})

it('does not move focus past today; future days are disabled', () => {
  const { dom, doc } = mount()
  click(dom, doc.getElementById('trigger'))
  key(dom, doc.activeElement, 'ArrowRight')
  expect(doc.activeElement.dataset.day).toBe('2026-11-04')
  expect(day(doc, '2026-11-05').disabled).toBe(true)
  key(dom, doc.activeElement, 'PageDown')
  expect(doc.activeElement.dataset.day).toBe('2026-11-04')
})

it('Escape, the close button and an outside click close without committing', () => {
  const { dom, doc, commits } = mount()
  const trigger = doc.getElementById('trigger')
  click(dom, trigger)
  click(dom, day(doc, '2026-10-27'))
  key(dom, doc.activeElement, 'Escape')
  expect(doc.getElementById('panel').hidden).toBe(true)
  expect(doc.activeElement).toBe(trigger)
  click(dom, trigger)
  expect(doc.querySelector('#panel .range-anchor')).toBeNull()
  click(dom, doc.querySelector('#panel [data-range-close]'))
  expect(doc.getElementById('panel').hidden).toBe(true)
  click(dom, trigger)
  doc.getElementById('outside').dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true }))
  expect(doc.getElementById('panel').hidden).toBe(true)
  click(dom, trigger)
  click(dom, trigger)
  expect(doc.getElementById('panel').hidden).toBe(true)
  expect(commits).toEqual([])
})

it('the month buttons step the two months shown', () => {
  const { dom, doc } = mount()
  click(dom, doc.getElementById('trigger'))
  click(dom, doc.querySelector('#panel [data-month-step="-1"]'))
  expect([...doc.querySelectorAll('#panel .range-month h3')].map(node => node.textContent)).toEqual(['September 2026', 'October 2026'])
  click(dom, doc.querySelector('#panel [data-month-step="1"]'))
  expect([...doc.querySelectorAll('#panel .range-month h3')].map(node => node.textContent)).toEqual(['October 2026', 'November 2026'])
  expect(doc.querySelector('#panel [data-month-step="1"]').disabled).toBe(true)
})

it('offers quick ranges inside the popover when asked (the Sync control)', () => {
  const { dom, doc, commits } = mount({ quick: true })
  click(dom, doc.getElementById('trigger'))
  click(dom, doc.querySelector('#panel [data-quick="last-7"]'))
  expect(commits).toEqual([{ start: '2026-10-29', end: '2026-11-04' }])
  expect(doc.getElementById('panel').hidden).toBe(true)
})
