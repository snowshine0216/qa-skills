// areview.on-schedule (SPEC-scorecard-areview §4, SPEC-scheduler "Slots", clarified in T21): did each
// due slot produce a report? Slots every 48 h per profile from its first logged slot; met when a line
// of that slot reaches rendered or later within 24 h. Pure: rows in, Result out.
import { describe, expect, it } from 'vitest'
import { ON_SCHEDULE_METRICS, slotUnits } from '../../lib/metrics/onSchedule.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { allSources } from './fixtures.mjs'

const ID = 'areview.on-schedule'
const ctx = (asOf, extra = {}) => ({ sources: allSources('areview-outcomes'), asOf, ...extra })
const run = (rows, asOf, extra) => ON_SCHEDULE_METRICS[ID](rows, ctx(asOf, extra))

// 13:30 Asia/Shanghai = 05:30Z.
const line = (slot, { profile = 'afternoon', session = 'A', state = 'handed-off', endedAt = null, n = 1 } = {}) => {
  const started = slot.replace('05:30:00', '05:30:04')
  return {
    id: `areview-schedule:${profile}:${slot}:${session ?? 'gate'}:${started}`, lane: 'areview-schedule', date: slot.slice(0, 10),
    project: null, view: null, job: null, model: null,
    facts: { profile, slot, session, runId: session ? `${profile}:${slot.slice(0, 10)}` : null, state, startedAt: started, endedAt: endedAt ?? slot.replace('05:30:00', '06:10:00'), exitCode: 0, reason: null },
    source: { kind: 'areview-schedule', ref: `output/automation-review/registry/schedule-log.jsonl#L${n}`, hash: null, readAt: '2026-11-30T00:00:00Z' },
    corrections: [], verdictOverride: null,
  }
}

describe('areview.on-schedule', () => {
  it('catalog: a rate over due slots, higher is better, read from the registry (schedule log)', () => {
    expect(catalogEntry(ID)).toMatchObject({ kind: 'rate', better: 'higher', requiredSources: ['areview-outcomes'] })
  })

  it('ok: a met slot is a hit; a slot with no line (Mac off) and a late or stuck run are misses', () => {
    const rows = [
      line('2026-11-20T05:30:00Z'), // met
      // 2026-11-22: no line at all → missed
      line('2026-11-24T05:30:00Z', { endedAt: '2026-11-25T06:00:00Z' }), // rendered after the 24 h window
      line('2026-11-26T05:30:00Z', { state: 'awaiting-judgment' }), // stopped before rendered
    ]
    const out = run(rows, '2026-11-29')
    expect(out).toMatchObject({ state: 'ok', k: 1, n: 4, pending: 1 })
    expect(slotUnits(rows, '2026-11-29').map((u) => [u.row.facts.slot, u.hit])).toEqual([
      ['2026-11-20T05:30:00Z', true], ['2026-11-22T05:30:00Z', false], ['2026-11-24T05:30:00Z', false], ['2026-11-26T05:30:00Z', false],
      ['2026-11-28T05:30:00Z', null], // its window is still open on the as-of day
    ])
  })

  it('either session counts and a gate skip never does; each profile has its own slots', () => {
    const rows = [
      line('2026-11-20T05:30:00Z', { session: null, state: 'skipped' }),
      line('2026-11-20T05:30:00Z', { session: 'B', state: 're-rendered', n: 2 }),
      line('2026-11-21T02:00:00Z', { profile: 'reporteditor', session: null, state: 'skipped' }),
    ]
    const units = slotUnits(rows, '2026-11-23')
    expect(units.map((u) => [u.row.facts.profile, u.row.facts.slot, u.hit])).toEqual([
      ['afternoon', '2026-11-20T05:30:00Z', true], ['afternoon', '2026-11-22T05:30:00Z', null],
      ['reporteditor', '2026-11-21T02:00:00Z', false], ['reporteditor', '2026-11-23T02:00:00Z', null],
    ])
  })

  it('pending: a slot whose 24 h window is still open on the as-of day; a slot after it is not due', () => {
    const rows = [line('2026-11-20T05:30:00Z')]
    expect(run(rows, '2026-11-22')).toMatchObject({ k: 1, n: 1, pending: 1 }) // the 2026-11-22 slot is open
    expect(run(rows, '2026-11-23')).toMatchObject({ k: 1, n: 1, pending: 1 }) // its window ends 2026-11-23 13:30
    expect(run(rows, '2026-11-24')).toMatchObject({ k: 1, n: 2, pending: 1 }) // 2026-11-22 missed, 2026-11-24 open
    expect(run(rows, '2026-11-21')).toMatchObject({ k: 1, n: 1, pending: 0 })
  })

  it('unavailable (no source): no schedule log yet, never 0', () => {
    expect(run([], '2026-11-23')).toMatchObject({ state: 'unavailable', reason: 'NO_SCHEDULE_LOG', value: null, ci: null })
  })

  it('unavailable (nothing to measure): the filter leaves no due slot', () => {
    const out = run([line('2026-11-20T05:30:00Z')], '2026-11-21', { unitFilter: (row) => row.date >= '2026-11-25' })
    expect(out).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE' })
  })

  it('error: the registry was not collected', () => {
    expect(ON_SCHEDULE_METRICS[ID]([line('2026-11-20T05:30:00Z')], { sources: new Map(), asOf: '2026-11-21' })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:areview-outcomes' })
  })
})
