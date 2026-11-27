// Stage 2 page: the per-skill "By model" table and the grouped breakdown metric list (spec §5.2).
import { describe, expect, it } from 'vitest'
import { modelMetricIds, modelRows, renderByModel, skillOptions } from '../../../ui/js/render/byModel.js'
import { metricOptions, renderBreakdown } from '../../../ui/js/render/breakdown.js'

const rate = (metricId, k, n) => ({ metricId, kind: 'rate', state: 'ok', reasons: [], value: k / n, k, n, pending: 0, corrected: 0, ci: { lower: 0, upper: 1 } })
const ratio = (metricId, value, patch = {}) => ({ metricId, kind: 'ratio', state: 'ok', reasons: [], value, spendUsd: 9, tokens: 9000, successes: 2, runs: 3, sessions: 2, settled: 3, coverage: 1, notes: {}, ...patch })

describe('skillOptions', () => {
  it('leaves out a cost skill with no success metric yet (areviewfile): there is nothing to split by model', () => {
    expect(skillOptions()).toContain('value="areviewhand"')
    expect(skillOptions()).not.toContain('value="areviewfile"')
  })
})

describe('modelMetricIds', () => {
  it('names the success metric and the two per-success ratios of a skill', () => {
    expect(modelMetricIds('fixdirect')).toEqual({ success: 'fix.success', cost: 'cost.per-success:fixdirect', tokens: 'tokens.per-success:fixdirect' })
  })
})

describe('modelRows joins the three breakdowns by model', () => {
  const success = [{ key: 'claude-opus-5-5', result: rate('fixdirect.success', 6, 8), tooFew: false }, { key: '—', result: rate('fixdirect.success', 1, 2), tooFew: true }]
  const cost = [{ key: 'claude-opus-5-5', result: ratio('cost.per-success:fixdirect', 6.5), tooFew: true }, { key: 'claude-sonnet-5', result: ratio('cost.per-success:fixdirect', 2.5), tooFew: true }]
  const tokens = [{ key: 'claude-opus-5-5', result: ratio('tokens.per-success:fixdirect', 3000), tooFew: true }]
  const rows = modelRows({ success, cost, tokens })

  it('keeps success order first, then models only the cost groups have', () => {
    expect(rows.map((r) => r.key)).toEqual(['claude-opus-5-5', '—', 'claude-sonnet-5'])
  })
  it('a row is too few only when every group it has is too few', () => {
    expect(rows.map((r) => r.tooFew)).toEqual([false, true, true])
    expect(rows[0].cost.tooFew).toBe(true)
  })
  it('a model cell with no success count leaves it out of its tooltip', () => {
    const none = modelRows({ success: [], cost: [{ key: 'm', result: ratio('cost.per-success:fixdirect', 4.5, { successes: null }), tooFew: false }], tokens: [] })
    const html = renderByModel('fixdirect', none)
    expect(html).toContain('title="$9.00 spent · 3 runs"')
    expect(html).not.toContain('0 successes')
  })
  it('renders success k/n, cost and tokens per success, with too-few rows muted', () => {
    const html = renderByModel('fixdirect', rows)
    expect(html).toContain('75%')
    expect(html).toContain('6 / 8')
    expect(html).toContain('$6.50')
    expect(html).toContain('3.0k')
    expect(html).toMatch(/<tr class="too-few">[\s\S]*?\(unknown\)[\s\S]*?too few runs \(&lt;5\)/)
    expect(html).toContain('<th scope="col">Cost / success</th>')
  })
  it('says so when the skill has no runs to split', () => {
    expect(renderByModel('plan', [])).toContain('No qa-test-plan runs to split by model')
  })
})

describe('breakdown metric list', () => {
  const ids = ['areview.coverage', 'areview.fallback', 'cost.coverage:fixdirect', 'cost.per-success:fixdirect', 'cost.coverage:plan']
  it('groups Stage 1 metrics apart from per-skill cost metrics', () => {
    const html = metricOptions(ids)
    expect(html).toMatch(/^<optgroup label="Scorecard and guardrails"><option value="areview.coverage">areview.coverage<\/option><option value="areview.fallback">/)
    expect(html).toContain('<optgroup label="Cost · qa-wdio-fix-jobs"><option value="cost.coverage:fixdirect">cost.coverage:fixdirect</option><option value="cost.per-success:fixdirect">')
    expect(html).toContain('<optgroup label="Cost · qa-test-plan">')
  })
  it('a model group with too few runs is shown muted and labelled', () => {
    const html = renderBreakdown({ metric: 'cost.per-success:fix', dim: 'model', groups: [{ key: 'claude-opus-5-5', result: ratio('cost.per-success:fix', 6.5), tooFew: true }] })
    expect(html).toMatch(/<tr class="too-few">/)
    expect(html).toContain('too few runs (&lt;5)')
    expect(html).toContain('$6.50')
  })
})
