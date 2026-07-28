// skills/qa-browser-test/scripts/lib/coverage-contract/manifestGeneration.mjs
// Slice 5 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: isCoverageContractV2, resolveExecutionContractForRun,
// generateCoverageExecutionManifest, and assertManifestNotStale. The
// "Coverage-contract v2: immutable manifest generation" section-overview
// comment that used to sit above these four in runStage.mjs stayed behind in
// Slice 5, then Slice 8 DELETED it once runStage.mjs was reduced to header +
// imports + main guard. Its substance survives here and in the four functions' own comments.

import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import { resolveRolloutMode, consumeExecutionContract, buildV3Manifest } from './executionContractV3.mjs'
import { assertV3ManifestIntegrity } from './v3ManifestIntegrity.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { validateFixtureCoverage } from './fixtureCoverage.mjs'
import { resolveManifestSchemaVersion } from './manifestSchemaVersion.mjs'
import { buildManifest, buildManifestLegacy } from './manifestBuilder.mjs'
import { freezeManifest, carryForwardResults } from './manifestFreeze.mjs'
import { materializeAndQuarantine } from '../unit-commit/quarantineStore.mjs'

// Pure: v2 activates whenever the source plan itself declares at least one Iterates:
// member — independent of whether Stage 2 bindings exist yet (that is a completeness
// question for validateFixtureCoverage to answer, loudly, not a v1/v2 classification
// question to answer silently).
export function isCoverageContractV2(parsedPlan) {
  return (parsedPlan?.scenarios || []).some((s) => (s.iterates || []).length > 0)
}

// I/O: generate + freeze + write coverage_execution_manifest.json for a v2 run.
// Returns the frozen manifest, or null when the run is v1 (no file written). When a
// manifest already exists on disk, returns it verbatim IF a fresh re-derivation from
// current inputs hashes identically (normal resume) — throws otherwise (stale resume,
// see assertManifestNotStale). Throws when Stage 2's fixture coverage is incomplete —
// ADR 0024 decision 3: Stage 3 cannot proceed until every declared Iterates: value has
// an exact fixture binding.
// I/O: Task 7 — the rollout gate for coverage-contract v3 (plan-constraints
// "Execution contract, scheduling, and run accounting"). Reads the rollout
// mode from `env` (default `enforce`), then — for shadow/enforce only — reads the
// run's qa_execution_contract.json sidecar plus the EXACT plan bytes and hands
// both to the pure consumption decision: absent sidecar falls back to legacy;
// a present invalid/digest-mismatched sidecar throws (fail closed). Mode `off`
// never reads the sidecar at all — that is the rollback position, and it never
// deletes artifacts.
export async function resolveExecutionContractForRun(runDir, env = process.env) {
  const mode = resolveRolloutMode(env)
  if (mode === 'off') return { mode, execute: 'legacy', contract: null, reason: 'rollout-off' }
  const contract = await readJson(join(runDir, 'context', 'qa_execution_contract.json'), null)
  const planPath = join(runDir, 'context', 'qa_plan_input.md')
  const planBytes = existsSync(planPath) ? await readFile(planPath) : null
  return consumeExecutionContract({ mode, contract, planBytes })
}

export async function generateCoverageExecutionManifest(runDir, env = process.env) {
  const qaPlanPath = join(runDir, 'context', 'qa_plan_input.md')
  if (!existsSync(qaPlanPath)) return null
  const manifestPath = join(runDir, 'coverage_execution_manifest.json')

  // Task 7 (coverage-contract v3): under `enforce`, the validated sidecar is
  // the SOLE source of the frozen manifest (version 3) — the legacy plan-
  // derived expansion below never runs. Under `shadow`, the v3 manifest is
  // built and persisted as a comparison sidecar while the legacy path keeps
  // owning execution. Under `off` (default — every existing caller), this
  // block is inert and the v1/v2 behavior below is byte-identical.
  const consumption = await resolveExecutionContractForRun(runDir, env)
  if (consumption.contract) {
    const freshV3 = buildV3Manifest(consumption.contract)
    if (consumption.execute === 'v3') {
      const existingV3 = await readJson(manifestPath, null)
      if (existingV3) {
        assertV3ManifestIntegrity(existingV3)
        assertManifestNotStale(existingV3, freshV3)
        return existingV3
      }
      await writeJsonAtomic(manifestPath, freshV3)
      return freshV3
    }
    await writeJsonAtomic(join(runDir, 'coverage_contract_shadow.json'), freshV3)
  }

  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)
  const existing = await readJson(manifestPath, null)

  // ADR 0024 decision 1/12, extended (P1 #374): a v1 classification must be checked
  // against what is already frozen on disk BEFORE returning. Returning null here while a
  // v2 manifest exists silently downgrades the run to v1 — every coverage artifact
  // derived from that manifest stays on disk and in use while no longer matching its
  // source plan. Fail closed instead; only the operator may resolve the contradiction.
  if (!isCoverageContractV2(parsedPlan)) {
    if (existing?.coverage_contract_version === 2) {
      throw new Error(
        'coverage_execution_manifest: source plan downgraded from v2 to v1 while a frozen ' +
        'v2 manifest exists; start a fresh run dir or explicitly regenerate the coverage artifacts'
      )
    }
    return null
  }
  const objectsToCreate = await readObjectsManifest(runDir)

  const coverage = validateFixtureCoverage(parsedPlan, objectsToCreate)
  if (!coverage.ok) {
    throw new Error(
      `coverage_execution_manifest: fixture coverage incomplete before Stage 3 — ` +
      `${coverage.missing.length} missing, ${coverage.dangling.length} dangling declared value(s). ` +
      `Stage 2 must bind every Iterates: value to a fixture before test_plan runs.`
    )
  }

  const envBuildIdentity = await readJson(join(runDir, 'context', 'environment.json'), {})
  const policy = await readJson(join(runDir, 'coverage_policy.json'), {})
  const buildArgs = { parsedPlan, objectsToCreate, envBuildIdentity, policy, contractVersion: 2 }

  // Fix A3 part 1 (Task 6): a resume must re-derive its comparison manifest with
  // whichever builder produced what is ALREADY on disk, not unconditionally with
  // whatever builder is current. `buildManifest` gains `manifest_schema_version: 2`
  // and any future schema-shape change (e.g. Task 7's tagged-union checks) lands
  // there; `buildManifestLegacy` is a frozen-in-time re-export of today's exact
  // output. Every manifest ever frozen before this task carries no
  // `manifest_schema_version` field at all — resolveManifestSchemaVersion resolves
  // that absence to v1 — so it re-derives through buildManifestLegacy forever and
  // never spuriously hash-mismatches just because buildManifest's shape moved on.
  if (existing) {
    const rebuild = resolveManifestSchemaVersion(existing) === 1 ? buildManifestLegacy : buildManifest
    const freshlyDerived = freezeManifest(rebuild(buildArgs))
    assertManifestNotStale(existing, freshlyDerived)
    return existing
  }

  // No existing manifest on disk: this is a brand-new freeze, always through the
  // CURRENT builder — Task 6 adds no path that freezes a new legacy-shaped manifest.
  const frozen = freezeManifest(buildManifest(buildArgs))

  // No check journal exists yet at the Stage-3 boundary (Task 6 owns it) — an empty
  // priorResults input is the correct default for a fresh manifest's first freeze.
  const carried = carryForwardResults(frozen, [])

  // The persisted manifest must contain ONLY the fields freezeManifest sealed into
  // content_hash — carried_results is computed separately and is NOT part of the
  // hashed content, so it must never ride along on the same JSON object (a
  // downstream re-hash of the file would otherwise disagree with content_hash and
  // read as tampering). Carry-forward results live in their own sibling file,
  // written only when there is something to carry. Both writes go through the atomic
  // write-temp-then-rename helper (lib/json-io.mjs) — the rest of the coverage-contract
  // feature (atomicUnitCommit.mjs) already uses it — so a crash/SIGKILL mid-write can
  // never truncate this content-addressed source-of-truth file.
  await writeJsonAtomic(manifestPath, frozen)
  if (carried.length > 0) {
    await writeJsonAtomic(join(runDir, 'carried_results.json'), carried)
  }

  // Fix A1 (Task 2): the instant a NEW manifest freezes, seed task.scenarios with one
  // pending entry per browser execution unit — establishing the projection's identity
  // up front rather than letting it drift in later from whatever test_progress.md
  // happens to parse. A no-op when task.json does not exist yet (never conjures one
  // into existence); a resume (the `existing` branch above) never re-enters this path.
  // materializeAndQuarantine (review follow-up, Task 2 — shared materialize+quarantine
  // I/O helper) is the only place that reads/writes task.json around the freeze. Extras
  // (an id the fresh manifest does not own, e.g. carried over from a prior plan
  // revision) are quarantined rather than silently dropped. No parsed test_progress.md
  // exists yet at freeze time, so no `knownStatuses` is passed here.
  const taskPath = join(runDir, 'task.json')
  const existingTask = await readJson(taskPath, null)
  if (existingTask) {
    const { scenarios: seededScenarios } = await materializeAndQuarantine({
      runDir, manifest: frozen, scenarios: existingTask.scenarios || [],
    })
    await writeJsonAtomic(taskPath, { ...existingTask, scenarios: seededScenarios, updated_at: nowIso() })
  }

  return frozen
}

// Pure: ADR 0024 decision 1/12 — a source/fixture change must create a new manifest
// revision, never silently reuse a stale one. `existingManifest` is what's on disk;
// `freshlyDerivedManifest` is what buildManifest+freezeManifest produce RIGHT NOW from
// the current source plan + Stage-2 bindings + env/policy inputs. A content_hash match
// means nothing has changed since the manifest was frozen — the normal-resume case,
// silent and side-effect-free (the caller returns the existing file untouched). A
// mismatch means the plan/fixtures moved out from under an existing run dir: fail loud
// rather than either reusing the stale manifest (a newly-declared master coordinate
// would get no check) or silently overwriting it (destroys the prior revision's
// content-addressed identity out from under any check journal that still names it).
function assertManifestNotStale(existingManifest, freshlyDerivedManifest) {
  if (existingManifest.content_hash === freshlyDerivedManifest.content_hash) return
  throw new Error(
    `coverage_execution_manifest: stale manifest — the source plan and/or Stage-2 fixture ` +
    `bindings changed since coverage_execution_manifest.json was frozen ` +
    `(on-disk content_hash ${existingManifest.content_hash} != freshly-derived ` +
    `${freshlyDerivedManifest.content_hash}). Refusing to silently reuse the stale manifest ` +
    `or overwrite it in place. Start a fresh run dir for the updated plan, or explicitly ` +
    `regenerate the manifest (delete coverage_execution_manifest.json and carried_results.json, ` +
    `if present, from this run dir) before resuming.`
  )
}
