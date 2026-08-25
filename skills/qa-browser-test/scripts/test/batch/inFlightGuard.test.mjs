// CRITICAL 2 (post-checklist-3 review) — unit tests for the guard that stops a re-prep from
// overwriting an in-flight prepared batch. The end-to-end proof (prep -> book -> finish ->
// re-prep) lives in prepBatch.test.mjs; this file pins the pure classification and the
// override's exact truthiness surface.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PREP_BATCH_FORCE_VAR, isPrepBatchForceEnabled, inFlightUnitIds, assertNoInFlightBatch,
} from '../../lib/batch/inFlightGuard.mjs'

const started = (unitId, attempt) => ({ kind: 'scenario_start', stage: 'execution', scenario_id: unitId, attempt })
const ended = (unitId, attempt = 1) => ({ kind: 'scenario_end', stage: 'execution', scenario_id: unitId, attempt })
const stalled = (unitId, attempt) => ({ kind: 'scenario_attempt_stalled', stage: 'execution', scenario_id: unitId, attempt })
const objectEnded = (unitId, attempt = 1) => ({ kind: 'object_end', stage: 'object_creation', object_name: unitId, attempt })
const request = (unitId, generation) => ({ unit_id: unitId, generation })

describe('isPrepBatchForceEnabled (pure)', () => {
  for (const value of ['1', 'true', 'TRUE', 'yes', 'on', ' 1 ']) {
    it(`treats ${JSON.stringify(value)} as enabled`, () => {
      expect(isPrepBatchForceEnabled({ [PREP_BATCH_FORCE_VAR]: value })).toBe(true)
    })
  }

  for (const value of [undefined, '', '0', 'false', 'no', 'off', 'maybe']) {
    it(`treats ${JSON.stringify(value)} as NOT enabled — the override must never be accidental`, () => {
      expect(isPrepBatchForceEnabled({ [PREP_BATCH_FORCE_VAR]: value })).toBe(false)
    })
  }

  it('tolerates a missing env object', () => {
    expect(isPrepBatchForceEnabled(undefined)).toBe(false)
  })
})

describe('inFlightUnitIds (pure)', () => {
  const record = { requests: [request('scenario-01', 1), request('scenario-02', 1)] }

  it('is empty when nothing has been dispatched yet', () => {
    expect(inFlightUnitIds(record, [])).toEqual([])
  })

  it('reports a request booked at its OWN recorded generation and not since committed', () => {
    expect(inFlightUnitIds(record, [started('scenario-01', 1)])).toEqual(['scenario-01'])
  })

  it('ignores a dispatched request that has since committed — a commit is once-ever and terminal', () => {
    expect(inFlightUnitIds(record, [started('scenario-01', 1), ended('scenario-01')])).toEqual([])
  })

  it('ignores a scenario_start booked at a DIFFERENT generation than the record targets', () => {
    expect(inFlightUnitIds(record, [started('scenario-01', 2)])).toEqual([])
  })

  it('keeps a retried generation in flight when an older end arrives late', () => {
    const retried = { requests: [request('scenario-01', 2)] }
    const events = [
      started('scenario-01', 1), stalled('scenario-01', 1),
      started('scenario-01', 2), ended('scenario-01', 1),
    ]

    expect(inFlightUnitIds(retried, events)).toEqual(['scenario-01'])
  })

  it('keeps a scenario in flight when an object with the same id ends at the same attempt', () => {
    const retried = { requests: [request('shared', 2)] }

    expect(inFlightUnitIds(retried, [
      started('shared', 2), objectEnded('shared', 2),
    ])).toEqual(['shared'])
  })

  it('tolerates a missing/malformed record', () => {
    expect(inFlightUnitIds(null, [started('scenario-01', 1)])).toEqual([])
    expect(inFlightUnitIds({}, [started('scenario-01', 1)])).toEqual([])
  })
})

describe('assertNoInFlightBatch (I/O)', () => {
  let runDir
  let warnSpy
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-inflight-'))
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    warnSpy.mockRestore()
    rmSync(runDir, { recursive: true, force: true })
  })

  function seed(requests, events) {
    mkdirSync(join(runDir, 'batches'), { recursive: true })
    writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify({ requests }))
    writeFileSync(join(runDir, 'events.jsonl'), events.map((e) => JSON.stringify(e)).join('\n') + '\n')
  }

  it('is a no-op when no prepared batch exists yet (the very first prep)', async () => {
    expect(await assertNoInFlightBatch({ runDir, envConfig: {} })).toEqual([])
  })

  it('returns event-derived active units without raising the old whole-wave barrier', async () => {
    seed([request('scenario-01', 1), request('scenario-02', 1)], [started('scenario-01', 1), started('scenario-02', 1)])
    await expect(assertNoInFlightBatch({ runDir, envConfig: {} })).resolves.toEqual(['scenario-01', 'scenario-02'])
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('keeps the legacy override byte-compatible but it is no longer required for slot-fill', async () => {
    seed([request('scenario-01', 1)], [started('scenario-01', 1)])
    const units = await assertNoInFlightBatch({ runDir, envConfig: { [PREP_BATCH_FORCE_VAR]: '1' } })
    expect(units).toEqual(['scenario-01'])
    expect(warnSpy).not.toHaveBeenCalled()
  })
})
