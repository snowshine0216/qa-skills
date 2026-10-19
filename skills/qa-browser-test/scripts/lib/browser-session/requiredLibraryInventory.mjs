import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { envIdFromUrl } from '../../../../../lib/env-id.mjs'
import { emptyInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryStore.mjs'
import { readInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryRepository.mjs'
import { pickEnvUrl } from '../object-provisioning/inventoryQuery.mjs'
import { librarySetupBlocked, requiredLibraryUser } from '../environment/libraryExecutionPolicy.mjs'
import { isLibraryExecutionUnit, requiredLibraryLane } from './requiredLibraryScheduling.mjs'

// Inventory may prove assigned-user capability; it cannot replace that user or password.
export async function assertRequiredLibraryCapabilities({ runDir, envInfo, repoRoot, units }) {
  if (!units.some((unit) => unit?.requiredCapabilities?.length > 0)) return
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const demanding = units.filter((unit) => unit?.requiredCapabilities?.length > 0 && isLibraryExecutionUnit(unit, manifest))
  if (demanding.length === 0) return
  const url = pickEnvUrl(envInfo)
  const envId = url ? envIdFromUrl(url) : null
  const inventory = envId ? await readInventory(repoRoot, envId, emptyInventory({ id: envId })) : { objects: [] }
  for (const unit of demanding) {
    const username = requiredLibraryUser(requiredLibraryLane(unit, manifest))
    const user = inventory.objects.find((row) => row.object_type === 'user' && (row.username ?? row.name) === username)
    const capabilities = new Set(user?.capabilities ?? [])
    if (!unit.requiredCapabilities.every((capability) => capabilities.has(capability))) {
      throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_ACCOUNT_CAPABILITIES',
        detail: `${username} needs verified capability evidence for its assigned unit` })
    }
  }
}
