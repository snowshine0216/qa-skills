// Load-or-dispatch for clarification candidate claims.
//
// SIGNAL PROTOCOL: runSingleAgent throws OrchestratorSpawnSignal under
// orchestrator dispatch. There is no try/catch around that call — the throw
// must propagate through the gate and Refine unmodified. Control returns here
// only after --resume, once candidate_claims.json exists.
import { runSingleAgent } from '../spawnAgents.mjs'
import { createHash } from 'node:crypto'
import { readFile, rename } from 'node:fs/promises'
import { buildClarificationAnalysisPrompt } from './analysisPrompt.mjs'
import {
  clarificationClaimsPath,
  loadClarificationProposals,
  readClarificationProposalsFile,
} from './claims.mjs'
import { coverageAccountsFor, loadSpineClarificationCoverage } from '../spineEvidence/spineClarificationCoverage.mjs'
import { proposalsAccountForPending, withSpinePendingProposals } from './spinePendingBridge.mjs'

async function archiveStaleProposals(path) {
  const bytes = await readFile(path)
  const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 12)
  await rename(path, `${path}.stale-${digest}.json`)
}

export async function dispatchClarificationAnalysis({
  featureId, runDir, outputFile, featureType, legacyReference, pendingSpineObligations = [],
}) {
  const prompt = buildClarificationAnalysisPrompt({
    featureId, runDir, featureType, legacyReference, pendingSpineObligations,
  })
  await runSingleAgent(`clarification-${featureId}`, prompt, outputFile, {
    phaseId: 'phase_clarification',
    runDir,
    agentName: 'qa-clarification-analyzer',
  })
}

export async function loadOrDispatchClarificationProposals({
  proposals, runDir, env = {}, featureId, featureType, legacyReference, pendingSpineObligations = [],
} = {}) {
  if (Array.isArray(proposals)) return withSpinePendingProposals(proposals, pendingSpineObligations)
  const path = clarificationClaimsPath(runDir, env)
  const existing = readClarificationProposalsFile(path)
  const coverage = loadSpineClarificationCoverage(runDir)
  const bridged = existing === null ? null : withSpinePendingProposals(existing, pendingSpineObligations)
  if (bridged !== null && (coverageAccountsFor(coverage, pendingSpineObligations)
    || proposalsAccountForPending(bridged, pendingSpineObligations))) {
    return bridged
  }
  if (env.TEST_SPAWN_OUTPUT_MODE === 'materialize') {
    throw new Error(`clarification candidate claims are missing or pending spine coverage is incomplete at ${path}; fail closed`)
  }
  if (existing !== null) await archiveStaleProposals(path)
  await dispatchClarificationAnalysis({
    featureId, runDir, outputFile: path, featureType, legacyReference, pendingSpineObligations,
  })
  return withSpinePendingProposals(loadClarificationProposals({ runDir, env }), pendingSpineObligations)
}
