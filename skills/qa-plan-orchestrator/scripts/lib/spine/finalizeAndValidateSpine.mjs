// Finalize + validate the candidate spine (batch-6). Extracted out of
// runPhase2_5.mjs: the merge -> sanitize -> expand -> provenance ->
// accounting -> stamp -> validate sequence lives in the ONE shared finalizer
// (finalizeSpineContract.mjs) both this leg and --refine call, so persisted
// bytes cannot drift between them (revision 13). The throw-vs-degrade POLICY
// below is phase2.5's own, layered on top of finalizeSpineContract's return —
// it never throws on a business-rule failure itself.
import { readSpineContractInputs } from './spineResolverInputs.mjs'
import { finalizeSpineContract } from './finalizeSpineContract.mjs'
import { siblingPlansDisabled } from './spineResolverPromptBlocks.mjs'

// The required-consumption halt's NEXT_ACTION. It names exactly ONE remedy,
// because exactly one is reachable — and naming an inert one is precisely the
// wedge shape the note on enforceSpineValidation below records ("...so the
// thrown 're-run with --resume' remediation was unreachable").
//
// `--resume` is inert on EVERY leg this halt can fire on**, so there is no leg
// to split. Why (traced, not assumed):
//
//   * This halt is thrown from finalizeSpineContract's result, which is only
//     reached once a spine EXISTS on disk. A true first fresh run (no spine)
//     takes the `if (!spine)` branch in resolveOrDispatchSpine.mjs, dispatches
//     the resolver, and throws OrchestratorSpawnSignal — it never reaches
//     this code at all.
//   * So by the time this can throw, the spine already exists on disk and
//     control took the resolveSiblingSpine path -> decideSiblingSpineGate
//     (siblingSpineGate.mjs) -> decideSpineSiblingRefresh
//     (sibling/provenance.mjs), which returns 'grandfather' or 'reuse' —
//     never a re-dispatch — unless force/refine is explicitly set, which a
//     requiredConsumption failure never sets.
//   * Therefore a `--resume` retry re-runs the identical path and re-throws
//     the identical halt, forever.
//
// The re-declare clause is the one remedy PROVEN by test to clear this halt on
// every leg (runPhase2_5.test.mjs's "(b-remedy)" and "(b2-remedy)"). This
// mirrors refine.mjs's halt, which refuses to name --resume for the same
// reason.
const REQUIRED_CONSUMPTION_NEXT_ACTION =
  'NEXT_ACTION: clear the halt by re-declaring capability_applicability=not-applicable via ' +
  'FQPO_FEATURE_TYPE (run.sh ... --feature-type "...capability_applicability=not-applicable") if the ' +
  'capability lane genuinely does not apply, or supply the missing capability evidence.'

// #362: the followable remedy for the two spine-INVALID halts below —
// capabilityErrors on fresh authoring and enforceSpineValidation. Both fire
// ONLY once a spine EXISTS on disk, and --resume routes an existing spine to
// grandfather/reuse — never a re-dispatch (traced in the REQUIRED_CONSUMPTION
// note above) — so the old "re-run with --resume after the resolver produces
// a corrected file" was inert: it re-read the same invalid spine and re-threw
// forever (the exact unreachable-NEXT_ACTION wedge shape). Deleting the spine
// forces resolveOrDispatchSpine's `if (!spine)` branch to re-dispatch the
// resolver fresh — the one lever that actually produces a corrected spine —
// mirroring MALFORMED_SPINE's "delete or repair the file" remedy, which IS
// followable.
const spineReresolveNextAction = (spinePath) =>
  `NEXT_ACTION: delete ${spinePath} so the qa-spine-resolver re-dispatches and produces a corrected spine on the ` +
  'next run. Re-running with --resume alone re-reads the same invalid spine (an existing spine is not re-resolved) ' +
  'and re-throws this halt.'

// Fix round 2, Finding 1 (evidence-drift wedge): a finalized v2 parity-port
// plan whose capability evidence no longer resolves at re-entry (real
// precedent: 8 XF article remaps in v0.15.32.2) with no unconfirmed[]
// admission used to hard-throw PHASE_2_5_INVALID_SPINE on EVERY refine retry —
// an existing spine is not re-dispatched, so the thrown "re-run with
// --resume" remediation was unreachable (permanent wedge). On a finalized
// re-entry (degradeV2), v2 validation ERRORS degrade to loud
// V2_ERRORS_DEGRADED warnings, mirroring item 001's G4 refine-degrade design;
// v1 (pre-002) errors still hard-fail everywhere, and the fresh-authoring
// path keeps the full hard-fail.
//
// I3 (adversarial review): sibling-provenance errors (`diagnostics.hardErrors`)
// are NEVER degraded, even when degradeV2 is true and there are zero v1
// errors — spec §8 states "Unknown, rejected, failed, or stale-generation
// references fail Phase 2.5 validation" unconditionally, with no refine-
// re-entry carve-out. Only the softer taxonomy/source_accounting/parity-
// staleness bucket (v2Errors minus hardErrors) may still degrade to a
// warning on a finalized re-entry.
function enforceSpineValidation(diagnostics, { degradeV2, spinePath, featureId }) {
  const { errors, v2Errors = [], hardErrors = [] } = diagnostics
  if (errors.length === 0) return
  const v1Errors = errors.filter((e) => !v2Errors.includes(e))
  const canDegrade = degradeV2 && v1Errors.length === 0 && hardErrors.length === 0
  if (canDegrade) {
    for (const err of v2Errors) console.warn(`[phase2.5] V2_ERRORS_DEGRADED (finalized re-entry): ${err}`)
    return
  }
  throw new Error(
    `PHASE_2_5_INVALID_SPINE: ${errors.join('; ')}\n` +
    `Expected at ${spinePath}; feature ${featureId}.\n` +
    spineReresolveNextAction(spinePath),
  )
}

// Item 4.4: builds finalizeSpineContract's three source-input buckets. An
// absent/non-object spine (defensive default; resolveOrDispatchSpine always
// returns a real object or throws) skips the read entirely and falls back to
// a gated-empty shape.
async function buildFinalizerInputs({ spine, capabilitySlug, featureId, runDir, decision, mapEntry, capabilityMatrixPaths, stanzas, env }) {
  if (!(spine && typeof spine === 'object')) {
    return {
      capabilityArticleInputs: { slug: capabilitySlug ?? null, resolvedPath: null, expectedPath: null, gatedReason: null },
      siblingManifestInputs: {},
      taxonomyInputs: {},
    }
  }
  const { sourceInputs, taxonomyAxisValues } = await readSpineContractInputs({
    featureId, runDir, decision, parityMapEntry: mapEntry, capabilityMatrixPaths, stanzas, dimensions: spine.dimensions, env,
  })
  return {
    capabilityArticleInputs: sourceInputs.capability,
    siblingManifestInputs: sourceInputs.sibling,
    taxonomyInputs: { ...sourceInputs.taxonomy, axisValues: taxonomyAxisValues },
  }
}

// Gap 4: crediting is CONTEXTUAL — a dimension must cite the slug/stanza,
// carry the stanza's (or a per-axis) id, and emit a value subset. Printed
// unconditionally, regardless of freshAuthoring — only the HARD-FAIL in
// enforceSpineFinalizationPolicy below is fresh-only.
function reportSpineDiagnostics(diagnostics) {
  for (const warning of diagnostics.warnings) console.warn(`[phase2.5] ${warning}`)
  for (const err of diagnostics.capabilityErrors) {
    console.warn(`[phase2.5] CAPABILITY_PROVENANCE_INVALID: dimension "${err.dimensionId}" cites ${err.token} but ${err.reason}`)
  }
}

// ADR 0025 §3, "required means consumed": a `required` decision cannot
// finalize on `empty`/`unreachable`. capabilityErrors (a spoofed/invalid
// citation) is fresh-authoring-only — refine/finalized re-entry legitimately
// retains the prior spine instead (resolveRefineSpine). requiredConsumption
// (Task 6, 2026-07-17 capability-evidence-acquisition plan) joins the
// never-degraded hardErrors class and blocks on EVERY leg — a finalized
// re-entry must not silently finalize a `required` decision having consumed
// NOTHING. Both remedies are always in-band and reachable (re-declare
// capability_applicability=not-applicable, or supply the missing evidence).
// error.code = 6 is this gate's own exit code (0/1/2/3/4/5 are already spoken
// for elsewhere in the pipeline).
function enforceSpineFinalizationPolicy(diagnostics, { degradeV2, spinePath, featureId, freshAuthoring }) {
  enforceSpineValidation(diagnostics, { degradeV2, spinePath, featureId })

  if (freshAuthoring && diagnostics.capabilityErrors.length > 0) {
    throw new Error(
      `PHASE_2_5_INVALID_SPINE: CAPABILITY_PROVENANCE_INVALID — ${diagnostics.capabilityErrors
        .map((e) => `dimension "${e.dimensionId}" cites ${e.token} but ${e.reason}`).join('; ')}\n` +
      `Expected at ${spinePath}; feature ${featureId}.\n` +
      spineReresolveNextAction(spinePath),
    )
  }
  if (diagnostics.requiredConsumption) {
    const error = new Error(
      `PHASE_2_5_INVALID_SPINE: ${diagnostics.requiredConsumption.code} — ${diagnostics.requiredConsumption.message}\n` +
      `Expected at ${spinePath}; feature ${featureId}.\n` +
      REQUIRED_CONSUMPTION_NEXT_ACTION,
    )
    error.code = 6
    throw error
  }
}

/**
 * Item 4.4/5.5: reads the spine-contract inputs, runs the shared finalizer,
 * prints its diagnostics, enforces phase2.5's throw-vs-degrade policy, and
 * returns the finalized spine ready to write. `freshAuthoring` maps onto the
 * finalizer's `mode` for STAMPING purposes only: a true first-authoring
 * dispatch/resume always stamps v2 (RD-Q5/ADR 0020); a finalized re-entry
 * regen must behave like a --refine re-resolution here (mode:'refine') — it
 * may re-derive source_accounting from current inputs, but must NEVER
 * silently upgrade a grandfathered pre-002 spine.
 */
export async function finalizeAndValidateSpineResult({
  spine, stanzas, featureId, runDir, decision, mapEntry, capabilityMatrixPaths, capabilitySlug, env,
  decisionContext, pendingReview, freshAuthoring, degradeV2, spinePath, siblingFeedbackAttempted = false,
}) {
  const inputs = await buildFinalizerInputs({ spine, capabilitySlug, featureId, runDir, decision, mapEntry, capabilityMatrixPaths, stanzas, env })

  const result = finalizeSpineContract({
    candidateSpine: spine,
    priorSpine: spine,
    operatorOverrides: (spine && spine.operator_overrides) || { added: [], excluded: [] },
    // Item 5.5: pendingReview rides on decisionContext so finalizeSpineContract's
    // shared stampPendingReviewIfPresent step (also used by --refine) stamps or
    // clears the spine top-level capability_draft_pending_review marker the SAME
    // way for both legs — never a second, drifting copy of this logic.
    decisionContext: { ...decisionContext, pendingReview },
    capabilityArticle: { ...inputs.capabilityArticleInputs, stanzas },
    siblingManifest: inputs.siblingManifestInputs,
    taxonomy: inputs.taxonomyInputs,
    mode: freshAuthoring ? 'fresh' : 'refine',
    siblingFeedbackAttempted,
    siblingPlansOff: siblingPlansDisabled(env),
  })

  reportSpineDiagnostics(result.diagnostics)
  enforceSpineFinalizationPolicy(result.diagnostics, { degradeV2, spinePath, featureId, freshAuthoring })

  return result
}

export async function finalizeAndValidateSpine(args) {
  return (await finalizeAndValidateSpineResult(args)).spine
}
