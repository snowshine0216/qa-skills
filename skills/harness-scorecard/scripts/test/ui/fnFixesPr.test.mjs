// @vitest-environment jsdom
// The Fix episodes table: the PR cell is a link with its days, and the outcome reason sits under the
// outcome chip (SPEC-areview-metric-fixes ask 5).
import { afterEach, describe, expect, it } from 'vitest'
import { fixSection } from '../../../ui/js/render/fnFixes.js'

const episode = (patch = {}) => ({
  rowId: 'fix:direct:A:2026-10-01', tc: 'A_01', origin: 'direct', date: '2026-10-01', ending: null, step: 'merged',
  pr: 'o/r#7', prUrl: 'https://github.com/o/r/pull/7', prSource: 'recorded', prOpenedAt: '2026-10-02', mergedAt: '2026-10-03',
  outcome: 'refailed', outcomeText: 'PR reverted', proposalReason: null, ...patch,
})
const render = (e) => { document.body.innerHTML = fixSection([e], {}); return document.querySelector('tbody tr') }

afterEach(() => { document.body.innerHTML = '' })

describe('Fix episodes: PR link and outcome reason', () => {
  it('links the PR in a new tab and notes its days', () => {
    const tr = render(episode())
    const a = tr.querySelector('a.fix-pr')
    expect(a.getAttribute('href')).toBe('https://github.com/o/r/pull/7')
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    expect(a.textContent).toBe('o/r#7')
    expect(tr.querySelector('.fix-pr-days').textContent).toBe('opened 2026-10-02 · merged 2026-10-03')
  })
  it('a PR without a link stays plain text; a closed one says not merged', () => {
    const tr = render(episode({ prUrl: null, mergedAt: null, prState: 'CLOSED', outcome: 'abandoned', outcomeText: 'PR closed without merge' }))
    expect(tr.querySelector('a.fix-pr')).toBeNull()
    expect(tr.textContent).toContain('o/r#7')
  })
  it('shows the reason under the outcome chip, escaped', () => {
    const tr = render(episode({ outcomeText: 'stopped without code: <b>gone</b>' }))
    expect(tr.querySelector('.fix-outcome-why').textContent).toBe('stopped without code: <b>gone</b>')
    expect(tr.querySelector('.fix-outcome-why b')).toBeNull()
  })
  it('no outcome text, no reason line', () => {
    expect(render(episode({ outcomeText: null })).querySelector('.fix-outcome-why')).toBeNull()
  })
})
