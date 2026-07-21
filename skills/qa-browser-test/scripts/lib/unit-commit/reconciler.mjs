import { access, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import { readEvents, appendEvent } from './eventsLogger.mjs'
import { readObjectsManifest, writeObjectsManifest, updateEntryStatus, summarizeStatus, isValidStatus } from '../object-provisioning/objectsManifest.mjs'
import { assertSafeUnitName } from './unitContainer.mjs'
import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'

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

  let manifest = await readObjectsManifest(runDir)
  if (manifest && isSubObjectV1(manifest)) {
    for (const { name: pageId, result } of objectResults) {
      // F8: guard against result.objects being present but non-array
      for (const objResult of (Array.isArray(result.objects) ? result.objects : [])) {
        const status = isValidStatus(objResult.status) ? objResult.status : 'created'
        manifest = updateEntryStatus(manifest, objResult.id, {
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
    await writeObjectsManifest(runDir, manifest)
    // matrix runs do not use the legacy standalone_files path; fall through to the
    // shared events/task reconcile below using summarizeStatus (already matrix-aware).
  } else if (manifest) {
    const standaloneResults = await listStandaloneResults(runDir, manifest)
    for (const { name, result } of objectResults) {
      // D4: mirror the matrix-path fix — an invalid status must NOT be reconciled as a
      // success. Fall back to 'partial' (a legal terminal-but-incomplete status) rather
      // than 'created', so garbage never counts as "created cleanly".
      const status = isValidStatus(result.status) ? result.status : 'partial'
      const endEvent = events.find(e => e.kind === 'object_end' && e.id === name)
      manifest = updateEntryStatus(manifest, name, {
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
      manifest = updateEntryStatus(manifest, name, {
        status: 'created',
        created: true,
        errors: [],
        result_path: target_path,
        usage_path: `${target_path}.usage.json`,
        last_attempt_at: endEvent?.timestamp ?? startEvent?.timestamp ?? null,
        attempts: endEvent?.attempt ?? startEvent?.attempt ?? 1,
      })
    }
    const completedObjectIds = new Set([
      ...objectResults.map(r => r.name),
      ...standaloneResults.map(r => r.name),
    ])
    for (const event of events) {
      if (event.kind !== 'object_start') continue
      if (completedObjectIds.has(event.id)) continue
      manifest = updateEntryStatus(manifest, event.id, { status: 'in_progress' })
    }
    await writeObjectsManifest(runDir, manifest)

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
    const scenarios = (task.scenarios || []).map((s) => {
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
