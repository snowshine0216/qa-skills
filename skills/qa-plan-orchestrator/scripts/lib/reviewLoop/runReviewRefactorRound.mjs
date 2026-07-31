import { readFile } from 'node:fs/promises'
import { seedOutputDraftCopy } from '../draftPaths/draftPathResolver.mjs'
import { buildSinglePhaseReviewAgent } from '../promptDrafting/phaseAgentBuilders.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { buildReviewRefactorAgent } from './refactorAgentBuilder.mjs'
import {
  archiveCachedAgentOutput,
  archiveReviewRoundMaterials,
} from './archiveReviewRound.mjs'
import { resolveNextReviewRound, reviewRoundPaths } from './reviewRoundPaths.mjs'

async function hasContent(path) {
  try {
    return (await readFile(path, 'utf8')).trim().length > 0
  } catch {
    return false
  }
}

async function assertReviewArtifacts(agent) {
  const missing = []
  if (!(await hasContent(agent.reviewNotesPath))) missing.push(agent.reviewNotesPath)
  if (!(await hasContent(agent.reviewDeltaPath))) missing.push(agent.reviewDeltaPath)
  if (missing.length > 0) {
    throw new Error(`MISSING_REVIEW_ARTIFACT: ${missing.join(', ')}`)
  }
}

async function dispatchAgent(agent, phaseId, runDir, runSingleAgentFn) {
  return runSingleAgentFn(agent.agentId, agent.prompt, agent.outputFile, {
    phaseId,
    runDir,
    agentName: agent.agentName,
    outputDraftPath: agent.outputDraftPath,
  })
}

export async function runReviewRefactorRound({
  phaseId,
  featureId,
  runDir,
  task,
  runSingleAgentFn = runSingleAgent,
}) {
  const round = await resolveNextReviewRound({ phaseId, runDir, task })
  const paths = reviewRoundPaths({ phaseId, featureId, runDir, round })
  const hasRefactorOutput = await hasContent(paths.refactorOutput)
  const hasDraft = await hasContent(paths.draft)

  if (hasRefactorOutput && !hasDraft) {
    await archiveCachedAgentOutput({ outputPath: paths.refactorOutput, phaseId, runDir })
  }

  if (!hasRefactorOutput || !hasDraft) {
    const reviewer = await buildSinglePhaseReviewAgent(phaseId, featureId, runDir, task, { round })
    await dispatchAgent(reviewer, phaseId, runDir, runSingleAgentFn)

    let refactor
    try {
      refactor = await buildReviewRefactorAgent(phaseId, featureId, runDir, task, { round })
      await assertReviewArtifacts(refactor)
    } catch (error) {
      await archiveReviewRoundMaterials({ phaseId, featureId, runDir, round })
      throw error
    }
    await seedOutputDraftCopy({
      inputDraftPath: refactor.inputDraftPath,
      outputDraftPath: refactor.outputDraftPath,
    })
    await dispatchAgent(refactor, phaseId, runDir, runSingleAgentFn)
    return paths
  }

  try {
    const refactor = await buildReviewRefactorAgent(phaseId, featureId, runDir, task, { round })
    await dispatchAgent(refactor, phaseId, runDir, runSingleAgentFn)
    return paths
  } catch (error) {
    await archiveReviewRoundMaterials({ phaseId, featureId, runDir, round })
    throw error
  }
}
