// skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs
// Slice 2 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the Stage 5 (object_creation) driver plus its three
// private helpers. All four are genuinely object-creation's own stage logic —
// unlike the other findings/zero-finding helpers that used to sit nearby in
// runStage.mjs (buildFindingsSectionForReport, hasAnyScenarioResult,
// findJustCompletedZeroFindingsScenario), which serve runFinalReport and
// runExecution and stayed behind (see unit-commit/findingsSummary.mjs).
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { saveState, beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { buildStandaloneFileCreatorRequest } from './standaloneFileCreatorBuilder.mjs'
import { buildObjectCreatorRequest } from './objectCreatorBuilder.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { readJson, writeJson, fileExists, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { mergeProfileWithOverrides } from '../environment/profileRegistry.mjs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { incompleteObjectsAtHandoff, partialObjectsComponentGaps, readObjectsManifest, updateObjectStatus } from './objectsManifest.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { assertObjectsFreshForV3, reconcileObjectsToCreate, everyReferencedObjectDemoted } from '../coverage-contract/v3ObjectReconcile.mjs'
import { hasFailedComponent } from './componentReadiness.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'

// Stage-5 handoff completeness guard. Emits a non-silent console.warn listing any objects
// left in a NON-terminal status (not created/partial/failed) — catches pending, in_progress,
// and off-enum values like 'planned' that the created-flag filter may have missed before the
// final report. WARNING only: partial/failed objects are legitimate terminal states and are
// NOT flagged. Works for both legacy and sub-object-v1 (matrix) manifests.
function warnIncompleteObjectsAtHandoff(objectsManifest) {
  const incomplete = incompleteObjectsAtHandoff(objectsManifest)
  if (incomplete.length > 0) {
    const summary = incomplete
      .map((o) => `"${o.name ?? o.id}" (status: ${o.status ?? 'unknown'})`)
      .join(', ')
    console.warn(
      `[object_creation:handoff] ${incomplete.length} object(s) left in non-terminal status at Stage-5 handoff: ${summary}. ` +
      `These were not reached by the executor — verify they were built or mark them failed.`
    )
  }

  // Checklist 2 / Task 6 (fix A4): 'partial' is terminal (never flagged above), but that
  // hides WHICH component(s) kept the object out of 'created' — surface those explicitly
  // (partialObjectsComponentGaps, left unwired by C2.4) so a handoff reader never has to
  // open every partial object's components[] by hand to find the retryable gap.
  const gaps = partialObjectsComponentGaps(objectsManifest)
  if (gaps.length > 0) {
    const summary = gaps
      .map((g) => `"${g.id}" (failed component(s): ${g.failed_component_ids.join(', ')})`)
      .join(', ')
    console.warn(
      `[object_creation:handoff] ${gaps.length} partial object(s) have unverified/failed component(s) at Stage-5 handoff: ${summary}. ` +
      `Re-run Stage 5 to retry the failed component(s) (up to ${MAX_SPAWN_ATTEMPTS} attempts), or accept the partial result.`
    )
  }
}

// Pure: Stage 3.5's env_info-merge transform — folds each strategy object's
// snapshot-resolved profile (+ per-object creation_profile_overrides) into
// env_info. An entry whose profile name has no match in the snapshot is
// returned unchanged (never invents a profile). Task 8c: this is now handed
// to updateObjectStatus as a real transform (repository-native
// read-transform-write) instead of the previous read-merge-then-raw-overwrite,
// so the SAME merge logic runs whether the store is canonical or (a genuine,
// non-no-op) legacy mutation attempt — see runObjectCreation below for the
// no-op guard that decides whether to call it at all.
function mergeProfilesTransform(snapshot, runDefault) {
  return (current) => ({
    ...current,
    strategy_objects: (current.strategy_objects || []).map((obj) => {
      const profileName = obj.creation_profile || runDefault || 'default'
      const profile = snapshot.profiles[profileName]
      if (!profile) return obj
      const envInfo = mergeProfileWithOverrides(profile, obj.creation_profile_overrides)
      return { ...obj, env_info: envInfo }
    }),
  })
}

export async function runObjectCreation(state, opts) {
  const { task, run } = state
  if (task.stages.object_creation.status === 'completed' || task.stages.object_creation.status === 'skipped') {
    return state
  }

  // Read the objects manifest — if it doesn't exist or is empty, skip
  let objectsToCreate = await readObjectsManifest(opts.runDir)
  if (!objectsToCreate) {
    const { task: updatedTask, run: updatedRun } = await finishStageWithEvent(task, run, 'object_creation', {
      runDir: opts.runDir,
      status: 'skipped',
      skipped_reason: 'objects_to_create.json not found',
    })
    return { ...state, task: updatedTask, run: updatedRun }
  }

  // --- Matrix (sub-object-v1) per-page build path ---
  {
    const { isSubObjectV1, parseMatrix, pageBuildUnits } = await import('../test-plan/subObjectV1.mjs')
    if (isSubObjectV1(objectsToCreate)) {
      const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'object_creation' })
      const model = parseMatrix(objectsToCreate)
      const headless = task.flags?.headless ?? true
      const units = pageBuildUnits(model)
      // F6: zero-object pages are treated as done (objects.length === 0 → no work to do → skip).
      const pageDone = (u) => u.objects.length === 0 || u.objects.every((o) => o.created === true)
      const pendingUnits = units.filter((u) => !pageDone(u))

      if (pendingUnits.length === 0) {
        const anyCreated = units.some((u) => u.objects.some((o) => o.created === true))
        // Handoff completeness guard (see warnIncompleteObjectsAtHandoff). Only on completion.
        // The matrix path returns here before the legacy guard, so the check must run here too —
        // matrix manifests carry off-enum statuses like 'planned' that leak the same way.
        if (anyCreated) warnIncompleteObjectsAtHandoff(objectsToCreate)
        const status = anyCreated ? 'completed' : 'skipped'
        const finishOpts = anyCreated
          ? { runDir: opts.runDir, status }
          : { runDir: opts.runDir, status, skipped_reason: 'No pending pages in matrix objects_to_create.json' }
        const { task: t, run: r } = await finishStageWithEvent(task, run, 'object_creation', finishOpts)
        return { ...state, task: t, run: r }
      }

      const { buildPageBuilderRequest } = await import('../object-provisioning/objectCreatorBuilder.mjs')
      const requests = pendingUnits.map((u, i) => buildPageBuilderRequest(u, model, opts.runDir, i, { strategyTestRunDir, headless }))
      const manifest = {
        orchestrator_preamble: buildPreamble({ runDir: strategyTestRunDir }),
        requests,
        schema: 'sub-object-v1',
        pending_pages: pendingUnits.map((u) => ({ page_id: u.pageId, label: u.label, chapter: u.chapter, object_ids: u.objects.map((o) => o.id) })),
      }
      const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
      assertRequiredEnv(manifest, process.env)
      await writeJson(manifestPath, manifest)
      const { task: t, run: r } = await beginStageWithEvent(task, run, 'object_creation', { runDir: opts.runDir })
      await saveState({ ...state, task: t, run: r })
      throw spawnSignal(manifestPath)
    }
  }
  // --- end matrix path; legacy path continues below ---

  // Stage 3.5 snapshot merge — pre-fill env_info from profile+overrides.
  // Safe no-op if snapshot absent (legacy run or no profiles needed).
  //
  // Task 8c (gap-fix): extractProfilesNeeded synthesizes a 'default' profile
  // for any strategy object lacking creation_profile, so profiles_snapshot.json
  // exists for EVERY run with >=1 strategy object — meaning the old
  // `mergedObjs.length > 0` guard (really just `strategyObjs.length > 0`) fired
  // on every non-matrix run with objects to create, unconditionally calling
  // the raw legacy writer. On a canonical run that wrote a legacy monolith
  // beside the canonical directory, permanently bricking it
  // (OBJECTS_LAYOUT_AMBIGUOUS on every future read) — this blocked EVERY
  // canonical non-matrix run with >=1 object, not merely a latent edge case.
  //
  // Fix: route through updateObjectStatus (repository-native, self-locking —
  // this function holds no commit lock) with a real transform, but only when
  // the merge is a genuine no-op guard first (mirrors reconciler.mjs's
  // needsLegacyStatusUpdate): compute the merge locally and compare — a
  // no-op (nothing resolves to a known profile) never calls updateObjectStatus
  // at all, so an untouched LEGACY run stays readable through this stage. A
  // legacy run that DOES need a real merge still fails closed with
  // OBJECTS_MIGRATION_REQUIRED, exactly per plan-shared-context.md Global
  // Constraints ("Any workflow that would mutate a legacy artifact must
  // require explicit migration"). Missing/OBJECTS_MISSING falls back to the
  // originally-read (unmerged) value — updateObjectStatus already resolves
  // that to null rather than throwing.
  const snapshotPath = join(opts.runDir, 'profiles_snapshot.json')
  if (await fileExists(snapshotPath)) {
    const snapshot = await readJson(snapshotPath, { profiles: {}, default_profile: null })
    const transform = mergeProfilesTransform(snapshot, snapshot.default_profile)
    const merged = transform(objectsToCreate)
    if (JSON.stringify(merged.strategy_objects) !== JSON.stringify(objectsToCreate.strategy_objects)) {
      const updated = await updateObjectStatus(opts.runDir, transform)
      objectsToCreate = updated ?? objectsToCreate
    }
  }

  // BCIN-8194 Phase 3a Step 3: v3 freshness gate + reconcile, before computing pending lists.
  // A v3 run's objects_to_create (Stage 2 / dependency_classification output) must be stamped
  // with the SAME plan revision the frozen manifest was built from (Task 1's
  // source_plan_sha256 stamp vs. the manifest's plan_sha256) — assertObjectsFreshForV3 throws
  // typed OBJECTS_TO_CREATE_STALE, uncaught, when it is not (fail closed: blocks Stage 5
  // entirely rather than dispatching against a plan that moved out from under Stage 2). A
  // v1/v2 manifest (or none — e.g. run pre-dates v3, or is still mid Stage 3) makes both
  // assertObjectsFreshForV3 and reconcileObjectsToCreate no-ops (see v3ObjectReconcile.mjs).
  const frozenManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (frozenManifest?.coverage_contract_version === 3) {
    assertObjectsFreshForV3({ objectsToCreate, manifest: frozenManifest })
    const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
    const qaPlanText = existsSync(qaPlanPath) ? await readFile(qaPlanPath, 'utf8') : ''
    const parsedPlan = parseQaPlan(qaPlanText)
    const reconciled = reconcileObjectsToCreate({ objectsToCreate, manifest: frozenManifest, parsedPlan })
    // Unlike the profiles-merge block above, reconcileObjectsToCreate ALWAYS returns a NEW
    // top-level object for a v3 manifest (it spreads strategy_objects/standalone_files
    // through .map() unconditionally, even when no individual entry's status actually
    // changed) — verified against v3ObjectReconcile.mjs and its tests. A bare `reconciled !==
    // objectsToCreate` would therefore be true on every v3 entry into this stage, forcing an
    // unnecessary commit-lock write on every resume. Compare by value instead, matching the
    // sibling block's own JSON.stringify style.
    if (JSON.stringify(reconciled) !== JSON.stringify(objectsToCreate)) {
      const transform = (current) => reconcileObjectsToCreate({ objectsToCreate: current, manifest: frozenManifest, parsedPlan })
      const updated = await updateObjectStatus(opts.runDir, transform)
      objectsToCreate = updated ?? reconciled
      // Safety net: if every referencing iteration binding's object got marked out_of_scope in
      // this reconcile call, log a diagnostic. This is the "mass-descope" case where the entire
      // iteration_fixture_bindings set becomes unreachable against the plan/manifest crosswalk —
      // worth a human look before trusting the run's Stage 5 outcome as clean (Fix E).
      if (everyReferencedObjectDemoted(objectsToCreate)) {
        await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
          'v3 reconcile marked every fixture-bound object out_of_scope in this run — the entire ' +
          'iteration_fixture_bindings set is unreachable against the current plan/manifest crosswalk.',
          'This is unusual and worth a human look before trusting this run\'s Stage 5 outcome as ' +
          'genuinely clean — verify the plan/manifest are actually in sync (not a reconcile defect) ' +
          'before proceeding.'))
      }
    }
  }

  // Per-object attempt count, from events.jsonl `object_start` events (one per real
  // dispatch — markUnitDispatched/runStageMarkDispatched.mjs) — mirrors the execution
  // stage's scenario-side attemptCount (eligibilityInputs.mjs's buildEligibilityInputs). Checklist 2 / Task 6
  // (fix A4): a component-scoped retry needs this to gate its own 3-attempt budget, and
  // objectGenerationFor threads a REAL, strictly-increasing generation into each dispatch so
  // the retry's own object_start never collides with a prior attempt's idempotency key
  // (eventsLogger.mjs) — see buildObjectCreatorRequest's `generation` field.
  const objectEvents = await readEvents(opts.runDir)
  const objectAttemptCount = (name) => objectEvents.filter(
    (e) => e.kind === 'object_start' && e.stage === 'object_creation' && e.object_name === name,
  ).length
  const objectGenerationFor = (name) => objectAttemptCount(name) + 1

  // Per-unit rework: status enum is the source of truth. Treat the legacy
  // boolean `created: true` as equivalent to status='created' for backward compat
  // with fixtures and runs that pre-date the manifest status migration.
  const TERMINAL_STATUSES = new Set(['created', 'partial', 'failed', 'out_of_scope'])
  // Checklist 2 / Task 6 (fix A4): a partial/failed entry whose authoritative components[]
  // carries at least one validated 'failed' component is RETRYABLE — up to the same
  // MAX_SPAWN_ATTEMPTS object_start budget scenarios already use — instead of permanently
  // terminal (today's blanket `failed`/`partial` ∈ TERMINAL_STATUSES treatment). A
  // component-less partial/failed entry (no components[] at all — the pre-component-aware
  // shape, or a legacy/adapter entry) stays terminal: the regression pin for every run that
  // predates component-scoped retry. A fully-`created` entry never satisfies
  // hasFailedComponent by construction (deriveStatusFromComponents only derives 'created'
  // when every component is 'ready'), so it is never re-dispatched either.
  const isRetryableComponentFailure = (e) =>
    (e.status === 'partial' || e.status === 'failed')
    && hasFailedComponent(e)
    && objectAttemptCount(e.name) < MAX_SPAWN_ATTEMPTS
  const isPending = (e) => (!TERMINAL_STATUSES.has(e.status) && e.created !== true) || isRetryableComponentFailure(e)
  const standaloneFiles = (objectsToCreate.standalone_files || []).filter(isPending)
  const strategyObjects = (objectsToCreate.strategy_objects || []).filter(isPending)

  if (standaloneFiles.length === 0 && strategyObjects.length === 0) {
    // Distinguish "all items already done" (re-entry → completed) from
    // "nothing was ever pending" (first entry → skipped). The created flag is the signal.
    const allItems = [
      ...(objectsToCreate.standalone_files || []),
      ...(objectsToCreate.strategy_objects || []),
    ]
    const anyCreated = allItems.some(o => o.status === 'created' || o.status === 'partial' || o.status === 'failed' || o.status === 'out_of_scope' || o.created === true)
    if (anyCreated && process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS === '1') {
      const zeroEntries = await collectZeroFindingObjectEntries(opts.runDir, allItems)
      if (zeroEntries.length > 0) {
        const fpManifest = {
          type: 'findings_prompt',
          scope: 'stage_5_objects',
          items: zeroEntries.map(e => ({
            object_name: e.object_name,
            result_path: e.object_result_path ?? null,
            object_result_path: e.object_result_path ?? null,
          })),
        }
        const fpManifestPath = join(opts.runDir, 'spawn_manifest_findings_prompt_objects.json')
        await writeJson(fpManifestPath, fpManifest)
        throw spawnSignal(fpManifestPath)
      }
    }
    // Handoff completeness guard (see warnIncompleteObjectsAtHandoff). Only on completion.
    if (anyCreated) warnIncompleteObjectsAtHandoff(objectsToCreate)

    const status = anyCreated ? 'completed' : 'skipped'
    const finishOpts = anyCreated
      ? { runDir: opts.runDir, status }
      : { runDir: opts.runDir, status, skipped_reason: 'No pending items in objects_to_create.json' }
    const { task: updatedTask, run: updatedRun } = await finishStageWithEvent(task, run, 'object_creation', finishOpts)
    return { ...state, task: updatedTask, run: updatedRun }
  }

  // Build spawn manifest listing pending items for the orchestrator
  // The orchestrator (main Claude session) reads this manifest and handles:
  // 1. AskUserQuestion for approval
  // 2. AskUserQuestion for env_info on each strategy object
  // 3. Spawning qa-standalone-file-creator subagents for files
  // 4. Driving browser directly for strategy objects
  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'object_creation' })
  const standaloneRequests = standaloneFiles.map(
    (f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i, { strategyTestRunDir })
  )
  const objectHeadless = task.flags?.headless ?? true
  const objectRequests = strategyObjects.map(
    (o, i) => buildObjectCreatorRequest(o, opts.runDir, i, {
      strategyTestRunDir, headless: objectHeadless, generation: objectGenerationFor(o.name),
    })
  )

  const orchestratorPreamble = buildPreamble({ runDir: strategyTestRunDir })

  const manifest = {
    orchestrator_preamble: orchestratorPreamble,
    requests: [...standaloneRequests, ...objectRequests],
    // backward-compat legacy fields
    pending_standalone_files: standaloneFiles.map(f => ({
      name: f.name,
      target_path: f.target_path,
      format: f.format,
      creation_spec: f.creation_spec,
      when_to_use: f.when_to_use,
      scenarios: f.scenarios,
    })),
    pending_strategy_objects: strategyObjects.map(o => ({
      name: o.name,
      object_type: o.object_type,
      target_location: o.target_location,
      when_to_use: o.when_to_use,
      creation_steps: o.creation_steps,
      scenarios: o.scenarios,
    })),
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
  assertRequiredEnv(manifest, process.env)
  await writeJson(manifestPath, manifest)

  // Write a standalone-only manifest so usageEstimator can locate standalone prompts
  // by searching the 'spawn_manifest_standalone' prefix (see usageEstimator.mjs).
  if (standaloneRequests.length > 0) {
    const standaloneManifestPath = join(opts.runDir, 'spawn_manifest_standalone_files.json')
    await writeJson(standaloneManifestPath, { requests: standaloneRequests })
  }

  // Per-item tracking is now handled by reconcileFromDisk (per-unit rework):
  // it derives items_total/items_completed/items_pending from objects_to_create.json
  // status fields whenever the orchestrator commits a unit via write-object-meta.
  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'object_creation', { runDir: opts.runDir })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}

async function collectZeroFindingObjectEntries(runDir, allItems) {
  const out = []
  for (const item of allItems) {
    // Per-unit rework: meta lives at objects/<name>/meta.json. Fall back to legacy.
    const newMeta = await readJson(join(runDir, 'objects', item.name, 'meta.json'), null)
    const legacyMeta = newMeta ? null : await readJson(join(runDir, `object_meta_${item.name}.json`), null)
    const meta = newMeta || legacyMeta
    if (!meta) continue
    if (meta.findings_captured === 0 && meta.nothing_durable !== true) {
      const resultPath = meta.result_path
        ? join(runDir, meta.result_path)
        : (meta.object_result_path ?? null)
      out.push({ object_name: item.name, object_result_path: resultPath })
    }
  }
  return out
}
