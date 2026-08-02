import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { envIdFromUrl } from '../../../../../lib/env-id.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { emptyInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryStore.mjs'
import { readInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryRepository.mjs'
import { pickEnvUrl } from '../object-provisioning/inventoryQuery.mjs'
import { selectInventoryLaneAccounts } from './inventoryLaneSelection.mjs'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const blank = (value) => value === undefined || value === null || String(value).trim() === ''
const values = (value) => (Array.isArray(value) ? value : [])

export const requiredUserCapabilities = (unit) => [...new Set([
  ...values(unit?.required_user_capabilities),
  ...values(unit?.execution_target?.required_user_capabilities),
  ...values(unit?.dependency_binding?.required_user_capabilities),
  ...values(unit?.required_initial_state).flatMap((entry) => {
    const match = String(entry).match(/^user-capability:(.+)$/i)
    return match ? [match[1].trim()] : []
  }),
].map((entry) => String(entry).trim()).filter(Boolean))]

export function effectiveInventoryLaneCount(requested, selection) {
  const selected = Number(selection?.effective_lane_count)
  return Number.isInteger(selected) && selected > 0 ? Math.min(requested, selected) : requested
}

async function manifestRunnableUnits(runDir) {
  try {
    const manifest = JSON.parse(await readFile(join(runDir, 'coverage_execution_manifest.json'), 'utf8'))
    return (manifest.execution_units ?? [])
      .filter((unit) => unit.priority === 'P0' && unit.route === 'browser' && unit.initial_status === 'pending')
      .map((unit) => ({ id: unit.unit_id, requiredCapabilities: requiredUserCapabilities(unit) }))
  } catch {
    return []
  }
}

const selectedRunnableUnits = (units) => values(units).map((unit) => ({
  id: unit.id ?? unit.unit_id,
  requiredCapabilities: requiredUserCapabilities(unit),
}))

const runtimeCredential = (envInfo, inventoryUser, username, lane) => {
  const laneValue = envInfo[`QA_LANE_${lane}_PASS`]
  if (!blank(laneValue)) return { password: laneValue, source: 'runtime-env' }
  const userSlots = Object.values(envInfo?.envs?.library?.users ?? {})
  const match = userSlots.find((slot) => String(slot?.user).trim().toLowerCase() === String(username).trim().toLowerCase())
  if (match && !blank(envInfo[match.pass_env])) {
    return { password: envInfo[match.pass_env], source: 'runtime-env' }
  }
  if (!blank(inventoryUser?.password)) {
    return { password: inventoryUser.password, source: 'inventory-store-runtime' }
  }
  return { password: null, source: 'missing' }
}

const normalized = (value) => String(value).trim().toLowerCase()

const selectionCredentials = (envInfo, inventoryUsers, assignments) => assignments.map((row) => ({
  ...row,
  ...runtimeCredential(
    envInfo,
    inventoryUsers.find((user) => normalized(user.username ?? user.name) === normalized(row.username)),
    row.username,
    row.lane,
  ),
}))

const withLaneCredentials = (envInfo, credentials) => credentials.reduce((current, row) => ({
  ...current,
  [`QA_LANE_${row.lane}_USER`]: row.username,
  ...(blank(row.password) ? {} : { [`QA_LANE_${row.lane}_PASS`]: row.password }),
}), { ...envInfo })

const persistedSelection = ({ envId, storePath, metadataPath, metadataBytes, lanes, selection, credentials }) => {
  const missing = credentials.filter((row) => blank(row.password)).map((row) => row.lane)
  return {
    schema_version: 1,
    env_id: envId,
    store_path: storePath,
    metadata_path: metadataPath,
    metadata_sha256: sha256(metadataBytes),
    requested_lane_count: lanes,
    mode: missing.length > 0 ? 'serial-fallback' : selection.mode,
    effective_lane_count: missing.length > 0 ? 1 : selection.effective_lane_count,
    fallback_reason: missing.length > 0
      ? `inventory users selected but credential source is missing for lanes ${missing.join(', ')}`
      : selection.fallback_reason,
    assignments: credentials.map(({ password, source, ...row }) => ({ ...row, credential_source: source })),
  }
}

export async function applyInventoryLaneDefaults({ runDir, envInfo, lanes, repoRoot, runnableUnits }) {
  const envUrl = pickEnvUrl(envInfo)
  const envId = envUrl ? envIdFromUrl(envUrl) : null
  const storePath = envId ? join(repoRoot, 'environments', envId, 'inventory') : null
  const units = runnableUnits === undefined
    ? await manifestRunnableUnits(runDir)
    : selectedRunnableUnits(runnableUnits)
  if (!envId || units.length === 0) return { envInfo, selection: null }
  const metadataPath = join(storePath, 'metadata.json')
  let metadataBytes
  try {
    metadataBytes = await readFile(metadataPath)
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return { envInfo, selection: null }
    throw error
  }
  const inventory = await readInventory(repoRoot, envId, emptyInventory({ id: envId }))
  const inventoryUsers = inventory.objects.filter((object) => object.object_type === 'user')
  const selection = selectInventoryLaneAccounts({
    users: inventoryUsers,
    runnableUnits: units,
    maxLanes: lanes,
  })
  const credentials = selectionCredentials(envInfo, inventoryUsers, selection.assignments)
  const nextEnv = withLaneCredentials(envInfo, credentials)
  const persisted = persistedSelection({ envId, storePath, metadataPath, metadataBytes, lanes, selection, credentials })
  await writeJsonAtomic(join(runDir, 'context', 'lane_account_selection.json'), persisted)
  return { envInfo: nextEnv, selection: persisted }
}
