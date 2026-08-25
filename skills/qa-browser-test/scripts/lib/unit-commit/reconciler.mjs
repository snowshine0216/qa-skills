import { access, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import { readEvents, appendEvent } from './eventsLogger.mjs'
import { readObjectsManifest, updateObjectStatus, updateObjectStatusLocked, updateEntryStatus, summarizeStatus, isValidStatus } from '../object-provisioning/objectsManifest.mjs'
import { deriveStatusFromComponents } from '../object-provisioning/componentReadiness.mjs'
import { assertSafeUnitName } from './unitContainer.mjs'
import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { manifestBrowserUnits, isV3Manifest } from '../coverage-contract/manifestReconcile.mjs'
import { assertRunV2Manifest } from './runV2Guard.mjs'
import { persistQuarantinedScenarios, materializeAndQuarantine } from './quarantineStore.mjs'
import { filterCurrentGenerationResults } from './currentGenerationFence.mjs'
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

// Pure: a matrix per-page result's per-object status — checklist 2 / Task 4 (fix A4,
// component-aware reconciliation). When `objResult.components` is a validated, non-empty
// array, it is the ONLY authoritative signal: status is DERIVED (deriveStatusFromComponents), never
// read off `objResult.status` at all. Otherwise this is a legacy-shaped (component-less)
// per-object result: D4/F3's existing rule applies UNCHANGED, except the matrix trust bug
// named in the plan is fixed here — an invalid/off-enum `objResult.status` must never default
// to 'created' (that would silently promote garbage to "fully built"); it now fails toward
// 'partial', mirroring legacyResultStatus's sibling rule on the non-matrix path below.
function matrixObjectStatus(objResult) {
  const components = Array.isArray(objResult.components) ? objResult.components : []
  if (components.length > 0) return deriveStatusFromComponents(components)
  return isValidStatus(objResult.status) ? objResult.status : 'partial'
}

// Pure: build the transform for a sub-object-v1 (matrix) manifest — folds
// per-page object_creation results into per-object status updates.
function matrixStatusTransform(objectResults) {
  return (current) => {
    let next = current
    for (const { name: pageId, result } of objectResults) {
      // F8: guard against result.objects being present but non-array
      for (const objResult of (Array.isArray(result.objects) ? result.objects : [])) {
        const status = matrixObjectStatus(objResult)
        const hasComponents = Array.isArray(objResult.components) && objResult.components.length > 0
        next = updateEntryStatus(next, objResult.id, {
          status,
          // F3: only mark created:true for status='created'; partial/failed keep created:false
          // so the page is re-dispatched on resume.
          created: status === 'created',
          errors: objResult.errors || [],
          result_path: `objects/${pageId}/result.json`,
          last_attempt_at: result.completed_at ?? result.started_at ?? null,
          // Task 4: persist the per-object components[] onto the manifest entry — previously
          // silently dropped even when the page result carried fully-validated evidence.
          ...(hasComponents ? { components: objResult.components } : {}),
        })
      }
    }
    return next
  }
}

// Pure: whether the legacy-shaped reconcile transform would touch anything
// at all — no new object results, no new standalone results, and no
// in-flight object_start event lacking a completion. Ties into Task 8b:
// reconcile-on-entry (pipeline/stageEntryReconcile.mjs) calls reconcileFromDisk unconditionally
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

// Pure: a legacy per-object result's status — checklist 2 / Task 4 (fix A4, component-aware
// reconciliation). When `result.components` is a non-empty array, it is the ONLY authoritative
// signal: status is DERIVED (deriveStatusFromComponents), never read off the legacy top-level
// `result.status` at all — this is what fixes the created→partial downgrade a component-aware
// object used to suffer on every reconcile pass (commitUnitLocked calls reconcileFromDisk at
// the end of every commit; without this, its own commit-time-derived 'created' got silently
// clobbered back to 'partial' moments later). Component-less results are unaffected: D4's
// existing rule — an invalid/off-enum status fails to 'partial', never 'created' — applies
// exactly as before.
function legacyResultStatus(result) {
  const components = Array.isArray(result.components) ? result.components : []
  if (components.length > 0) return deriveStatusFromComponents(components)
  return isValidStatus(result.status) ? result.status : 'partial'
}

// Pure: the advisory marker a presence-only standalone file gets on reconcile — it is
// terminal 'created' for dispatch purposes (a resumed run must not re-create it), but it was
// never LIVE-verified the way a component-aware object is: only its target path's presence on
// disk was checked. Same `{field, value, reason}` shape as componentReadiness.mjs's
// classifyAdvisoryClaims claims, so report-authoring (checklist 2, Task 7) can render both
// through one code path.
function presenceOnlyAdvisory(targetPath) {
  return [{ field: 'presence_only', value: targetPath, reason: 'no_live_evidence' }]
}

// Pure: build the transform for a legacy-shaped manifest (strategy_objects +
// standalone_files) — folds object results, standalone file presence, and
// in-flight object_start events (no matching completion yet) into status
// updates.
function legacyStatusTransform({ objectResults, standaloneResults, events }) {
  const completedObjectIds = new Set([
    ...objectResults.map((r) => r.name),
    ...standaloneResults.map((r) => r.name),
  ])
  return (current) => {
    let next = current
    for (const { name, result } of objectResults) {
      const status = legacyResultStatus(result)
      const hasComponents = Array.isArray(result.components) && result.components.length > 0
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
        // Task 4: persist components[] onto the manifest entry (mirrors the matrix path) —
        // keeps the entry's stored evidence in sync with whatever this reconcile derived from.
        ...(hasComponents ? { components: result.components } : {}),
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
        advisory: presenceOnlyAdvisory(target_path),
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
  const objectResults = await filterCurrentGenerationResults({ runDir, kind: 'object', results: await listObjectResults(runDir), events })
  const scenarioResults = await filterCurrentGenerationResults({ runDir, kind: 'scenario', results: await listScenarioResults(runDir), events })

  // Fix A2 (part 2, controller-directed): fail closed before any mutation
  // below (object-status writes, event appends, the task.json scenario
  // fold). A v2-shaped scenario identity — already tracked in task.json's
  // scenarios, or among on-disk scenarios/<id>/result.json ids — without a
  // readable frozen manifest must not silently reconcile through this
  // recovery path either. Scoped to scenario identities only (this module
  // has no notion of test_progress.md or its marker); the signal is empty for
  // a fresh v2 run before Stage 6 dispatch (task.scenarios still empty, no
  // scenario results on disk yet), so this never fires there — there is no v2
  // identity yet to protect. `scenarioResults` is already listed above, so it
  // is passed in rather than re-read by the guard.
  const taskForV2Guard = await readJson(join(runDir, 'task.json'), null)
  const guardScenarioIds = [
    ...(taskForV2Guard?.scenarios || []).map((s) => s.id),
    ...scenarioResults.map((r) => r.id),
  ]
  await assertRunV2Manifest(runDir, { scenarioIds: guardScenarioIds })

  // Task 8b: routed through updateObjectStatus(Locked) rather than the old
  // unconditional writeObjectsManifest — `locked` selects the variant that
  // matches whether THIS call already holds the commit lock (mirrors
  // eventsLogger.mjs's appendEvent convention just above). The sole
  // production caller inside the lock is atomicUnitCommit.mjs's
  // commitUnitLocked (reconcileFromDisk(runDir, { locked: true })); every
  // other caller (pipeline/stageEntryReconcile.mjs, runStageSubCommands.mjs, showStatus.mjs)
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
    const summary = manifest ? summarizeStatus(manifest) : { total: 0, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0, blocked: 0, out_of_scope: 0 }
    // BCIN-8194 Phase 3a / Task 4, Part C: an out_of_scope object (Task 3's v3 reconcile
    // demotion for a stale fixture binding) is real, terminal, resolved work — same
    // "real work happened" treatment Task 3's anyCreated fix already gives it — so it
    // must count toward items_completed alongside created/partial/failed, or a v3 run
    // with descoped objects under-reports progress. `?? 0` guards a summary object that
    // predates this task's summarizeStatus fix (defense in depth; summarizeStatus itself
    // always returns a number here after Part B).
    const completedCount = summary.created + summary.partial + summary.failed + (summary.blocked ?? 0) + (summary.out_of_scope ?? 0)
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
    // that reaches this point when assertRunV2Manifest (above) found no v2 signal —
    // i.e. there is no v2 identity here for THIS module to protect (that check
    // already ran and would have thrown above if it applied). A corrupt file must
    // degrade gracefully here exactly like a missing one, not raw-crash with an
    // uncaught JSON.parse SyntaxError — the caller (executionStage.mjs's runExecution),
    // which DOES see test_progress.md's marker, owns the typed V2_MANIFEST_REQUIRED
    // decision for that case.
    //
    // Left as a bare catch on purpose, where the four GUARD sites were converted
    // to readJsonOrFailure: this read renders no message, so a reason collected
    // here would go nowhere. It is deferred, not dropped — runExecution re-reads
    // the same file and names the failure in the typed error it owns.
    const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    const baseScenarios = coverageManifest
      ? await materializeAndQuarantine({ runDir, manifest: coverageManifest, scenarios: task.scenarios || [] })
      : { scenarios: task.scenarios || [], quarantined: [] }

    // A result.json whose id the manifest does not own at all is a recovery-path
    // anomaly, not a crash: skip folding it (never silently promoted into
    // task.scenarios) and record it in the quarantine file for a human to inspect —
    // reconcile is best-effort by design (mirrors the LEGACY_LAYOUT/OBJECTS_* guards
    // above, which also degrade rather than corrupt state).
    //
    // v3 exclusion: manifestBrowserUnits is v2 identity machinery (see manifestReconcile.mjs's
    // SCOPE note) and reports zero units for a coverage-contract v3 manifest, which would make
    // EVERY v3 result.json look like an orphan and get quarantined on the very first reconcile.
    // A v3 result's id is validated against the frozen v3 manifest by v3ExecutionRuntime.mjs's
    // ingestV3Results instead, so this check has nothing to add for v3.
    if (coverageManifest && !isV3Manifest(coverageManifest)) {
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
