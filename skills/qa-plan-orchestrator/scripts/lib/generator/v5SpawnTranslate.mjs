// I/O: translate a recorded v5 next into a production SPAWN_MANIFEST envelope.
import { readFile } from 'node:fs/promises'
import { completeAction, dispatchNext } from '../../../benchmarks/dynamic-template-v5/lib/armExecution.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { agentNameForPhase } from '../spawn/agentNames.mjs'

const liveOptions = (requiredFamilies) => ({ requiredFamilies, skipReportRefresh: true })

export async function dispatchV5Spawn({ runDir, phaseId, requiredFamilies }) {
  const pending = await dispatchNext(runDir, liveOptions(requiredFamilies))
  if (pending?.action === 'complete' || !pending?.prompt_path) return pending
  const prompt = await readFile(pending.prompt_path, 'utf8')
  return runSingleAgent(pending.action, prompt, pending.output_path, {
    phaseId,
    runDir,
    agentName: agentNameForPhase(phaseId),
  })
}

export function completeV5Action({ runDir, action, requiredFamilies }) {
  return completeAction(runDir, action, liveOptions(requiredFamilies))
}
