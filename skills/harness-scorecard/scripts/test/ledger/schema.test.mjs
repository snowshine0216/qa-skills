import { describe, expect, it } from 'vitest'
import { LANES, validateRow } from '../../lib/ledger/schema.mjs'

const validRow = (overrides = {}) => ({
  id: 'defect:BCIN-10526',
  lane: 'defect',
  date: '2026-10-30',
  project: 'BCIN',
  view: null,
  job: null,
  model: null,
  facts: { labels: ['ai-discovered'] },
  source: { kind: 'jira-search', ref: 'jira:BCIN-10526', hash: 'sha256:abc', readAt: '2026-11-14T10:30:00Z' },
  ...overrides,
})

const codes = (row) => validateRow(row).errors.map((e) => `${e.field}:${e.code}`)

describe('validateRow', () => {
  it('accepts a complete row', () => {
    expect(validateRow(validRow())).toEqual({ ok: true, errors: [] })
  })

  it('exposes the Stage 1 lanes plus the Stage 2 session-usage lane and the automation-review clearance (T20), schedule and run (T21) lanes, the run-cost lane, the formal lane and the Feature delivery lanes', () => {
    expect(LANES).toEqual(['pipeline-tc', 'fix', 'defect', 'verify', 'plan-scenario', 'run-finding', 'author-pr', 'escape', 'session-usage', 'feature', 'clearance', 'areview-schedule', 'areview-run', 'areview-schedule-settings', 'run-cost', 'formal', 'delivery-feature', 'delivery-defect', 'delivery-pr', 'delivery-customer', 'delivery-causation', 'delivery-sample', 'delivery-blame', 'task-metric', 'explore-run'])
  })

  it('accepts a formal row (SPEC-scorecard-formal-tab §1) and checks its id prefix', () => {
    const source = { kind: 'formal-pbt-run', ref: 'qa-formal/pbt/20261124T011000Z-m2/summary.json', hash: null, readAt: '2026-11-25T00:00:00Z' }
    expect(validateRow(validRow({ id: 'formal:pbt-run:20261124T011000Z-m2', lane: 'formal', facts: { kind: 'pbt-run' }, source }))).toEqual({ ok: true, errors: [] })
    expect(validateRow(validRow({ id: 'pbt-run:x', lane: 'formal', facts: { kind: 'pbt-run' }, source })).errors).toEqual([{ field: 'id', code: 'LANE_PREFIX_MISMATCH' }])
  })

  it('accepts a clearance row (SPEC-scorecard-areview §2) and checks its id prefix', () => {
    const row = validRow({ id: 'clearance:pipeline-tc%3A2026-11-18%3AJOB%3ATC1', lane: 'clearance', facts: { callRowId: 'pipeline-tc:2026-11-18:JOB:TC1' }, source: { kind: 'areview-outcome', ref: 'output/automation-review/registry/outcomes.jsonl#L1', hash: null, readAt: '2026-11-23T00:00:00Z' } })
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(validateRow({ ...row, id: 'pipeline-tc:x' }).errors).toContainEqual({ field: 'id', code: 'LANE_PREFIX_MISMATCH' })
  })

  it('accepts a feature row (spec §4.8) and checks its id prefix', () => {
    const feature = validRow({ id: 'feature:BCIN-9416', lane: 'feature', facts: { key: 'BCIN-9416' }, source: { kind: 'jira-feature', ref: 'jira:BCIN-9416', hash: null, readAt: '2026-11-14T10:30:00Z' } })
    expect(validateRow(feature)).toEqual({ ok: true, errors: [] })
    expect(codes({ ...feature, id: 'defect:BCIN-9416' })).toContain('id:LANE_PREFIX_MISMATCH')
  })

  it.each([
    [{ lane: 'nope' }, 'lane:UNKNOWN_LANE'],
    [{ id: 'fix:TC1' }, 'id:LANE_PREFIX_MISMATCH'],
    [{ id: '' }, 'id:REQUIRED'],
    [{ date: '2026-02-30' }, 'date:INVALID_DATE'],
    [{ date: undefined }, 'date:INVALID_DATE'],
    [{ project: '' }, 'project:EMPTY_STRING_USE_NULL'],
    [{ model: undefined }, 'model:MISSING_USE_NULL'],
    [{ view: 7 }, 'view:NOT_STRING_OR_NULL'],
    [{ facts: null }, 'facts:NOT_OBJECT'],
    [{ facts: [] }, 'facts:NOT_OBJECT'],
    [{ source: undefined }, 'source:NOT_OBJECT'],
    [{ source: { kind: '', ref: 'x', hash: null, readAt: '2026-11-14T10:30:00Z' } }, 'source.kind:REQUIRED'],
    [{ source: { kind: 'k', ref: '', hash: null, readAt: '2026-11-14T10:30:00Z' } }, 'source.ref:REQUIRED'],
    [{ source: { kind: 'k', ref: 'r', hash: 'md5:x', readAt: '2026-11-14T10:30:00Z' } }, 'source.hash:NOT_SHA256'],
    [{ source: { kind: 'k', ref: 'r', hash: null, readAt: 'yesterday' } }, 'source.readAt:INVALID_INSTANT'],
    [{ revision: 0 }, 'revision:NOT_POSITIVE_INTEGER'],
  ])('rejects %o with %s', (overrides, expected) => {
    expect(codes(validRow(overrides))).toContain(expected)
  })

  it('allows a null source hash and an assigned revision', () => {
    const row = validRow({ revision: 2, source: { kind: 'k', ref: 'r', hash: null, readAt: '2026-11-14T10:30:00Z' } })
    expect(validateRow(row).ok).toBe(true)
  })

  it('rejects a non-object row without throwing', () => {
    expect(validateRow(null)).toEqual({ ok: false, errors: [{ field: 'row', code: 'NOT_OBJECT' }] })
  })
})
