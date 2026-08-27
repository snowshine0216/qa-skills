import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { bindRequirementsPath } from '../contract/paths.mjs'

function copyRequirements(requirements) {
  if (!Array.isArray(requirements)) return []
  return requirements.map((item) => ({ ...item }))
}

/** Pure: canonical copy of contract.binding_requirements. Empty array is valid. */
export function deriveBindRequirements(contract) {
  return { requirements: copyRequirements(contract?.binding_requirements) }
}

/** I/O: persist { requirements } to ledger/bind_requirements.json. */
export async function writeBindRequirements(runDir, requirements) {
  const path = bindRequirementsPath(runDir)
  await writeJsonAtomic(path, { requirements: copyRequirements(requirements) })
  return path
}
