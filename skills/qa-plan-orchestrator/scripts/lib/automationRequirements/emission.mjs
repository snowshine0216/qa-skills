import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { projectFromPlan } from './projectFromPlan.mjs'
import { AUTOMATION_REQUIREMENTS_FILENAME } from './schema.mjs'
import { validateAutomationRequirements } from './validate.mjs'

export function prepareAutomationRequirements({ featureId, planText, ...opts }) {
  const sidecar = projectFromPlan({ featureId, planText, ...opts })
  const { ok, failures } = validateAutomationRequirements(sidecar, { planText, featureId, ...opts })
  if (!ok) {
    throw new Error(`phase-7 refuses promotion: automation requirements invalid — ${failures.join('; ')}`)
  }
  return sidecar
}

export async function writeAutomationRequirementsSidecar(runDir, sidecar) {
  const sidecarPath = join(runDir, AUTOMATION_REQUIREMENTS_FILENAME)
  await writeJsonAtomic(sidecarPath, sidecar)
  return sidecarPath
}
