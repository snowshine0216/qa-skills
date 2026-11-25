// @vitest-environment jsdom
// The walks summary (SPEC formal-integration S3): walks, total steps, arrows covered of target and a collapsible
// list per walk when formal/walks.json exists; else "not recorded". An accessible name and a <table> fallback.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { formalWalkListVisual } from '../../../ui/js/render/formalWalkList.js'
import { formalLedger } from './formalLedger.mjs'

const body = apiResponse('/api/functions', new URLSearchParams(), formalLedger(), '2026-11-30').body
const formal = body.functions.find((f) => f.id === 'formal-verification').formal
const dom = (html) => Object.assign(document.createElement('div'), { innerHTML: html })
const withWalks = (walks) => ({ plans: [{ ...formal.plans[0], model: { ...formal.plans[0].model, walks } }] })

describe('formalWalkListVisual', () => {
  const host = dom(formalWalkListVisual(formal))

  it('is a figure named by its caption, its coverage bar an image with a name, with a table fallback', () => {
    const figure = host.querySelector('figure.fv-visual')
    expect(host.querySelector(`#${figure.getAttribute('aria-labelledby')}`).textContent).toContain('Test walks')
    const svg = host.querySelector('svg.fv-bar')
    expect([svg.getAttribute('role'), svg.getAttribute('aria-label')]).toEqual(['img', 'Arrows covered by the walks: 2 of 2 case arrows'])
    expect(host.querySelector('details table')).not.toBeNull()
    expect(host.innerHTML).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('tiles: walks, total steps, arrows covered of target, step limit', () => {
    const tiles = [...host.querySelectorAll('.fv-hm-tiles div')].map((d) => d.textContent.replace(/\s+/g, ' ').trim())
    expect(tiles).toEqual(['Walks 2', 'Total steps 6', 'Arrows covered 2 of 2 case arrows', 'Step limit 12 per walk'])
  })

  it('one collapsible entry per walk: its steps, new arrows, cases, start and fixture', () => {
    const walks = [...host.querySelectorAll('details.fv-walk')]
    expect(walks).toHaveLength(2)
    const summary = walks[0].querySelector('summary').textContent.replace(/\s+/g, ' ')
    ;['W1', '3 steps', '1 new arrow', 'TC-01', 'ext.setting = "grid"'].forEach((t) => expect(summary).toContain(t))
    const steps = [...walks[1].querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim())
    expect(steps[1]).toContain('[ResumeRetrieval]')
    expect(steps[2]).toContain('new arrow')
    expect(steps[2]).toContain('TC-07')
  })

  it('no walks.json: not recorded', () => {
    const html = dom(formalWalkListVisual(withWalks(null)))
    expect(html.textContent).toContain('walks not recorded')
    expect(html.querySelector('details table tbody td').textContent).toBe('not recorded')
  })

  it('unknown sizes read not recorded', () => {
    const w = { ...formal.plans[0].model.walks, targetArrows: null, coveredArrows: null, maxSteps: null }
    const text = dom(formalWalkListVisual(withWalks(w))).textContent
    expect(text).toContain('Arrows covered not recorded')
    expect(text).toContain('Step limit not recorded')
  })
})
