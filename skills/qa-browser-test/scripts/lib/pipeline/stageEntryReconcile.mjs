// skills/qa-browser-test/scripts/lib/pipeline/stageEntryReconcile.mjs
// The reconcile-before-any-handler-reads-task.json step, extracted from
// pipeline/stageDispatch.mjs's main during its decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/).

import { loadState } from '../run-context/workflowState.mjs'
import { loadStateSeed } from './stageStateSeed.mjs'

/**
 * Pure. Disk is the source of truth (per-unit rework invariant 2), so every stage
 * reconciles before its handler reads task.json and none of them ever sees stale
 * state. Two exceptions: init, whose run dir does not exist yet, and reconcile,
 * which runs the reconcile itself.
 *
 * The 'reconcile' arm is unreachable through stageDispatch's main — directVerbs.mjs
 * serves that verb and returns first. It is kept because this predicate is also the
 * standalone answer to "does this stage reconcile on entry?", and
 * directVerbs.test.mjs pins the reachability claim.
 */
export function shouldReconcileOnEntry(stage) {
  return stage !== 'init' && stage !== 'reconcile'
}

/**
 * Pure. reconciler.mjs signals an unmigrated run directory with a
 * LEGACY_LAYOUT-prefixed message. That is an operator-actionable condition with its
 * own exit code, not a crash, and it must stay distinguishable from one.
 */
export function isLegacyLayoutError(err) {
  return /^LEGACY_LAYOUT/.test(err.message)
}

/**
 * Reconciles the run directory and returns the freshly reloaded state, or returns
 * `state` untouched for the stages that skip it.
 *
 * The reload is inside the try on purpose: loadState is the second place a
 * LEGACY_LAYOUT can surface, and both must exit 2 rather than throw.
 */
export async function reconcileBeforeStage(opts, state, envs, env = process.env) {
  if (!shouldReconcileOnEntry(opts.stage)) return state
  try {
    const { reconcileFromDiskWithAdmission } = await import('../unit-commit/reconcileOnEntry.mjs')
    await reconcileFromDiskWithAdmission(opts.runDir, { sessionOwnerDir: opts.sessionOwnerDir })
    return await loadState(opts.runDir, loadStateSeed(opts, env, envs, state.task.flags))
  } catch (err) {
    if (isLegacyLayoutError(err)) {
      console.error(err.message)
      process.exit(2)
    }
    throw err
  }
}
