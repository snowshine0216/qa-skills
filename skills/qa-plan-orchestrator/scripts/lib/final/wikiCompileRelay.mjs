import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../spawnAgents.mjs'

const WIKI_COMPILER_AGENT_ID = 'wiki-compile'
const WIKI_COMPILER_AGENT_NAME = 'qa-wiki-compiler'

export function canonicalWikiManifestPath(runDir, phaseId) {
  return join(runDir, `.orch-${phaseId}-wiki-compile-manifest.json`)
}

async function readLegacyCompileRequest(manifestPath, outputFile) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const requests = Array.isArray(manifest?.requests) ? manifest.requests : []
  const request = requests.length === 1 ? dispatchOf(requests[0]) : null
  const args = request?.args
  if (request?.agentName !== WIKI_COMPILER_AGENT_NAME || typeof args?.task !== 'string' || !args.task.trim()) {
    throw new Error('wiki compiler manifest must contain exactly one named qa-wiki-compiler request')
  }
  if (args.output_file !== outputFile) {
    throw new Error('wiki compiler manifest output does not match the pending LLM output')
  }
  return args.task
}

export async function relayPendingWikiCompile({ manifestPath, outputFile, runDir, phaseId }) {
  const prompt = await readLegacyCompileRequest(manifestPath, outputFile)
  return runSingleAgent(WIKI_COMPILER_AGENT_ID, prompt, outputFile, {
    phaseId,
    runDir,
    agentName: WIKI_COMPILER_AGENT_NAME,
    manifestPath: canonicalWikiManifestPath(runDir, phaseId),
  })
}

export async function relayOrThrowPending({ manifestPath, outputFile, runDir, phaseId }) {
  try {
    await relayPendingWikiCompile({ manifestPath, outputFile, runDir, phaseId })
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) throw error
    throw new OrchestratorSpawnSignal(manifestPath)
  }
}
