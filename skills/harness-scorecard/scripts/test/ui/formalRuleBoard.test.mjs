// @vitest-environment jsdom
// The rule board (SPEC formal-integration S3): one row per rule with its plain words, kind, result and where it
// went; an accessible name and a <table> fallback; unknown reads "not recorded".
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { formalRuleBoardVisual } from '../../../ui/js/render/formalRuleBoard.js'
import { formalLedger } from './formalLedger.mjs'

const body = apiResponse('/api/functions', new URLSearchParams(), formalLedger(), '2026-11-30').body
const formal = body.functions.find((f) => f.id === 'formal-verification').formal
const dom = (html) => Object.assign(document.createElement('div'), { innerHTML: html })
const withRules = (rules) => ({ plans: [{ ...formal.plans[0], model: { ...formal.plans[0].model, rules } }] })

describe('formalRuleBoardVisual', () => {
  const host = dom(formalRuleBoardVisual(formal))

  it('is a figure named by its caption with a table fallback and no NaN or undefined', () => {
    const figure = host.querySelector('figure.fv-visual')
    expect(host.querySelector(`#${figure.getAttribute('aria-labelledby')}`).textContent).toContain('Model rules')
    expect(host.querySelector('details table')).not.toBeNull()
    expect(host.innerHTML).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('one row per rule: name, plain words, kind, result, where it went', () => {
    const rows = [...host.querySelectorAll('.fv-rule')]
    expect(rows).toHaveLength(7)
    const first = rows[0].textContent.replace(/\s+/g, ' ')
    ;['INV_XRemovesOnlyFromGrid', 'leaves Report Objects as they were', 'feature rule', 'breaks in 7 steps', 'went to Q4'].forEach((t) => expect(first).toContain(t))
    expect(rows[1].textContent).toContain('holds over 214,772 states')
    expect(rows[5].textContent).toContain('reach target')
    expect(rows[3].querySelector('.fv-rule-plain').textContent).toBe('not recorded')
  })

  it('not checked, unknown result, unknown kind and no Results row read as words, never blank or 0', () => {
    const html = dom(formalRuleBoardVisual(withRules([
      { name: 'INV_A', kind: null, plain: null, result: { code: 'not-checked' }, wentTo: null },
      { name: 'INV_B', kind: 'base', plain: 'x', result: { code: null }, wentTo: null },
      { name: 'INV_C', kind: 'base', plain: 'y', result: { code: 'holds', states: null, cfg: null }, wentTo: null },
    ])))
    const text = html.textContent
    ;['not checked', 'kind not recorded', 'result not recorded', 'holds (states not recorded)', 'not in the Results table'].forEach((t) => expect(text).toContain(t))
  })

  it('a rule that holds has nothing to place; only an unplaced break reads "not in the Results table"', () => {
    const html = dom(formalRuleBoardVisual(withRules([
      { name: 'INV_H', kind: 'feature', plain: 'h', result: { code: 'holds', states: 10, cfg: 'X' }, wentTo: null },
      { name: 'INV_B', kind: 'feature', plain: 'b', result: { code: 'breaks', steps: 2 }, wentTo: null },
    ])))
    const [held, broken] = [...html.querySelectorAll('.fv-rule-went')].map((p) => p.textContent)
    expect(held).toBe('nothing to place (it holds)')
    expect(broken).toBe('not in the Results table')
  })

  it('the table fallback has one row per rule', () => {
    const rows = [...host.querySelectorAll('details table tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent))
    expect(rows[0]).toEqual(['INV_XRemovesOnlyFromGrid', 'with the setting on remove-from-grid, "x" leaves Report Objects as they were.', 'feature rule', 'breaks in 7 steps', 'Q4'])
  })

  it('no check run: not recorded', () => {
    expect(dom(formalRuleBoardVisual(withRules([]))).textContent).toContain('rules not recorded')
  })
})
