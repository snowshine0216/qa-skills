// B1 (plan decision 3) — the cost-events filename is a PARAMETER.
//
// qa-plan-orchestrator writes `cost_events.jsonl`; qa-browser-test writes
// `events.jsonl` and must keep writing it (renaming breaks eventsLogger's
// idempotency key and every run dir already on disk), so the reader takes the
// name instead of hard-coding one.
//
// The second half of this file pins the OTHER half of the same adoption: qbt's
// file carries kinds qpo's never does (`spawn`, `scenario_start`,
// `scenario_end`, `progress`, `review_dispatched`, …). A lifecycle reader must
// IGNORE them — not choke, and above all not read their `attempt` as a stage
// attempt. `review_dispatched` is the one that makes this concrete: its
// `attempt` counts review-dispatch rounds PER DIGEST, so admitting it would
// invent a third attempt of a review stage that only ever ran once.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCostEvents, collectRunInputs, generateRunReport } from '../reportIo.mjs'
import { stageExpectations } from '../completeness.mjs'
import { rollupStages } from '../stageRollup.mjs'

const jsonl = (rows) => rows.map((row) => JSON.stringify(row)).join('\n') + '\n'

describe('readCostEvents — filename parameter', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'run-trace-cost-name-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('defaults to cost_events.jsonl so every existing caller is unchanged', () => {
    writeFileSync(join(runDir, 'cost_events.jsonl'), jsonl([{ kind: 'start', stage: 'phase0', attempt: 1 }]))
    expect(readCostEvents(runDir)).toEqual([{ kind: 'start', stage: 'phase0', attempt: 1 }])
  })

  it('reads the named file when one is given', () => {
    writeFileSync(join(runDir, 'events.jsonl'), jsonl([{ kind: 'start', stage: 'init', attempt: 1 }]))
    expect(readCostEvents(runDir, 'events.jsonl')).toEqual([{ kind: 'start', stage: 'init', attempt: 1 }])
  })

  it('does not fall back to cost_events.jsonl when the named file is absent', () => {
    writeFileSync(join(runDir, 'cost_events.jsonl'), jsonl([{ kind: 'start', stage: 'phase0', attempt: 1 }]))
    expect(readCostEvents(runDir, 'events.jsonl')).toEqual([])
  })

  it('collectRunInputs threads the name through', () => {
    writeFileSync(join(runDir, 'events.jsonl'), jsonl([{ kind: 'start', stage: 'init', attempt: 1 }]))
    expect(collectRunInputs(runDir, { costEventsFilename: 'events.jsonl' }).costEvents).toHaveLength(1)
    expect(collectRunInputs(runDir).costEvents).toHaveLength(0)
  })

  it('generateRunReport threads the name through to the stage rollup', () => {
    writeFileSync(join(runDir, 'events.jsonl'), jsonl([
      { kind: 'start', stage: 'init', attempt: 1, timestamp: '2026-07-28T00:00:00.000Z' },
      { kind: 'end', stage: 'init', attempt: 1, timestamp: '2026-07-28T00:01:00.000Z' },
    ]))

    const { report } = generateRunReport({
      runDir,
      pipeline: [{ gate: 'init', stage: 'init', index: 0 }],
      generatedAt: '2026-07-28T00:02:00.000Z',
      costEventsFilename: 'events.jsonl',
    })

    expect(report.stages[0].ran).toBe(true)
    expect(report.stages[0].attempts).toHaveLength(1)
  })
})

describe('lifecycle reader — qa-browser-test extra event kinds', () => {
  const pipeline = [
    { gate: 'review', stage: 'review', index: 0 },
    { gate: 'execution', stage: 'execution', index: 1 },
  ]

  // Every one of these is a real kind eventsLogger.mjs writes into events.jsonl.
  const events = [
    { kind: 'start', stage: 'review', attempt: 1, timestamp: '2026-07-28T00:00:00.000Z' },
    { kind: 'review_dispatched', stage: 'review', attempt: 3, id: 'shard-1', timestamp: '2026-07-28T00:00:10.000Z' },
    { kind: 'end', stage: 'review', attempt: 1, timestamp: '2026-07-28T00:01:00.000Z' },
    { kind: 'spawn', stage: 'execution', attempt: 1, subagent: 'qa-scenario-executor', timestamp: '2026-07-28T00:02:00.000Z' },
    { kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'u1', timestamp: '2026-07-28T00:02:01.000Z' },
    { kind: 'progress', stage: 'execution', attempt: 7, id: '7', timestamp: '2026-07-28T00:02:02.000Z' },
    { kind: 'scenario_end', stage: 'execution', attempt: 1, id: 'u1', status: 'pass', timestamp: '2026-07-28T00:02:03.000Z' },
  ]

  it('invents no attempt from a non-lifecycle kind', () => {
    const [review, execution] = stageExpectations({ pipeline, costEvents: events })

    expect(review.attempts.map((a) => a.attempt)).toEqual([1])
    expect(review.ran).toBe(true)
    // execution has spawn/scenario/progress rows but no start — it never opened.
    expect(execution.attempts).toEqual([])
    expect(execution.ran).toBe(false)
  })

  it('rolls up without error and reports execution as not_run', () => {
    const stages = rollupStages({ pipeline, costEvents: events, traceRecords: [] })

    expect(stages.map((row) => row.stage)).toEqual(['review', 'execution'])
    expect(stages[1].outcome).toBe('not_run')
  })

  it('takes stage timings only from start/end rows', () => {
    const [review] = rollupStages({ pipeline, costEvents: events, traceRecords: [] })

    expect(review.attempts[0].opened_at).toBe('2026-07-28T00:00:00.000Z')
    expect(review.attempts[0].ended_at).toBe('2026-07-28T00:01:00.000Z')
  })
})

describe('stageExpectations — post_completion entries', () => {
  it('carries the flag through, defaulting to false', () => {
    const rows = stageExpectations({
      pipeline: [
        { gate: 'final_report', stage: 'final_report', index: 0 },
        { gate: 'repro_report', stage: 'repro_report', index: 1, post_completion: true },
      ],
      costEvents: [],
    })

    expect(rows.map((row) => row.post_completion)).toEqual([false, true])
  })

  it('survives into the stage rollup so a never-run reserved row is still labelled', () => {
    const stages = rollupStages({
      pipeline: [{ gate: 'repro_report', stage: 'repro_report', index: 0, post_completion: true }],
      costEvents: [],
      traceRecords: [],
    })

    expect(stages[0]).toMatchObject({ stage: 'repro_report', ran: false, outcome: 'not_run', post_completion: true })
  })
})
