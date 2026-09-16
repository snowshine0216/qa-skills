import { bindStrategyTestRun } from '../../../../../lib/strategy-test/runBinding.mjs'
import { resetStage } from './workflowState.mjs'

export const REOPENED_STAGES = Object.freeze([
  'object_creation', 'execution', 'knowledge_save', 'final_report',
])

export function stageAttemptFor(task, stage) {
  const continuation = task?.continuation
  if (continuation?.reopened_stages?.includes(stage)) return continuation.segment
  return 1
}

function resetReopenedStages(task) {
  return REOPENED_STAGES.reduce((current, stage) => resetStage(current, stage), task)
}

export function reopenForContinuation(task, run, opts) {
  const reopenedStages = [...REOPENED_STAGES]
  const bound = bindStrategyTestRun(run, {
    runDir: opts.strategyTestRunDir,
    repoRoot: opts.repoRoot,
  })
  const record = {
    segment: opts.segment,
    requested_at: opts.now,
    expression: opts.expression,
    added_ids: opts.addedIds,
    added_scenario_ids: opts.addedScenarioIds,
    undeferred_aliases: opts.undeferredAliases,
    delta_aliases: opts.deltaAliases,
    plan_sha256: opts.planSha256,
    env_identity_sha256: opts.envIdentitySha256,
    superseded_finalized_at: run.finalized_at ?? null,
    reopened_stages: reopenedStages,
    previous_strategy_test_run_dir: opts.previousStrategyTestRunDir ?? run.strategy_test_run_dir,
    strategy_test_run_dir: bound.strategy_test_run_dir,
    archived: opts.archived ?? [],
  }
  return {
    task: {
      ...resetReopenedStages(task),
      status: 'in_progress',
      flags: { ...task.flags, scenario_filter: opts.unionExpression },
      continuation: {
        segment: opts.segment,
        opened_at: opts.now,
        reopened_stages: reopenedStages,
      },
    },
    run: {
      ...bound,
      finalized_at: null,
      continuations: [...(run.continuations ?? []), record],
    },
  }
}
