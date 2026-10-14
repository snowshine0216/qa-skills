import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, runReportCli } from '../../lib/trace/runReportCli.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(HERE, '..', '..', '..')
const CLI = 'scripts/lib/trace/runReportCli.mjs'
// Absolute, for the one test that must run from a cwd other than SKILL_ROOT
// because cwd is the input under test.
const CLI_ABS = join(SKILL_ROOT, CLI)

const T0 = '2026-07-24T08:46:16.000Z'
const T1 = '2026-07-24T08:46:20.000Z'
const GENERATED_AT = '2026-07-24T14:00:00.000Z'

const stageLine = (stage, lifecycle) => JSON.stringify({
  schema_version: 1, kind: 'stage', ts: T0, run_id: null, stage, attempt: 1, lifecycle, reason: null, error: null,
})
const costLine = (stage, kind, lifecycle, timestamp) => JSON.stringify({ kind, stage, attempt: 1, timestamp, lifecycle })

let root

function seedRun(feature, runId, { finalizedAt = '2026-07-24T13:23:42.000Z', traced = true } = {}) {
  const runDir = join(root, 'output', 'qa-plan-orchestrator', feature, 'runs', runId)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'cost_events.jsonl'),
    `${costLine('phase0', 'start', 'open', T0)}\n${costLine('phase0', 'end', 'close', T1)}\n`, 'utf8')
  if (traced) {
    writeFileSync(join(runDir, 'trace.jsonl'), `${stageLine('phase0', 'open')}\n${stageLine('phase0', 'close')}\n`, 'utf8')
  }
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: runId, started_at: T0, finalized_at: finalizedAt }), 'utf8')
  return runDir
}

const collect = () => {
  const lines = []
  return { io: { log: (line) => lines.push(String(line)), error: (line) => lines.push(String(line)) }, lines }
}

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qpo-run-report-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('parseArgs', () => {
  it('accepts a run dir, a feature, and a pinned generation time', () => {
    expect(parseArgs(['--run-dir', '/a', '--generated-at', GENERATED_AT]))
      .toMatchObject({ runDir: '/a', generatedAt: GENERATED_AT })
    expect(parseArgs(['--feature', 'BCIN-8194'])).toMatchObject({ feature: 'BCIN-8194' })
  })

  it('requires exactly one of --run-dir and --feature', () => {
    expect(parseArgs([]).error).toBeTruthy()
    expect(parseArgs(['--run-dir', '/a', '--feature', 'BCIN-1']).error).toBeTruthy()
  })

  it('rejects an unknown option instead of ignoring it', () => {
    expect(parseArgs(['--nope']).error).toMatch(/Unknown option/)
  })

  // An UNPARSEABLE --generated-at used to sail through as a usage error nobody
  // raised, and 0.15.75.0 made that expensive. The raw string is written straight
  // into `generated_at`, where `isStamped` accepts any non-empty string — so the
  // dashboard would report ORIGIN ESTABLISHED for a report stamped `yesterday`,
  // while `classifyRunStatus` got an unparseable `now`, fell back to a null, and
  // answered `abandoned`. A typo would have manufactured exactly the provenance
  // this subsystem exists to refuse to invent, and given it a fabricated status.
  it('rejects a --generated-at that is not a parseable timestamp', () => {
    expect(parseArgs(['--run-dir', '/a', '--generated-at', 'yesterday']).error).toMatch(/--generated-at/)
    expect(parseArgs(['--run-dir', '/a', '--generated-at', 'garbage']).error).toBeTruthy()
    // Still accepted: a real ISO instant, and an omitted flag (which now means
    // "stamp the real clock" rather than "leave it null").
    expect(parseArgs(['--run-dir', '/a', '--generated-at', GENERATED_AT]).error).toBeUndefined()
    expect(parseArgs(['--run-dir', '/a']).error).toBeUndefined()
  })
})

describe('runReportCli — single run', () => {
  it('writes the report and prints the status and gate verdict', () => {
    const runDir = seedRun('BCIN-8194', '20260724T084616Z-aaaaaaaa')
    const { io, lines } = collect()

    expect(runReportCli(['--run-dir', runDir, '--generated-at', GENERATED_AT], io)).toBe(0)
    expect(lines.join('\n')).toMatch(/finalized\s+pass/)
    expect(JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8')).run.feature).toBe('BCIN-8194')
  })

  it('exits 1 when the gate fails, so a caller can act on it', () => {
    const runDir = seedRun('BCIN-8194', '20260724T084616Z-bbbbbbbb', { traced: false })
    const { io, lines } = collect()

    expect(runReportCli(['--run-dir', runDir, '--generated-at', GENERATED_AT], io)).toBe(1)
    expect(lines.join('\n')).toMatch(/untraced_stage/)
  })

  it('exits 2 on a usage error', () => {
    const { io } = collect()

    expect(runReportCli([], io)).toBe(2)
  })

  // The same warning and the same wording as the qa-browser-test twin,
  // deliberately: an operator who has learned one CLI should not have to learn
  // the other. An unmanaged directory is legitimate, so the exit code and the
  // gate verdict are unchanged — only the silence goes away.
  it('warns when it cannot claim a durable slot, without changing the verdict', () => {
    const loose = join(root, 'scratch-run')
    mkdirSync(loose, { recursive: true })
    writeFileSync(join(loose, 'cost_events.jsonl'), `${costLine('phase0', 'start', 'open', T0)}\n${costLine('phase0', 'end', 'close', T1)}\n`, 'utf8')
    writeFileSync(join(loose, 'trace.jsonl'), `${stageLine('phase0', 'open')}\n${stageLine('phase0', 'close')}\n`, 'utf8')
    writeFileSync(join(loose, 'run.json'), JSON.stringify({ run_key: 'k', started_at: T0, finalized_at: T1 }), 'utf8')
    const { io, lines } = collect()

    expect(runReportCli(['--run-dir', loose, '--generated-at', GENERATED_AT], io)).toBe(0)
    expect(lines.join('\n')).toMatch(/finalized\s+pass/)
    expect(lines.join('\n')).toMatch(/DURABLE_RECORD_SKIPPED/)
    expect(lines.join('\n')).toContain(loose)
  })

  // Identical to the qa-browser-test twin, and for the reason stated three
  // headers up: one contract, two entry points. The ~100 KB budget is REPORTED
  // here, not gated — BCIN-8194's record is already past it.
  it('prints the record size on the run\'s triage line', () => {
    const runDir = seedRun('BCIN-8194', '20260724T084616Z-dddddddd')
    const { io, lines } = collect()

    runReportCli(['--run-dir', runDir, '--generated-at', GENERATED_AT], io)
    const written = readFileSync(join(runDir, 'run_report.json'), 'utf8')
    expect(lines.join('\n')).toContain(`record ${Buffer.byteLength(written)} B`)
  })

  it('stays silent about the durable record when it claimed one', () => {
    const runDir = seedRun('BCIN-8194', '20260724T084616Z-cccccccc')
    const { io, lines } = collect()

    runReportCli(['--run-dir', runDir, '--generated-at', GENERATED_AT], io)
    expect(lines.join('\n')).not.toMatch(/DURABLE_RECORD_SKIPPED/)
  })

  it('exits 3 when the run directory does not exist', () => {
    const { io, lines } = collect()

    expect(runReportCli(['--run-dir', join(root, 'nope')], io)).toBe(3)
    expect(lines.join('\n')).toMatch(/NO_RUN_DIR/)
  })

  it('writes reserved rows from the generator stamp, including unused v5 generate', () => {
    const runDir = seedRun('BCIN-8194', '20260724T084616Z-stampv5')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_key: '20260724T084616Z-stampv5', started_at: T0, finalized_at: T1, generator: 'simplified',
    }), 'utf8')
    writeFileSync(join(runDir, 'cost_events.jsonl'), [
      costLine('phase0', 'start', 'open', T0),
      costLine('phase0', 'end', 'close', T1),
      costLine('phase_v5_analyze', 'start', 'open', T0),
      costLine('phase_v5_analyze', 'end', 'close', T1),
      costLine('phase_v5_draft', 'start', 'open', T0),
      costLine('phase_v5_draft', 'end', 'close', T1),
    ].join('\n') + '\n', 'utf8')
    writeFileSync(join(runDir, 'trace.jsonl'), [
      stageLine('phase0', 'open'), stageLine('phase0', 'close'),
      stageLine('phase_v5_analyze', 'open'), stageLine('phase_v5_analyze', 'close'),
      stageLine('phase_v5_draft', 'open'), stageLine('phase_v5_draft', 'close'),
    ].join('\n') + '\n', 'utf8')
    const { io } = collect()

    expect(runReportCli(['--run-dir', runDir, '--generated-at', GENERATED_AT], io)).toBe(0)
    const stages = JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8')).stages
    expect(stages.map((row) => row.stage)).toEqual([
      'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification',
      'phase_v5_analyze', 'phase_v5_outline', 'phase_v5_draft', 'phase_v5_review', 'phase_v5_refactor',
      'phase4_5', 'phase5b', 'phase7',
    ])
    expect(stages.filter((row) => row.outcome === 'not_run').map((row) => row.stage)).toEqual([
      'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification',
      'phase_v5_outline', 'phase_v5_review', 'phase_v5_refactor',
      'phase4_5', 'phase5b', 'phase7',
    ])
    for (const omitted of ['phase3', 'phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase6']) {
      expect(stages.map((row) => row.stage)).not.toContain(omitted)
    }
  })
})

describe('runReportCli — feature mode enumerates by DIRECTORY', () => {
  // Plan decision 13: `latest` is written only on finalize, so enumerating
  // through it would make every mid-flight and every abandoned run invisible —
  // and three such runs are on disk right now.
  it('reports every run of the feature, including one with no latest pointer', () => {
    seedRun('BCIN-8194', '20260717T011413Z-aaaaaaaa')
    seedRun('BCIN-8194', '20260724T084616Z-bbbbbbbb', { finalizedAt: null })
    const { io, lines } = collect()

    expect(runReportCli(['--feature', 'BCIN-8194', '--generated-at', GENERATED_AT, '--main-root', root], io)).toBe(0)
    const output = lines.join('\n')
    expect(output).toMatch(/20260717T011413Z-aaaaaaaa/)
    expect(output).toMatch(/20260724T084616Z-bbbbbbbb/)
  })

  it('renders an unfinalized, months-stale run as abandoned and evaluates it', () => {
    seedRun('BCIN-8194', '20260724T084616Z-cccccccc', { finalizedAt: null, traced: false })
    const { io, lines } = collect()

    expect(runReportCli(['--feature', 'BCIN-8194', '--generated-at', '2026-12-01T00:00:00.000Z', '--main-root', root], io)).toBe(1)
    expect(lines.join('\n')).toMatch(/abandoned/)
  })

  it('renders an unfinalized, fresh run as in_progress and does NOT fail the gate on it', () => {
    seedRun('BCIN-8194', '20260724T084616Z-dddddddd', { finalizedAt: null, traced: false })
    const { io, lines } = collect()

    expect(runReportCli(['--feature', 'BCIN-8194', '--generated-at', T1, '--main-root', root], io)).toBe(0)
    expect(lines.join('\n')).toMatch(/in_progress\s+not_yet_evaluated/)
  })

  // A runs/ directory that could not be listed is not a feature with no runs.
  // Both answers exit non-zero, but only one of them tells the operator to run
  // the pipeline that already ran.
  it.skipIf(process.getuid?.() === 0)('does not report an unreadable runs root as a feature with no runs', () => {
    const { io, lines } = collect()
    seedRun('BCIN-8194', '20260724T084616Z-bd9fc994')
    const runsRoot = join(root, 'output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs')
    chmodSync(runsRoot, 0o000)
    try {
      expect(runReportCli(['--feature', 'BCIN-8194', '--main-root', root], io)).toBe(3)
      expect(lines.join('\n')).toMatch(/RUNS_ROOT_UNREADABLE/)
      expect(lines.join('\n')).toMatch(/EACCES/)
      expect(lines.join('\n')).not.toMatch(/NO_RUNS_FOUND/)
    } finally {
      chmodSync(runsRoot, 0o755)
    }
  })

  it('exits 3 when the feature has no runs at all', () => {
    const { io, lines } = collect()

    expect(runReportCli(['--feature', 'BCIN-00000', '--main-root', root], io)).toBe(3)
    expect(lines.join('\n')).toMatch(/NO_RUNS_FOUND/)
  })
})

// Per CLAUDE.md: the main guard and the real process exit path get their own
// subprocess test rather than being mocked away.
describe('subprocess entry point', () => {
  it('runs as a real process, exits 0, and leaves run_report.json on disk', () => {
    const runDir = seedRun('BCIN-8194', '20260724T084616Z-eeeeeeee')
    const result = spawnSync(process.execPath, [CLI, '--run-dir', runDir, '--generated-at', GENERATED_AT], {
      timeout: NODE_TIMEOUT_MS,
      cwd: SKILL_ROOT, encoding: 'utf8',
    })

    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toMatch(/finalized/)
    expect(JSON.parse(readFileSync(join(runDir, 'run_report.json'), 'utf8')).report_schema_version).toBe(1)
  })

  it('exits 2 with usage on stderr when given no target', () => {
    const result = spawnSync(process.execPath, [CLI], { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })

    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/Usage/)
  })

  // A RELATIVE --run-dir is what anyone typing this from a repo root reaches
  // for, and it used to die on a stack trace from three frames down:
  //
  //   INVALID_LAYOUT_ROOT: main root must be absolute, got "."
  //
  // The layout walk is pure path algebra, so `dirname('output')` is '.' — the
  // run looked managed, claimed a durable slot, and handed '.' to a function
  // that requires an absolute root. Both skills share generateRunReport, so
  // both had it, and both assert it.
  it('accepts a run directory relative to cwd, and still files the durable record', () => {
    seedRun('BCIN-8194', '20260724T084616Z-dddddddd')
    const relative = join('output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', '20260724T084616Z-dddddddd')

    const result = spawnSync(process.execPath, [CLI_ABS, '--run-dir', relative, '--generated-at', GENERATED_AT], {
      timeout: NODE_TIMEOUT_MS, cwd: root, encoding: 'utf8',
    })

    expect(result.stderr).not.toMatch(/INVALID_LAYOUT_ROOT/)
    expect(result.status, result.stderr).toBe(0)
    // The durable record is the half that crashed, so its absence is the
    // regression even when the exit code looks fine.
    expect(existsSync(join(root, 'runs', 'qa-plan-orchestrator', 'BCIN-8194', '20260724T084616Z-dddddddd.json'))).toBe(true)
  })
})
