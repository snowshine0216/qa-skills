import { resolvePhaseSpawnOutputFiles } from '../promptDrafting/phasePaths.mjs'
import { writeHaltArtifact, writeValidatorFeedbackArtifact } from '../postValidate/validationArtifacts.mjs'
import { formatStructuredHalt } from '../postValidate/structuredHalt.mjs'
import { decideReviewFailureOwnership } from './reviewFailureOwnership.mjs'
import { prepareRefactorOnlyRepair } from './refactorRepairPaths.mjs'

async function haltWithoutRetry({ phaseId, runDir, featureId, reason, nextAction, failures }) {
  const feedbackPath = await writeValidatorFeedbackArtifact({ runDir, phaseId, featureId, failures })
  const structuredHalt = formatStructuredHalt({
    phaseId,
    reason,
    nextAction: nextAction(feedbackPath),
    failures,
  })
  await writeHaltArtifact({ runDir, phaseId, structuredHalt })
  throw new Error(structuredHalt)
}

function resolveOutputs({ phaseId, featureId, runDir, task, options }) {
  const explicit = [options.failedOutputFile, ...(options.failedOutputFiles || [])].filter(Boolean)
  return explicit.length > 0
    ? explicit
    : (featureId ? resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task || {}) : [])
}

async function routeRefactorRepair(args, ownership) {
  const repair = await prepareRefactorOnlyRepair({
    phaseId: args.phaseId,
    runDir: args.runDir,
    outputFiles: resolveOutputs(args),
    findings: ownership.findings,
    protectedOutputFiles: args.options.protectedOutputFiles || [],
  })
  if (repair.exhausted && repair.state.round >= 5) {
    const history = repair.state.failure_history.flatMap((entry) => entry.failures || [])
    await haltWithoutRetry({
      ...args,
      failures: history,
      reason: 'review-round-exhausted',
      nextAction: () => `Reviewer round ${repair.state.round} exhausted both refactor-only repairs. Inspect ${repair.statePath}; a sixth reviewer round is forbidden.`,
    })
  }
  if (repair.exhausted) {
    return repair.state.failure_history.flatMap((entry) => entry.failures || [])
  }
  await haltWithoutRetry({
    ...args,
    reason: 'refactor-repair-required',
    nextAction: (feedbackPath) => `Read ${feedbackPath} and ${repair.feedbackPath}. Reviewer analysis remains digest-pinned; --resume will dispatch refactor repair ${repair.attempt} of 2 without consuming a reviewer round.`,
  })
}

export async function routeOwnedReviewFailure(args) {
  const ownership = decideReviewFailureOwnership(args.phaseId, args.failedChecks)
  if (ownership.action === 'standard_retry') return null
  if (ownership.action === 'operator_halt') {
    await haltWithoutRetry({
      ...args,
      reason: 'operator-owned-validation-failure',
      nextAction: (feedbackPath) => `Read ${feedbackPath}; correct the named source invariant or provide an operator decision. No automatic retry was performed.`,
    })
  }
  if (args.options.haltReviewerFailures && ownership.action === 'next_reviewer_round') {
    await haltWithoutRetry({
      ...args,
      reason: 'legacy-reviewer-revalidation-failed',
      nextAction: (feedbackPath) => `Read ${feedbackPath}. The accepted legacy reviewer round was preserved; resolve the invariant explicitly because a sixth reviewer round is forbidden.`,
    })
  }
  if (ownership.action === 'refactor_repair') return routeRefactorRepair(args, ownership)
  return null
}
