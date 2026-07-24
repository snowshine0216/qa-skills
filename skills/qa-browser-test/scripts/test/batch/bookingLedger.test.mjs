// IMPORTANT 3 (post-checklist-3 review) — unit tests for the sibling booking ledger that
// keeps a booked attempt launchable after a crash inside dispatch-batch's booking loop.
// The end-to-end proof (a crash on the 2nd of 3 bookings, then a replay) lives in
// dispatchBatch.test.mjs; this file pins the pure shaping and the atomic upsert.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  BOOKING_LEDGER_LAYOUT_VERSION, bookingLedgerPath, mergeBooking, manifestUnitIds,
  manifestRequestUnitId, manifestRequestFor, bookedNotLaunched, readBookingLedger, recordBooking,
} from '../../lib/batch/bookingLedger.mjs'

const booking = (unitId, generation, extra = {}) => ({ unit_id: unitId, generation, ...extra })

describe('mergeBooking (pure)', () => {
  it('appends a new (unit_id, generation) without touching the existing entries', () => {
    const before = [booking('scenario-01', 1)]
    const after = mergeBooking(before, booking('scenario-02', 1))
    expect(after.map((e) => e.unit_id)).toEqual(['scenario-01', 'scenario-02'])
    expect(before).toEqual([booking('scenario-01', 1)]) // input never mutated
  })

  it('replaces an entry with the SAME unit_id and generation (a re-booked pending request)', () => {
    const after = mergeBooking([booking('scenario-01', 1, { lane: 'w1' })], booking('scenario-01', 1, { lane: 'w2' }))
    expect(after).toHaveLength(1)
    expect(after[0].lane).toBe('w2')
  })

  it('keeps a DIFFERENT generation of the same unit as its own entry (a retry is a new attempt)', () => {
    const after = mergeBooking([booking('scenario-01', 1)], booking('scenario-01', 2))
    expect(after.map((e) => e.generation)).toEqual([1, 2])
  })
})

describe('manifest unit-id extraction (pure)', () => {
  it('prefers the batch manifest\'s decorated scenario_id', () => {
    expect(manifestRequestUnitId({ scenario_id: 'scenario-01' })).toBe('scenario-01')
  })

  it('falls back to QA_BROWSER_UNIT_ID for the single-scenario shape, which carries no scenario_id', () => {
    expect(manifestRequestUnitId({ openclaw: { env: { QA_BROWSER_UNIT_ID: 'scenario-07' } } })).toBe('scenario-07')
  })

  it('reads every unit id in request order, and tolerates a manifest with no requests at all', () => {
    const manifest = { requests: [{ scenario_id: 'a' }, { openclaw: { env: { QA_BROWSER_UNIT_ID: 'b' } } }, {}] }
    expect(manifestUnitIds(manifest)).toEqual(['a', 'b'])
    expect(manifestUnitIds(null)).toEqual([])
    expect(manifestUnitIds({})).toEqual([])
  })

  it('finds one request by unit id, or null', () => {
    const manifest = { requests: [{ scenario_id: 'a', tag: 1 }, { scenario_id: 'b', tag: 2 }] }
    expect(manifestRequestFor(manifest, 'b').tag).toBe(2)
    expect(manifestRequestFor(manifest, 'zz')).toBeNull()
  })
})

describe('bookedNotLaunched (pure)', () => {
  const entries = [booking('scenario-01', 1), booking('scenario-02', 1), booking('scenario-03', 1)]

  it('reports only booked units the current manifest no longer carries', () => {
    const result = bookedNotLaunched(entries, {
      launchedUnitIds: new Set(['scenario-02', 'scenario-03']),
      committedUnitIds: new Set(),
    })
    expect(result).toEqual(['scenario-01'])
  })

  it('never reports a committed unit — its ledger entry is finished history, not an orphan', () => {
    const result = bookedNotLaunched(entries, {
      launchedUnitIds: new Set(),
      committedUnitIds: new Set(['scenario-01', 'scenario-02', 'scenario-03']),
    })
    expect(result).toEqual([])
  })

  it('deduplicates a unit booked at more than one generation', () => {
    const result = bookedNotLaunched([booking('scenario-01', 1), booking('scenario-01', 2)], {
      launchedUnitIds: new Set(),
      committedUnitIds: new Set(),
    })
    expect(result).toEqual(['scenario-01'])
  })
})

describe('recordBooking / readBookingLedger (I/O)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-ledger-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('an absent ledger reads as empty rather than throwing', async () => {
    expect(existsSync(bookingLedgerPath(runDir))).toBe(false)
    expect(await readBookingLedger(runDir)).toEqual([])
  })

  it('writes a versioned record under batches/ and accumulates across calls', async () => {
    await recordBooking(runDir, booking('scenario-01', 1, { lane: 'w1', launch_request: { openclaw: {} } }))
    await recordBooking(runDir, booking('scenario-02', 1, { lane: 'w2', launch_request: { openclaw: {} } }))

    expect(bookingLedgerPath(runDir)).toBe(join(runDir, 'batches', 'booked_attempts.json'))
    const onDisk = JSON.parse(readFileSync(bookingLedgerPath(runDir), 'utf8'))
    expect(onDisk.layout_version).toBe(BOOKING_LEDGER_LAYOUT_VERSION)
    expect(onDisk.entries.map((e) => e.unit_id)).toEqual(['scenario-01', 'scenario-02'])
    expect(await readBookingLedger(runDir)).toEqual(onDisk.entries)
  })
})
