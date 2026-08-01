import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeRunDirFixture } from './helpers/reproFixture.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
const ONE_SPAWN_BUDGET_MS = 65000
// 2 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
const TWO_SPAWN_BUDGET_MS = 125000

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_STAGE = join(SKILL_ROOT, 'scripts', 'lib', 'pipeline', 'runStage.mjs')

// A completed-run fixture needs run.json with strategy_test_run_dir set so the
// resume guard in main() passes, plus the per-scenario artifacts.

describe('repro_report stage (subprocess smoke)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'repro-stage-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('emits SPAWN_MANIFEST pointing at a manifest whose output_file is reverification_report.md', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    // run.json with strategy_test_run_dir so the resume guard passes
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'BCIN-8099', strategy_test_run_dir: join(runDir, 'st') }))
    mkdirSync(join(runDir, 'st'), { recursive: true })

    const res = spawnResilient(process.execPath, [RUN_STAGE, 'repro_report', runDir], { timeout: SPAWN_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/^SPAWN_MANIFEST: .*spawn_manifest_repro_report\.json$/m)
    const manifestPath = res.stdout.match(/SPAWN_MANIFEST: (.*spawn_manifest_repro_report\.json)/)[1]
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-repro-reporter')
    expect(manifest.requests[0].openclaw.args.output_file).toBe(join(runDir, 'reverification_report.md'))
  })

  it('closes the post-completion lifecycle when the dispatched report lands', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'BCIN-8099', strategy_test_run_dir: join(runDir, 'st') }))
    mkdirSync(join(runDir, 'st'), { recursive: true })

    const first = spawnResilient(process.execPath, [RUN_STAGE, 'repro_report', runDir], { timeout: SPAWN_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(first.stdout).toMatch(/SPAWN_MANIFEST:/)
    writeFileSync(join(runDir, 'reverification_report.md'), '# Re-verification\n', 'utf8')

    const resumed = spawnResilient(process.execPath, [RUN_STAGE, 'repro_report', runDir], { timeout: SPAWN_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(resumed.status).toBe(0)
    expect(resumed.stdout).not.toMatch(/SPAWN_MANIFEST:/)

    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      .filter((event) => event.stage === 'repro_report')
    expect(events.map((event) => event.kind)).toEqual(['start', 'spawn', 'agent_complete', 'end'])

    const trace = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(trace.some((row) => row.kind === 'stage' && row.stage === 'repro_report' && row.lifecycle === 'close')).toBe(true)
    expect(trace.some((row) => row.kind === 'llm' && row.stage === 'repro_report' && row.lifecycle === 'completed')).toBe(true)
  })

  it('zero-failure fixture completes WITHOUT emitting a manifest', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-0000', scenarios: [{ id: 'scenario-01', status: 'pass' }] })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'BCIN-0000', strategy_test_run_dir: join(runDir, 'st') }))
    mkdirSync(join(runDir, 'st'), { recursive: true })

    const res = spawnResilient(process.execPath, [RUN_STAGE, 'repro_report', runDir], { timeout: SPAWN_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(0)
    expect(res.stdout).not.toMatch(/SPAWN_MANIFEST:/)
    expect(existsSync(join(runDir, 'spawn_manifest_repro_report.json'))).toBe(false)
    expect(readFileSync(join(runDir, 'reverification_report.md'), 'utf8')).toContain('No failed or blocked scenarios')
  })
})
