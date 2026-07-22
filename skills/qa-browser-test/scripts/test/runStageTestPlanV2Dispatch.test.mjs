/**
 * Coverage-contract v2 — live Stage-3 planner dispatch (final whole-branch review
 * Critical fix).
 *
 * Drives the ACTUAL `runStage.mjs test_plan` stage (subprocess spawnSync) against a
 * real temp run dir seeded with a v2-shaped source plan (`Iterates:` declarations)
 * and valid Stage-2 fixture bindings — NOT a direct call to buildTestPlanPromptV2,
 * NOT a pre-seeded test_progress.md. This is the one thing every prior v2 test left
 * untested: whether runTestPlan itself, mid-pipeline, actually reaches for the v2
 * builders once it has generated and frozen the coverage_execution_manifest.json.
 *
 * Pre-fix, runTestPlan generated/froze the v2 manifest and then unconditionally built
 * the Stage-3 prompt via the OLD v1 buildTestPlanPrompt/buildRewritePrompt — which
 * take no manifest and emit a `### scenario-NN` / `## Manual Execution` shape with no
 * check_ids. This test asserts the EMITTED planner prompt (captured verbatim in
 * spawn_manifest_test_plan.json, the same file the real qa-test-planner subagent is
 * dispatched with) carries a REAL manifest check_id and the v2 section anchors
 * (`<!-- unit: <source>--<surface>--<mode> -->` / `### <unit-id>` heading,
 * `**Checks:**` marker). It FAILS against the pre-fix code (the v1 prompt has none of
 * those) and PASSES once runTestPlan branches on the manifest it already generated.
 *
 * Isolation strategy: same as runStageReviewLoop.test.mjs / coverageContractE2E.test.mjs
 * — mkdtempSync real temp run dir, spawnSync subprocess (mocks don't cross process
 * boundaries), fixture reused verbatim from fixtures/coverage-contract-v2/.
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/run-context/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const FIXTURE_DIR = join(SCRIPT_DIR, 'fixtures', 'coverage-contract-v2')
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const NODE = process.execPath

// Reuse the SAME v2 fixture coverageContractE2E.test.mjs (Task 10) already
// validated end-to-end: 3 scenarios, Iterates: declarations, and Stage-2 bindings
// that satisfy validateFixtureCoverage exactly (`coverage.ok === true`).
const PLAN_MD = readFileSync(join(FIXTURE_DIR, 'inline_qa_plan.md'), 'utf8')
const OBJECTS_TO_CREATE = JSON.parse(readFileSync(join(FIXTURE_DIR, 'objects_to_create.json'), 'utf8'))

function seedV2RunDir(runId, { reviewFeedback = null } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-testplan-v2-dispatch-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_MD)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: 'CC-V2-DISPATCH', envs: {} }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS_TO_CREATE))

  const baseTask = defaultTask(runId, '', null, {})
  const task = {
    ...baseTask,
    status: 'in_progress',
    stages: {
      ...baseTask.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      // test_plan stays 'pending' (defaultTask's own default) — the fresh-dispatch
      // path this fix targets, not the in_progress resume-check path above it.
    },
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy-cc-v2-dispatch' }))

  if (reviewFeedback) {
    writeFileSync(join(runDir, 'review_feedback.md'), reviewFeedback)
  }
  return runDir
}

function runTestPlanStage(runDir) {
  return spawnSync(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], { env: { ...process.env }, encoding: 'utf8', timeout: 15000 })
}

// Pull the exact prompt text the real qa-test-planner subagent would be dispatched
// with — spawn_manifest_test_plan.json's requests[0].openclaw.args.task, the same
// field buildTestPlanManifest (testPlanBuilder.mjs) wraps the prompt string in.
function readEmittedPrompt(runDir) {
  const manifestPath = join(runDir, 'spawn_manifest_test_plan.json')
  expect(existsSync(manifestPath)).toBe(true)
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  return manifest.requests[0].openclaw.args.task
}

describe('runStage test_plan — live v2 planner dispatch (final review Critical fix)', () => {
  it('a fresh v2 run\'s Stage-3 dispatch emits the v2-shaped planner prompt (real manifest check_id + unit-id anchors + Checks marker), not the v1 shape', () => {
    const runDir = seedV2RunDir('CC-V2-DISPATCH-FRESH')
    try {
      const result = runTestPlanStage(runDir)
      const stderr = result.stderr || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)

      // Ground truth: the v2 manifest this very stage run generated and froze.
      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.coverage_contract_version).toBe(2)
      expect(manifest.checks.length).toBeGreaterThan(0)
      const realCheckId = manifest.checks[0].check_id
      const browserUnit = manifest.execution_units.find((u) => u.kind === 'browser')
      expect(browserUnit).toBeDefined()

      const prompt = readEmittedPrompt(runDir)

      // A real manifest check_id, copied verbatim — not a hardcoded string.
      expect(prompt).toContain(realCheckId)
      // v2 section anchors: <source>--<surface>--<mode> unit-id heading + machine key.
      expect(prompt).toMatch(/### [\w-]+--[\w-]+--(authoring|consumption)\b/)
      expect(prompt).toContain(`<!-- unit: ${browserUnit.id} -->`)
      expect(prompt).toContain('**Checks:**')
      expect(prompt).toContain('coverage_contract_version: 2')

      // Negative check: the v1 builder's own section marker never appears — this is
      // exactly the shape the pre-fix code would have produced instead.
      expect(prompt).not.toMatch(/## Manual Execution/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a v2 REWRITE dispatch (review_feedback.md present) still embeds the manifest ground truth AND the feedback text — not the v1 buildRewritePrompt shape', () => {
    const feedback = '## Coverage Gate Violations (non-waivable)\n\n' +
      '- **missing_unit**: {"unit_id":"scenario-01--Library-Report--authoring"}\n'
    const runDir = seedV2RunDir('CC-V2-DISPATCH-REWRITE', { reviewFeedback: feedback })
    try {
      const result = runTestPlanStage(runDir)
      const stderr = result.stderr || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)

      const manifest = JSON.parse(readFileSync(join(runDir, 'coverage_execution_manifest.json'), 'utf8'))
      const realCheckId = manifest.checks[0].check_id

      const prompt = readEmittedPrompt(runDir)

      expect(prompt).toContain('## Previous Review Feedback')
      expect(prompt).toContain('missing_unit')
      expect(prompt).toContain(realCheckId)
      expect(prompt).toMatch(/### [\w-]+--[\w-]+--(authoring|consumption)\b/)
      expect(prompt).toContain('**Checks:**')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
