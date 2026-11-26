import { describe, it, expect } from 'vitest'
import { EFFORT_SCHEMA, buildEffortEntry, effortContext, effortOf, gateSecondsOf, validateEffortEntry } from '../effort.mjs'

const AT = '2026-11-26T10:00:00.000Z'
const base = { at: AT, skill: 'qa-test-run', activity: 'candidate-review', minutes: 12 }

describe('buildEffortEntry', () => {
  it('builds a qa-human-effort/v1 entry; round and note are optional', () => {
    expect(buildEffortEntry(base)).toEqual({ entry: { schema: EFFORT_SCHEMA, at: AT, skill: 'qa-test-run', activity: 'candidate-review', minutes: 12, round: null, note: null }, errors: [] })
    expect(buildEffortEntry({ ...base, round: '20261118-1132', note: 'fixed two Reason cells' }).entry).toMatchObject({ round: '20261118-1132', note: 'fixed two Reason cells' })
  })

  it('rejects bad minutes, a bad activity or skill, a bad round and a long note', () => {
    expect(buildEffortEntry({ ...base, minutes: -1 }).errors).toContain('minutes: must be a number from 0 to 1440')
    expect(buildEffortEntry({ ...base, minutes: 1441 }).errors).toContain('minutes: must be a number from 0 to 1440')
    expect(buildEffortEntry({ ...base, minutes: Number.NaN }).errors).toContain('minutes: must be a number from 0 to 1440')
    expect(buildEffortEntry({ ...base, activity: 'Candidate Review' }).errors).toContain('activity: must match ^[a-z0-9-]+$')
    expect(buildEffortEntry({ ...base, skill: '../x' }).errors).toContain('skill: must match ^[a-z0-9-]+$')
    expect(buildEffortEntry({ ...base, round: 'r 1' }).errors).toContain('round: must be letters, digits and . _ @ : - (at most 120)')
    expect(buildEffortEntry({ ...base, note: 'x'.repeat(301) }).errors).toContain('note: must be at most 300 characters')
  })

  it('refuses a note that looks like a secret instead of storing it', () => {
    const { entry, errors } = buildEffortEntry({ ...base, note: 'password=hunter2hunter2' })
    expect(entry).toBeNull()
    expect(errors.some((e) => e.startsWith('note: holds a secret'))).toBe(true)
  })

  it('validateEffortEntry checks a stored line the same way', () => {
    expect(validateEffortEntry(buildEffortEntry(base).entry)).toEqual([])
    expect(validateEffortEntry({ ...buildEffortEntry(base).entry, schema: 'x' })).toContain(`schema: must be "${EFFORT_SCHEMA}"`)
  })
})

describe('effortOf and effortContext', () => {
  const e = (activity, minutes, round = null) => buildEffortEntry({ ...base, activity, minutes, round }).entry
  const entries = [e('start-approval', 3, 'run-1'), e('candidate-review', 10, 'run-1'), e('candidate-review', 5, 'run-1'), e('unblock', 7, 'run-2')]

  it('sums minutes per activity, for one round or all', () => {
    expect(effortOf(entries, { round: 'run-1' })).toEqual({ minutes: 18, byActivity: { 'start-approval': 3, 'candidate-review': 15 } })
    expect(effortOf(entries)).toEqual({ minutes: 25, byActivity: { 'start-approval': 3, 'candidate-review': 15, unblock: 7 } })
    expect(effortOf([], { round: 'x' })).toEqual({ minutes: 0, byActivity: {} })
  })

  it('turns activities into flat context keys', () => {
    expect(effortContext({ 'start-approval': 3, unblock: 7 })).toEqual({ human_minutes_start_approval: 3, human_minutes_unblock: 7 })
  })
})

describe('gateSecondsOf', () => {
  it('sums the closed windows of the gate steps; an open gate and other steps do not count', () => {
    const steps = [
      { name: 'owner-review', openedAt: '2026-11-26T10:00:00Z', closedAt: '2026-11-26T10:30:00Z' },
      { name: 'draft', openedAt: '2026-11-26T09:00:00Z', closedAt: '2026-11-26T10:00:00Z' },
      { name: 'owner-review', openedAt: '2026-11-26T11:00:00Z', closedAt: '2026-11-26T11:05:00Z' },
      { name: 'owner-review', openedAt: '2026-11-26T12:00:00Z', closedAt: null },
    ]
    expect(gateSecondsOf(steps, ['owner-review'])).toBe(2100)
    expect(gateSecondsOf(steps, [])).toBe(0)
  })
})
