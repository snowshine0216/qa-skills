/**
 * Coverage-contract v2 — live Stage-3 planner dispatch (Task 13, Increment 3).
 *
 * Drives the ACTUAL `runStage.mjs test_plan` stage (subprocess spawnResilient) against a
 * real temp run dir seeded with a v2-shaped source plan (`Iterates:` declarations)
 * and valid Stage-2 fixture bindings — NOT a direct call to buildShardContext, NOT a
 * pre-seeded test_progress.md. Task 13 replaced the old single-monolith v2 dispatch
 * (buildTestPlanPromptV2 + buildTestPlanManifest, one spawn_manifest_test_plan.json
 * request writing straight to a root test_progress.md target) with a narrow call to
 * runProgressPlanningStage (progressPlanningStage.mjs): a WAVE manifest carrying one
 * independent request per pending progress SHARD, each targeting its own preseeded
 * staging checkout path. This test proves runTestPlan's v2 branch actually reaches
 * that new call, mid-pipeline, once it has generated and frozen
 * coverage_execution_manifest.json — and proves the emitted wave never contains a
 * legacy root output_file target (the property test/run-artifacts/repositoryBoundary.test.mjs's
 * TRANSITIONAL_OUTPUT_ALLOWLIST removal for testPlanBuilder.mjs depends on for the v2
 * path — see that file's own comment for why testPlanBuilder.mjs itself still keeps a
 * v1-scoped allowlist entry).
 *
 * Isolation strategy: same as runStageReviewLoop.test.mjs / coverageContractE2E.test.mjs
 * — mkdtempSync real temp run dir, spawnResilient subprocess (mocks don't cross process
 * boundaries), fixture reused verbatim from fixtures/coverage-contract-v2/.
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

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
  return spawnResilient(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], { env: { ...process.env, QA_CLARIFICATION_LEGACY: '1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
}

// The wave manifest the real qa-test-planner subagent(s) would be dispatched
// with — spawn_manifest_test_plan.json's requests[], each wrapping ONE
// pending shard's prompt in requests[i].dispatch.args.task.
function readWaveManifest(runDir) {
  const manifestPath = join(runDir, 'spawn_manifest_test_plan.json')
  expect(existsSync(manifestPath)).toBe(true)
  return JSON.parse(readFileSync(manifestPath, 'utf8'))
}

describe('runStage test_plan — live v2 planner dispatch (Task 13 shard-wave rewrite)', () => {
  it('a fresh v2 run\'s Stage-3 dispatch emits ONE wave manifest with one request per pending shard, each carrying real manifest check_ids + unit-id anchors + a staging checkout output path (never the v1 shape, never a root test_progress.md target)', { timeout: 45000 }, () => {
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
      const browserUnits = manifest.execution_units.filter((u) => u.kind === 'browser')
      expect(browserUnits.length).toBeGreaterThan(0)

      const wave = readWaveManifest(runDir)
      expect(Array.isArray(wave.requests)).toBe(true)
      // More than one browser-family shard exists in this fixture (Library + BIWeb) —
      // proving this is genuinely a MULTI-request wave, not a single monolithic manifest.
      expect(wave.requests.length).toBeGreaterThan(1)

      const shardIds = wave.requests.map((r) => r.shard_id)
      expect(new Set(shardIds).size).toBe(wave.requests.length) // unique per shard
      expect(shardIds.every((id) => /^[a-z]+-\d{2}$/.test(id))).toBe(true)

      const outputFiles = wave.requests.map((r) => r.dispatch.args.output_file)
      expect(new Set(outputFiles).size).toBe(outputFiles.length) // unique output paths
      for (const f of outputFiles) {
        // Staging checkout path — never the legacy root output target.
        expect(f).toContain(join('.staging', 'test_progress'))
        expect(f).not.toBe(join(runDir, 'test_progress.md'))
      }

      // Every request's prompt carries real manifest identity, not v1 shape.
      for (const req of wave.requests) {
        expect(req.dispatch.agentName).toBe('qa-test-planner')
        expect(req.dispatch.args.output_format).toBe('markdown')
        const prompt = req.dispatch.args.task
        expect(prompt).toMatch(/### [\w-]+--[\w-]+--(authoring|consumption)\b/)
        expect(prompt).toContain('**Checks:**')
        expect(prompt).not.toMatch(/## Manual Execution/) // the v1 builder's own section marker
      }

      // At least one request actually embeds a real check_id from the frozen manifest.
      const realCheckId = manifest.checks[0].check_id
      expect(wave.requests.some((r) => r.dispatch.args.task.includes(realCheckId))).toBe(true)

      // The canonical sharded progress store now exists — this is a real
      // per-shard wave, not a single-document builder.
      expect(existsSync(join(runDir, 'test_progress', 'manifest.json'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a stray review_feedback.md does not change the v2 wave dispatch (the review loop is not yet wired to rewriteRequests in this increment — runProgressPlanningStage always dispatches its normal base wave)', { timeout: 45000 }, () => {
    const feedback = '## Coverage Gate Violations (non-waivable)\n\n' +
      '- **missing_unit**: {"unit_id":"scenario-01--Library-Report--authoring"}\n'
    const runDir = seedV2RunDir('CC-V2-DISPATCH-STRAY-FEEDBACK', { reviewFeedback: feedback })
    try {
      const result = runTestPlanStage(runDir)
      const stderr = result.stderr || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)

      const wave = readWaveManifest(runDir)
      expect(wave.requests.length).toBeGreaterThan(1)
      // No request's prompt is wrapped with the rewrite-feedback framing —
      // that framing only appears when a rewriteRequest is actually passed in.
      for (const req of wave.requests) {
        expect(req.dispatch.args.task).not.toContain('## Previous Review Feedback')
      }
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Fix A1 (Task 2), step 1(a): the freeze-time seed (generateCoverageExecutionManifest)
  // writes task.scenarios directly to disk mid-call — but testPlanV2Dispatch.mjs captured
  // `task` from the in-memory `state` BEFORE that write, and hands that stale reference to
  // runProgressPlanningStage, which calls saveState at least once before this process
  // exits (either the base-wave dispatch path, spawn-signal, or the all-shards-promoted
  // completion path). A naive implementation would silently clobber the freeze-time seed
  // back to task.scenarios=[] the moment that saveState call fires. This proves the seed
  // survives the SAME process invocation that produced it, not just an isolated call to
  // generateCoverageExecutionManifest in unit-test isolation.
  it('a fresh v2 freeze seeds task.scenarios with all browser units pending, and that seed survives the stage\'s own saveState (never clobbered back to empty)', { timeout: 45000 }, () => {
    const runDir = seedV2RunDir('CC-V2-DISPATCH-SEED-SURVIVES')
    try {
      const result = runTestPlanStage(runDir)
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)

      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      const browserUnitIds = manifest.execution_units.filter((u) => u.kind === 'browser').map((u) => u.id)
      expect(browserUnitIds.length).toBeGreaterThan(0)

      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.scenarios.map((s) => s.id).sort()).toEqual([...browserUnitIds].sort())
      expect(task.scenarios.every((s) => s.status === 'pending')).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
