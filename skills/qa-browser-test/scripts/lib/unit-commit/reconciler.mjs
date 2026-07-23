import { access, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import { readEvents, appendEvent } from './eventsLogger.mjs'
import { readObjectsManifest, updateObjectStatus, updateObjectStatusLocked, updateEntryStatus, summarizeStatus, isValidStatus } from '../object-provisioning/objectsManifest.mjs'
import { assertSafeUnitName } from './unitContainer.mjs'
import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { manifestBrowserUnits } from '../coverage-contract/manifestReconcile.mjs'
import { assertManifestReadable, hasDeclaredV2Signal } from '../coverage-contract/v2ManifestGuard.mjs'
import { persistQuarantinedScenarios, materializeAndQuarantine } from './quarantineStore.mjs'

const LEGACY_LAYOUT = /^(object_result_|object_meta_|scenario_result_|scenario_meta_).+\.json$/

async function listLegacyArtefacts(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  return entries.filter(e => LEGACY_LAYOUT.test(e))
}

async function listObjectResults(runDir) {
  const objectsRoot = join(runDir, 'objects')
  const dirs = await readdir(objectsRoot).catch(() => [])
  const out = []
  for (const name of dirs) {
    try { assertSafeUnitName(name, 'objectDir') } catch { continue }
    const result = await readJson(join(objectsRoot, name, 'result.json'), null)
    if (result) out.push({ name, result })
  }
  return out
}

async function listScenarioResults(runDir) {
  const scenariosRoot = join(runDir, 'scenarios')
  const dirs = await readdir(scenariosRoot).catch(() => [])
  const out = []
  for (const id of dirs) {
    try { assertSafeUnitName(id, 'scenarioDir') } catch { continue }
    const result = await readJson(join(scenariosRoot, id, 'result.json'), null)
    if (result) out.push({ id, result })
  }
  return out
}

async function fileExists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

function standaloneTargetPath(entry) {
  return entry.target_path || `test-data/${entry.name}`
}

async function listStandaloneResults(runDir, manifest) {
  const files = manifest?.standalone_files || []
  const out = []
  for (const entry of files) {
    const target_path = standaloneTargetPath(entry)
    if (await fileExists(join(runDir, target_path))) out.push({ name: entry.name, target_path })
  }
  return out
}

function eventExists(events, kind, id) {
  return events.some(e => e.kind === kind && e.id === id)
}

// Pure: build the transform for a sub-object-v1 (matrix) manifest — folds
// per-page object_creation results into per-object status updates.
//
// Checklist 2 / Task 2 review (fix A4, finding 4) — SEAM for Task 4 ("Reconciler transforms
// become component-aware"): this transform reads ONLY `objResult.status`/`objResult.errors` —
// it never looks at `objResult.components` at all, even though atomicUnitCommit.mjs's
// checkComponentAwareResult (same checklist, Task 2) now validates per-object `components[]` on
// this exact matrix shape before commit. Two concrete gaps Task 4 must close here:
//   (a) `objResult.components` is silently DROPPED — the manifest entry this function writes
//       never gets a `components` field, even when the per-page result carried fully-validated
//       component evidence for that object (contrast atomicUnitCommit.mjs's own manifest write,
//       which DOES pass `components` through for the flat/single-object shape).
//   (b) there is no component-aware status derivation here at all — a component-aware object
//       result that (validly, per the Task 2 schema) OMITS its own top-level `status` falls
//       through to this function's `isValidStatus(...) ? ... : 'created'` fallback, which
//       defaults an unrecognized/absent status to 'created' (not even 'partial' — see the
//       legacy transform's note below for the sibling behavior on the non-matrix path).
function matrixStatusTransform(objectResults) {
  return (current) => {
    let next = current
    for (const { name: pageId, result } of objectResults) {
      // F8: guard against result.objects being present but non-array
      for (const objResult of (Array.isArray(result.objects) ? result.objects : [])) {
        const status = isValidStatus(objResult.status) ? objResult.status : 'created'
        next = updateEntryStatus(next, objResult.id, {
          status,
          // F3: only mark created:true for status='created'; partial/failed keep created:false
          // so the page is re-dispatched on resume.
          created: status === 'created',
          errors: objResult.errors || [],
          result_path: `objects/${pageId}/result.json`,
          last_attempt_at: result.completed_at ?? result.started_at ?? null,
        })
      }
    }
    return next
  }
}

// Pure: whether the legacy-shaped reconcile transform would touch anything
// at all — no new object results, no new standalone results, and no
// in-flight object_start event lacking a completion. Ties into Task 8b:
// reconcile-on-entry (runStage.mjs) calls reconcileFromDisk unconditionally
// on EVERY CLI invocation, for every stage, whether or not anything about
// objects changed. Without this guard a run whose only objects artifact is
// a legacy monolith would hit updateObjectStatus's OBJECTS_MIGRATION_REQUIRED
// fail-closed check on EVERY invocation — even ones with nothing new to
// reconcile — rather than only when reconcile has a genuine mutation to
// apply. A run that DOES have something new to fold in still goes through
// updateStatus and still fails closed on a legacy monolith, exactly as
// required.
function needsLegacyStatusUpdate({ objectResults, standaloneResults, events }) {
  if (objectResults.length > 0 || standaloneResults.length > 0) return true
  const completedObjectIds = new Set([
    ...objectResults.map((r) => r.name),
    ...standaloneResults.map((r) => r.name),
  ])
  return events.some((e) => e.kind === 'object_start' && !completedObjectIds.has(e.id))
}

// Pure: build the transform for a legacy-shaped manifest (strategy_objects +
// standalone_files) — folds object results, standalone file presence, and
// in-flight object_start events (no matching completion yet) into status
// updates.
//
// Checklist 2 / Task 2 review (fix A4, finding 4) — SEAM for Task 4 ("Reconciler transforms
// become component-aware"): `isValidStatus(result.status) ? result.status : 'partial'` below
// reads ONLY the legacy top-level `result.status`. A component-aware result (`result.components`
// is an array — validated pre-commit by atomicUnitCommit.mjs's checkComponentAwareResult, same
// checklist Task 2) is explicitly ALLOWED to omit that top-level `status` entirely — its status
// is meant to be DERIVED from `components[]` instead (deriveObjectStatus,
// componentReadiness.mjs). Today this function has no notion of that: an omitted top-level
// status is indistinguishable from a garbage one and always falls back to 'partial' here — so a
// component-aware object whose commit-time-derived status was 'created' (every component ready)
// gets silently downgraded back to 'partial' by THIS SAME reconcile pass, which
// commitUnitLocked calls at the end of every commit (see atomicUnitCommit.mjs). Task 4 must
// read `result.components` here (when present) and call deriveObjectStatus itself before
// falling back to 'partial', mirroring what checkComponentAwareResult already does at commit
// time. (This has no effect on a result that also supplies an AGREEING top-level `status` — the
// two paths coincide whenever the creator writes both.)
function legacyStatusTransform({ objectResults, standaloneResults, events }) {
  const completedObjectIds = new Set([
    ...objectResults.map((r) => r.name),
    ...standaloneResults.map((r) => r.name),
  ])
  return (current) => {
    let next = current
    for (const { name, result } of objectResults) {
      // D4: an invalid status must NOT be reconciled as a success. Fall back
      // to 'partial' (a legal terminal-but-incomplete status) rather than
      // 'created', so garbage never counts as "created cleanly".
      const status = isValidStatus(result.status) ? result.status : 'partial'
      const endEvent = events.find(e => e.kind === 'object_end' && e.id === name)
      next = updateEntryStatus(next, name, {
        status,
        // Only status==='created' means the object is done; partial/failed/invalid keep
        // created:false so the item is re-dispatched on resume (mirrors the matrix path).
        created: status === 'created',
        errors: result.errors || [],
        result_path: `objects/${name}/result.json`,
        last_attempt_at: result.completed_at ?? result.started_at ?? null,
        attempts: endEvent?.attempt ?? 1,
      })
    }
    for (const { name, target_path } of standaloneResults) {
      const startEvent = events.find(e => e.kind === 'object_start' && e.id === name)
      const endEvent = events.find(e => e.kind === 'object_end' && e.id === name)
      next = updateEntryStatus(next, name, {
        status: 'created',
        created: true,
        errors: [],
        result_path: target_path,
        usage_path: `${target_path}.usage.json`,
        last_attempt_at: endEvent?.timestamp ?? startEvent?.timestamp ?? null,
        attempts: endEvent?.attempt ?? startEvent?.attempt ?? 1,
      })
    }
    for (const event of events) {
      if (event.kind !== 'object_start') continue
      if (completedObjectIds.has(event.id)) continue
      next = updateEntryStatus(next, event.id, { status: 'in_progress' })
    }
    return next
  }
}

export async function reconcileFromDisk(runDir, { locked = false } = {}) {
  const legacy = await listLegacyArtefacts(runDir)
  if (legacy.length > 0) {
    throw new Error(
      `LEGACY_LAYOUT: ${legacy.length} pre-2026-05 artefact(s) at run-dir root (e.g. ${legacy[0]}). ` +
      `This run is not resumable under the per-unit rework. Re-run from --qa-plan or move the run dir aside and start fresh.`
    )
  }

  const events = await readEvents(runDir)
  const objectResults = await listObjectResults(runDir)
  const scenarioResults = await listScenarioResults(runDir)

  // Fix A2 (part 2, controller-directed): fail closed before any mutation
  // below (object-status writes, event appends, the task.json scenario
  // fold). A v2-shaped scenario identity — already tracked in task.json's
  // scenarios, or among on-disk scenarios/<id>/result.json ids — without a
  // readable frozen manifest must not silently reconcile through this
  // recovery path either. Scoped to scenario identities only (this module
  // has no notion of test_progress.md or its marker); gated behind an early
  // presence check so a fresh v2 run before Stage 6 dispatch (task.scenarios
  // still empty, no scenario results on disk yet) never fires this — there
  // is no v2 identity yet to protect.
  const taskForV2Guard = await readJson(join(runDir, 'task.json'), null)
  const guardScenarioIds = [
    ...(taskForV2Guard?.scenarios || []).map((s) => s.id),
    ...scenarioResults.map((r) => r.id),
  ]
  const v2Signal = hasDeclaredV2Signal({ scenarioIds: guardScenarioIds })
  if (v2Signal) {
    const manifestForV2Guard = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    assertManifestReadable({ signal: v2Signal, manifest: manifestForV2Guard, hint: `runDir=${runDir}` })
  }

  // Task 8b: routed through updateObjectStatus(Locked) rather than the old
  // unconditional writeObjectsManifest — `locked` selects the variant that
  // matches whether THIS call already holds the commit lock (mirrors
  // eventsLogger.mjs's appendEvent convention just above). The sole
  // production caller inside the lock is atomicUnitCommit.mjs's
  // commitUnitLocked (reconcileFromDisk(runDir, { locked: true })); every
  // other caller (runStage.mjs, runStageSubCommands.mjs, showStatus.mjs)
  // calls with the default locked:false and now correctly acquires the lock
  // itself — fixing this module's pre-existing unlocked manifest write.
  const updateStatus = locked ? updateObjectStatusLocked : updateObjectStatus

  let manifest = await readObjectsManifest(runDir)
  if (manifest && isSubObjectV1(manifest)) {
    // Nothing to reconcile → skip the update call entirely rather than
    // attempting (and, on a legacy monolith, failing) a no-op mutation.
    if (objectResults.length > 0) {
      manifest = await updateStatus(runDir, matrixStatusTransform(objectResults))
    }
    // matrix runs do not use the legacy standalone_files path; fall through to the
    // shared events/task reconcile below using summarizeStatus (already matrix-aware).
  } else if (manifest) {
    const standaloneResults = await listStandaloneResults(runDir, manifest)
    if (needsLegacyStatusUpdate({ objectResults, standaloneResults, events })) {
      manifest = await updateStatus(runDir, legacyStatusTransform({ objectResults, standaloneResults, events }))
    }

    for (const { name } of standaloneResults) {
      if (eventExists(events, 'object_end', name)) continue
      const startEvent = events.find(e => e.kind === 'object_start' && e.id === name)
      await appendEvent(runDir, {
        kind: 'object_end',
        stage: 'object_creation',
        attempt: startEvent?.attempt ?? 1,
        id: name,
        object_name: name,
        status: 'created',
        timestamp: nowIso(),
        reconciled: true,
      }, { locked })
    }
  }

  for (const { name, result } of objectResults) {
    if (eventExists(events, 'object_end', name)) continue
    await appendEvent(runDir, {
      kind: 'object_end',
      stage: 'object_creation',
      attempt: 1,
      id: name,
      object_name: name,
      status: result.status || 'created',
      timestamp: result.completed_at ?? nowIso(),
      reconciled: true,
    }, { locked })
  }

  for (const { id, result } of scenarioResults) {
    if (eventExists(events, 'scenario_end', id)) continue
    // D1: a missing / off-enum scenario status must resolve to 'blocked', never 'pass'.
    const { status, reason } = resolveScenarioStatus(result.status)
    await appendEvent(runDir, {
      kind: 'scenario_end',
      stage: 'execution',
      attempt: 1,
      id,
      scenario_id: id,
      status,
      ...(reason ? { status_reason: reason } : {}),
      timestamp: result.completed_at ?? nowIso(),
      reconciled: true,
    }, { locked })
  }

  const task = await readJson(join(runDir, 'task.json'), null)
  if (task) {
    const summary = manifest ? summarizeStatus(manifest) : { total: 0, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
    const completedCount = summary.created + summary.partial + summary.failed
    const pendingNames = manifest && isSubObjectV1(manifest)
      ? manifest.objects.filter(o => o.created !== true).map(o => o.id)
      : manifest
        ? [
            ...(manifest.strategy_objects || []),
            ...(manifest.standalone_files || []),
          ].filter(e => e.status === 'pending' || e.status === 'in_progress').map(e => e.name)
        : []
    const stages = { ...task.stages }
    if (manifest) {
      stages.object_creation = {
        ...stages.object_creation,
        items_total: summary.total,
        items_completed: completedCount,
        items_pending: pendingNames,
      }
    }
    // Fix A1 (Task 2): when a frozen coverage manifest exists, materialize
    // task.scenarios against its browser units BEFORE folding results — a manifest
    // unit missing from task.scenarios (truncated/stale projection) is restored
    // (seeded pending) so its result.json, if any, gets folded in this SAME pass
    // instead of staying invisible (the `.map` below only ever visits task.scenarios
    // entries, so a result for an absent id was never even considered). Extras (ids
    // the manifest does not own) are quarantined via materializeAndQuarantine (review
    // follow-up, Task 2 — shared materialize+quarantine I/O helper), never dropped
    // silently. v1 (no coverage manifest) is unaffected — the base scenario list is
    // exactly task.scenarios, unchanged.
    //
    // Review follow-up (fix A2, Task 3 review): `.catch(() => null)` normalizes a
    // corrupt/unparseable manifest to "absent" for this read, same as readJson's own
    // ENOENT-to-null fallback. This is the ONLY guard-relevant read in this function
    // (see hasDeclaredV2Signal above) that reaches this point when v2Signal was false
    // — i.e. there is no v2 identity here for THIS module to protect (that check
    // already ran and would have thrown above if it applied). A corrupt file must
    // degrade gracefully here exactly like a missing one, not raw-crash with an
    // uncaught JSON.parse SyntaxError — the caller (runStage.mjs's runExecution),
    // which DOES see test_progress.md's marker, owns the typed V2_MANIFEST_REQUIRED
    // decision for that case.
    const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    const baseScenarios = coverageManifest
      ? await materializeAndQuarantine({ runDir, manifest: coverageManifest, scenarios: task.scenarios || [] })
      : { scenarios: task.scenarios || [], quarantined: [] }

    // A result.json whose id the manifest does not own at all is a recovery-path
    // anomaly, not a crash: skip folding it (never silently promoted into
    // task.scenarios) and record it in the quarantine file for a human to inspect —
    // reconcile is best-effort by design (mirrors the LEGACY_LAYOUT/OBJECTS_* guards
    // above, which also degrade rather than corrupt state).
    if (coverageManifest) {
      const manifestUnitIds = new Set(manifestBrowserUnits(coverageManifest).map((u) => u.id))
      const orphanResults = scenarioResults.filter((r) => !manifestUnitIds.has(r.id))
      if (orphanResults.length > 0) {
        await persistQuarantinedScenarios(runDir, orphanResults.map((r) => ({
          id: r.id, reason: 'result_id_not_in_manifest', result: r.result,
        })))
      }
    }

    const scenarios = baseScenarios.scenarios.map((s) => {
      const r = scenarioResults.find(x => x.id === s.id)
      if (!r) return s
      // D1: resolve missing/off-enum result status to 'blocked' (never silently 'pass').
      const { status, reason } = resolveScenarioStatus(r.result.status)
      return {
        ...s,
        status,
        ...(reason ? { status_reason: reason } : {}),
        steps_pass: r.result.steps_pass ?? s.steps_pass ?? 0,
        steps_total: r.result.steps_total ?? s.steps_total ?? 0,
      }
    })
    await writeJsonAtomic(join(runDir, 'task.json'), { ...task, stages, scenarios, updated_at: nowIso() })
  }
}
