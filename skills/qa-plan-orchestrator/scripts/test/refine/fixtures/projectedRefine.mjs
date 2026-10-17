import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeProjectionPacket, changeFixture } from '../../spineEvidence/fixtures/projectionFixture.mjs'
import { deriveChangeImpact, deriveChangeImpactForRun } from '../../../lib/refine/deriveChangeImpact.mjs'
import { deriveAutomationSuggestionsForRun } from '../../../lib/refine/deriveAutomationSuggestions.mjs'

export async function seedProjectedRefine(runDir, taskOverrides = {}, fixture) {
  const packet = await writeProjectionPacket(runDir, { capturedGithub: true, fixture })
  const task = { feature_id: 'FIX-1', generator: 'simplified', ...taskOverrides }
  await writeFile(join(runDir, 'task.json'), JSON.stringify(task))
  await writeFile(join(runDir, 'run.json'), '{"feature_id":"FIX-1","spine_coverage_contract_version":1}')
  await writeFile(join(runDir, 'qa_plan_final.md'), packet.planText)
  return { packet, task }
}

export function rawCifPlan(plan) {
  return deriveChangeImpact({ plan, traceabilityText: changeFixture().verifiedInputs.sourceBytesById['github:traceability'],
    platformMatrix: [{ token: 'Library-Report', modes: ['authoring'] }], generator: 'simplified' })
}

export async function derivedRefinePlan(runDir, plan) {
  const cif = await deriveChangeImpactForRun({ runDir, featureId: 'FIX-1', plan })
  return deriveAutomationSuggestionsForRun({ runDir, plan: cif })
}
