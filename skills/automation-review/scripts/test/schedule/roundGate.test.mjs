import { describe, it, expect } from 'vitest'
import { roundGate } from '../../lib/schedule/roundGate.mjs'

const job = (state) => ({ job: 'A', source: 'Grid', parent: 'P#1', build: 5, state })
const pendingRound = { roundId: 'grid@1', platformVersion: '1', jobs: [job('failed')], pending: [{ job: 'C', build: 3, reason: 'building', startedAt: 1 }], isPending: true }
const readyRound = { ...pendingRound, pending: [], isPending: false }
const doneRound = { ...readyRound, jobs: [] }
// Asia/Shanghai is UTC+8: 16:00 local = 08:00Z.
const base = { deadline: '16:00', timeZone: 'Asia/Shanghai' }

describe('roundGate', () => {
  it('a pending round before the deadline skips with round-pending', () => {
    expect(roundGate({ ...base, round: pendingRound, now: Date.parse('2026-11-26T07:59:00Z') })).toEqual({ proceed: false, reason: 'round-pending' })
  })
  it('the same round after the deadline proceeds', () => {
    expect(roundGate({ ...base, round: pendingRound, now: Date.parse('2026-11-26T08:00:00Z') })).toEqual({ proceed: true, reason: 'round-deadline-passed' })
  })
  it('the deadline is read in the profile time zone, not UTC', () => {
    const now = Date.parse('2026-11-26T12:00:00Z') // 04:00 in Los Angeles (before 16:00), 20:00 in Shanghai (after)
    expect(roundGate({ round: pendingRound, deadline: '16:00', timeZone: 'America/Los_Angeles', now }).reason).toBe('round-pending')
    expect(roundGate({ round: pendingRound, deadline: '16:00', timeZone: 'Asia/Shanghai', now }).reason).toBe('round-deadline-passed')
  })
  it('the deadline day is the slot day when a slot is given (a fire after midnight still sees yesterday deadline passed)', () => {
    const now = Date.parse('2026-11-27T01:00:00Z') // 09:00 on the 27th in Shanghai
    expect(roundGate({ ...base, round: pendingRound, now, slot: '2026-11-26T03:00:00Z' }).reason).toBe('round-deadline-passed')
    expect(roundGate({ ...base, round: pendingRound, now }).reason).toBe('round-pending')
  })
  it('a finished round proceeds as round-ready', () => {
    expect(roundGate({ ...base, round: readyRound, now: Date.parse('2026-11-26T01:00:00Z') })).toEqual({ proceed: true, reason: 'round-ready' })
  })
  it('a round with nothing new is round-already-reviewed, before or after the deadline', () => {
    expect(roundGate({ ...base, round: doneRound, now: Date.parse('2026-11-26T01:00:00Z') })).toEqual({ proceed: false, reason: 'round-already-reviewed' })
    expect(roundGate({ ...base, round: doneRound, now: Date.parse('2026-11-26T20:00:00Z') }).reason).toBe('round-already-reviewed')
  })
  it('after the deadline with nothing finished to review there is nothing to run: round-pending', () => {
    const round = { ...pendingRound, jobs: [] }
    expect(roundGate({ ...base, round, now: Date.parse('2026-11-26T20:00:00Z') })).toEqual({ proceed: false, reason: 'round-pending' })
  })
  it('force proceeds whatever the round', () => {
    expect(roundGate({ ...base, round: pendingRound, now: Date.parse('2026-11-26T01:00:00Z'), force: true }).proceed).toBe(true)
  })
  it('no deadline means no waiting', () => {
    expect(roundGate({ round: pendingRound, timeZone: 'Asia/Shanghai', now: Date.parse('2026-11-26T01:00:00Z') }).proceed).toBe(true)
  })
  it('a round that does not exist yet (no version) is round-pending', () => {
    expect(roundGate({ ...base, round: { ...doneRound, roundId: null, platformVersion: null }, now: Date.parse('2026-11-26T20:00:00Z') })).toEqual({ proceed: false, reason: 'round-pending' })
  })
  it('does not mutate its input', () => {
    const frozen = Object.freeze({ ...pendingRound })
    expect(() => roundGate({ ...base, round: frozen, now: 1 })).not.toThrow()
  })
})
