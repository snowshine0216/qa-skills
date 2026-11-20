// areview.on-schedule (SPEC-scorecard-areview §4; SPEC-scheduler "Owner change 2026-11-19", T23): did
// each due slot produce a report? Slots are the weekday slots rebuilt from the settings history
// (default Mon / Wed / Fri at the time of the profile's first logged slot), from that first slot on;
// met when a line of that slot reaches rendered or later within 24 h. Pure: rows in, Result out.
// 2026-11-16 is a Monday.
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

const setting = (changedAt, over = {}, n = 1) => {
  const facts = { profile: 'afternoon', enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt, by: 'cli', line: n, ...over }
  return {
    id: `areview-schedule-settings:${facts.profile}:${changedAt}:${n}`, lane: 'areview-schedule-settings', date: changedAt.slice(0, 10),
    project: null, view: null, job: null, model: null, facts,
    source: { kind: 'areview-schedule-settings', ref: `output/automation-review/registry/schedule-settings.jsonl#L${n}`, hash: null, readAt: '2026-11-30T00:00:00Z' },
    corrections: [], verdictOverride: null,
  }
}
const slotsOf = (rows, asOf) => slotUnits(rows, asOf).map((u) => [u.row.facts.profile, u.row.facts.slot, u.hit])

describe('areview.on-schedule', () => {
  it('catalog: a rate over due slots, higher is better, read from the registry (schedule log)', () => {
    expect(catalogEntry(ID)).toMatchObject({ kind: 'rate', better: 'higher', requiredSources: ['areview-outcomes'] })
  })

  it('ok (no settings file): Mon / Wed / Fri slots; a met slot is a hit; no line (Mac off), late or stuck runs are misses', () => {
    const rows = [
      line('2026-11-16T05:30:00Z'), // Mon: met
      // Wed 2026-11-18: no line at all → missed
      line('2026-11-20T05:30:00Z', { endedAt: '2026-11-21T06:00:00Z' }), // Fri: rendered after the 24 h window
      line('2026-11-23T05:30:00Z', { state: 'awaiting-judgment' }), // Mon: stopped before rendered
    ]
    expect(run(rows, '2026-11-25')).toMatchObject({ state: 'ok', k: 1, n: 4, pending: 1 })
    expect(slotsOf(rows, '2026-11-25')).toEqual([
      ['afternoon', '2026-11-16T05:30:00Z', true], ['afternoon', '2026-11-18T05:30:00Z', false],
      ['afternoon', '2026-11-20T05:30:00Z', false], ['afternoon', '2026-11-23T05:30:00Z', false],
      ['afternoon', '2026-11-25T05:30:00Z', null], // its window is still open on the as-of day
    ])
  })

  it('either session counts and a gate skip never does; each profile has its own slots at its own time', () => {
    const rows = [
      line('2026-11-16T05:30:00Z', { session: null, state: 'skipped' }),
      line('2026-11-16T05:30:00Z', { session: 'B', state: 're-rendered', n: 2 }),
      line('2026-11-18T02:00:00Z', { profile: 'reporteditor', session: null, state: 'skipped' }),
    ]
    expect(slotsOf(rows, '2026-11-20')).toEqual([
      ['afternoon', '2026-11-16T05:30:00Z', true], ['afternoon', '2026-11-18T05:30:00Z', false], ['afternoon', '2026-11-20T05:30:00Z', null],
      ['reporteditor', '2026-11-18T02:00:00Z', false], ['reporteditor', '2026-11-20T02:00:00Z', null],
    ])
  })

  // SPEC-actions F4 / F5: sessions C (file) and D (fix) act on earlier runs; their lines carry that run's
  // state, which must never make the fire's slot look met.
  it('a session C or D line never meets a slot', () => {
    const rows = [
      line('2026-11-16T05:30:00Z'),
      line('2026-11-18T05:30:00Z', { session: 'C', state: 're-rendered', n: 2 }),
      line('2026-11-20T05:30:00Z', { session: 'D', state: 're-rendered', n: 3 }),
    ]
    expect(slotsOf(rows, '2026-11-25')).toEqual([
      ['afternoon', '2026-11-16T05:30:00Z', true], ['afternoon', '2026-11-18T05:30:00Z', false],
      ['afternoon', '2026-11-20T05:30:00Z', false], ['afternoon', '2026-11-23T05:30:00Z', false],
      ['afternoon', '2026-11-25T05:30:00Z', null],
    ])
  })

  it('slots follow the settings history: a change puts its weekdays and time in effect from changedAt; disabled has none', () => {
    const rows = [
      line('2026-11-16T05:30:00Z'),
      setting('2026-11-17T00:00:00Z', { days: ['tue', 'thu'], at: '10:00' }, 1), // Tue 08:00 local
      setting('2026-11-20T00:00:00Z', { enabled: false, days: [] }, 2),
    ]
    expect(slotsOf(rows, '2026-11-27')).toEqual([
      ['afternoon', '2026-11-16T05:30:00Z', true], // the default before the first settings line
      ['afternoon', '2026-11-17T02:00:00Z', false], ['afternoon', '2026-11-19T02:00:00Z', false],
    ])
  })

  it('two settings lines with the same changedAt: the later line wins', () => {
    const rows = [
      line('2026-11-16T05:30:00Z'),
      setting('2026-11-17T00:00:00Z', { enabled: false, days: [] }, 2),
      setting('2026-11-17T00:00:00Z', { days: ['wed'] }, 1),
    ]
    expect(slotsOf(rows, '2026-11-19').map(([, slot]) => slot)).toEqual(['2026-11-16T05:30:00Z'])
  })

  it('settings of a profile with no logged line add no slots (nothing is seen before the first trigger)', () => {
    const rows = [line('2026-11-16T05:30:00Z'), setting('2026-11-16T00:00:00Z', { profile: 'reporteditor', at: '10:00' })]
    expect(slotsOf(rows, '2026-11-17').map(([p]) => p)).toEqual(['afternoon'])
  })

  it('pending: a slot whose 24 h window is still open on the as-of day; a slot after it is not due', () => {
    const rows = [line('2026-11-16T05:30:00Z')]
    expect(run(rows, '2026-11-18')).toMatchObject({ k: 1, n: 1, pending: 1 }) // the Wed slot is open
    expect(run(rows, '2026-11-19')).toMatchObject({ k: 1, n: 1, pending: 1 }) // its window ends Thu 13:30
    expect(run(rows, '2026-11-20')).toMatchObject({ k: 1, n: 2, pending: 1 }) // Wed missed, Fri open
    expect(run(rows, '2026-11-17')).toMatchObject({ k: 1, n: 1, pending: 0 })
  })

  it('unavailable (no source): no schedule log yet, never 0 (a settings file alone is not a log)', () => {
    expect(run([], '2026-11-23')).toMatchObject({ state: 'unavailable', reason: 'NO_SCHEDULE_LOG', value: null, ci: null })
    expect(run([setting('2026-11-17T00:00:00Z')], '2026-11-23')).toMatchObject({ state: 'unavailable', reason: 'NO_SCHEDULE_LOG' })
  })

  it('unavailable (nothing to measure): the filter leaves no due slot', () => {
    const out = run([line('2026-11-16T05:30:00Z')], '2026-11-17', { unitFilter: (row) => row.date >= '2026-11-25' })
    expect(out).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE' })
  })

  it('error: the registry was not collected', () => {
    expect(ON_SCHEDULE_METRICS[ID]([line('2026-11-16T05:30:00Z')], { sources: new Map(), asOf: '2026-11-17' })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:areview-outcomes' })
  })
})
