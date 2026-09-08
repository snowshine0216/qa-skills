import { readFile } from 'node:fs/promises'
import { seedOutputDraftCopy } from '../draftPaths/draftPathResolver.mjs'
import { buildSinglePhaseReviewAgent } from '../promptDrafting/phaseAgentBuilders.mjs'
import { isPhase5aReviewSeedEnabled } from '../promptDrafting/phase5aReviewSeedEnv.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { buildReviewRefactorAgent } from './refactorAgentBuilder.mjs'
import {
  archiveCachedAgentOutput,
  archiveReviewRoundMaterials,
} from './archiveReviewRound.mjs'
import { resolveNextReviewRound, resolvePhase5aSeedPaths, reviewRoundPaths } from './reviewRoundPaths.mjs'
import {
  gatePhase5aHydrationBeforeRefactor,
  preparePhase5aSeededRound,
} from './phase5aSeededRound.mjs'
import { loadPendingRefactorRepair } from './refactorRepairPaths.mjs'
import { extractDisposition } from '../postValidate/reviewDispositionParsing.mjs'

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

function isPhase5bAcceptDisposition(phaseId, deltaContent) {
  return phaseId === 'phase5b'
    && extractDisposition(deltaContent, ['## Final Disposition']) === 'accept'
}

async function dispatchRefactorLeg({
  phaseId, featureId, runDir, task, round, paths, runSingleAgentFn, includeSeedsOnFail,
  skipAcceptDisposition = true,
}) {
  let refactor
  try {
    refactor = await buildReviewRefactorAgent(phaseId, featureId, runDir, task, { round })
    await assertReviewArtifacts(refactor)
  } catch (error) {
    await archiveReviewRoundMaterials({
      phaseId, featureId, runDir, round, includePhase5aSeeds: includeSeedsOnFail,
    })
    throw error
  }
  await seedOutputDraftCopy({
    inputDraftPath: refactor.inputDraftPath,
    outputDraftPath: refactor.outputDraftPath,
  })
  const deltaContent = await readFile(refactor.reviewDeltaPath, 'utf8')
  if (skipAcceptDisposition && isPhase5bAcceptDisposition(phaseId, deltaContent)) return paths
  await dispatchAgent(refactor, phaseId, runDir, runSingleAgentFn)
  return paths
}

async function runLegacyReviewRefactorRound({
  phaseId, featureId, runDir, task, round, paths, runSingleAgentFn,
}) {
  const hasRefactorOutput = await hasContent(paths.refactorOutput)
  const hasDraft = await hasContent(paths.draft)

  if (hasRefactorOutput && !hasDraft) {
    await archiveCachedAgentOutput({ outputPath: paths.refactorOutput, phaseId, runDir })
  }

  if (!hasRefactorOutput || !hasDraft) {
    const reviewer = await buildSinglePhaseReviewAgent(phaseId, featureId, runDir, task, { round })
    await dispatchAgent(reviewer, phaseId, runDir, runSingleAgentFn)
    return dispatchRefactorLeg({
      phaseId, featureId, runDir, task, round, paths, runSingleAgentFn, includeSeedsOnFail: false,
    })
  }

  return dispatchRefactorLeg({
    phaseId, featureId, runDir, task, round, paths, runSingleAgentFn, includeSeedsOnFail: false,
  })
}

async function runSeededPhase5aRound({
  featureId, runDir, task, round, paths, runSingleAgentFn,
}) {
  const phaseId = 'phase5a'
  const hasRefactorOutput = await hasContent(paths.refactorOutput)
  const hasDraft = await hasContent(paths.draft)

  // Orphan refactor without draft is unsafe to resume; archive before prepare.
  // Never short-circuit on refactor+draft — prepare must reassess seed digest
  // and gate must persist/confirm hydrated-notes SHA before any refactor leg.
  if (hasRefactorOutput && !hasDraft) {
    await archiveCachedAgentOutput({ outputPath: paths.refactorOutput, phaseId, runDir })
  }

  const prepared = await preparePhase5aSeededRound({
    featureId,
    runDir,
    round,
    paths,
    task,
  })

  if (!prepared.skipReviewer) {
    const reviewer = await buildSinglePhaseReviewAgent(phaseId, featureId, runDir, task, {
      round,
      phase5aReviewSeed: true,
    })
    await dispatchAgent(reviewer, phaseId, runDir, runSingleAgentFn)
  }

  const seedPaths = prepared.seedPaths || resolvePhase5aSeedPaths({ runDir, round })
  const manifest = JSON.parse(await readFile(seedPaths.manifest, 'utf8'))

  await gatePhase5aHydrationBeforeRefactor({
    featureId,
    runDir,
    round,
    paths,
    seedPaths,
    manifest,
  })

  return dispatchRefactorLeg({
    phaseId, featureId, runDir, task, round, paths, runSingleAgentFn, includeSeedsOnFail: true,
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
  const pendingRepair = await loadPendingRefactorRepair({ phaseId, runDir, round })
  if (pendingRepair) {
    return dispatchRefactorLeg({
      phaseId, featureId, runDir, task, round, paths, runSingleAgentFn,
      includeSeedsOnFail: false,
      skipAcceptDisposition: false,
    })
  }

  if (phaseId === 'phase5a' && isPhase5aReviewSeedEnabled(task)) {
    return runSeededPhase5aRound({
      featureId, runDir, task, round, paths, runSingleAgentFn,
    })
  }

  return runLegacyReviewRefactorRound({
    phaseId, featureId, runDir, task, round, paths, runSingleAgentFn,
  })
}
