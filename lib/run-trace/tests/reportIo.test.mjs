// The I/O boundary around the pure reducer: real temp dirs, real files, no
// mocks of the module under test.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { buildIoRecord, buildLlmRecord, buildStageRecord } from '../events.mjs'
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

function seedManagedRun({ trace = '', cost = '', run = {}, task = null } = {}) {
  runDir = join(root, 'output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', '20260724T084616Z-bd9fc994')
  mkdirSync(runDir, { recursive: true })
  if (trace) writeFileSync(join(runDir, 'trace.jsonl'), trace, 'utf8')
  if (cost) writeFileSync(join(runDir, 'cost_events.jsonl'), cost, 'utf8')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run), 'utf8')
  if (task) writeFileSync(join(runDir, 'task.json'), JSON.stringify(task), 'utf8')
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
  it('loads findings_summary.json as a structured report input', () => {
    seedManagedRun({ run: CLEAN_RUN })
    const findingsSummary = { total: 0, reconciliation_status: 'reconciled', units: [] }
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify(findingsSummary), 'utf8')
    expect(collectRunInputs(runDir).findingsSummary).toEqual(findingsSummary)
  })

  it('preserves a malformed findings summary as an explicit reconciliation failure', () => {
    seedManagedRun({ run: CLEAN_RUN })
    writeFileSync(join(runDir, 'findings_summary.json'), '{"total":', 'utf8')

    expect(collectRunInputs(runDir).findingsSummary).toMatchObject({
      authoritative_input_status: 'unreadable',
      reconciliation_status: 'authoritative_input_unreadable',
    })
    expect(collectRunInputs(runDir).findingsSummary.reconciliation_errors[0]).toContain('findings_summary.json')
  })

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

  // This is the I/O edge, so it is the layer allowed to read cwd — and the only
  // one that can turn a relative --run-dir into something the pure layout walk
  // can decompose. Without it the walk answers `mainRoot: '.'`, which
  // durableRecordFor rejects three frames down as INVALID_LAYOUT_ROOT.
  //
  // realpathSync on the expectation, not on the actual: mkdtemp hands back
  // /var/folders/... on macOS, chdir reports the /private/var/... it is a
  // symlink to, and asserting the un-resolved form would fail for a reason that
  // has nothing to do with this fix.
  it('resolves a relative run directory against cwd, so the layout walk can decompose it', () => {
    seedManagedRun({ trace: CLEAN_TRACE, run: CLEAN_RUN })
    const relative = join('output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', '20260724T084616Z-bd9fc994')

    const restore = process.cwd()
    process.chdir(root)
    try {
      const inputs = collectRunInputs(relative)

      expect(inputs).toMatchObject({
        skill: 'qa-plan-orchestrator',
        feature: 'BCIN-8194',
        runId: '20260724T084616Z-bd9fc994',
        mainRoot: realpathSync(root),
      })
      // The returned runDir is absolute too — callers join onto it to write.
      expect(isAbsolute(inputs.runDir)).toBe(true)
      // And it is the same directory, not merely an absolute-looking string.
      expect(inputs.traceRecords).toHaveLength(2)
    } finally {
      process.chdir(restore)
    }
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

  it('reads task.json so task-owned explanatory state reaches the reducer', () => {
    const task = { current_phase: 'phase_6_quality_refactor', provisional: [{ kind: 'figma-pending' }] }
    seedManagedRun({ run: CLEAN_RUN, task })

    expect(collectRunInputs(runDir).taskJson).toEqual(task)
  })

  it('reports an unreadable task.json instead of silently dropping explanatory state', () => {
    seedManagedRun({ run: CLEAN_RUN, task: { current_phase: 'phase_6_quality_refactor' } })
    writeFileSync(join(runDir, 'task.json'), '{"current_phase":', 'utf8')

    expect(collectRunInputs(runDir).taskJson).toBeNull()
    expect(collectRunInputs(runDir).taskStateReadFailure).toMatchObject({ path: join(runDir, 'task.json') })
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

  // ABSENT, not unreadable — nothing was there to read. The reducer gets a null
  // runJson (validation_rounds renders unmeasurable) and NO read failure, which
  // is what keeps a run that never started distinguishable from one whose state
  // file was destroyed.
  it('treats an absent run.json as null with no read failure', () => {
    const loose = join(root, 'empty-run')
    mkdirSync(loose, { recursive: true })

    expect(collectRunInputs(loose).runJson).toBeNull()
    expect(collectRunInputs(loose).runStateReadFailure).toBeNull()
  })

  it('reports a truncated run.json as a read failure naming the path and the reason', () => {
    seedManagedRun({ run: CLEAN_RUN })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(CLEAN_RUN).slice(0, 24), 'utf8')
    const inputs = collectRunInputs(runDir)

    expect(inputs.runJson).toBeNull()
    expect(inputs.runStateReadFailure.path).toBe(join(runDir, 'run.json'))
    expect(inputs.runStateReadFailure.reason).toContain('not parsable JSON')
  })

  it('reports an empty run.json separately from a truncated one', () => {
    seedManagedRun({ run: CLEAN_RUN })
    writeFileSync(join(runDir, 'run.json'), '', 'utf8')

    expect(collectRunInputs(runDir).runStateReadFailure.reason).toContain('is empty')
  })

  // `JSON.parse('[]')` succeeds and yields something no field can be read out
  // of. Reading that as "absent" would put a hand-mangled state file back in
  // the same bucket as a run that never started.
  it('reports a run.json that parses to a non-object as a read failure', () => {
    seedManagedRun({ run: CLEAN_RUN })
    writeFileSync(join(runDir, 'run.json'), '[1, 2]', 'utf8')

    expect(collectRunInputs(runDir).runJson).toBeNull()
    expect(collectRunInputs(runDir).runStateReadFailure.reason).toContain('not a JSON object')
  })

  // A permissions problem is a fact about this run, not the absence of one. It
  // never reaches JSON.parse, so an ENOENT-only guard cannot see it.
  it.skipIf(process.getuid?.() === 0)('reports an unreadable run.json instead of swallowing it', () => {
    seedManagedRun({ run: CLEAN_RUN })
    chmodSync(join(runDir, 'run.json'), 0o000)
    try {
      const inputs = collectRunInputs(runDir)
      expect(inputs.runJson).toBeNull()
      expect(inputs.runStateReadFailure.reason).toBe('EACCES')
    } finally {
      chmodSync(join(runDir, 'run.json'), 0o600)
    }
  })

  it.skipIf(process.getuid?.() === 0)('reports a run.json that is a directory rather than reading it as absent', () => {
    seedManagedRun({ run: CLEAN_RUN })
    rmSync(join(runDir, 'run.json'))
    mkdirSync(join(runDir, 'run.json'))

    expect(collectRunInputs(runDir).runStateReadFailure.reason).toBe('EISDIR')
  })
})

// The failure this whole section exists to remove. `0.15.68.0` fixed the gate
// OVER-reporting; this is the mirror image, and it is worse, because an
// over-report gets investigated and an under-report gets believed.
//
// Measured on main before the fix, changing only run.json:
//
//   intact, flag says the writer died 3x | finalized   | fail               | trace_write_loss
//   truncated mid-write                  | in_progress | not_yet_evaluated  | (none)
//   absent entirely                      | in_progress | not_yet_evaluated  | (none)
//
// Rows 2 and 3 were byte-identical in the report, and row 2 is the one the
// dashboard painted as an unremarkable mid-flight run.
describe('a damaged run.json cannot buy the gate’s silence', () => {
  const FLAG = { count: 3, first_failed_at: T0, last_failed_at: T1, last_reason: 'ENOSPC: no space left on device' }
  const DAMAGED_RUN = { ...CLEAN_RUN, trace_write_failures: FLAG }

  const reportWith = (runJsonText) => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: DAMAGED_RUN })
    if (runJsonText === null) rmSync(join(runDir, 'run.json'))
    else writeFileSync(join(runDir, 'run.json'), runJsonText, 'utf8')
    return generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT }).report
  }

  const intact = () => reportWith(JSON.stringify(DAMAGED_RUN))
  const truncated = () => reportWith(JSON.stringify(DAMAGED_RUN).slice(0, 60))
  const absent = () => reportWith(null)

  it('row 1 — an intact run.json reports the trace writer’s death', () => {
    const report = intact()

    expect(report.run.status).toBe('finalized')
    expect(report.completeness.verdict).toBe('fail')
    expect(report.completeness.violations.map((violation) => violation.type)).toEqual(['trace_write_loss'])
    expect(report.trace_health.write_failures).toEqual([FLAG])
    expect(report.run.state_read_failure).toBeNull()
  })

  it('row 2 — a truncated run.json is judged, not waved through as mid-flight', () => {
    const report = truncated()

    expect(report.run.status).not.toBe('in_progress')
    expect(report.completeness.verdict).not.toBe('not_yet_evaluated')
    expect(report.completeness.violations.length).toBeGreaterThan(0)
    expect(report.completeness.violations.map((violation) => violation.type)).toContain('run_state_unreadable')
    expect(report.run.state_read_failure.reason).toContain('not parsable JSON')
  })

  it('row 3 — an absent run.json still reads as a run that never started', () => {
    const report = absent()

    expect(report.run.state_read_failure).toBeNull()
    expect(report.completeness.violations.map((violation) => violation.type)).not.toContain('run_state_unreadable')
  })

  // THE bug. Two directories, one holding the wreckage of a run that lost trace
  // writes and then had its state file cut in half, the other holding nothing
  // at all — and every byte of their reports agreed.
  it('rows 2 and 3 differ, which is the actual defect', () => {
    const damaged = truncated()
    const empty = absent()

    expect(damaged.run.status).not.toBe(empty.run.status)
    expect(JSON.stringify(damaged.completeness)).not.toBe(JSON.stringify(empty.completeness))
  })

  // The sticky flag lives in run.json, so an unreadable run.json takes the
  // gate's independent oracle with it. `write_failures: []` here means "nothing
  // could look", and the violation is what says so.
  it('says the trace-write flag could not be read, rather than reporting no failures', () => {
    const report = truncated()

    expect(report.trace_health.write_failures).toEqual([])
    const violation = report.completeness.violations.find((row) => row.type === 'run_state_unreadable')
    expect(violation.detail).toContain('trace_write_failures')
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
    // The report is still written — an unmanaged directory is a legitimate
    // caller, so this must not throw. What it must not do is go quiet: the
    // durable tier is the copy that outlives output/ being cleaned, and until
    // this field existed nothing anywhere recorded that it had been skipped.
    expect(result.durableSkipped).toContain(loose)
    expect(result.durableSkipped).toMatch(/not a managed run directory/)
  })

  it('reports NO skip when the durable record was claimed', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const result = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(result.durableSkipped).toBeNull()
    expect(result.durablePath).not.toBeNull()
  })

  // The number the ~100 KB budget was always prose about. It is measured off the
  // exact string that was written, so it cannot drift from the file the way a
  // field INSIDE the report would — see the header's argument against that.
  it('reports the byte size of the record it wrote', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const result = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(result.recordBytes).toBe(Buffer.byteLength(readFileSync(result.reportPath, 'utf8')))
    expect(result.recordBytes).toBe(Buffer.byteLength(readFileSync(result.durablePath, 'utf8')))
  })

  // A skipped durable record still wrote run_report.json, and the two copies are
  // verbatim — so ONE number describes both, and it is the size the durable
  // record WOULD have been. Answering null here would leave the only case where
  // the budget question is unanswerable being the one where a record is missing
  // for an unrelated reason.
  it('reports the size even when the durable record was skipped', () => {
    const loose = join(root, 'scratch-run')
    mkdirSync(loose, { recursive: true })
    const result = generateRunReport({ runDir: loose, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(result.durablePath).toBeNull()
    expect(result.recordBytes).toBe(Buffer.byteLength(readFileSync(result.reportPath, 'utf8')))
  })

  // THE SHAPE RULE, pinned. The report is the durable record verbatim, so a size
  // field inside it would describe the file that contains it — adding the field
  // changes the number it states, and there is no honest value to write. The
  // measurement is a fact about the WRITE, and it stays in the return value with
  // `unmanagedReason`, which is excluded from the report for the same reason.
  it('does NOT put the size inside the report body', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const result = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(JSON.stringify(result.report)).not.toMatch(/record_bytes|recordBytes/)
  })

  // The two halves must never both be set or both be clear: a caller triaging
  // on one of them would otherwise report a durable record that is not there,
  // or a skip that did not happen.
  it.each([['managed'], ['unmanaged']])('never sets durablePath and durableSkipped together (%s)', (kind) => {
    const target = kind === 'managed' ? runDir : join(root, `loose-${kind}`)
    if (kind === 'managed') seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    else mkdirSync(target, { recursive: true })
    const result = generateRunReport({ runDir: target, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(result.durablePath === null).toBe(result.durableSkipped !== null)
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

// `--generated-at` exists to PIN the clock so the output is byte-reproducible,
// which means a report written on the ORDINARY path used to carry no stamp at
// all — unstamped by construction, and every run_report.json on disk was. The
// dashboard's `unknown_provenance` label therefore fired on every run and
// separated none of them.
//
// The stamp is defaulted HERE, at the write boundary, and nowhere upstream of it:
// this module is the I/O layer, so a clock read is legal, while the reducer it
// calls is inside the purity gate and must stay clock-free. Moving the default
// into buildRunReport fails tracePurity.test.mjs, which is the intended outcome.
describe('generateRunReport stamps the report it writes', () => {
  it('stamps generated_at from the real clock when nothing pins it', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const before = Date.now()
    const { report, reportPath, durablePath } = generateRunReport({ runDir, pipeline: PIPELINE })

    expect(Date.parse(report.generated_at)).toBeGreaterThanOrEqual(before)
    expect(Date.parse(report.generated_at)).toBeLessThanOrEqual(Date.now())
    // The durable record is the report VERBATIM, so the twin carries the same
    // instant. Two clock reads would date the two copies of one reduction
    // differently, and the durable tier is the one that outlives `output/`.
    expect(JSON.parse(readFileSync(reportPath, 'utf8')).generated_at).toBe(report.generated_at)
    expect(JSON.parse(readFileSync(durablePath, 'utf8')).generated_at).toBe(report.generated_at)
  })

  // Both runReportCli's pass `options.generatedAt || null`, so a default
  // PARAMETER value would never have fired — `null` is not `undefined`. The
  // boundary treats "no usable value" as "stamp it now" rather than trusting the
  // shape of the argument, which is what makes the property hold for every
  // caller instead of for the callers that were remembered.
  it('stamps an explicit null the same way, because that is what the CLIs pass', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const { report } = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: null })

    expect(typeof report.generated_at).toBe('string')
    expect(Number.isFinite(Date.parse(report.generated_at))).toBe(true)
  })

  it('still pins generated_at, in both copies, when --generated-at is given', () => {
    seedManagedRun({ trace: CLEAN_TRACE, cost: CLEAN_COST, run: CLEAN_RUN })
    const { report, durablePath } = generateRunReport({ runDir, pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(report.generated_at).toBe(GENERATED_AT)
    expect(JSON.parse(readFileSync(durablePath, 'utf8')).generated_at).toBe(GENERATED_AT)
  })

  // THE BEHAVIOUR CHANGE, named rather than discovered later. `generatedAt` is
  // also the `now` the staleness window is measured against, and
  // classifyRunStatus answers `abandoned` for a null `now` — the age of a quiet
  // trace tail is unbounded, not zero. So an unstamped report of a run that was
  // live thirty seconds ago recorded `abandoned`, and `abandoned` IS
  // gate-evaluable, so the live run's open stages came out as violations. With
  // the stamp defaulted the same run reads `in_progress` and the gate stands
  // down, which is what the six-hour window was built to do.
  it('reads a run last active seconds ago as in_progress, where an unstamped report said abandoned', () => {
    const recent = new Date(Date.now() - 30_000).toISOString()
    seedManagedRun({ cost: `${costLine('phase0', 'start', 'open', recent)}\n`, run: { run_key: 'k1', started_at: recent, finalized_at: null } })

    expect(generateRunReport({ runDir, pipeline: PIPELINE }).report.run.status).toBe('in_progress')
    expect(generateRunReport({ runDir, pipeline: PIPELINE }).report.completeness.verdict).toBe('not_yet_evaluated')
  })

  // The other side of the same window, so the change above is not read as "every
  // unfinalized run is now live". A quiet tail older than the window is still a
  // dead run and its gaps are still findings.
  it('still reads a run last active a week ago as abandoned', () => {
    const ancient = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    seedManagedRun({ cost: `${costLine('phase0', 'start', 'open', ancient)}\n`, run: { run_key: 'k1', started_at: ancient, finalized_at: null } })

    expect(generateRunReport({ runDir, pipeline: PIPELINE }).report.run.status).toBe('abandoned')
  })
})

// Copied run directories keep clone-absolute io.path values in trace.jsonl.
// collectRunInputs is the I/O boundary: rebase in memory, leave the oracle
// files byte-identical. run.json.strategy_test_run_dir is operational state
// and is not rewritten.
describe('collectRunInputs rebases copied-run artifact paths in memory', () => {
  const REL_CONTEXT = 'context/lane_account_selection.json'
  const REL_PROMPT = 'scenarios/unit.prompt.txt'
  const OTHER_ID = '20260816T010203Z-aaaaaaaa'
  const jsonl = (rows) => rows.map((row) => JSON.stringify(row)).join('\n') + '\n'

  it('rebases clone-absolute and repo-relative run-scoped strings, and leaves other-run paths and the file on disk alone', () => {
    seedManagedRun({ run: { ...CLEAN_RUN, run_id: 'BCIN-8194', strategy_test_run_dir: '/clone/strategy-test' } })
    const runId = '20260724T084616Z-bd9fc994'
    const cloneRunDir = join(root, '.grok', 'worktrees', 'repository-qa-skills', '2026-08-17-eabc6623',
      'output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', runId)
    const cloneIoPath = join(cloneRunDir, REL_CONTEXT)
    const repoRelativePrompt = `output/qa-plan-orchestrator/BCIN-8194/runs/${runId}/${REL_PROMPT}`
    const otherRunPath = join(cloneRunDir.replace(runId, OTHER_ID), 'qa_plan_final.md')
    const findingsPath = `output/qa-plan-orchestrator/BCIN-8194/runs/${runId}/scenarios/findings.jsonl`

    writeFileSync(join(runDir, 'trace.jsonl'), jsonl([
      buildStageRecord({ runId, stage: 'phase0', attempt: 1, timestamp: T0, lifecycle: 'open' }),
      buildIoRecord({
        runId, stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out',
        path: cloneIoPath, declared: true, present: true, bytes: 12,
      }),
      buildLlmRecord({
        runId, stage: 'phase0', attempt: 1, timestamp: T0, callId: 'c1',
        promptPath: repoRelativePrompt,
      }),
      buildIoRecord({
        runId, stage: 'phase0', attempt: 1, timestamp: T0, direction: 'in',
        path: otherRunPath, declared: true, present: true,
      }),
      buildStageRecord({ runId, stage: 'phase0', attempt: 1, timestamp: T1, lifecycle: 'close' }),
    ]), 'utf8')
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({
      schema_version: 1, total: 1, units: [{ unit_id: 'u1', artifact_path: findingsPath }],
    }), 'utf8')
    writeFileSync(join(runDir, 'cost_events.jsonl'), jsonl([
      { kind: 'start', stage: 'phase0', attempt: 1, timestamp: T0, artifact_path: cloneIoPath },
    ]), 'utf8')
    const traceBefore = readFileSync(join(runDir, 'trace.jsonl'), 'utf8')

    const inputs = collectRunInputs(runDir)

    expect(inputs.traceRecords.find((row) => row.kind === 'io' && row.direction === 'out').path)
      .toBe(join(runDir, REL_CONTEXT))
    expect(inputs.traceRecords.find((row) => row.kind === 'llm').prompt_path)
      .toBe(join(runDir, REL_PROMPT))
    expect(inputs.traceRecords.find((row) => row.kind === 'io' && row.direction === 'in').path)
      .toBe(otherRunPath)
    expect(inputs.costEvents[0].artifact_path).toBe(join(runDir, REL_CONTEXT))
    expect(inputs.findingsSummary.units[0].artifact_path)
      .toBe(join(runDir, 'scenarios/findings.jsonl'))
    expect(inputs.runJson.strategy_test_run_dir).toBe('/clone/strategy-test')
    expect(readFileSync(join(runDir, 'trace.jsonl'), 'utf8')).toBe(traceBefore)
  })
})
