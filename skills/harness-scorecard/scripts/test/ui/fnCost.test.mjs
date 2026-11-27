// Cost · time · model: the records behind the Spend (SPEC-unit-details §2.4, SPEC-records-only T39). Pure HTML.
import { describe, expect, it } from 'vitest'
import { costBlock, recordsBlock } from '../../../ui/js/render/fnCost.js'

const PATH = 'defect-verify/BCED-8036/20261118T0604Z-claude/metrics/BCED-8036.json'
const record = (patch = {}) => ({
  rowId: 'task-metric:defect-verify:BCED-8036', path: PATH, date: '2026-11-18', skill: 'defect-verify', taskType: 'defect_verification',
  runId: '20261118T0604Z-claude', key: 'BCED-8036', model: 'claude-opus-5-5', costUsd: 14.47, costSource: 'backfill', elapsedSeconds: 3580,
  backfillFrom: 'session-usage:claude:df5ecbea', costNote: null,
  attempts: [{ n: 1, kind: 'verify', outcome: 'ok', model: 'claude-opus-5-5', elapsedSeconds: 3580, costUsd: 14.47 }], ...patch,
})

describe('recordsBlock', () => {
  it('a collapsed list with one row per record: day, skill, key, model, spend and its source, time, attempts and the record path', () => {
    const html = recordsBlock([record()])
    expect(html).toContain('<details class="cost-sessions">')
    expect(html).toContain('Records behind this (1)')
    expect(html).toContain('2026-11-18')
    expect(html).toContain('defect-verify')
    expect(html).toContain('BCED-8036')
    expect(html).toContain('$14.47')
    expect(html).toContain('backfill')
    expect(html).toContain('claude-opus-5-5')
    expect(html).toContain('1 attempt')
    expect(html).toContain(PATH)
    expect(html).toContain(`data-copy="${PATH}"`)
  })
  // T43B: the record's elapsed seconds are its wall time, so the column says so.
  it('the time column is the record\'s wall time', () => {
    const html = recordsBlock([record()])
    expect(html).toContain('<th scope="col">Wall time</th>')
    expect(html).toContain('60 min')
  })
  it('a record with no cost says why instead of a number', () => {
    const html = recordsBlock([record({ costUsd: null, costSource: 'unavailable', costNote: 'no cost in the record: an attempt has no llm_cost_usd' })])
    expect(html).toContain('no cost in the record: an attempt has no llm_cost_usd')
    expect(html).not.toContain('$14.47')
  })
  it('nothing at all → a note; no records field → nothing', () => {
    expect(recordsBlock([])).toContain('No record in this span.')
    expect(recordsBlock(undefined)).toBe('')
    expect(recordsBlock(null)).toBe('')
  })
  it('the cost block shows the records of the function', () => {
    const total = { kind: 'total', state: 'ok', reasons: [], value: 14.47, k: 1, n: 1 }
    const html = costBlock({ id: 'defect-verify', totals: { cost: total, time: total }, turnaround: [], skills: [], records: [record()] })
    expect(html).toContain('Records behind this (1)')
    expect(html).not.toContain('Sessions behind this')
  })
})

// SPEC-nft-tab-layout L5: the thinking effort of the records, on the strip, per skill and per record.
describe('costBlock thinking effort', () => {
  const total = { kind: 'total', state: 'ok', reasons: [], value: 1, k: 1, n: 1 }
  const result = { kind: 'ratio', state: 'ok', reasons: [], value: 1, notes: {} }
  const skill = (key, effort) => ({ key, label: key, success: 'x', models: [], effort, results: Object.fromEntries(['cost.coverage', 'cost.per-success', 'cost.per-run', 'tokens.per-success', 'time.active-per-success', 'time.active-per-run'].map((id) => [id, result])) })
  const fn = (effort, skills = []) => ({ id: 'new-feature-test', totals: { cost: total, time: total }, turnaround: [], records: null, skills, effort })
  const statOf = (html) => /<span class="stat-label">Thinking effort<\/span>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? ''

  it('known: a chip per level and k of n records on the strip', () => {
    const stat = statOf(costBlock(fn({ levels: ['high', 'xhigh'], k: 3, n: 3 })))
    expect(stat).toContain('<span class="chip chip-effort">high</span>')
    expect(stat).toContain('<span class="chip chip-effort">xhigh</span>')
    expect(stat).toContain('3 of 3 records')
  })
  it('mixed: the coverage says how many records carry one', () => {
    expect(statOf(costBlock(fn({ levels: ['high'], k: 1, n: 4 })))).toContain('1 of 4 records')
  })
  it('unknown: not recorded, with the records counted; no effort field also reads not recorded', () => {
    const stat = statOf(costBlock(fn({ levels: [], k: 0, n: 2 })))
    expect(stat).toContain('not recorded')
    expect(stat).toContain('0 of 2 records')
    expect(stat).not.toContain('chip-effort')
    expect(statOf(costBlock(fn(undefined)))).toContain('not recorded')
  })
  it('an Effort column in the per-skill table, unknown as not recorded', () => {
    const html = costBlock(fn({ levels: ['high'], k: 1, n: 1 }, [skill('plan', { levels: ['high'], k: 1, n: 2 }), skill('run', { levels: [], k: 0, n: 1 })]))
    expect(html).toContain('<th scope="col">Effort</th>')
    const rows = html.split('<tr>').filter((r) => r.includes('<th scope="row">'))
    expect(rows[0]).toContain('<span class="chip chip-effort">high</span>')
    expect(rows[0]).toContain('1 of 2 records')
    expect(rows[1]).toContain('not recorded')
  })
  it('a record shows its attempts\' effort under the model, or not recorded', () => {
    const known = recordsBlock([record({ attempts: [{ ...record().attempts[0], thinkingEffort: 'high' }, { ...record().attempts[0], n: 2, thinkingEffort: 'high/xhigh' }] })])
    expect(known).toMatch(/claude-opus-5-5<br><span class="note">effort high\/xhigh<\/span>/)
    expect(recordsBlock([record()])).toMatch(/claude-opus-5-5<br><span class="note">effort not recorded<\/span>/)
  })
})

describe('costBlock skill table', () => {
  const result = { kind: 'ratio', state: 'unavailable', reason: 'NO_SUCCESS_METRIC', reasons: [], value: null, notes: {} }
  const total = { kind: 'total', state: 'unavailable', reason: 'NO_SESSIONS', reasons: [], value: null }
  const fn = {
    id: 'automation-review', totals: { cost: total, time: total }, turnaround: [], records: null,
    skills: [{ key: 'areviewfile', label: 'automation-review file', success: null, models: [], results: Object.fromEntries(['cost.coverage', 'cost.per-success', 'cost.per-run', 'tokens.per-success', 'time.active-per-success', 'time.active-per-run'].map((id) => [id, result])) }],
  }
  it('a skill with no success metric yet says so instead of "success = null"', () => {
    const html = costBlock(fn)
    expect(html).toContain('no success metric yet')
    expect(html).not.toContain('success = null')
  })
})

// T43B (owner decision 1): AI time is the records' step AI time; the elapsed sum is shown as Wall time beside it.
describe('costBlock time tiles', () => {
  const cost = { metricId: 'cost.total:new-feature-test', kind: 'total', state: 'partial', reasons: ['COST_COVERAGE:2/3'], value: 6, k: 2, n: 3 }
  const time = (patch = {}) => ({ metricId: 'time.active-total:new-feature-test', kind: 'total', state: 'ok', reasons: [], value: 3_600_000, wallMs: 18_000_000, k: 3, n: 3, ...patch })
  const html = (t) => costBlock({ id: 'new-feature-test', totals: { cost, time: t }, turnaround: [], records: null, skills: [] })
  it('an AI time tile (model + tool time) and a Wall time tile with the records\' elapsed time', () => {
    const out = html(time())
    expect(out).toContain('model + tool time, not waiting')
    expect(out).toMatch(/<span class="stat-label">Wall time<\/span><span class="stat-value">5\.0 h<\/span>/)
    expect(out).toContain('2 of 3 records reported')
  })
  it('the Wall time tile still shows when no record reports AI time', () => {
    const out = html(time({ state: 'unavailable', reason: 'TIME_NOT_REPORTED', value: null, k: 0 }))
    expect(out).toMatch(/<span class="stat-label">Wall time<\/span><span class="stat-value">5\.0 h<\/span>/)
  })
  it('no wall figure → a dash, never 0', () => {
    expect(html(time({ wallMs: undefined }))).toMatch(/<span class="stat-label">Wall time<\/span><span class="stat-value"><span class="note">—<\/span><\/span>/)
  })
})

describe('recordsBlock grouped by feature', () => {
  const r = (key, costUsd, path) => record({ key, costUsd, path })
  const html = recordsBlock([r('BCIN-1', 2, 'x/1.json'), r(null, 1, 'x/2.json'), r('BCIN-1', 3, 'x/3.json')], { byFeature: true })

  it('one nested details per feature: key, record count and known spend, each with its own records table', () => {
    const groups = html.match(/<details class="record-group">[\s\S]*?<\/details>/g)
    expect(groups).toHaveLength(2)
    expect(groups[0]).toMatch(/<summary>.*BCIN-1.*2 records.*\$5\.00.*<\/summary>/s)
    expect(groups[0].match(/<tr>/g)).toHaveLength(3)
    expect(groups[1]).toContain('(no feature key)')
    expect(html).toContain('Records behind this (3)')
  })

  it('without byFeature the flat table stays as it was', () => {
    expect(recordsBlock([r('BCIN-1', 2, 'x/1.json')])).not.toContain('record-group')
  })

  it('costBlock groups only when asked', () => {
    const total = { kind: 'total', state: 'ok', value: 1, k: 1, n: 1 }
    const fn = { id: 'new-feature-test', totals: { cost: total, time: total }, turnaround: [], skills: [], records: [r('BCIN-1', 2, 'x/1.json')] }
    expect(costBlock(fn, { recordGroups: 'feature' })).toContain('record-group')
    expect(costBlock(fn)).not.toContain('record-group')
  })
})
