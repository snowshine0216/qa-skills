// skills/qa-browser-test/scripts/lib/pipeline/directVerbs.mjs
// Direct CLI verbs return before the loadState -> stage-handler -> saveState flow.
// Inline import literals preserve the ratchet's static import graph.

/**
 * Pure. Verb -> the unit-commit/runStageSubCommands.mjs export that serves it.
 * Seven verbs, five handlers: the two mark-*-dispatched verbs share
 * handleMarkDispatched and the two meta-write verbs share handleCommitUnit.
 */
export const SUB_COMMAND_VERBS = Object.freeze({
  'update-meta': 'handleUpdateMeta',
  reconcile: 'handleReconcile',
  'mark-object-dispatched': 'handleMarkDispatched',
  'mark-scenario-dispatched': 'handleMarkDispatched',
  'write-object-meta': 'handleCommitUnit',
  'write-meta': 'handleCommitUnit',
  'write-standalone-usage': 'handleWriteStandaloneUsage',
})

const LAZY_VERBS = Object.freeze({
  'record-blocker-resolution': async (opts) => {
    const { recordBlockerResolutionCli } = await import('../execution-control/recoveryCli.mjs')
    await recordBlockerResolutionCli(opts)
  },
  'resume-affected': async (opts) => {
    const { resumeAffectedCli } = await import('../execution-control/recoveryCli.mjs')
    await resumeAffectedCli(opts)
  },
  'prepare-auxiliary': async (opts) => {
    const { prepareAuxiliaryCli } = await import('../execution-control/auxiliaryCli.mjs')
    await prepareAuxiliaryCli(opts)
  },
  'mark-auxiliary-dispatched': async (opts) => {
    const { markAuxiliaryDispatchedCli } = await import('../execution-control/auxiliaryCli.mjs')
    await markAuxiliaryDispatchedCli(opts)
  },
  'commit-auxiliary': async (opts) => {
    const { commitAuxiliaryCli } = await import('../execution-control/auxiliaryCli.mjs')
    await commitAuxiliaryCli(opts)
  },
  'record-checkpoint': async (opts) => {
    const { recordCheckpointCli } = await import('../execution-control/checkpointCli.mjs')
    await recordCheckpointCli(opts)
  },
  'ack-control': async (opts) => {
    const { ackControlCli } = await import('../execution-control/checkpointCli.mjs')
    await ackControlCli(opts)
  },
  'adopt-execution-policy': async (opts) => {
    const { adoptExecutionPolicy } = await import('../execution-control/policyCli.mjs')
    await adoptExecutionPolicy(opts)
  },
  'disable-execution-policy': async (opts) => {
    const { disableExecutionPolicy } = await import('../execution-control/policyCli.mjs')
    await disableExecutionPolicy(opts)
  },
  'record-runtime-binding': runtimeAdapterVerb,
  'request-runtime-termination': runtimeAdapterVerb,
  'record-runtime-termination': runtimeAdapterVerb,
  'advance-dispatch-pool': async (opts) => {
    const { runAdvanceDispatchPoolCli } = await import('../dispatch-control/advanceDispatchPoolCli.mjs')
    await runAdvanceDispatchPoolCli(opts)
  },
  // Standalone lane-auth diagnostic verb (Checklist 3 Task 5, A6) — bypasses the
  // task.json/run.json state machine entirely (like the sub-command verbs above), since
  // it only needs a runDir to write lane_auth.json into. Task 7's dispatch also
  // auto-invokes this before Stage-6 fan-out.
  'ensure-lanes-authed': async (opts) => {
    const { runEnsureLanesAuthedCli } = await import('../browser-session/ensureLanesAuthed.mjs')
    await runEnsureLanesAuthedCli(opts)
  },
  // First-class run invalidation (Stage 4). Bypasses STAGE_HANDLERS so it can
  // refuse a missing run without loadState creating defaults, and so --check
  // writes nothing (no trace bracket).
  invalidate: async (opts) => {
    const { runInvalidateCli } = await import('../run-context/runInvalidationCli.mjs')
    await runInvalidateCli(opts)
  },
  // Feature-level rollup (S5.3, OD-S5-3). The positional is the FEATURE ROOT, not a run
  // dir: it loads no run state, mints nothing, and must not be refused by an invalidated
  // latest run — which dispatching here, before refuseIfInvalidated, guarantees.
  'campaign-report': async (opts) => {
    const { runCampaignReportCli } = await import('../run-reporting/campaignReportCli.mjs')
    await runCampaignReportCli(opts)
  },
  // Deterministic batch-preparation verb (Task 6, checklist 3, A5/A8) — bypasses the
  // task.json/run.json stage-handler dance entirely (like reconcile/ensure-lanes-authed
  // above): prepBatch.mjs does its own read-only-except-prepared_batch.json I/O and never
  // spends an attempt or appends an event, so routing it through the normal
  // handler+saveState flow (which unconditionally rewrites task.json/run.json) would be
  // both unnecessary and semantically wrong for a "prepare, don't dispatch" verb.
  'prep-batch': async (opts) => {
    const { runPrepBatchCli } = await import('../batch/prepBatch.mjs')
    await runPrepBatchCli(opts)
  },
  // The attempt-spending boundary verb (Task 7, checklist 3, A5/A6) — bypasses the
  // task.json/run.json stage-handler dance entirely (like prep-batch/ensure-lanes-authed
  // above): dispatchBatch.mjs does its own revalidate-then-book I/O and is the ONLY place
  // a prepared batch turns into real scenario_start/spawn events.
  'dispatch-batch': async (opts) => {
    const { runDispatchBatchCli } = await import('../batch/dispatchBatch.mjs')
    await runDispatchBatchCli(opts)
  },
  // The best-effort typed-commit verb (Task 8, checklist 3, A7) — bypasses the
  // task.json/run.json stage-handler dance entirely (like prep-batch/dispatch-batch
  // above): commitBatch.mjs does its own per-unit commit I/O, independently, and is the
  // THIRD (final) step in the prep-batch -> dispatch-batch -> commit-batch lifecycle.
  'commit-batch': async (opts) => {
    const { runCommitBatchCli } = await import('../batch/commitBatch.mjs')
    await runCommitBatchCli(opts)
  },
  // Operator verbs for coverage-contract v3 (BCIN-8194 Phases 2a/1b) — they touch exactly
  // one artifact each (coverage_v3_gate_waiver.json / coverage_v3_unit_journal.json) and
  // never spend an attempt or reopen a stage, so like reconcile/prep-batch above they
  // bypass the task.json/run.json stage-handler flow entirely.
  'waive-gate': async (opts) => {
    const { runWaiveGateCli } = await import('../coverage-contract/v3AdminCli.mjs')
    await runWaiveGateCli(opts)
  },
  'reingest-unit': async (opts) => {
    const { runReingestUnitCli } = await import('../coverage-contract/v3AdminCli.mjs')
    await runReingestUnitCli(opts)
  },
  // The manual-gate closure verb. `manual_required` blocks completion by design, and once
  // qa-plan-orchestrator derives routes from the master surface (executionRouteInference.mjs)
  // every mobile/Workstation/manual campaign lands in that state legitimately — so a run has
  // to be able to close one with attributed off-browser evidence instead of waiving the
  // whole run-accounting gate. Same one-artifact, no-attempt, no-stage-reopen shape as its
  // two siblings above.
  'record-manual-gate': async (opts) => {
    const { runRecordManualGateCli } = await import('../coverage-contract/v3AdminCli.mjs')
    await runRecordManualGateCli(opts)
  },
  // Operator verb for BCIN-8194 Phase 5 (stale fixture reconcile recovery) — unlike waive-gate
  // and reingest-unit above, this verb DOES touch task.json/run.json: it resets the
  // dependency_classification stage to pending via the standard state helpers. This allows
  // a fresh Stage 2 run when objects_to_create has gone stale relative to the current plan.
  // It is a direct verb regardless, because it is served from opts alone and never reaches
  // STAGE_HANDLERS.
  'reset-dependency-classification': async (opts) => {
    const { runResetDependencyClassificationCli } = await import('../coverage-contract/v3AdminCli.mjs')
    await runResetDependencyClassificationCli(opts)
  },
  // Same-run continuation: mutates task.json/run.json via collect/decide/apply,
  // like reset-dependency-classification, and is a direct verb because it is
  // served from opts alone before STAGE_HANDLERS and the completed-run short-circuit.
  continue: async (opts) => {
    const { runContinueCli } = await import('../continuation/continuationCli.mjs')
    await runContinueCli(opts)
  },
})

async function runtimeAdapterVerb(opts) {
  const { runRuntimeTerminationAdapterCli } = await import('../dispatch-control/runtimeTerminationAdapterCli.mjs')
  await runRuntimeTerminationAdapterCli(opts)
}

// Every direct verb returns before state loading, reconciliation, and resume guards.
export const DIRECT_VERB_STAGES = Object.freeze(
  [...Object.keys(SUB_COMMAND_VERBS), ...Object.keys(LAZY_VERBS)].sort()
)

// Both lookups go through Object.hasOwn rather than a bare index. The tables are
// object literals, so they inherit Object.prototype: a bare `TABLE[stage]` answers
// a stage of 'constructor' or 'toString' with an inherited function and would
// dispatch it. The `if (opts.stage === '...')` chain these tables replaced compared
// strings and could not.
const tableLookup = (table, stage) => (Object.hasOwn(table, stage) ? table[stage] : null)

/** Pure. The runStageSubCommands export serving `stage`, or null. */
export function subCommandHandlerFor(stage) {
  return tableLookup(SUB_COMMAND_VERBS, stage)
}

/** Pure. The lazy-loading dispatcher for `stage`, or null. */
export function lazyVerbFor(stage) {
  return tableLookup(LAZY_VERBS, stage)
}

/**
 * Runs whichever direct verb opts.stage selects. Returns true when one ran — the
 * caller must then return immediately — and false when opts.stage is a real
 * pipeline stage belonging to STAGE_HANDLERS.
 */
export async function dispatchDirectVerb(opts) {
  // runStageSubCommands is imported unconditionally, as the original chain did:
  // every invocation that reaches this point pays for the load, so a fault in that
  // module surfaces on all of them rather than only on its own seven verbs.
  const subCommands = await import('../unit-commit/runStageSubCommands.mjs')
  const handlerName = subCommandHandlerFor(opts.stage)
  if (handlerName) {
    await subCommands[handlerName](opts)
    return true
  }
  const lazyVerb = lazyVerbFor(opts.stage)
  if (!lazyVerb) return false
  await lazyVerb(opts)
  return true
}
