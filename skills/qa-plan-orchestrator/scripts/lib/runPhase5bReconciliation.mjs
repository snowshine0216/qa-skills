// Thin I/O orchestrator for the Phase 5b reconciliation pass (AC-WIRE-1).
// Composes pure helpers from xfReconciliation.mjs and xfAuditTransformer.mjs.
// Side effects (fs read/write, env read) isolated here. Wall-clock-fast: no LLM.
// The write half (everything that runs once patterns were overridden) lives in
// xfAudit/phase5bReconciliationWriter.mjs (batch-8) — kept here as a facade
// re-export (emitFeedbackRows) since xfAudit/xfAuditFeedbackEmitter.test.mjs
// already imports it from this path.

import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAudit/xfAuditEnv.mjs'
import { reconcileXfAudit, parseRemovedInjectionsHints } from './xfAudit/xfReconciliation.mjs'
import { formatMergesThisRoundSection } from './coveragePreservation/coveragePreservationAudit.mjs'
import { readJsonFile, applyReconciliationOutcome, emitFeedbackRows } from './xfAudit/phase5bReconciliationWriter.mjs'

const LOG_TAG = '[phase5b-reconcile]'

export { emitFeedbackRows }

/**
 * AC-WIRE-1..6, AC-SUMMARY-2..4: Phase 5b reconciliation orchestrator.
 *
 * @param {string} featureId
 * @param {string} runDir
 * @param {{ draftPath: string, state: object, reservoir?: object[], phase5aMergesSidecar?: object }} ctx
 * @returns {Promise<{skipped: true, reason: string} | {overriddenCount: number, reconciledDraftPath: string|null}>}
 */
export async function runPhase5bReconciliation(featureId, runDir, ctx) {
  // Task 3.4b: surfaces the phase5a round's coverage-preservation merges to
  // the operator (spec §4). Independent of the XF-pattern-audit machinery
  // below (a different, unrelated concern) — always runs first, regardless
  // of FQPO_XF_AUDIT_ENABLED / xf_audit.json, so it must not read from or
  // write to any state the XF gates below depend on. ctx.phase5aMergesSidecar
  // is read by the caller (runPhase.mjs postValidatePhase5b, the runPhase
  // edge) via the existing loadAuditSidecar + parseRoundFromDraftPath; when
  // absent (every pre-existing call site) this is a no-op.
  surfaceRoundMerges(ctx.phase5aMergesSidecar)

  if (!isXfAuditEnabled(process.env)) {
    console.log(`${LOG_TAG} FQPO_XF_AUDIT_ENABLED is false; skipping`)
    return { skipped: true, reason: 'disabled-by-env' }
  }
  if (isXfAuditDisabledByCli(process.env)) {
    console.log(`${LOG_TAG} disabled via --no-xf-audit; skipping`)
    return { skipped: true, reason: 'disabled-by-cli' }
  }

  const auditPath = join(runDir, 'xf_audit.json')
  if (!existsSync(auditPath)) {
    console.log(`${LOG_TAG} no xf_audit.json (Phase 4.5 was disabled or unrun); skipping reconciliation`)
    return { skipped: true, reason: 'no-audit-file' }
  }

  const priorAuditJson = await readJsonFile(auditPath)
  const draftPath = ctx.draftPath
  const mergedDraftMarkdown = await readFile(draftPath, 'utf8')

  // Forward-compat: scrape the checkpoint-delta for `## Removed XF Injections`.
  const checkpointDeltaPath =
    ctx.checkpointDeltaPath || join(runDir, 'context', `checkpoint_delta_${featureId}.md`)
  const checkpointDeltaContent = existsSync(checkpointDeltaPath) ? await readFile(checkpointDeltaPath, 'utf8') : ''
  const removedInjectionsHints = parseRemovedInjectionsHints(checkpointDeltaContent)

  const reconciliation = reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now: new Date() })

  if (reconciliation.overriddenPatterns.length === 0) {
    console.log(`${LOG_TAG} 0 patterns overridden by review; no changes`)
    // 0 overridden → nothing to prune from invariants.json; leave it as emitted by Phase 4.5.
    return { overriddenCount: 0, reconciledDraftPath: null }
  }

  return applyReconciliationOutcome({ featureId, runDir, draftPath, mergedDraftMarkdown, priorAuditJson, auditPath, reconciliation, ctx })
}

/**
 * Task 3.4b: console.log the phase5a round's "Merges this round" section
 * (pure-rendered by formatMergesThisRoundSection) so the operator reading
 * the CLI output — the same channel PHASE_5B_COMPLETE and every other
 * [phase5b-reconcile] line already use — sees what the just-run phase5a
 * review/refactor loop merged, superseded, or ruled out-of-scope. No-op
 * (prints nothing) when there is nothing to report, which is what keeps a
 * no-sidecar/no-removals run's output byte-identical to today.
 */
function surfaceRoundMerges(sidecar) {
  const section = formatMergesThisRoundSection(sidecar)
  if (section) console.log(`${LOG_TAG} round merges:\n${section}`)
}
