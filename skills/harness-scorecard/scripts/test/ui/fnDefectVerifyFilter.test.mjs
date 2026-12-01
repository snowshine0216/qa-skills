// @vitest-environment jsdom
// Defect verify table filters: the verdict chips toggle a verdict filter, From / To filter by the last verified day,
// and the chip counts follow the date filter. Pure helpers plus the controller on a real jsdom page.
import { beforeEach, describe, expect, it } from 'vitest'
import { defectVerify } from '../../lib/ui/defectVerify.mjs'
import { defectVerifyBody } from '../../../ui/js/render/fnDefectVerify.js'
import { countByVerdict, matchesDefect } from '../../../ui/js/render/fnDefectVerifyFilter.js'
import { bindDefectVerifyFilter } from '../../../ui/js/defectVerifyFilterController.js'
import { defectVerifyRows } from './defectVerifyFixtures.mjs'

const block = defectVerify(defectVerifyRows, { filter: {}, asOf: '2026-11-30' })

describe('matchesDefect', () => {
  const row = { verdict: 'FIXED', date: '2026-11-25' }
  it('no filter keeps every row', () => expect(matchesDefect(row, {})).toBe(true))
  it('a verdict filter keeps the chosen verdicts only', () => {
    expect(matchesDefect(row, { verdicts: ['FIXED', 'BLOCKED'] })).toBe(true)
    expect(matchesDefect(row, { verdicts: ['BLOCKED'] })).toBe(false)
  })
  it('From and To are inclusive days; a row with no date fails a date filter', () => {
    expect(matchesDefect(row, { from: '2026-11-25', to: '2026-11-25' })).toBe(true)
    expect(matchesDefect(row, { from: '2026-11-26' })).toBe(false)
    expect(matchesDefect(row, { to: '2026-11-24' })).toBe(false)
    expect(matchesDefect({ verdict: 'FIXED', date: '' }, { from: '2026-11-01' })).toBe(false)
  })
})

describe('countByVerdict', () => {
  it('counts rows per verdict bucket', () => {
    expect(countByVerdict([{ verdict: 'FIXED' }, { verdict: 'FIXED' }, { verdict: 'other' }])).toEqual({ FIXED: 2, other: 1 })
  })
})

describe('the defect table filters on the page', () => {
  let root
  const visibleKeys = () => [...root.querySelectorAll('table.dv-table > tbody')].filter((b) => !b.hidden).map((b) => b.dataset.defect || 'batch')
  const chip = (id) => root.querySelector(`[data-dv-verdict="${id}"]`)
  const count = (id) => chip(id).querySelector('b').textContent
  const setDate = (name, value) => {
    const input = root.querySelector(`input[data-dv-date="${name}"]`)
    input.value = value
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  beforeEach(() => {
    document.body.innerHTML = `<div id="host">${defectVerifyBody(block)}</div>`
    root = document.getElementById('host')
    bindDefectVerifyFilter(document.body)
  })

  it('each defect row carries its verdict bucket and last verified day', () => {
    const body = root.querySelector('tbody[data-defect="BCIN-1"]')
    expect(body.dataset).toMatchObject({ verdict: 'FIXED', date: '2026-11-25' })
  })

  it('the verdict chips are toggle buttons, none pressed at first', () => {
    expect(chip('FIXED').tagName).toBe('BUTTON')
    expect(chip('FIXED').getAttribute('aria-pressed')).toBe('false')
    expect(visibleKeys()).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2', 'BCIN-4', 'batch'])
  })

  it('clicking a chip shows only its defects and hides the batch row; clicking again clears it', () => {
    chip('SKIPPED').click()
    expect(chip('SKIPPED').getAttribute('aria-pressed')).toBe('true')
    expect(visibleKeys()).toEqual(['BCIN-2'])
    chip('FIXED').click()
    expect(visibleKeys()).toEqual(['BCIN-1', 'BCIN-2', 'BCIN-4'])
    chip('SKIPPED').click()
    chip('FIXED').click()
    expect(visibleKeys()).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2', 'BCIN-4', 'batch'])
  })

  it('From / To filter by the last verified day and the chip counts follow', () => {
    expect(count('FIXED')).toBe('2')
    setDate('from', '2026-11-25')
    expect(visibleKeys()).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2'])
    expect(count('FIXED')).toBe('1')
    setDate('to', '2026-11-25')
    expect(visibleKeys()).toEqual(['BCIN-1', 'BCIN-2'])
  })

  it('the status says how many defects show, and Clear resets every filter', () => {
    chip('FIXED').click()
    setDate('from', '2026-11-25')
    const status = root.querySelector('[data-dv-status]')
    expect(status.textContent).toBe('1 of 4 defects shown')
    root.querySelector('[data-dv-clear]').click()
    expect(chip('FIXED').getAttribute('aria-pressed')).toBe('false')
    expect(root.querySelector('input[data-dv-date="from"]').value).toBe('')
    expect(visibleKeys()).toHaveLength(5)
    expect(status.textContent).toBe('')
  })

  it('an empty result says so', () => {
    setDate('from', '2027-01-01')
    expect(root.querySelector('[data-dv-empty]').hidden).toBe(false)
  })
})
