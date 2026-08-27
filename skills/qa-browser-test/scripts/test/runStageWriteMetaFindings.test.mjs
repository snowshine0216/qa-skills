import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function makeFakeSyncFindings(dir, payload = { ok: true, applied_files: [], already_promoted: [] }) {
  const p = join(dir, 'bin', 'strategy-test-run')
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, `#!/bin/sh\necho '${JSON.stringify(payload)}'\nexit 0\n`)
  chmodSync(p, 0o755)
  return p
}

function run(args, env = {}) {
  return spawnResilient(process.execPath, [RUNSTAGE, 'write-meta', ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, RUN_ID: 'R', ...env },
  })
}

function seed(runDir) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { execution: { status: 'in_progress' } },
    scenarios: [{ id: 'scenario-01', status: 'in_progress' }],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: join(runDir, 'st'), started_at: '2026-05-04T00:00:00Z',
  }))
  mkdirSync(join(runDir, 'st'), { recursive: true })
  mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
  writeFileSync(join(runDir, 'scenarios/scenario-01/result.json'),
    JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', completed_at: '2026-05-04T00:01:00Z' }))
  writeFileSync(join(runDir, 'scenarios/scenario-01/usage.json'),
    JSON.stringify({ input_tokens: 10, output_tokens: 5, tool_uses: 1, duration_ms: 100 }))
}

describe('runStage write-meta — atomic per-unit commit (scenario)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'wm-ac-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes scenarios/<id>/meta.json into the unit container, not at run-dir root', { timeout: 45000 }, () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor', '--agent-runtime', 'claude', '--fallback-used', 'false'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'scenarios/scenario-01/meta.json'))).toBe(true)
    expect(existsSync(join(runDir, 'scenario_meta_scenario-01.json'))).toBe(false)
  })

  it('defaults write-meta to the dispatch-ledger owner and copies its staged screenshot', { timeout: 45000 }, () => {
    seed(runDir)
    const sessionOwnerDir = join(runDir, 'pinned-owner')
    const stagingDir = join(sessionOwnerDir, '.playwright-cli', 'scenario-01')
    mkdirSync(stagingDir, { recursive: true })
    writeFileSync(join(stagingDir, '021-cli-proof.png'), 'proof')
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([{
      stage: 'execution', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
      output_path: join(runDir, 'scenarios/scenario-01/result.json'), session: 'qa-R',
      parallel: false, session_owner_dir: sessionOwnerDir,
    }]))
    const cli = makeFakeSyncFindings(runDir)

    const result = run([
      runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor', '--generation', '1',
    ], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })

    expect(result.status).toBe(0)
    expect(readFileSync(join(
      runDir, 'scenarios/scenario-01/screenshots/021-cli-proof.png',
    ), 'utf8')).toBe('proof')
  })

  it('meta.json contains required fields: scenario_id, agent_name, fallback_used, result_path, usage_path', { timeout: 45000 }, () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor', '--agent-runtime', 'claude', '--fallback-used', 'false'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const meta = JSON.parse(readFileSync(join(runDir, 'scenarios/scenario-01/meta.json'), 'utf8'))
    expect(meta.scenario_id).toBe('scenario-01')
    expect(meta.agent_name).toBe('qa-scenario-executor')
    expect(meta.agent_runtime).toBe('claude')
    expect(meta.fallback_used).toBe(false)
    expect(meta.result_path).toBe('scenarios/scenario-01/result.json')
    expect(meta.usage_path).toBe('scenarios/scenario-01/usage.json')
    expect(meta.findings_captured).toBe(0)
  })

  it('appends scenario_end event with status from result.json', { timeout: 45000 }, () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    run([runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_end' && e.id === 'scenario-01')?.status).toBe('pass')
  })

  // Plan-D parallel wiring: --parallel/--generation parse and thread into commitUnit
  // (gen=1 falls back to canonical; parallel screenshot audit is a no-op here) without
  // breaking the commit.
  it('accepts --parallel and --generation and still commits the unit', { timeout: 45000 }, () => {
    seed(runDir)
    const cli = makeFakeSyncFindings(runDir)
    const r = run([runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor', '--generation', '1', '--parallel', 'true'], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'scenarios/scenario-01/meta.json'))).toBe(true)
  })

  it('commits the explicitly booked canonical result instead of a stale attempt file', { timeout: 45000 }, () => {
    seed(runDir)
    const canonicalPath = join(runDir, 'scenarios/scenario-01/result.json')
    const attemptPath = join(runDir, 'scenarios/scenario-01/attempts/1/result.json')
    mkdirSync(dirname(attemptPath), { recursive: true })
    writeFileSync(attemptPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'fail' }))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
      attempt: 1, output_path: canonicalPath, timestamp: '2026-05-04T00:00:00Z',
    }) + '\n')
    const cli = makeFakeSyncFindings(runDir)

    const result = run([
      runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor',
      '--attempt', '1', '--generation', '1',
    ], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })

    expect(result.status).toBe(0)
    expect(JSON.parse(readFileSync(canonicalPath, 'utf8')).status).toBe('pass')
  })

  it('fails closed when the active booked attempt disappears after a delayed older terminal', { timeout: 45000 }, () => {
    seed(runDir)
    const attemptPath = join(runDir, 'scenarios/scenario-01/attempts/2/result.json')
    writeFileSync(join(runDir, 'events.jsonl'), [
      {
        kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
        attempt: 1, output_path: join(runDir, 'scenarios/scenario-01/result.json'), timestamp: '2026-05-04T00:00:00Z',
      },
      {
        kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
        attempt: 2, output_path: attemptPath, timestamp: '2026-05-04T00:02:00Z',
      },
      {
        kind: 'scenario_end', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
        attempt: 1, timestamp: '2026-05-04T00:03:00Z',
      },
    ].map(JSON.stringify).join('\n') + '\n')
    const cli = makeFakeSyncFindings(runDir)

    const result = run([
      runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor',
      '--attempt', '2', '--generation', '2',
    ], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('BOOKED_OUTPUT_MISSING')
    expect(existsSync(join(runDir, 'scenarios/scenario-01/meta.json'))).toBe(false)
  })

  it('uses Stage 6 --generation as the retry for source lookup, promotion, and lifecycle', { timeout: 45000 }, () => {
    seed(runDir)
    const canonicalPath = join(runDir, 'scenarios/scenario-01/result.json')
    const attemptPath = join(runDir, 'scenarios/scenario-01/attempts/2/result.json')
    mkdirSync(dirname(attemptPath), { recursive: true })
    writeFileSync(attemptPath, JSON.stringify({
      scenario_id: 'scenario-01', status: 'fail', completed_at: '2026-05-04T00:02:00Z',
    }))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
      attempt: 2, output_path: attemptPath, timestamp: '2026-05-04T00:01:00Z',
    }) + '\n')
    const cli = makeFakeSyncFindings(runDir)

    const result = run([
      runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor', '--generation', '2',
    ], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })

    expect(result.status).toBe(0)
    expect(JSON.parse(readFileSync(canonicalPath, 'utf8')).status).toBe('fail')
    expect(JSON.parse(readFileSync(join(runDir, 'scenarios/scenario-01/meta.json'), 'utf8')).attempt).toBe(2)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_end' && e.id === 'scenario-01')?.attempt).toBe(2)
  })

  it('rejects conflicting --attempt and --generation values before committing', { timeout: 45000 }, () => {
    seed(runDir)
    const canonicalPath = join(runDir, 'scenarios/scenario-01/result.json')
    const before = readFileSync(canonicalPath, 'utf8')
    const cli = makeFakeSyncFindings(runDir)

    const result = run([
      runDir, 'scenario-01', '--agent-name', 'qa-scenario-executor',
      '--attempt', '2', '--generation', '3',
    ], { QA_STRATEGY_TEST_REPO_ROOT: dirname(dirname(cli)) })

    expect(result.status).toBe(2)
    expect(result.stderr).toContain('--attempt 2 conflicts with --generation 3')
    expect(readFileSync(canonicalPath, 'utf8')).toBe(before)
    expect(existsSync(join(runDir, 'scenarios/scenario-01/meta.json'))).toBe(false)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })
})
