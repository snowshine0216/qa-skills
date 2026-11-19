// The scheduler gate (SPEC-scheduler "Owner change 2026-11-19"): run when enabled and the latest
// weekday slot at or before now is under 24 h old with no rendered run at or after it. Pure table.
// 2026-11-16 is a Monday; 13:30 Asia/Shanghai = 05:30Z.
import { describe, expect, it } from 'vitest'
import { due } from '../../lib/schedule/due.mjs'

const TZ = 'Asia/Shanghai'
const on = { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }
const off = { ...on, enabled: false }
const gate = (over) => due({ settings: on, timeZone: TZ, lastRendered: null, now: '2026-11-16T05:30:00Z', force: false, ...over })

describe('due', () => {
  it.each([
    ['disabled', { settings: off }, { due: false, reason: 'disabled', slot: null }],
    ['before the first slot of the week (Mon 13:29 local, Fri slot 72 h old)', { now: '2026-11-16T05:29:00Z' }, { due: false, reason: 'not-due', slot: '2026-11-13T05:30:00Z' }],
    ['on a slot', {}, { due: true, reason: 'due', slot: '2026-11-16T05:30:00Z' }],
    ['23 h 59 after a slot (sleep catch-up)', { now: '2026-11-17T05:29:00Z' }, { due: true, reason: 'due', slot: '2026-11-16T05:30:00Z' }],
    ['24 h after a slot', { now: '2026-11-17T05:30:00Z' }, { due: false, reason: 'not-due', slot: '2026-11-16T05:30:00Z' }],
    ['already rendered after the slot', { now: '2026-11-16T09:00:00Z', lastRendered: '2026-11-16T06:10:00Z' }, { due: false, reason: 'not-due', slot: '2026-11-16T05:30:00Z' }],
    ['rendered exactly at the slot counts', { lastRendered: '2026-11-16T05:30:00Z' }, { due: false, reason: 'not-due', slot: '2026-11-16T05:30:00Z' }],
    ['rendered before the slot does not', { lastRendered: '2026-11-13T07:00:00Z' }, { due: true, reason: 'due', slot: '2026-11-16T05:30:00Z' }],
    ['a weekday not in days (Tue 13:30 local; the Mon slot is 24 h old)', { now: '2026-11-17T05:30:00Z', settings: { ...on, days: ['mon'] } }, { due: false, reason: 'not-due', slot: '2026-11-16T05:30:00Z' }],
    ['time zone boundary: a local Mon 06:00 slot is Sun 22:00Z', { now: '2026-11-15T22:00:00Z', settings: { ...on, at: '06:00' } }, { due: true, reason: 'due', slot: '2026-11-15T22:00:00Z' }],
    ['time zone boundary: Sun 21:59Z is local Mon 05:59, before the slot; the latest is local Fri 06:00', { now: '2026-11-15T21:59:00Z', settings: { ...on, at: '06:00' } }, { due: false, reason: 'not-due', slot: '2026-11-12T22:00:00Z' }],
    ['force overrides not-due', { now: '2026-11-17T05:30:00Z', force: true }, { due: true, reason: 'forced', slot: '2026-11-16T05:30:00Z' }],
    ['force overrides disabled', { settings: off, force: true }, { due: true, reason: 'forced', slot: null }],
  ])('%s', (_name, over, expected) => {
    expect(gate(over)).toEqual(expected)
  })

  it('accepts epoch ms for now and lastRendered', () => {
    expect(gate({ now: Date.parse('2026-11-16T06:00:00Z'), lastRendered: Date.parse('2026-11-16T05:45:00Z') })).toMatchObject({ due: false, reason: 'not-due' })
  })
})
