// skills/qa-browser-test/scripts/lib/review/coverageGate.mjs
// Slice 3 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the deterministic, non-waivable coverage-contract v2
// structural gate (runCoverageGate) and its v1/transitional whole-document
// violation handler (handleGateViolation). The sharded/canonical routing for
// this same gate (routeShardedGateViolation) lives in shardedGateRouting.mjs —
// only reached by review/reviewStage.mjs's runReview once progress.format is
// genuinely 'sharded'.
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { readJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { resetStage, saveState } from '../run-context/workflowState.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { validateProjection } from '../coverage-contract/coverageValidator.mjs'

// --- Coverage-contract v2: deterministic, non-waivable structural gate (Task 5, ADR
// 0024 decision 10). Reads the frozen manifest (if any) and, when a projection has
// been written, validates it exhaustively via coverageValidator.validateProjection.
// v1 runs have no coverage_execution_manifest.json — `gate` stays null and the
// entire review flow below is byte-for-byte the pre-Task-5 v1 behavior.
//
// Task 15's "layered gate execution order" happens by construction here, not by
// an extra explicit call: readProgressOrNull, for a canonical/sharded run, routes
// through progress-tracking/progressRepository.mjs -> progressStore.mjs's
// validateCanonicalProgress FIRST — full structural/header/manifest-owned-field
// parity against the manifest (repository duplicate/membership failures throw
// their own typed PROGRESS_* errors right there, before this function ever gets
// a `testPlanMd` string back). Only once that has already succeeded does this
// function assemble/parse the text and run the UNCHANGED, independently-rendered
// coverageValidator.validateProjection. `progress` (the full repository read,
// format included) is returned alongside `gate` so callers needing v1-vs-sharded
// routing (routeShardedGateViolation) don't need a second, redundant read.
export async function runCoverageGate(runDir) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (!manifest) return { manifest: null, gate: null, qaPlanText: null, progress: null }

  const progress = await readProgressOrNull(runDir)
  if (progress === null) return { manifest, gate: null, qaPlanText: null, progress: null }

  const parsedTestProgress = parseTestProgress(progress.assembledText)

  const qaPlanPath = join(runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = existsSync(qaPlanPath) ? await readFile(qaPlanPath, 'utf8') : ''
  const parsedSourcePlan = parseQaPlan(qaPlanText)

  const gate = validateProjection(manifest, parsedTestProgress, parsedSourcePlan)
  return { manifest, gate, qaPlanText, progress }
}

// A structural violation is never a matter of reviewer taste and is NEVER waivable —
// it always resets test_plan + review so the planner regenerates the projection to
// match the manifest exactly. This is bounded by testPlanSpawnBudget.mjs's own
// MAX_SPAWN_ATTEMPTS guard, not by review_iteration: a mechanical defect must not
// consume — or be forgiven by exhausting — the qualitative rewrite-round budget.
//
// v1 (no manifest) and the TRANSITIONAL shape (a v2 manifest whose progress has not
// yet migrated off the legacy monolith — progressRepository.mjs's documented
// coexistence case) both stay on this WHOLE-DOCUMENT reset path, UNCHANGED by Task
// 15 (see the hard rule: "V1 gate behavior must stay unchanged"). There is no
// per-shard layout to route against for either shape — a legacy monolith has no
// `progress.shards` at all. Only a genuinely canonical/sharded run (progress.format
// === 'sharded', checked by this function's caller, runReview) takes the newer
// routeShardedGateViolation path, in review/shardedGateRouting.mjs.
export async function handleGateViolation(state, opts, gate) {
  const { task, run } = state
  const detail = gate.violations.map((v) => `- **${v.kind}**: ${JSON.stringify(v.detail)}`).join('\n')
  const feedback = `## Coverage Gate Violations (non-waivable)

test_progress.md does not exactly match coverage_execution_manifest.json. This is a
structural defect, not a matter of reviewer taste — it can never be waived by any
operator choice. Regenerate the projection so every unit, check, fixture, dependency,
count, and oracle matches the manifest exactly.

${detail}
`
  await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')
  await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
    `coverage gate violation (${gate.violations.length} violation(s))`,
    'Resetting test_plan for regeneration — non-waivable structural defect.',
  ))
  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}
