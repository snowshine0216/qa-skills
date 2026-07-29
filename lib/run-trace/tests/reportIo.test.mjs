// The I/O boundary around the pure reducer: real temp dirs, real files, no
// mocks of the module under test.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  RUN_REPORT_FILENAME,
  collectRunInputs,
  generateRunReport,
  readCostEvents,
  readTraceFile,
} from '../reportIo.mjs'

const PIPELINE = Object.freeze([
  { gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0 },
  { gate: 'phase_1_evidence_gathering', stage: 'phase1', index: 1 },
])

const T0 = '2026-07-24T08:46:16.000Z'
const T1 = '2026-07-24T08:46:20.000Z'
const GENERATED_AT = '2026-07-24T14:00:00.000Z'

const stageLine = (stage, lifecycle, attempt = 1) => JSON.stringify({
  schema_version: 1, kind: 'stage', ts: T0, run_id: null, stage, attempt, lifecycle, reason: null, error: null,
})
const costLine = (stage, kind, lifecycle, timestamp) =>
  JSON.stringify({ kind, stage, attempt: 1, timestamp, lifecycle })

let root
let runDir

function seedManagedRun({ trace = '', cost = '', run = {} } = {}) {
  runDir = join(root, 'output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', '20260724T084616Z-bd9fc994')
  mkdirSync(runDir, { recursive: true })
  if (trace) writeFileSync(join(runDir, 'trace.jsonl'), trace, 'utf8')
  if (cost) writeFileSync(join(runDir, 'cost_events.jsonl'), cost, 'utf8')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run), 'utf8')
  return runDir
}

const CLEAN_TRACE = `${stageLine('phase0', 'open')}\n${stageLine('phase0', 'close')}\n`
const CLEAN_COST = `${costLine('phase0', 'start', 'open', T0)}\n${costLine('phase0', 'end', 'close', T1)}\n`
const CLEAN_RUN = { run_key: 'k1', started_at: T0, finalized_at: '2026-07-24T13:23:42.000Z' }

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'run-trace-report-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('readTraceFile', () => {
  it('parses every line and reports the counts as trace health', () => {
    seedManagedRun({ trace: CLEAN_TRACE })

    expect(readTraceFile(runDir)).toMatchObject({ linesTotal: 2, unparsableLines: 0 })
    expect(readTraceFile(runDir).records).toHaveLength(2)
  })

  // A crash mid-append leaves a half-written tail. The reducer must keep every
  // record before it AND report the loss — dropping it silently would hide the
  // one line most worth knowing about.
  it('keeps the good records and counts a truncated trailing line as unparsable', () => {
    seedManagedRun({ trace: `${CLEAN_TRACE}{"schema_version":1,"kind":"sta` })
    const { records, linesTotal, unparsableLines } = readTraceFile(runDir)

    expect(records).toHaveLength(2)
    expect(linesTotal).toBe(3)
    expect(unparsableLines).toBe(1)
  })

  it('reports a missing trace file as zero lines rather than throwing', () => {
    seedManagedRun()

    expect(readTraceFile(runDir)).toEqual({ records: [], linesTotal: 0, unparsableLines: 0 })
  })

  it('ignores blank lines, which are not lost records', () => {
    seedManagedRun({ trace: `${stageLine('phase0', 'open')}\n\n\n${stageLine('phase0', 'close')}\n` })

    expect(readTraceFile(runDir)).toMatchObject({ linesTotal: 2, unparsableLines: 0 })
  })
})

describe('readCostEvents', () => {
  it('parses the oracle file, skipping unparsable lines without failing the read', () => {
    seedManagedRun({ cost: `${CLEAN_COST}{"kind":"en` })

    expect(readCostEvents(runDir)).toHaveLength(2)
  })

  it('returns an empty list when the run never wrote one', () => {
    seedManagedRun()

    expect(readCostEvents(runDir)).toEqual([])
  })
})

describe('collectRunInputs', () => {
  it('derives skill, feature and run id from the managed run path', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const inputs = collectRunInputs(runDir)

    expect(inputs).toMatchObject({
      skill: 'qa-plan-orchestrator',
      feature: 'BCIN-8194',
      runId: '20260724T084616Z-bd9fc994',
      mainRoot: root,
    })
  })

  // FQPO_RUN_DIR still overrides the layout, and an eval sandbox is not a
  // managed run. Those must produce a report, just not claim a durable slot.
  it('reports an unmanaged directory as unmanaged rather than guessing a feature', () => {
    const loose = join(root, 'scratch-run')
    mkdirSync(loose, { recursive: true })
    const inputs = collectRunInputs(loose)

    expect(inputs).toMatchObject({ skill: null, feature: null, mainRoot: null, runId: 'scratch-run' })
  })

  it('carries the sticky trace-write flag out of run.json, not out of the trace', () => {
    seedManagedRun({ run: { ...CLEAN_RUN, trace_write_failures: [{ reason: 'EACCES', at: T0 }] } })

    expect(collectRunInputs(runDir).traceHealth.writeFailures).toEqual([{ reason: 'EACCES', at: T0 }])
  })

  it('carries the flag in the shape stickyFlag.mjs actually WRITES — one object, not an array', () => {
    // withTraceWriteFailure writes `{count, first_failed_at, last_failed_at,
    // last_reason}`. This read used to gate on `Array.isArray` alone, so the
    // flag recording "the trace could not be written" was dropped by the very
    // reducer that exists to report it, and a run that lost lines to a full
    // disk reduced to a clean board. The array form above still reads.
    const flag = { count: 2, first_failed_at: T0, last_failed_at: T1, last_reason: 'ENOSPC: no space left on device' }
    seedManagedRun({ run: { ...CLEAN_RUN, trace_write_failures: flag } })

    expect(collectRunInputs(runDir).traceHealth.writeFailures).toEqual([flag])
  })

  it('reports no write failure when the flag is absent or not an object', () => {
    seedManagedRun({ run: { ...CLEAN_RUN } })
    expect(collectRunInputs(runDir).traceHealth.writeFailures).toEqual([])

    seedManagedRun({ run: { ...CLEAN_RUN, trace_write_failures: 'hand-edited' } })
    expect(collectRunInputs(runDir).traceHealth.writeFailures).toEqual([])
  })

  it('treats an unreadable run.json as null, so validation_rounds renders unmeasurable', () => {
    const loose = join(root, 'empty-run')
    mkdirSync(loose, { recursive: true })

    expect(collectRunInputs(loose).runJson).toBeNull()
  })
})

describe('generateRunReport', () => {
  it('writes run_report.json into the run dir and the durable record outside output/', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const result = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(result.reportPath).toBe(join(runDir, RUN_REPORT_FILENAME))
    expect(result.durablePath).toBe(join(root, 'runs', 'qa-plan-orchestrator', 'BCIN-8194', '20260724T084616Z-bd9fc994.json'))
    expect(JSON.parse(readFileSync(result.reportPath, 'utf8')).run.feature).toBe('BCIN-8194')
    expect(readFileSync(result.durablePath, 'utf8')).toBe(readFileSync(result.reportPath, 'utf8'))
  })

  it('is byte-identical across two generations from the same run dir', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const first = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })
    const before = readFileSync(first.reportPath, 'utf8')
    const second = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(readFileSync(second.reportPath, 'utf8')).toBe(before)
  })

  it('skips the durable record for an unmanaged run dir, and says so', () => {
    const loose = join(root, 'scratch-run')
    mkdirSync(loose, { recursive: true })
    const result = generateRunReport({ runDir: loose, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(result.durablePath).toBeNull()
    expect(result.report.run.feature).toBeNull()
    expect(readFileSync(result.reportPath, 'utf8')).toContain('report_schema_version')
  })

  // The load-bearing independence fixture, end to end on real files: phase1 is
  // in cost_events.jsonl and absent from trace.jsonl. A gate taking its
  // expectations from the trace would see nothing wrong.
  it('raises a violation for a stage present in cost_events and absent from the trace', () => {
    seedManagedRun({
      trace: CLEAN_TRACE,
      cost: `${CLEAN_COST}${costLine('phase1', 'start', 'open', T0)}\n${costLine('phase1', 'end', 'close', T1)}\n`,
      run: CLEAN_RUN,
    })
    const { report } = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(report.completeness.violations.map((violation) => [violation.type, violation.stage]))
      .toEqual([['untraced_stage', 'phase1']])
  })

  it('renders not_yet_evaluated against a live run dir rather than a wall of violations', () => {
    seedManagedRun({ trace: '', cost: CLEAN_COST, run: { ...CLEAN_RUN, finalized_at: null } })
    const { report } = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: T1 })

    expect(report.run.status).toBe('in_progress')
    expect(report.completeness.verdict).toBe('not_yet_evaluated')
  })

  it('writes a trailing newline, so the file is a well-formed text file', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const { reportPath } = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(readFileSync(reportPath, 'utf8').endsWith('\n')).toBe(true)
  })

  // cost_events.jsonl is the gate's INDEPENDENT ORACLE. Generating a report is
  // a read-only operation over it, and anything that rewrote it would destroy
  // the independence the gate depends on.
  it('leaves cost_events.jsonl and trace.jsonl byte-identical', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const before = [
      readFileSync(join(runDir, 'cost_events.jsonl'), 'utf8'),
      readFileSync(join(runDir, 'trace.jsonl'), 'utf8'),
    ]
    generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect([
      readFileSync(join(runDir, 'cost_events.jsonl'), 'utf8'),
      readFileSync(join(runDir, 'trace.jsonl'), 'utf8'),
    ]).toEqual(before)
  })
})
