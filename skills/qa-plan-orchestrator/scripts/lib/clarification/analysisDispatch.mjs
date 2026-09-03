// Load-or-dispatch for clarification candidate claims.
//
// SIGNAL PROTOCOL: runSingleAgent throws OrchestratorSpawnSignal under
// orchestrator dispatch. There is no try/catch around that call — the throw
// must propagate through the gate and Refine unmodified. Control returns here
// only after --resume, once candidate_claims.json exists.
import { runSingleAgent } from '../spawnAgents.mjs'
import { buildClarificationAnalysisPrompt } from './analysisPrompt.mjs'
import {
  clarificationClaimsPath,
  loadClarificationProposals,
  readClarificationProposalsFile,
} from './claims.mjs'

export async function dispatchClarificationAnalysis({
  featureId, runDir, outputFile, featureType, legacyReference,
}) {
  const prompt = buildClarificationAnalysisPrompt({
    featureId, runDir, featureType, legacyReference,
  })
  await runSingleAgent(`clarification-${featureId}`, prompt, outputFile, {
    phaseId: 'phase_clarification',
    runDir,
    agentName: 'qa-clarification-analyzer',
  })
}

export async function loadOrDispatchClarificationProposals({
  proposals, runDir, env = {}, featureId, featureType, legacyReference,
} = {}) {
  if (Array.isArray(proposals)) return proposals
  const path = clarificationClaimsPath(runDir, env)
  const existing = readClarificationProposalsFile(path)
  if (existing !== null) return existing
  if (env.TEST_SPAWN_OUTPUT_MODE === 'materialize') {
    throw new Error(`clarification candidate claims are missing at ${path}; fail closed`)
  }
  await dispatchClarificationAnalysis({
    featureId, runDir, outputFile: path, featureType, legacyReference,
  })
  return loadClarificationProposals({ runDir, env })
}
