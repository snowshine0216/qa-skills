import { runAdjudicate, runFreeze } from './adjudicate.mjs'
import { runBudgets } from './budget.mjs'
import { failure } from './options.mjs'
import { runEvaluate, runMetrics } from './proposal.mjs'
import { runResearch } from './research.mjs'
import { runGroundTruthReview, runProposalReview } from './review.mjs'
import { runRosterReview } from './roster.mjs'
import { runVerifyOwner, runVerifyRanking } from './verify.mjs'

export const STAGE4_DOMAIN_COMMANDS = Object.freeze([
  'research-owner-history',
  'review-owner-roster',
  'adjudicate-owner-ground-truth',
  'freeze-owner-evaluation',
  'verify-real-owner-evaluation',
  'verify-real-ranking-decisions',
  'evaluate-proposals',
  'reconcile-proposal-metrics',
  'verify-proposal-budgets',
  'review-owner-ground-truth',
  'render-proposal-evaluation',
])

const wrap = (fn) => (runtime) => async (args) => {
  try {
    const result = await fn(args, runtime)
    return { exitCode: 0, stdout: result?.path ? `${result.path}\n` : '', stderr: '' }
  } catch (error) {
    return failure(error)
  }
}

export const stage4DomainHandlers = (runtime) => ({
  'research-owner-history': wrap(runResearch)(runtime),
  'review-owner-roster': wrap(runRosterReview)(runtime),
  'adjudicate-owner-ground-truth': wrap(runAdjudicate)(runtime),
  'freeze-owner-evaluation': wrap(runFreeze)(runtime),
  'verify-real-owner-evaluation': wrap(runVerifyOwner)(runtime),
  'verify-real-ranking-decisions': wrap(runVerifyRanking)(runtime),
  'evaluate-proposals': wrap(runEvaluate)(runtime),
  'reconcile-proposal-metrics': wrap(runMetrics)(runtime),
  'verify-proposal-budgets': wrap(runBudgets)(runtime),
  'review-owner-ground-truth': wrap(runGroundTruthReview)(runtime),
  'render-proposal-evaluation': wrap(runProposalReview)(runtime),
})
