import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { classifyTreeByCutoff, parseAsOf } from './backtestCutoff.mjs'
import { resolveBacktestMode } from './backtestCutoffEnv.mjs'
import { writeBacktestCutoffArtifact } from './backtestCutoffIO.mjs'
import { extractExplicitJiraKeys } from './explicitJiraKeys.mjs'
import { isFrozenBoundTask, operatorExtraKeySet, readOperatorExtraKeys } from './operatorExtraKeys.mjs'
import { normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'
import { partitionBacktestEvidence } from './backtestEvidenceCutoff.mjs'

const normalizeKey = (value) => String(value || '').trim().toUpperCase()

function seedProvenance(featureId, task) {
  const entries = [
    [normalizeKey(featureId), 'feature'],
    ...extractExplicitJiraKeys(task?.raw_user_request_text || task?.user_request_text, { featureId })
      .map((key) => [key, 'explicit_request']),
    ...normalizeIssueKeys(task?.supporting_issue_keys)
      .filter((key) => key !== normalizeKey(featureId))
      .map((key) => [key, 'supporting_issue']),
    ...readOperatorExtraKeys(task).map((key) => [key, 'operator_extra']),
  ]
  return entries.reduce((map, [key, source]) => {
    if (!key) return map
    const sources = map.get(key) || []
    return new Map(map).set(key, sources.includes(source) ? sources : [...sources, source])
  }, new Map())
}

function mergeMembers(members, seeds) {
  const normalized = members.map((member) => ({
    key: normalizeKey(member.key), type: member.type ?? null, created: member.created ?? null,
  })).filter(({ key }) => key)
  const memberKeys = new Set(normalized.map(({ key }) => key))
  const missing = [...seeds.keys()].filter((key) => !memberKeys.has(key))
  return [
    ...normalized.map((member) => ({
      ...member,
      provenance: [...new Set(['jira_tree', ...(seeds.get(member.key) || [])])],
    })),
    ...missing.map((key) => ({ key, type: null, created: null, provenance: seeds.get(key) })),
  ]
}

function withExtraKeyRetention(classified, extras) {
  if (extras.size === 0) return classified
  const rows = classified.rows.map((row) => (
    extras.has(row.key) ? { ...row, excluded: false, reason: null, note: null } : row
  ))
  const unresolved = classified.unresolved.filter((key) => !extras.has(key))
  const status = classified.status === 'partial' && unresolved.length === 0 ? 'ok' : classified.status
  return { ...classified, rows, unresolved, status }
}

function classifyRows(rows, task, featureId) {
  const extras = operatorExtraKeySet(task)
  const mode = resolveBacktestMode(task)
  if (!mode.enabled) {
    return { mode, status: 'ok', rows: rows.map((row) => ({ ...row, excluded: false, reason: null, note: null })), unresolved: [] }
  }
  const classified = withExtraKeyRetention(classifyTreeByCutoff({
    members: rows, cutoff: parseAsOf(mode.asOf), featureId, excludeDefects: mode.excludeDefects,
  }), extras)
  const sourceByKey = new Map(rows.map((row) => [row.key, row.provenance]))
  return {
    mode,
    status: classified.status,
    rows: classified.rows.map((row) => ({ ...row, provenance: sourceByKey.get(row.key) || [] })),
    unresolved: classified.unresolved,
  }
}

const inventoryPath = (runDir, featureId) => join(runDir, 'context', `phase1_key_inventory_${featureId}.json`)

async function persistInventory(runDir, featureId, inventory) {
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(inventoryPath(runDir, featureId), `${JSON.stringify(inventory, null, 2)}\n`, 'utf8')
}

async function persistBacktestLedger(runDir, featureId, inventory, unresolved) {
  if (!inventory.as_of && !inventory.exclude_defects) return
  await writeBacktestCutoffArtifact({
    featureId,
    runDir,
    result: {
      status: inventory.status,
      rows: inventory.rows,
      excludedKeys: inventory.excluded_keys,
      includedKeys: inventory.retained_keys,
      unresolved,
      failures: inventory.gaps.map((reason) => ({ scope: 'inventory', reason })),
      asOf: inventory.as_of,
      excludeDefects: inventory.exclude_defects,
    },
  })
}

function partitionEvidence(rows, mode) {
  if (!mode.enabled) return { retained: rows.map((row) => ({ ...row })), quarantined: [] }
  return partitionBacktestEvidence(rows, { asOf: mode.asOf })
}

export async function preparePhase1KeyInventory({ featureId, runDir, task = {}, fetchTree }) {
  if (isFrozenBoundTask(task) && operatorExtraKeySet(task).size > 0) {
    throw new Error(
      'This run is bound to frozen evidence; refusing Operator extra keys. Replay the lock.',
    )
  }
  const seeds = seedProvenance(featureId, task)
  const extraKeys = [...seeds.keys()].filter((key) => key !== normalizeKey(featureId))
  const result = typeof fetchTree === 'function'
    ? await fetchTree({ featureId, extraKeys })
    : { members: [], failures: [{ scope: 'configuration', reason: 'phase-1 key inventory fetch is unavailable' }] }
  const failures = Array.isArray(result?.failures) ? result.failures : []
  const rows = mergeMembers(Array.isArray(result?.members) ? result.members : [], seeds)
  const classified = classifyRows(rows, task, featureId)
  const missingSeeds = rows
    .filter((row) => row.provenance.includes('jira_tree') === false)
    .filter((row) => row.provenance.includes('operator_extra') === false)
    .map(({ key }) => key)
  const gaps = [
    ...failures.map(({ reason }) => reason),
    ...(result?.members?.length === 0 && failures.length === 0 ? ['jira tree resolved no members'] : []),
    ...(failures.length === 0 && missingSeeds.length > 0
      ? [`jira tree omitted requested keys: ${missingSeeds.join(', ')}`]
      : []),
    ...classified.unresolved.map((key) => `creation date unresolved: ${key}`),
  ]
  const backtestFailed = classified.mode.enabled && gaps.length > 0
  const evidence = partitionEvidence(Array.isArray(result?.evidenceRows) ? result.evidenceRows : [], classified.mode)
  const inventory = {
    schema_version: 1,
    feature_id: normalizeKey(featureId),
    status: backtestFailed ? 'failed' : (gaps.length > 0 ? 'degraded' : classified.status),
    as_of: classified.mode.asOf,
    exclude_defects: classified.mode.excludeDefects,
    retained_keys: classified.rows.filter(({ excluded }) => !excluded).map(({ key }) => key),
    excluded_keys: classified.rows.filter(({ excluded }) => excluded).map(({ key }) => key),
    rows: classified.rows,
    evidence_rows: evidence.retained,
    quarantined_evidence_rows: evidence.quarantined,
    gaps,
  }
  await persistInventory(runDir, featureId, inventory)
  await persistBacktestLedger(runDir, featureId, inventory, classified.unresolved)
  if (backtestFailed) {
    throw new Error(`PHASE_1_KEY_INVENTORY_FAILED: ${gaps.join('; ')}`)
  }
  return inventory
}

export async function readPhase1KeyInventory({ featureId, runDir }) {
  try {
    const { readFile } = await import('node:fs/promises')
    return JSON.parse(await readFile(inventoryPath(runDir, featureId), 'utf8'))
  } catch {
    return null
  }
}
