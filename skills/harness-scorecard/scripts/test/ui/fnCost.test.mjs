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

describe('costBlock totals notes', () => {
  const total = (patch) => ({ kind: 'total', state: 'ok', reasons: [], value: 6, k: 1, n: 1, ...patch })
  const fn = (cost) => ({ id: 'automation-review', totals: { cost, time: total({}) }, turnaround: [], records: null, skills: [] })
  it('names the usage outside every run window, never counted', () => {
    const html = costBlock(fn(total({ sharedAcross: { sessions: 0, costUsd: 0 }, notes: { outsideRunWindows: { sessions: 1, costUsd: 4 } } })))
    expect(html).toContain('+ $4.00 outside run windows in 1 session, not counted')
  })
  it('no outside usage → no note', () => {
    expect(costBlock(fn(total({ notes: { outsideRunWindows: { sessions: 0, costUsd: 0 } } })))).not.toContain('outside run windows')
  })
})
