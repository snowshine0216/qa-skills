/**
 * Integration tests for the fix-script-failure iteration loop.
 * Uses TEST_SPAWN_OUTPUT_MODE=materialize to stub spawned agents.
 * Tests 3-iteration max cycle: phase2 → phase4 → (FAIL) → phase2 again.
 */
import { it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { makeTempSkillRoot, seedPattern } from './helpers/temp-skill-root.mjs'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const PHASE2 = fileURLToPath(new URL('../phase2.sh', import.meta.url))
const PHASE4 = fileURLToPath(new URL('../phase4.sh', import.meta.url))

// Scratch SKILL_ROOT per test: real bin/lib/references symlinked (so the
// scripts under test run unmodified) with its own empty learnings/ directory.
// This keeps phase2.sh/phase4.sh's hit-recording + index-rebuild side effects out
// of the tracked skills/fix-script-failure/learnings/ corpus.
let SKILL_ROOT
let learningsDir

beforeEach(() => {
  ;({ skillRoot: SKILL_ROOT, learningsDir } = makeTempSkillRoot())
})

afterEach(async () => {
  await rm(SKILL_ROOT, { recursive: true, force: true })
})

const VALID_PLAN = {
  errorType: 'xpath_text_mismatch',
  strategy: 'update_label',
  targetFile: 'regression/login.spec.js',
  locatorSnippet: "await $('//div').waitForDisplayed()",
  oldValue: 'Login',
  newValue: 'Sign In',
  rationale: 'UI label renamed',
  confidence: 0.9,
  requiresBrowserVerification: false,
}

async function makeRunDir({ iteration = 0, maxIter = 3, history = [] } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'fix-loop-'))
  await mkdir(join(runDir, 'context'), { recursive: true })

  await writeFile(
    join(runDir, 'context', 'init.json'),
    JSON.stringify({
      tcId: 'TC-101',
      safeTc: 'TC-101',
      specFile: 'regression/login.spec.js',
      errorMsg: 'element not found',
      baseUrl: 'https://example.com',
      branch: 'fix/TC-101',
      specRepo: '/tmp/spec-repo',
    }),
  )

  await writeFile(
    join(runDir, 'context', 'iteration.json'),
    JSON.stringify({ current: iteration, max: maxIter, history }),
  )

  await writeFile(join(runDir, 'context', 'fix_plan.json'), JSON.stringify(VALID_PLAN))

  return runDir
}

// The two PRE-spawn halves, kept in their OWN helper rather than behind a flag on
// runCycle. A conditional spawn is still a spawn to lib/spawnTimeoutBudget.mjs —
// it is a static analyzer and cannot know the flag — so `if (preSpawn) spawn()`
// would leave the twelve-child arithmetic exactly where it was. Two helpers is
// the shape whose worst case the gate can actually compute.
//
// WHAT THIS FILE IS FOR, and what it therefore does not need to re-run. The
// emergent property no single-phase test can see is the HANDOFF: `phase2.sh --post`
// appends an iteration.json history entry, and `phase4.sh --post` does its
// attempt-counter and escalation arithmetic on the history that phase2 actually
// produced. phase4.test.mjs's "iter>=3" spec builds that three-entry history BY
// HAND; this file is what proves phase2 can build one.
//
// The PRE-spawn halves are not part of that handoff. They write a spawn manifest
// nothing downstream in this file reads — the test writes fix_plan_raw.json and
// wdio_raw.txt itself — and asserting `SPAWN_MANIFEST:` came out of them is
// verbatim what phase2.test.mjs ("iter=0: reads init.json and outputs
// SPAWN_MANIFEST", "iter>0: reads retry_error.json and includes iteration history
// in task") and phase4.test.mjs ("outputs SPAWN_MANIFEST for wdio-verify" and the
// three spec-path specs) already assert. Running them on every cycle charged four
// bash children per cycle for two children of coverage.
//
// ONE THING THE SINGLE-PHASE TESTS GENUINELY CANNOT COVER, which is why this is a
// second helper and not a deletion: those specs feed phase2 a HAND-WRITTEN
// retry_error.json, so they cannot catch phase4 --post writing a retry_error.json
// that phase2 --pre then chokes on (both scripts run under `set -euo pipefail`, so
// a malformed file is a non-zero exit). The escalation spec below calls this once,
// between its first and second cycles — the iteration>0 trip, which is the only one
// that reads retry_error.json at all, and the only one whose state came from a real
// phase4.
async function runPreSpawnPhases(runDir) {
  const p2pre = spawnSync('bash', [PHASE2, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })
  expect(p2pre.status).toBe(0)
  expect(p2pre.stdout).toContain('SPAWN_MANIFEST:')

  const p4pre = spawnSync('bash', [PHASE4, runDir], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, WDIO_ROOT: '/tmp/wdio-stub' },
  })
  expect(p4pre.status).toBe(0)
  expect(p4pre.stdout).toContain('SPAWN_MANIFEST:')
}

// One plan→verify cycle: the phase2 --post / phase4 --post handoff, and nothing else.
async function runCycle(runDir, wdioOutput) {
  // Phase 2 post-spawn: use existing fix_plan.json directly as raw output
  await writeFile(join(runDir, 'context', 'fix_plan_raw.json'), JSON.stringify(VALID_PLAN))
  const p2post = spawnSync('bash', [PHASE2, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })
  expect(p2post.status).toBe(0)

  // Write stub wdio output
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), wdioOutput)

  // Phase 4 post-spawn
  const p4post = spawnSync('bash', [PHASE4, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })
  expect(p4post.status).toBe(0)
  return p4post.stdout
}

// THE BUDGETS BELOW ARE ARITHMETIC, NOT A GUESS. `runCycle` starts TWO bash
// children, `runPreSpawnPhases` two more, so each budget is
// (children x BASH_TIMEOUT_MS) + 5000 setup headroom.
//
// THE BOUND IS NOT THE LEVER, AND WAS NOT MOVED. This file's bash children measured
// 9131ms idle and 67134ms under 6x load, so 60000 is if anything TIGHT at 6x; the
// residue there is the contention class no timeout can fix. What used to make these
// numbers absurd — 725000, a twelve-minute allowance for a file that runs in half a
// minute — was TWELVE SEQUENTIAL CHILDREN IN ONE TEST BODY, half of them re-running
// pre-spawn halves already covered by phase2.test.mjs and phase4.test.mjs. Removing
// eight of this file's twenty-two children is what brought the arithmetic down; see
// the note on runPreSpawnPhases for which coverage that costs and which it does not.

// --- 3 FAIL stubs → ESCALATION_CHOICE with all 3 attempts listed ---
it('3 FAIL stubs → ESCALATION_CHOICE with Attempt 1/2/3 + Options', async () => {
  const runDir = await makeRunDir({ iteration: 0, maxIter: 3 })

  const failOutput = `--- Failed Summary ---
TC-101: element not displayed
--- Failed Detail ---
assertion error at line 45
`

  // Cycle 1: FAIL (iter 0 → 1)
  const out1 = await runCycle(runDir, failOutput)
  expect(out1).toContain('CONFIRM_REVERT:')
  expect(out1).toMatch(/attempt.*1\/3/i)

  // Simulate revert: increment iteration, add history entry
  const iter1 = JSON.parse(await readFile(join(runDir, 'context', 'iteration.json'), 'utf8'))
  // Add commitSha to last history entry (simulating Phase 3 commit)
  const updatedHistory = iter1.history.map((h, i) =>
    i === iter1.history.length - 1 ? { ...h, commitSha: `abc${i}`, error: 'element not displayed' } : h,
  )
  await writeFile(
    join(runDir, 'context', 'iteration.json'),
    JSON.stringify({ current: iter1.current, max: 3, history: updatedHistory }),
  )

  // Cycle 2: FAIL (iter 1 → 2). The one iteration>0 trip where both pre-spawn
  // halves run against state a real phase4 --post produced — notably the
  // retry_error.json cycle 1 just wrote, which phase2 --pre reads only at iter>0.
  await runPreSpawnPhases(runDir)
  const out2 = await runCycle(runDir, failOutput)
  expect(out2).toContain('CONFIRM_REVERT:')
  expect(out2).toMatch(/attempt.*2\/3/i)

  const iter2 = JSON.parse(await readFile(join(runDir, 'context', 'iteration.json'), 'utf8'))
  const updatedHistory2 = iter2.history.map((h, i) =>
    i === iter2.history.length - 1 ? { ...h, commitSha: `def${i}`, error: 'element still not displayed' } : h,
  )
  await writeFile(
    join(runDir, 'context', 'iteration.json'),
    JSON.stringify({ current: iter2.current, max: 3, history: updatedHistory2 }),
  )

  // Cycle 3: FAIL (iter 2 → 3, triggers ESCALATION)
  const out3 = await runCycle(runDir, failOutput)
  expect(out3).toContain('ESCALATION_CHOICE:')
  expect(out3).toContain('Attempt 1:')
  expect(out3).toContain('Attempt 2:')
  expect(out3).toContain('Attempt 3:')
  expect(out3).toContain('Options: continue-manual | mark-failed | assign-to-author')

  await rm(runDir, { recursive: true, force: true })
}, 485000)

// --- 2 FAILs then PASS → completed, iteration count = 2, hits recorded ---
it('2 FAILs then PASS → PASS output, iteration count reflects 2 cycles', async () => {
  const runDir = await makeRunDir({ iteration: 0, maxIter: 3 })

  // Seed a pattern whose signature matches VALID_PLAN.errorType so the
  // PASS-with-iterations save path (pass-iter-gt-0 → dedup) records a hit
  // in the scratch learnings/ instead of auto-drafting a new pattern.
  const seededPattern = seedPattern(learningsDir, 'unsorted/xpath-text-mismatch', {
    category: 'unsorted',
    layer: 'planner-heuristic',
    error_signatures: ['xpath_text_mismatch'],
    spec_globs: [],
    severity: 'spec-fixable',
    confidence: 0.5,
    hits: 1,
    linked_cases: [],
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  })

  const failOutput = `--- Failed Summary ---
TC-101: element not displayed
--- Failed Detail ---
assertion error
`
  const passOutput = 'All specs passed!\n'

  // Cycle 1: FAIL
  const out1 = await runCycle(runDir, failOutput)
  expect(out1).toContain('CONFIRM_REVERT:')

  const iter1 = JSON.parse(await readFile(join(runDir, 'context', 'iteration.json'), 'utf8'))
  const history1 = iter1.history.map((h, i) =>
    i === iter1.history.length - 1 ? { ...h, commitSha: 'sha001', error: 'element not displayed' } : h,
  )
  await writeFile(
    join(runDir, 'context', 'iteration.json'),
    JSON.stringify({ current: iter1.current, max: 3, history: history1 }),
  )

  // Cycle 2: PASS
  const out2 = await runCycle(runDir, passOutput)
  expect(out2).toContain('PASS')

  // Verify iteration state shows 2 cycles (phase2 appended 2 history entries)
  const iterFinal = JSON.parse(await readFile(join(runDir, 'context', 'iteration.json'), 'utf8'))
  expect(iterFinal.history.length).toBeGreaterThanOrEqual(2)

  // PASS with iterations > 0 must record the hit on the seeded pattern
  // (frontmatter hits++ and updated_at rewritten) and rebuild index.json —
  // all inside the scratch learnings/, never the tracked corpus.
  const patternRaw = readFileSync(seededPattern, 'utf8')
  expect(patternRaw).toContain('hits: 2')
  expect(patternRaw).not.toContain('updated_at: 2026-01-01')

  const index = JSON.parse(readFileSync(join(learningsDir, 'index.json'), 'utf8'))
  const indexed = index.patterns.find((p) => p.id === 'unsorted/xpath-text-mismatch')
  expect(indexed?.hits).toBe(2)

  await rm(runDir, { recursive: true, force: true })
}, 245000)

// --- phase4 FAIL twice without phase2 does not advance history length ---
it('phase4 FAIL twice without phase2 does not advance history length', async () => {
  // Setup: 1 history entry (after one phase2 cycle)
  const runDir = await makeRunDir({
    iteration: 0,
    history: [{ iteration: 0, plan: { strategy: 'update_label' }, commitSha: 'abc1234' }],
  })
  const failOutput = `--- Failed Summary ---
TC-101: element not found
--- Failed Detail ---
details`
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), failOutput)

  // First phase4 FAIL (no phase2 in between)
  const r1 = spawnSync('bash', [PHASE4, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })
  expect(r1.status).toBe(0)
  expect(r1.stdout).toContain('CONFIRM_REVERT:')
  expect(r1.stdout).toMatch(/attempt.*1\/3/i) // history_len=1

  // Second phase4 FAIL (still no phase2 in between)
  await writeFile(join(runDir, 'context', 'wdio_raw.txt'), failOutput)
  const r2 = spawnSync('bash', [PHASE4, runDir, '--post'], {
    timeout: BASH_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT, TEST_NO_GIT: 'true' },
  })
  expect(r2.status).toBe(0)
  expect(r2.stdout).toContain('CONFIRM_REVERT:')
  expect(r2.stdout).toMatch(/attempt.*1\/3/i) // history_len still 1 — no divergence

  // Verify history length is still 1 (phase4 FAIL does NOT advance it)
  const iter = JSON.parse(await readFile(join(runDir, 'context', 'iteration.json'), 'utf8'))
  expect(iter.history).toHaveLength(1)

  await rm(runDir, { recursive: true, force: true })
}, 125000)
