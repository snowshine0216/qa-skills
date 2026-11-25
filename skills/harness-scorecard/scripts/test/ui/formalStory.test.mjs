// @vitest-environment jsdom
// The counterexample storyboard (SPEC formal-integration S3): for each broken feature rule and reach target, the
// numbered steps as a strip of step cards (step text → resulting state), the breaking state marked; an accessible
// name and a <table> fallback.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { formalStoryVisual } from '../../../ui/js/render/formalStory.js'
import { formalLedger } from './formalLedger.mjs'

const body = apiResponse('/api/functions', new URLSearchParams(), formalLedger(), '2026-11-30').body
const formal = body.functions.find((f) => f.id === 'formal-verification').formal
const dom = (html) => Object.assign(document.createElement('div'), { innerHTML: html })
const withStories = (stories) => ({ plans: [{ ...formal.plans[0], model: { ...formal.plans[0].model, stories } }] })

describe('formalStoryVisual', () => {
  const host = dom(formalStoryVisual(formal))

  it('is a figure named by its caption with a table fallback and no NaN or undefined', () => {
    const figure = host.querySelector('figure.fv-visual')
    expect(host.querySelector(`#${figure.getAttribute('aria-labelledby')}`).textContent).toContain('Shortest break paths')
    expect(host.querySelector('details table')).not.toBeNull()
    expect(host.innerHTML).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('one strip per story, the start card then one card per step, the last card marked', () => {
    const stories = [...host.querySelectorAll('.fv-story')]
    expect(stories.map((s) => s.querySelector('h4').textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'INV_XRemovesOnlyFromGrid feature rule · breaks in 7 steps · went to Q4',
      'REACH_ReportModeX reach target · breaks in 5 steps · went to TC-07',
      'REACH_SettingChangedMidEdit reach target · breaks in 9 steps · went to Align 6',
    ])
    const cards = [...stories[0].querySelectorAll('ol.fv-strip > li')]
    expect(cards).toHaveLength(8)
    expect(cards[0].textContent).toContain('Report closed')
    expect(cards[7].textContent).toContain('you click "x" on a grid object')
    expect(cards[7].textContent).toContain('Object gone from the report')
    expect(cards[7].classList.contains('fv-card-break')).toBe(true)
    expect(cards[7].textContent).toContain('the rule breaks here')
    expect(stories[1].querySelector('.fv-card-break').textContent).toContain('the target is reached here')
    expect(stories[0].querySelector('ol.fv-strip').getAttribute('aria-label')).toBe('INV_XRemovesOnlyFromGrid: 7 steps from Report closed')
  })

  it('the table fallback: one row per step of each story', () => {
    const rows = [...host.querySelectorAll('details table tbody tr')]
    expect(rows).toHaveLength(8 + 6 + 10)
    expect([...rows[7].cells].map((c) => c.textContent)).toEqual(['INV_XRemovesOnlyFromGrid', '7', 'you click "x" on a grid object', 'Object gone from the report'])
  })

  it('a break with no recorded path, and no break at all, read as words', () => {
    const missing = dom(formalStoryVisual(withStories([{ name: 'INV_X', kind: 'feature', plain: null, wentTo: null, steps: 3, start: null, path: null }])))
    expect(missing.textContent).toContain('path not recorded')
    expect(dom(formalStoryVisual(withStories([]))).textContent).toContain('No broken feature rule or reach target')
  })
})
