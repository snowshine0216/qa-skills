// PURE: what each qa-browser-test stage declares it reads and writes.
//
// The rule, stated the same way qa-plan-orchestrator's phaseDeclaredIo states
// it: A GUESSED PATH IS STRICTLY WORSE THAN NO DECLARATION. The completeness
// gate turns "declared but absent" into a violation, so a path no branch was
// ever going to write becomes a permanent false one, and a reader who learns to
// ignore one false violation has learned to ignore the check.
//
// Which is why this table is short, and why most stages are missing from it on
// purpose:
//   profile_collection   writes into the profile REGISTRY, outside the run dir
//   user_plan_approval   records approval in task.json, which init already declares
//   review               its artifacts are per-shard under .staging/, named by
//                        content, so no single path is knowable up front
//   object_creation      writes objects into the ENVIRONMENT, not the run dir
//   execution            writes per-unit containers under scenarios/<unit-id>/;
//                        the unit grain covers those (B2), one row per unit
//   knowledge_save       writes under the strategy-test tree, which run.json's
//                        strategy_test_run_dir already points at
//   the post-completion  stages hand off to a subagent and their outputs are
//   three                that subagent's, observed on a later resume
//
// Every entry below is grounded in the write or read site named beside it.
import { join } from 'node:path'

const STAGE_IO = {
  // initStage.mjs: writeJson(join(contextDir, 'environment.json'), …) at the end
  // of the stage, plus loadState/saveState's two state files.
  init: (runDir) => [
    { direction: 'out', path: join(runDir, 'task.json') },
    { direction: 'out', path: join(runDir, 'run.json') },
    { direction: 'out', path: join(runDir, 'context', 'environment.json') },
  ],
  // object-provisioning/depClassifierDispatch.mjs's readDepClassifierInputs reads
  // both of these by absolute path before the stage builds its spawn manifest.
  dependency_classification: (runDir) => [
    { direction: 'in', path: join(runDir, 'context', 'qa_plan_input.md') },
    { direction: 'in', path: join(runDir, 'context', 'environment.json') },
  ],
  // finalReportStage.mjs: `const reportPath = join(opts.runDir, 'final_report.md')`
  // — the one file whose absence the stage itself treats as failure.
  final_report: (runDir) => [
    { direction: 'out', path: join(runDir, 'final_report.md') },
  ],
}

/**
 * Pure: `[{ direction, path }]` for one stage — inputs first, then outputs.
 *
 * `Object.hasOwn` for the same reason stageHandlerFor uses it: STAGE_IO is an
 * object literal, so a bare lookup of `constructor` or `toString` answers with
 * an inherited function, and calling it would produce an io declaration out of
 * nothing.
 */
export function declaredStageIo(stage, runDir) {
  return Object.hasOwn(STAGE_IO, stage) ? STAGE_IO[stage](runDir) : []
}
