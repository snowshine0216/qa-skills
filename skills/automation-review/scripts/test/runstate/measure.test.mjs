// Phase timings as run-trace stage records (SPEC-review-run "Measurement"): pure builders and
// the append into <runDir>/trace/trace.jsonl through lib/run-trace's writer.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'
import { MEASURED_PHASES, TRACE_DIR, attemptFor, phaseRecord, stageRecordsOf, tracePhase, traceFile } from '../../lib/runstate/measure.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-measure-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const lines = () => readFileSync(traceFile(dir), 'utf8').trim().split('\n').map((l) => JSON.parse(l))

describe('measure constants', () => {
  it('measures every phase of a run, publish included', () => {
    expect(MEASURED_PHASES).toEqual(['gather', 'extract', 'rules', 'judge', 'synth', 'render', 'publish', 'handoff', 'hand'])
    expect(traceFile('/d/run')).toBe(`/d/run/${TRACE_DIR}/trace.jsonl`)
  })
})

describe('phaseRecord', () => {
  it('is a valid run-trace stage record with the phase time as ts', () => {
    const r = phaseRecord({ runId: 'reporteditor:2026-11-18', stage: 'gather', lifecycle: 'open', at: '2026-11-18T05:00:00Z', attempt: 1 })
    expect(r).toMatchObject({ kind: 'stage', stage: 'gather', lifecycle: 'open', ts: '2026-11-18T05:00:00Z', run_id: 'reporteditor:2026-11-18', attempt: 1, reason: null })
    expect(validateRecord(r)).toEqual([])
  })

  it('carries the reason of a failed or skipped phase', () => {
    expect(phaseRecord({ runId: 'r:2026-11-18', stage: 'publish', lifecycle: 'skip', at: '2026-11-18T05:00:00Z', attempt: 1, reason: 'dry-run' }).reason).toBe('dry-run')
  })
})

describe('stageRecordsOf / attemptFor', () => {
  const text = [
    JSON.stringify({ kind: 'stage', stage: 'render', lifecycle: 'open', attempt: 1 }),
    'not json',
    JSON.stringify({ kind: 'step', stage: 'render', name: 'x' }),
    JSON.stringify({ kind: 'stage', stage: 'gather', lifecycle: 'open', attempt: 1 }),
    JSON.stringify({ kind: 'stage', stage: 'gather', lifecycle: 'close', attempt: 1 }),
  ].join('\n')

  it('keeps only stage records, skipping broken lines', () => {
    expect(stageRecordsOf(text).map((r) => `${r.stage}:${r.lifecycle}`)).toEqual(['render:open', 'gather:open', 'gather:close'])
    expect(stageRecordsOf('')).toEqual([])
  })

  it('an open is the next attempt; a close, fail or skip belongs to the latest open (1 when none)', () => {
    const records = stageRecordsOf(text)
    expect(attemptFor(records, 'render', 'open')).toBe(2)
    expect(attemptFor(records, 'render', 'close')).toBe(1)
    expect(attemptFor(records, 'judge', 'open')).toBe(1)
    expect(attemptFor(records, 'publish', 'skip')).toBe(1)
  })
})

describe('tracePhase (temp run folder)', () => {
  it('creates trace/ and appends open then close for one phase', () => {
    tracePhase(dir, { runId: 'reporteditor:2026-11-18', stage: 'extract', lifecycle: 'open', at: '2026-11-18T05:00:01Z' })
    const out = tracePhase(dir, { runId: 'reporteditor:2026-11-18', stage: 'extract', lifecycle: 'close', at: '2026-11-18T05:00:02Z' })
    expect(out.written).toBe(true)
    expect(lines().map((r) => [r.stage, r.lifecycle, r.ts, r.attempt])).toEqual([
      ['extract', 'open', '2026-11-18T05:00:01Z', 1], ['extract', 'close', '2026-11-18T05:00:02Z', 1],
    ])
    expect(existsSync(join(dir, 'run.json'))).toBe(false)
  })

  it('a phase opened again after a crash is attempt 2', () => {
    tracePhase(dir, { runId: 'r:2026-11-18', stage: 'render', lifecycle: 'open', at: '2026-11-18T05:00:01Z' })
    tracePhase(dir, { runId: 'r:2026-11-18', stage: 'render', lifecycle: 'open', at: '2026-11-18T05:09:00Z' })
    tracePhase(dir, { runId: 'r:2026-11-18', stage: 'render', lifecycle: 'close', at: '2026-11-18T05:09:01Z' })
    expect(lines().map((r) => `${r.lifecycle}:${r.attempt}`)).toEqual(['open:1', 'open:2', 'close:2'])
  })

  it('never throws: a run folder that does not exist is reported, not raised', () => {
    const out = tracePhase(join(dir, 'missing', '\0bad'), { runId: 'r:2026-11-18', stage: 'gather', lifecycle: 'open', at: '2026-11-18T05:00:00Z' })
    expect(out.written).toBe(false)
  })
})
