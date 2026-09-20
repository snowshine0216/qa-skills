import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { runSingleAgent } from '../spawnAgents.mjs'
import { sha256 } from './spineCoverageReceipt.mjs'

async function archive(path) {
  const bytes = await readFile(path, 'utf8')
  const archived = `${path}.changes-required-${sha256(bytes).slice(0, 12)}`
  await rename(path, archived)
  return archived
}

export async function redispatchSpineResolver({ featureId, runDir, reviewPath }) {
  const spinePath = join(runDir, 'coverage_spine.json')
  const bindingsPath = join(runDir, 'context', 'spine_obligation_bindings.json')
  const [rejectedSpine, rejectedBindings] = await Promise.all([archive(spinePath), archive(bindingsPath)])
  const prompt = [
    `Repair the rejected coverage spine for ${featureId}.`,
    `Read the independent changes-required review at ${reviewPath}.`,
    `Read the rejected spine ${rejectedSpine} and bindings ${rejectedBindings}, plus the accepted source manifest, obligations, review, decisions, and all resolver inputs named by the qa-spine-resolver role.`,
    'Address every review finding without dropping source obligations or required client journey metadata.',
    `Write the corrected coverage spine to ${spinePath}.`,
    `Write corrected exact obligation bindings to ${bindingsPath}.`,
  ].join('\n')
  return runSingleAgent(`spine-review-repair-${featureId}`, prompt, spinePath, {
    phaseId: 'phase2_5', runDir, agentName: 'qa-spine-resolver',
  })
}
