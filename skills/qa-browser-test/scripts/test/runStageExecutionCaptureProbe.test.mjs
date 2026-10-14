// The `run.capture` channel, end to end through the REAL stage subprocess and read back
// FROM DISK. The unit tests prove ensureRunCapture decides and persists; this proves the
// execution stage actually calls it, that the persisted decision survives the stage's own
// saveState (which used to write a run object that never carried it), and that the C3 block
// in the dispatched prompt agrees with what landed in run.json.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

const TEST_PROGRESS = `# Test Progress — CAP-1

## Scenarios

### scenario-01 — Authoring Format Smoke (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Navigate to the library
2. [ ] Sign in
3. [ ] Open the dashboard in edit mode
4. [ ] Format the grid

**Expected:** Smoke pass.
**Notes:** none
`

function setup(runDir, runId = 'CAP-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy',
  }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'decoy')
  writeFileSync(join(runDir, 'test_progress.md'), TEST_PROGRESS)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

// 15s matches the sibling runStageExecution* suites. spawnResilient retries once, so the
// worst case each call can cost is 2x this — which is what lib/tests/spawn-timeout-budget.mjs
// sums against the per-test budget below. Anything larger cannot survive its own worst case.
const runExecutionStage = (runDir, env = {}) => spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
  env: { ...process.env, RUN_ID: 'CAP-1', ...env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})

// One stage spawn's worst case (2 x 15s) plus setup headroom; TWO_SPAWN_MS for the resume
// test, which runs the stage twice.
const ONE_SPAWN_MS = 45000
const TWO_SPAWN_MS = 85000

const promptFrom = (stdout) => {
  const manifestPath = stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  return manifest.requests[0].dispatch.args.task
}

describe('runExecution — the run.capture channel has a writer', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'cap-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes a decided run.capture to run.json, and the prompt agrees with it', () => {
    setup(runDir)
    const r = runExecutionStage(runDir)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)

    // FROM DISK, not from what the stage returned in memory.
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.capture).toBeDefined()
    expect(typeof run.capture.c3Enabled).toBe('boolean')
    expect(typeof run.capture.probed_at).toBe('string')
    // A disabled decision must always say why; an enabled one has nothing to explain.
    if (!run.capture.c3Enabled) expect(run.capture.reason).toEqual(expect.stringMatching(/\S/))

    // The consumer and the channel must not disagree. Asserted as an equivalence rather than
    // a fixed expectation so the guard means the same thing on a host whose playwright-cli
    // lacks the DevTools capture verbs.
    const prompt = promptFrom(r.stdout)
    expect(/C3 — Error-channel capture/.test(prompt)).toBe(run.capture.c3Enabled)
  }, ONE_SPAWN_MS)

  it('records C2 as an explicit OFF and keeps it out of the prompt even when C3 is on', () => {
    // The split, guarded where it is observable. Before it, feeding run.capture would have put
    // the browser-driving C2 probes into every scenario prompt as a side effect.
    setup(runDir)
    const r = runExecutionStage(runDir)
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.probes.c2Enabled).toBe(false)
    expect(run.probes.reason).toEqual(expect.stringMatching(/\S/))
    const prompt = promptFrom(r.stdout)
    expect(prompt).toContain('C2 — Simple adversarial probes (disabled)')
    expect(prompt).toContain(run.probes.reason)
    expect(prompt).not.toContain('C2 — Simple adversarial probes (run after')
  }, ONE_SPAWN_MS)

  it('honours an operator opt-in to C2 without touching the capture decision', () => {
    setup(runDir)
    const run0 = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      ...run0, probes: { c2Enabled: true, reason: 'operator opt-in' },
    }))
    const r = runExecutionStage(runDir)
    const prompt = promptFrom(r.stdout)
    expect(prompt).toMatch(/C2 — Simple adversarial probes/)
    expect(prompt).toMatch(/Undo \/ redo/)
    expect(prompt).not.toMatch(/Residual sweep/)
    expect(prompt).not.toMatch(/Config-dialog survival/)
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.probes.c2Enabled).toBe(true)
    expect(run.capture).toBeDefined()
  }, ONE_SPAWN_MS)

  it('is idempotent across a resume — a second stage entry does not re-decide', () => {
    setup(runDir)
    runExecutionStage(runDir)
    const first = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).capture
    runExecutionStage(runDir)
    const second = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).capture
    // probed_at is the tell: a re-probe would restamp it, and the prompts built by the first
    // round would no longer be reproducible from the run record.
    expect(second).toEqual(first)
  }, TWO_SPAWN_MS)

  it('fails a classic missing plan before capture probing or persistence', () => {
    setup(runDir)
    rmSync(join(runDir, 'test_progress.md'))
    const binDir = join(runDir, 'bin'), marker = join(runDir, 'probe-called')
    mkdirSync(binDir)
    const fake = join(binDir, 'playwright-cli')
    writeFileSync(fake, '#!/bin/sh\nprintf called > "$PROBE_MARKER"\nexit 0\n')
    chmodSync(fake, 0o755)

    const result = runExecutionStage(runDir, {
      PATH: `${binDir}:${process.env.PATH}`, PROBE_MARKER: marker,
    })

    expect(result.status).not.toBe(0)
    expect(existsSync(marker)).toBe(false)
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run).not.toHaveProperty('capture')
    expect(run).not.toHaveProperty('probes')
  }, ONE_SPAWN_MS)
})
