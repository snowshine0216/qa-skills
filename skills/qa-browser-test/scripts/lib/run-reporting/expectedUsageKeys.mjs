import { join } from 'node:path'
import { readJsonFile } from './orchestratorUsage.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'

const scenarioKey = (id) => `scenario:${id}`
const objectKey = (name) => `object:${name}`
const standaloneKey = (name) => `standalone:${name}`

const normalized = (value) => String(value ?? '').trim().toLowerCase()

export function isConfirmedInventoryReuse(entry, selected = []) {
  if (entry?.source === 'operator' && entry.created === true) return true
  if (entry?.reused_from_inventory !== true) return false
  if (entry.created !== true || entry.source !== 'inventory') return false
  if (typeof entry.object_id !== 'string' || entry.object_id.trim() === '') return false
  if (typeof entry.folder_path !== 'string' || entry.folder_path.trim() === '') return false
  return selected.some((row) => row?.decision === 'reuse'
    && normalized(row.name) === normalized(entry.name)
    && normalized(row.object_type) === normalized(entry.object_type)
    && row.object_id === entry.object_id
    && row.folder_path === entry.folder_path)
}

export function objectCreationSkipped(task) {
  const stage = task?.stages?.object_creation
  if (!stage || typeof stage !== 'object') return false
  if (stage.status !== 'skipped') return false
  return stage.expected_llm_calls === 0 || stage.execution_mode === 'inventory_reuse_skipped'
}

export function deriveScenarioCoverage({ scenarios = [], executionScope = null } = {}) {
  const ids = scenarios.map((scenario) => scenario?.id).filter(Boolean)
  if (!Array.isArray(executionScope?.selected_ids)) {
    return { expectedKeys: ids.map(scenarioKey), notApplicableKeys: [] }
  }
  const selected = new Set(executionScope.selected_ids)
  const expectedKeys = []
  const notApplicableKeys = []
  for (const id of ids) {
    if (selected.has(id)) expectedKeys.push(scenarioKey(id))
    else notApplicableKeys.push(scenarioKey(id))
  }
  for (const id of executionScope.selected_ids) {
    const key = scenarioKey(id)
    if (!expectedKeys.includes(key)) expectedKeys.push(key)
  }
  return { expectedKeys, notApplicableKeys }
}

function partitionUnitEntries(entries, keyOf, { reuseSelected, objectCreationSkipped: skipped }) {
  const expectedKeys = []
  const notApplicableKeys = []
  for (const entry of entries) {
    if (!entry?.name) continue
    const key = keyOf(entry.name)
    if (skipped || isConfirmedInventoryReuse(entry, reuseSelected) || entry.status === 'out_of_scope') {
      notApplicableKeys.push(key)
      continue
    }
    expectedKeys.push(key)
  }
  return { expectedKeys, notApplicableKeys }
}

export function deriveUnitCoverage({
  manifest = null,
  reuseSelected = [],
  objectCreationSkipped: skipped = false,
} = {}) {
  if (!manifest) return { expectedKeys: [], notApplicableKeys: [] }
  const objects = partitionUnitEntries(manifest.strategy_objects || [], objectKey, {
    reuseSelected, objectCreationSkipped: skipped,
  })
  const standalones = partitionUnitEntries(manifest.standalone_files || [], standaloneKey, {
    reuseSelected, objectCreationSkipped: skipped,
  })
  return {
    expectedKeys: [...objects.expectedKeys, ...standalones.expectedKeys],
    notApplicableKeys: [...objects.notApplicableKeys, ...standalones.notApplicableKeys],
  }
}

export function deriveExpectedUsageKeys({
  task = null,
  executionScope = null,
  manifest = null,
  reuseSelected = [],
} = {}) {
  const scenarios = deriveScenarioCoverage({
    scenarios: task?.scenarios || [],
    executionScope,
  })
  const units = deriveUnitCoverage({
    manifest,
    reuseSelected,
    objectCreationSkipped: objectCreationSkipped(task),
  })
  const notApplicableKeys = [...new Set([...scenarios.notApplicableKeys, ...units.notApplicableKeys])]
  const na = new Set(notApplicableKeys)
  const expectedKeys = [...scenarios.expectedKeys, ...units.expectedKeys].filter((key) => !na.has(key))
  return {
    expectedKeys: [...new Set(expectedKeys)].sort(),
    notApplicableKeys: notApplicableKeys.sort(),
  }
}

export async function loadExpectedUsageKeys(runDir) {
  const task = await readJsonFile(join(runDir, 'task.json'), null)
  const executionScope = await readJsonFile(join(runDir, 'execution_scope.json'), null)
  const manifest = await readObjectsManifest(runDir).catch(() => null)
  const reuseManifest = await readJsonFile(join(runDir, 'context', 'inventory_reuse_manifest.json'), null)
  const reuseSelected = reuseManifest?.status === 'valid' ? (reuseManifest.selected || []) : []
  return deriveExpectedUsageKeys({ task, executionScope, manifest, reuseSelected })
}
