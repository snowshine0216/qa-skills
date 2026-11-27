// Per-skill scorecard rows for automation-review and its hand check (SPEC-scorecard-areview §5, T22). Pure.
import { describe, expect, it } from 'vitest'
import { renderScorecard } from '../../../ui/js/render/scorecard.js'

const rate = (metricId, k, n, patch = {}) => ({
  metricId, state: 'ok', kind: 'rate', value: k / n, k, n, pending: 0, corrected: 0, ci: { lower: 0.1, upper: 0.9 }, ...patch,
})
const unavailable = (metricId) => ({ metricId, state: 'unavailable', kind: 'rate', value: null, k: 0, n: 0, pending: 0, reason: 'NO_UNITS' })
const ratio = (metricId, value) => ({ metricId, state: 'ok', kind: 'ratio', value, spendUsd: value, successes: 1, runs: 1, sessions: 1, settled: 1 })

// The <tr> whose row header starts with `name` (the header text ends at <br>).
const rowOf = (html, name) => html.split('<tr>').find((tr) => tr.includes(`<th scope="row">${name}<br>`)) ?? ''

const live = [
  rate('areview.coverage', 148, 148),
  rate('areview.prod-precision', 3, 4, { pending: 43 }),
  unavailable('areview.prod-recall-observed'),
  rate('areview.script-precision', 9, 10, { pending: 1 }),
  rate('areview.image-precision', 4, 5, { suspended: 2 }),
  rate('areviewhand.conclusive', 1, 19),
  rate('areviewhand.product-recall-observed', 2, 3),
  { metricId: 'areviewhand.product-precision', state: 'error', kind: 'rate', value: null, reason: 'SOURCE_NOT_COLLECTED:jira' },
  ratio('cost.per-success:areview', 4.5),
  { metricId: 'cost.per-success:areviewhand', state: 'unavailable', kind: 'ratio', value: null, reason: 'NO_ELIGIBLE_SESSIONS', settled: 0, notes: { pendingRuns: 0, beforeReceipts: 0 } },
]

describe('renderScorecard: automation-review rows', () => {
  const html = renderScorecard(live)

  it('leads with the two rows (the Grok bot rows are removed, D6), with their role and a By model button for their cost key', () => {
    const names = [...html.matchAll(/<th scope="row">([^<]+)<br>/g)].map((m) => m[1])
    expect(names.slice(0, 2)).toEqual(['automation-review', 'automation-review hand check'])
    expect(rowOf(html, 'automation-review')).toContain('data-by-model="areview"')
    expect(rowOf(html, 'automation-review hand check')).toContain('data-by-model="areviewhand"')
  })

  it('automation-review mirrors the Review Bot cells: coverage, possible-prod precision, observed recall', () => {
    const tr = rowOf(html, 'automation-review')
    expect(tr).toContain('148 / 148')
    expect(tr).toContain('3 / 4 · 43 pending')
    expect(tr).toContain('— nothing to measure')
  })

  it('its precision cell adds SCRIPT and IMAGE call precision, the IMAGE line with its suspended count', () => {
    const tr = rowOf(html, 'automation-review')
    expect(tr).toMatch(/SCRIPT calls<\/span> <b>90%<\/b> <span class="note">9 \/ 10 · 1 pending<\/span>/)
    expect(tr).toMatch(/IMAGE calls<\/span> <b>80%<\/b> <span class="note">4 \/ 5 · 2 suspended<\/span>/)
  })

  it('the hand check mirrors the Test Bot cells, recall from areviewhand.product-recall-observed (T22c)', () => {
    const tr = rowOf(html, 'automation-review hand check')
    expect(tr).toContain('1 / 19')
    expect(tr).toContain('Not collected yet: Jira')
    expect(tr).toContain('2 / 3')
    expect(tr).not.toContain('no catalog metric yet')
  })

  it('cost cells come from the areview / areviewhand cost ids and render empty states as the other rows do', () => {
    expect(rowOf(html, 'automation-review')).toContain('$4.50')
    expect(rowOf(html, 'automation-review hand check')).toContain('no run with a reported cost yet')
  })

  it('missing results are dashes, as in every other row', () => {
    const empty = renderScorecard([])
    const tr = rowOf(empty, 'automation-review')
    expect(tr).toContain('<td class="cell-wide"><span class="note">—</span>')
    expect(tr).toContain('SCRIPT calls</span> <span class="note">—</span>')
  })

  it('no Grok bot row is left (SPEC-verify-areview-cost D6)', () => {
    expect(renderScorecard([])).not.toMatch(/Grok/)
  })
})

// T43B: the cost columns read task-metric records; there are no session receipts and no sessions in the hover.
describe('scorecard caption', () => {
  it('names the task-metric records, not session receipts or sessions', () => {
    const caption = renderScorecard([]).match(/<caption>([\s\S]*?)<\/caption>/)[1]
    expect(caption).toContain('Cost columns come from the task-metric records')
    expect(caption).not.toMatch(/session|receipt/i)
  })
})
