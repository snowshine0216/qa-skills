import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson, nowIso } from '../../../../lib/json-io.mjs'
import { readEvents, appendEvent } from './eventsLogger.mjs'
import { readObjectsManifest, writeObjectsManifest, summarizeStatus, isValidStatus } from './objectsManifest.mjs'

const LEGACY_LAYOUT = /^(object_result_|scenario_result_|scenario_meta_).+\.json$/

async function listLegacyArtefacts(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  return entries.filter(e => LEGACY_LAYOUT.test(e))
}

async function listObjectResults(runDir) {
  const objectsRoot = join(runDir, 'objects')
  const dirs = await readdir(objectsRoot).catch(() => [])
  const out = []
  for (const name of dirs) {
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
    const result = await readJson(join(scenariosRoot, id, 'result.json'), null)
    if (result) out.push({ id, result })
  }
  return out
}

function eventExists(events, kind, id) {
  return events.some(e => e.kind === kind && e.id === id)
}

function updateManifestEntry(manifest, name, fields) {
  const replace = (arr) => arr.map((e) => e.name === name ? { ...e, ...fields } : e)
  return {
    ...manifest,
    strategy_objects: replace(manifest.strategy_objects || []),
    standalone_files: replace(manifest.standalone_files || []),
  }
}

export async function reconcileFromDisk(runDir) {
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
  if (manifest) {
    for (const { name, result } of objectResults) {
      const status = isValidStatus(result.status) ? result.status : 'created'
      manifest = updateManifestEntry(manifest, name, {
        status,
        // Mark as created (boolean flag used by runObjectCreation handler to
        // exclude already-completed items from re-dispatch).
        created: true,
        errors: result.errors || [],
        result_path: `objects/${name}/result.json`,
        last_attempt_at: result.completed_at ?? result.started_at ?? null,
      })
    }
    for (const event of events) {
      if (event.kind !== 'object_start') continue
      if (objectResults.some(r => r.name === event.id)) continue
      manifest = updateManifestEntry(manifest, event.id, { status: 'in_progress' })
    }
    await writeObjectsManifest(runDir, manifest)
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
    })
  }

  for (const { id, result } of scenarioResults) {
    if (eventExists(events, 'scenario_end', id)) continue
    await appendEvent(runDir, {
      kind: 'scenario_end',
      stage: 'execution',
      attempt: 1,
      id,
      scenario_id: id,
      status: result.status || 'pass',
      timestamp: result.completed_at ?? nowIso(),
      reconciled: true,
    })
  }

  const task = await readJson(join(runDir, 'task.json'), null)
  if (task) {
    const summary = manifest ? summarizeStatus(manifest) : { total: 0, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
    const completedCount = summary.created + summary.partial + summary.failed
    const pendingNames = manifest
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
      return {
        ...s,
        status: r.result.status || s.status,
        steps_pass: r.result.steps_pass ?? s.steps_pass ?? 0,
        steps_total: r.result.steps_total ?? s.steps_total ?? 0,
      }
    })
    await writeJson(join(runDir, 'task.json'), { ...task, stages, scenarios, updated_at: nowIso() })
  }
}
