// Check 5.3, second half: the exit code really fires.
//
// assertAgentIdentity.test.mjs asserts the throw. That is not the same claim —
// per this repo's CLAUDE.md, a test that never runs the entry point does not
// cover the main guard, and `error.code = 7` only becomes an exit code by way of
// runPhaseCli's translation in scripts/lib/runPhase.mjs. Nothing here is mocked:
// a real `node scripts/lib/runPhase.mjs phase1 ...` runs against a real temp run
// directory and its real status is read back.
//
// The trigger is honest rather than contrived. `requested_source_families` comes
// from task.json, and a family outside the four this skill has evidence agents
// for resolves to a null agentName — so this fixture is a run that a mistyped
// task.json genuinely produces, taking the same path a real one would.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

// scripts/test/spawn/ -> scripts/test/ -> scripts/ -> the skill root. One `..`
// short and node cannot find the entry point, which exits 1 and reads exactly
// like "the gate did not fire" — the positive control below is what catches that.
const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

// One spawn per test, so the summed child budget of any single test is one
// NODE_TIMEOUT_MS and the vitest timeout below comfortably contains it.
const TEST_TIMEOUT_MS = NODE_TIMEOUT_MS * 2

const runDirs = []
afterEach(() => {
  while (runDirs.length > 0) rmSync(runDirs.pop(), { recursive: true, force: true })
})

function seedRun(featureId, requestedSourceFamilies) {
  const runDir = mkdtempSync(join(tmpdir(), 'agent-identity-exit-'))
  runDirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: featureId,
    primary_feature_id: featureId,
    run_key: 'identity-1',
    overall_status: 'in_progress',
    current_phase: 'phase_0_intake',
    report_state: 'NONE',
    selected_mode: 'auto',
    requested_source_families: requestedSourceFamilies,
    completed_source_families: [],
    has_supporting_artifacts: false,
    supporting_issue_keys: [],
    spawn_plan: [],
    artifacts: {},
    phase1_attempts: 0,
    return_to_phase: null,
    rerun_active_for_phase: '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'identity-1',
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))
  return runDir
}

const runPhase1 = (featureId, runDir) => spawnSync(
  process.execPath,
  ['scripts/lib/runPhase.mjs', 'phase1', featureId, runDir],
  { cwd: SKILL_ROOT, timeout: NODE_TIMEOUT_MS, encoding: 'utf8', env: { ...process.env } },
)

describe('HALT_AGENT_IDENTITY_UNRESOLVED reaches the shell as exit 7', () => {
  it('exits 7 when a requested source family has no evidence agent', () => {
    const runDir = seedRun('TEST-IDENTITY-1', ['slack'])
    const result = runPhase1('TEST-IDENTITY-1', runDir)

    // 7, not merely non-zero: 1 is the generic "uncaught Error with no .code"
    // bucket, so a plain `.not.toBe(0)` would pass even if the assertion threw
    // an ordinary Error and the whole exit-code contract were broken.
    expect(result.status).toBe(7)
    expect(String(result.stderr)).toContain('HALT_AGENT_IDENTITY_UNRESOLVED')
  }, TEST_TIMEOUT_MS)

  it('refuses BEFORE any spawn — no manifest is emitted', () => {
    const runDir = seedRun('TEST-IDENTITY-2', ['slack'])
    const result = runPhase1('TEST-IDENTITY-2', runDir)

    // The point of gating at dispatch rather than at trace-write time: a run
    // that cannot attribute its llm call must not make the call either.
    expect(String(result.stdout)).not.toMatch(/SPAWN_MANIFEST:/)
  }, TEST_TIMEOUT_MS)

  it('positive control: the same fixture with a real family does NOT exit 7', () => {
    // Without this, a fixture broken in some unrelated way could exit 7 for a
    // reason that has nothing to do with agent identity and the test above
    // would still be green.
    const runDir = seedRun('TEST-IDENTITY-3', ['jira'])
    const result = runPhase1('TEST-IDENTITY-3', runDir)

    expect(result.status).not.toBe(7)
    expect(String(result.stderr)).not.toContain('HALT_AGENT_IDENTITY_UNRESOLVED')
    // It gets as far as a real dispatch, which is what "the gate let it past" means.
    expect(String(result.stdout)).toMatch(/SPAWN_MANIFEST:/)
  }, TEST_TIMEOUT_MS)
})
