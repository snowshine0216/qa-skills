// B4 — the reducer's qa-browser-test entry point.
//
// The gap-4 regression test lives here. `finalized_at` had ZERO occurrences in
// this skill before B0, so `classifyRunStatus` called every run in_progress or
// abandoned, `checkCompleteness` returned `not_yet_evaluated` for every one of
// them — the gate could never have fired — and `writeLatestPointer` was never
// reached. A completed run classifying `finalized` and getting a real pass/fail
// verdict is the whole point of the step, so it is asserted end to end against a
// run directory rather than against the reducer in isolation.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, runReportCli } from '../../lib/trace/runReportCli.mjs'
import { TRACE_PIPELINE } from '../../lib/run-context/stagePipeline.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CLI = join(HERE, '..', '..', 'lib', 'trace', 'runReportCli.mjs')

const NOW = '2026-07-28T12:00:00.000Z'
const jsonl = (rows) => rows.map((row) => JSON.stringify(row)).join('\n') + '\n'

const stage = (stageId, lifecycle, ts) => ({
  schema_version: 1, kind: 'stage', ts, run_id: 'r1', stage: stageId, attempt: 1,
  lifecycle, reason: null, error: null,
})

let mainRoot
let runDir

/** A managed run dir: <main>/output/qa-browser-test/<feature>/runs/<run-id>. */
function makeRun(feature, runId) {
  const dir = join(mainRoot, 'output', 'qa-browser-test', feature, 'runs', runId)
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Every STAGE_ORDER stage opened and closed, in both channels. */
function completeRun(dir, { finalizedAt = '2026-07-28T11:00:00.000Z' } = {}) {
  const stages = TRACE_PIPELINE.filter((entry) => !entry.post_completion).map((entry) => entry.stage)
  writeFileSync(join(dir, 'events.jsonl'), jsonl(stages.flatMap((s) => [
    { kind: 'start', stage: s, attempt: 1, timestamp: '2026-07-28T10:00:00.000Z' },
    { kind: 'end', stage: s, attempt: 1, timestamp: '2026-07-28T10:30:00.000Z' },
  ])))
  writeFileSync(join(dir, 'trace.jsonl'), jsonl(stages.flatMap((s) => [
    stage(s, 'open', '2026-07-28T10:00:00.000Z'),
    stage(s, 'close', '2026-07-28T10:30:00.000Z'),
  ])))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({
    run_id: 'BCIN-1', run_key: 'k-1', started_at: '2026-07-28T10:00:00.000Z', finalized_at: finalizedAt,
  }))
}

beforeEach(() => {
  mainRoot = mkdtempSync(join(tmpdir(), 'qbt-report-root-'))
  runDir = makeRun('BCIN-1', 'run-a')
})

afterEach(() => {
  rmSync(mainRoot, { recursive: true, force: true })
})

describe('parseArgs', () => {
  it('requires exactly one of --run-dir and --feature', () => {
    expect(parseArgs([]).error).toMatch(/exactly one/)
    expect(parseArgs(['--run-dir', 'a', '--feature', 'B-1']).error).toMatch(/exactly one/)
    expect(parseArgs(['--run-dir', 'a']).runDir).toBe('a')
    expect(parseArgs(['--feature', 'B-1']).feature).toBe('B-1')
  })

  it('rejects an unknown option rather than ignoring it', () => {
    expect(parseArgs(['--run-dir', 'a', '--nope']).error).toMatch(/--nope/)
  })

  // See the qa-plan-orchestrator twin for the full reasoning. Short version: the
  // raw string lands in `generated_at`, `isStamped` accepts any non-empty string,
  // so an unparseable value would report ORIGIN ESTABLISHED while
  // classifyRunStatus got a null `now` and answered `abandoned` — a typo
  // manufacturing the provenance this subsystem refuses to invent.
  it('rejects a --generated-at that is not a parseable timestamp', () => {
    expect(parseArgs(['--run-dir', 'a', '--generated-at', 'yesterday']).error).toMatch(/--generated-at/)
    expect(parseArgs(['--run-dir', 'a', '--generated-at', '2026-07-24T14:00:00.000Z']).error).toBeUndefined()
    expect(parseArgs(['--run-dir', 'a']).error).toBeUndefined()
  })
})

describe('runReportCli — the gap-4 regression', () => {
  it('a completed run classifies finalized and the gate returns a real verdict', () => {
    completeRun(runDir)
    const logged = []
    expect(runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: (l) => logged.push(l), error: () => {} })).toBe(0)

    const report = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
    expect(report.run.status).toBe('finalized')
    // Before B0 this was `not_yet_evaluated` for every qa-browser-test run that
    // has ever existed — the gate was structurally unable to fire.
    expect(report.completeness.verdict).toBe('pass')
    expect(report.completeness.evaluated).toBe(true)
    expect(logged[0]).toContain('finalized')
  })

  it('reads events.jsonl, not cost_events.jsonl', () => {
    completeRun(runDir)
    // Proof the filename parameter is actually threaded: the file qa-browser-test
    // does NOT write carries a contradicting stage, and it must be ignored.
    writeFileSync(join(runDir, 'cost_events.jsonl'), jsonl([
      { kind: 'start', stage: 'not_a_qbt_stage', attempt: 1, timestamp: NOW },
    ]))
    runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: () => {}, error: () => {} })

    const report = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
    expect(report.stages.every((row) => row.stage !== 'not_a_qbt_stage')).toBe(true)
    expect(report.stages.find((row) => row.stage === 'init').ran).toBe(true)
  })

  it('an unfinalized run with a stale tail classifies abandoned', () => {
    completeRun(runDir, { finalizedAt: null })
    runReportCli(['--run-dir', runDir, '--generated-at', '2026-08-05T00:00:00.000Z'], { log: () => {}, error: () => {} })

    const report = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
    expect(report.run.status).toBe('abandoned')
    // An abandoned run's gaps ARE findings — it will never progress — so the
    // gate evaluates it rather than deferring forever.
    expect(report.completeness.evaluated).toBe(true)
  })

  it('a live run is not judged', () => {
    completeRun(runDir, { finalizedAt: null })
    runReportCli(['--run-dir', runDir, '--generated-at', '2026-07-28T10:35:00.000Z'], { log: () => {}, error: () => {} })

    const report = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
    expect(report.run.status).toBe('in_progress')
    expect(report.completeness.verdict).toBe('not_yet_evaluated')
  })

  it('reserves a row for every pipeline stage, post-completion ones included', () => {
    completeRun(runDir)
    runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: () => {}, error: () => {} })

    const report = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
    expect(report.stages.map((row) => row.stage)).toEqual(TRACE_PIPELINE.map((entry) => entry.stage))
    const repro = report.stages.find((row) => row.stage === 'repro_report')
    expect(repro).toMatchObject({ ran: false, outcome: 'not_run', post_completion: true })
    // The gate must not call a post-completion stage nobody asked for a gap.
    expect(report.completeness.verdict).toBe('pass')
  })
})

describe('runReportCli — durability and determinism', () => {
  it('writes the durable record beside the run report', () => {
    completeRun(runDir)
    runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: () => {}, error: () => {} })

    const durable = join(mainRoot, 'runs', 'qa-browser-test', 'BCIN-1', 'run-a.json')
    expect(existsSync(durable)).toBe(true)
    // Verbatim, one shape and not two — a projection would be a second schema to
    // keep in step.
    expect(readFileSync(durable, 'utf8')).toBe(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
  })

  it('same trace, byte-identical report twice', () => {
    completeRun(runDir)
    runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: () => {}, error: () => {} })
    const first = readFileSync(join(runDir, 'run_report.json'), 'utf8')
    runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: () => {}, error: () => {} })
    expect(readFileSync(join(runDir, 'run_report.json'), 'utf8')).toBe(first)
  })

  // An unmanaged directory is a LEGITIMATE caller — an FQPO_RUN_DIR override, an
  // eval sandbox — so the gate verdict and the exit code must not change. What
  // must change is that it is no longer silent: the durable copy is the one that
  // outlives output/ being cleaned, and skipping it used to leave no trace
  // anywhere. The relative-path bug would have re-entered as exactly this.
  it('warns on stderr when it cannot claim a durable slot, without changing the verdict', () => {
    const loose = join(mainRoot, 'scratch-run')
    mkdirSync(loose, { recursive: true })
    completeRun(loose)

    const logged = []
    const errors = []
    const code = runReportCli(['--run-dir', loose, '--generated-at', NOW], {
      log: (line) => logged.push(String(line)), error: (line) => errors.push(String(line)),
    })

    expect(code).toBe(0)
    expect(logged.join('\n')).toContain('finalized')
    expect(errors.join('\n')).toMatch(/DURABLE_RECORD_SKIPPED/)
    // Names the directory and the layout rule that rejected it, so the reader
    // can tell an intentional override from a path that should have decomposed.
    expect(errors.join('\n')).toContain(loose)
    expect(errors.join('\n')).toMatch(/not a managed run directory/)
    expect(existsSync(join(loose, 'run_report.json'))).toBe(true)
  })

  it('stays SILENT about the durable record when it claimed one', () => {
    completeRun(runDir)
    const errors = []
    runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: () => {}, error: (line) => errors.push(String(line)) })

    expect(errors.join('\n')).not.toMatch(/DURABLE_RECORD_SKIPPED/)
  })

  // The ~100 KB budget, on the triage line. It is stdout rather than a stderr
  // warning because it is a measurement of a healthy run, not a fault, and it is
  // REPORTED rather than gated — BCIN-8194's record is already past the budget,
  // so a threshold here would fire on every run and be ignored by the second one.
  it('prints the record size on the run\'s triage line', () => {
    completeRun(runDir)
    const logged = []
    runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: (l) => logged.push(String(l)), error: () => {} })

    const written = readFileSync(join(runDir, 'run_report.json'), 'utf8')
    expect(logged[0]).toContain(`record ${Buffer.byteLength(written)} B`)
  })

  // A run that could not claim a durable slot still has a size — run_report.json
  // was written, and the two copies are verbatim. Going quiet here would leave
  // the budget unanswerable on exactly the runs that already print a warning.
  it('prints the record size even when the durable slot was skipped', () => {
    const loose = join(mainRoot, 'scratch-size')
    mkdirSync(loose, { recursive: true })
    completeRun(loose)

    const logged = []
    runReportCli(['--run-dir', loose, '--generated-at', NOW], { log: (l) => logged.push(String(l)), error: () => {} })

    expect(logged[0]).toMatch(/record \d+ B/)
  })

  it('reports every run of a feature, enumerated by directory', () => {
    completeRun(runDir)
    const second = makeRun('BCIN-1', 'run-b')
    completeRun(second, { finalizedAt: null })

    const logged = []
    runReportCli(['--feature', 'BCIN-1', '--main-root', mainRoot, '--generated-at', NOW], {
      log: (line) => logged.push(line), error: () => {},
    })
    // Enumerated, never followed through `latest` — that pointer is written only
    // on finalize, so following it would make every mid-flight run invisible.
    expect(logged).toHaveLength(2)
    expect(logged.join('\n')).toContain('run-b')
  })
})

// A runs/ directory that could not be listed is not a feature with no runs.
// Both exit 3; only one of them sends the operator to re-run a pipeline that
// already ran.
describe('runReportCli — a runs root that cannot be listed', () => {
  it.skipIf(process.getuid?.() === 0)('does not report an unreadable runs root as a feature with no runs', () => {
    completeRun(runDir)
    const runsRoot = join(mainRoot, 'output', 'qa-browser-test', 'BCIN-1', 'runs')
    const errors = []
    chmodSync(runsRoot, 0o000)
    try {
      const code = runReportCli(['--feature', 'BCIN-1', '--main-root', mainRoot], {
        log: () => {}, error: (line) => errors.push(String(line)),
      })
      expect(code).toBe(3)
      expect(errors.join('\n')).toMatch(/RUNS_ROOT_UNREADABLE/)
      expect(errors.join('\n')).toMatch(/EACCES/)
      expect(errors.join('\n')).not.toMatch(/NO_RUNS_FOUND/)
    } finally {
      chmodSync(runsRoot, 0o755)
    }
  })
})

describe('runReportCli — exit codes', () => {
  it('2 on a usage error, 3 when there is nothing to report on', () => {
    expect(runReportCli([], { log: () => {}, error: () => {} })).toBe(2)
    expect(runReportCli(['--run-dir', join(mainRoot, 'nope')], { log: () => {}, error: () => {} })).toBe(3)
    expect(runReportCli(['--feature', 'NOPE-1', '--main-root', mainRoot], { log: () => {}, error: () => {} })).toBe(3)
  })

  it('1 when an evaluated run has completeness violations', () => {
    completeRun(runDir)
    // The cost tracker saw a stage the trace never recorded — an untraced stage,
    // which is a statement about the instrumentation and a real violation.
    writeFileSync(join(runDir, 'events.jsonl'), jsonl([
      { kind: 'start', stage: 'init', attempt: 1, timestamp: '2026-07-28T10:00:00.000Z' },
      { kind: 'end', stage: 'init', attempt: 1, timestamp: '2026-07-28T10:30:00.000Z' },
    ]))
    writeFileSync(join(runDir, 'trace.jsonl'), '')

    expect(runReportCli(['--run-dir', runDir, '--generated-at', NOW], { log: () => {}, error: () => {} })).toBe(1)
    const report = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8'))
    expect(report.completeness.violations.map((v) => v.type)).toContain('untraced_stage')
  })

  // The main guard is never exercised by the calls above, per this repo's
  // "never mock the module under test" rule.
  it('runs as a subprocess and exits with the code it returned', { timeout: 85000 }, () => {
    completeRun(runDir)
    const ok = spawnResilient(process.execPath, [CLI, '--run-dir', runDir, '--generated-at', NOW], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(ok.status).toBe(0)
    expect(ok.stdout).toContain('finalized')

    const usage = spawnResilient(process.execPath, [CLI], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(usage.status).toBe(2)
    expect(usage.stderr).toContain('Usage:')
  })

  // A RELATIVE --run-dir is what anyone typing this from a repo root reaches
  // for, and it used to die on a stack trace from three frames down:
  //
  //   INVALID_LAYOUT_ROOT: main root must be absolute, got "."
  //
  // The layout walk is pure path algebra, so `dirname('output')` is '.' — the
  // run looked managed, claimed a durable slot, and handed '.' to a function
  // that requires an absolute root. A subprocess, not an in-process call,
  // because cwd is the input under test and only a child can have its own.
  it('accepts a run directory relative to cwd, and still files the durable record', { timeout: 45000 }, () => {
    completeRun(runDir)
    const relative = join('output', 'qa-browser-test', 'BCIN-1', 'runs', 'run-a')

    const result = spawnResilient(process.execPath, [CLI, '--run-dir', relative, '--generated-at', NOW], {
      cwd: mainRoot, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(result.stderr).not.toMatch(/INVALID_LAYOUT_ROOT/)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('finalized')
    // The durable record is the half that crashed, so its absence is the
    // regression even when the exit code looks fine.
    expect(existsSync(join(mainRoot, 'runs', 'qa-browser-test', 'BCIN-1', 'run-a.json'))).toBe(true)
  })
})
