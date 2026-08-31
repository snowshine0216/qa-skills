import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { automationRequirementsPath } from '../../lib/contract/paths.mjs'

export async function writeSourceRequirements(runDir, requirements) {
  const payload = { requirements: Array.isArray(requirements) ? requirements : [] }
  await writeJsonAtomic(automationRequirementsPath(runDir), payload)
  return payload
}
