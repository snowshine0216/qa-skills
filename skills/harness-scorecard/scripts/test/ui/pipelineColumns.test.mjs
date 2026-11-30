// Pipeline column group, TC fail-frequency table, task cells and the platform-version filter (SPEC D6). Pure.
import { describe, expect, it } from 'vitest'
import { pipelineColumnsTable } from '../../../ui/js/render/fnPipelineColumns.js'
import { tcFailSection } from '../../../ui/js/render/fnTcFail.js'
import { resultCell } from '../../../ui/js/render/result.js'
import { renderChips } from '../../../ui/js/render/controls.js'
import { DEFAULT_STATE, filterFromState, searchFromState, stateFromSearch } from '../../../ui/js/state.js'

const rate = (k, n, id = 'areview.coverage') => ({ metricId: id, kind: 'rate', state: 'ok', value: k / n, k, n, pending: 0, ci: null, reasons: [] })
const data = {
  pipelines: ['customapp', 'grid'],
  results: [rate(3, 4)],
  groups: { 'areview.coverage': [{ key: 'grid', result: rate(1, 2) }] },
}
const table = (d = data) => pipelineColumnsTable({ id: 'h-x', title: 'T', caption: 'C', ids: ['areview.coverage', 'areview.human-minutes'], data: d })

describe('pipelineColumnsTable', () => {
  it('has All pipelines first, then one column per known pipeline', () => {
    const html = table()
    const heads = [...html.matchAll(/<th scope="col"[^>]*>([^<]*)<\/th>/g)].map((m) => m[1])
    expect(heads).toEqual(['Metric', 'All pipelines', 'customapp', 'grid'])
  })
  it('a missing group or metric is a dash, never a zero', () => {
    const html = table()
    expect(html).toContain('<span class="note">—</span>')
    expect(html).not.toMatch(/\b0%/)
  })
  it('a pipeline only the data knows is added after the known ones', () => {
    const html = table({ ...data, groups: { 'areview.coverage': [{ key: 'newpipe', result: rate(1, 1) }] } })
    expect(html.indexOf('newpipe')).toBeGreaterThan(html.indexOf('grid'))
  })
  it('renders nothing before the data loads, and is scrollable', () => {
    expect(table(null)).toBe('')
    expect(table()).toContain('class="table-scroll"')
  })
})

describe('task metric cells', () => {
  it('NO_TASK_METRICS has its own wording', () => {
    const r = { metricId: 'areview.attempts-mean', kind: 'ratio', state: 'unavailable', reason: 'NO_TASK_METRICS' }
    expect(resultCell(r)).toContain('No task metrics yet: the skill has not written metrics files for this period')
  })
  it('attempts show a count not USD; the retry share shows both sums', () => {
    expect(resultCell({ metricId: 'areview.attempts-mean', kind: 'ratio', state: 'ok', value: 1.5, runs: 4 })).toContain('<b>1.50</b>')
    const html = resultCell({ metricId: 'areview.retry-cost-share', kind: 'ratio', state: 'ok', value: 0.25, retryUsd: 1, totalUsd: 4, runs: 3 })
    expect(html).toContain('25%')
    expect(html).toContain('$1.00 of $4.00')
  })
})

const entry = (patch) => ({ pipeline: 'grid', tcId: 'TC1', failedRounds: 2, roundsReviewed: 4, rate: 0.5, lastFailedAt: '2026-11-20', lastFailedPlatformVersion: '11.6.1200.0167', lastClass: 'script', currentStreak: 1, jira: 'BCIN-1', ...patch })

describe('tcFailSection', () => {
  it('shows all ten columns and defaults to failed rounds, highest first', () => {
    const html = tcFailSection({ entries: [entry({ tcId: 'LOW', failedRounds: 1 }), entry({ tcId: 'HIGH', failedRounds: 5 })] }, {})
    expect(html.match(/<th scope="col"/g)).toHaveLength(10)
    expect(html.indexOf('HIGH')).toBeLessThan(html.indexOf('LOW'))
    expect(html).toContain('11.6.1200.0167')
    expect(html).toContain('href="https://strategyagile.atlassian.net/browse/BCIN-1"')
  })
  it('a pipeline filter narrows the rows, a sort overrides the default', () => {
    const entries = [entry({ tcId: 'A', pipeline: 'grid' }), entry({ tcId: 'B', pipeline: 'customapp', failedRounds: 9 })]
    const filtered = tcFailSection({ entries }, { filters: { tcfail: { pipeline: 'grid' } } })
    expect(filtered).toContain('1 of 2 shown')
    expect(filtered).not.toContain('>B<')
    const sorted = tcFailSection({ entries }, { sorts: { tcfail: { column: 'tcId', dir: 'asc' } } })
    expect(sorted.indexOf('>A<')).toBeLessThan(sorted.indexOf('>B<'))
  })
  it('shows the TC name under its id, escaped; no name, no second line', () => {
    const html = tcFailSection({ entries: [entry({ tcId: 'TC88963_1', tcName: 'TC88963_01 - Border <b>format</b>' })] }, {})
    expect(html).toContain('TC88963_1</span><span class="tc-name">TC88963_01 - Border &lt;b&gt;format&lt;/b&gt;</span>')
    expect(tcFailSection({ entries: [entry({ tcName: null })] }, {})).not.toContain('tc-name')
  })
  it('nothing before load; an empty list says so', () => {
    expect(tcFailSection(null, {})).toBe('')
    expect(tcFailSection({ entries: [] }, {})).toContain('No failed TC')
  })
})

describe('platform-version filter state', () => {
  it('rides in the filter, the URL and the chips', () => {
    const state = { ...DEFAULT_STATE, platformVersion: '11.6.1200.0167' }
    expect(filterFromState(state, '2026-11-26').filter).toEqual({ platformVersion: '11.6.1200.0167' })
    expect(stateFromSearch(searchFromState(state)).platformVersion).toBe('11.6.1200.0167')
    expect(renderChips({}, [{ dim: 'platformVersion', value: '11.6' }])).toContain('Platform version: 11.6')
  })
})
