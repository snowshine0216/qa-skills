// Plan Item 4.4: the ONE shared finalization pipeline for the coverage spine,
// used by fresh phase 2.5 (runPhase2_5.mjs) and --refine (refine.mjs) alike so
// decision, provenance, accounting, overrides, and persisted bytes cannot
// drift between legs (revision 13). Pure — no I/O, no logging, never throws on
// a business-rule failure. Both callers do their own I/O (loading the
// candidate spine, reading the capability article, reading the sibling
// manifest, dispatching the resolver agent) and then hand the results here;
// this module only sequences the transform and reports what it found.
//
// Exact order (plan step 4.4 — do not reorder):
//   1. carry forward orchestrator-owned fields (refine only; no-op for fresh)
//   2. merge the full accumulated operator overrides
//   3. sanitize dimension values, then (post-merge) platform_matrix tokens
//   4. expand per-axis dimensions
//   5/6. validate capability + sibling provenance over the reconciled spine
//   7. derive source accounting from the consumed results
//   8. attach spine_contract_version/source_accounting (stamping policy below)
//   9. validateRequiredCapabilityConsumption, then validateSpineShape
//   10. return { ok, spine, diagnostics }
//
// `mode` only changes two things inside this function: (1) whether step 1
// carries forward from `priorSpine` at all, and (2) the step-8 stamping
// policy. It does NOT decide throw-vs-degrade — "this function itself doesn't
// throw on business-rule failure, it returns ok:false with diagnostics,
// letting each caller decide what 'failure' means for its own control flow."
import { mergeOperatorOverrides } from './coverageSpine.mjs'
import { applySpineValueSanitizer, sanitizePlatformMatrixTokens, expandPerAxisDimensions } from './spineValueTransforms.mjs'
import { validateCapabilityProvenance } from '../capability/capabilityProvenance.mjs'
import { extractSiblingProvenance, validateSiblingProvenance } from '../sibling/provenance.mjs'
import { SPINE_CONTRACT_VERSION, validateRequiredCapabilityConsumption, validateSiblingConsumption } from './spineCompletenessContract.mjs'
import { deriveSourceAccounting } from './spineSourceAccounting.mjs'
import { carryForwardOrchestratorOwnedFields } from './spineCoveragePreservation.mjs'
import { stampPendingReviewIfPresent } from './spinePendingReviewStamp.mjs'
import { validateSpineShape } from './spineShapeValidator.mjs'
import { applySpineObligationResult } from '../spineEvidence/applySpineObligationResult.mjs'

// Pure: the decision fields that travel on the spine (mirrors runPhase2_5.mjs's
// pre-extraction `spineDecisionFields`, which stamped these unconditionally —
// applied here regardless of `mode` so the two legs cannot drift on this
// either, per revision 13's "one shared finalization pipeline").
function spineDecisionFields(decision) {
  if (!decision) return {}
  return {
    feature_type: decision.feature_type,
    legacy_reference: decision.legacy_reference,
    capability_applicability: decision.capability_applicability,
  }
}

// Step 1: carry forward orchestrator-owned fields. Only meaningful in refine
// mode, where `candidateSpine` is a fresh resolver re-resolution that must
// never silently strip an already-v2 plan back to pre-002 (RD-Q1/OQ-1).
// Fresh mode has no prior candidate to carry from — identity passthrough.
function carryForwardStep(candidateSpine, priorSpine, mode) {
  return mode === 'refine' ? carryForwardOrchestratorOwnedFields(candidateSpine, priorSpine) : candidateSpine
}

// Steps 2-4: merge -> sanitize (values, then post-merge platform tokens) ->
// expand per-axis. Operator-override-added platform tokens must not bypass
// sanitization (Fix round 1, Finding 4) — that is exactly why sanitize runs
// AFTER merge here.
function mergeSanitizeExpand({ carried, operatorOverrides, decision, stanzas }) {
  const decisionFields = spineDecisionFields(decision)
  const overrides = operatorOverrides || { added: [], excluded: [] }
  const merged = mergeOperatorOverrides({ ...carried, ...decisionFields }, overrides)
  const sanitizedValues = applySpineValueSanitizer(merged)
  const sanitized = sanitizePlatformMatrixTokens(sanitizedValues)
  return expandPerAxisDimensions(sanitized, stanzas)
}

// Steps 5-6: reconcile + validate capability and sibling provenance over the
// fully reconciled (merged/sanitized/expanded) spine. Stanzas arrive
// post-subtractUnconfirmedValues (Item 3.5), so a value the article moved to
// `## Unconfirmed` can never be re-consumed here, even if a citing dimension
// still names it — that row fails `values-not-subset` and is excluded from
// `consumed` (Gap 4 / revision 3).
function validateProvenance({ spine, slug, stanzas, siblingManifest }) {
  const capability = validateCapabilityProvenance({ spine, slug, stanzas })
  const siblingTokens = extractSiblingProvenance(spine)
  const sibling = validateSiblingProvenance({ tokens: siblingTokens, manifest: siblingManifest?.manifest ?? null })
  return { capability, sibling }
}

// Step 7: derive source_accounting from the consumed capability/sibling
// results, plus the capability_matrix entry (needed by step 9's
// validationContext.capabilityEvidenceConsumed).
function computeSourceAccounting({ capabilityArticle, capability, siblingManifest, sibling, taxonomy }) {
  const sourceAccounting = deriveSourceAccounting({
    capability: { ...capabilityArticle, consumed: capability.consumed },
    sibling: { ...siblingManifest, consumedArtifactIds: sibling.consumedArtifactIds },
    taxonomy,
  })
  const capabilityEntry = sourceAccounting.find((e) => e.source === 'capability_matrix')
  return { sourceAccounting, capabilityEntry }
}

// Step 8: attach spine_contract_version + source_accounting. Fresh mode
// always stamps (RD-Q5/ADR 0020 — this mirrors ONLY the true first-authoring
// case; a caller regenerating an already-finalized plan without new authoring
// must pass mode:'refine' for this step's sake, exactly like a --refine
// re-resolution, or a grandfathered pre-002 spine would be silently upgraded).
// Refine mode stamps only when the spine already carries a stamp (carried
// forward in step 1) — never upgrades a grandfathered spine (round 2, F2).
function attachAccounting({ spine, mode, sourceAccounting }) {
  if (mode === 'fresh') {
    return { ...spine, spine_contract_version: SPINE_CONTRACT_VERSION, source_accounting: sourceAccounting }
  }
  if (spine.spine_contract_version !== undefined) {
    return { ...spine, source_accounting: sourceAccounting }
  }
  return spine
}

// Step 9: validateRequiredCapabilityConsumption + validateSpineShape, then
// assemble the { ok, spine, diagnostics } result.
function buildFinalResult({ finalSpine, decision, capabilityEntry, taxonomy, sibling, siblingManifest, capability, decisionContext, sourceAccounting, siblingFeedbackAttempted, siblingPlansOff }) {
  const validationContext = {
    featureType: decision?.feature_type ?? null,
    capabilityApplicability: decision?.capability_applicability ?? null,
    capabilityEvidenceConsumed: capabilityEntry?.outcome === 'used',
    taxonomyAxisValues: taxonomy.axisValues ?? null,
    siblingProvenanceErrors: sibling.errors,
  }
  const validation = validateSpineShape(finalSpine, validationContext)
  const requiredConsumption = validateRequiredCapabilityConsumption({ decisionContext, accounting: sourceAccounting })
  // Siblings withheld by operator decision: the manifest's selections were never
  // put in front of the resolver, so an uncited selection is the switch working,
  // not evidence ignored. Nulling the manifest is exactly how a generation with
  // no selections already behaves, so there is one code path, not two.
  const siblingConsumption = validateSiblingConsumption({
    manifest: siblingPlansOff ? null : siblingManifest.manifest,
    accounting: sourceAccounting,
    attempted: siblingFeedbackAttempted,
    // The citations the finalized spine actually resolved — see
    // spineCompletenessContract for why the accounting row alone is not enough.
    consumedArtifactIds: sibling.consumedArtifactIds,
  })

  const ok = validation.ok && capability.errors.length === 0 && !requiredConsumption
  return {
    ok,
    spine: finalSpine,
    diagnostics: {
      warnings: validation.warnings,
      errors: validation.errors,
      capabilityErrors: capability.errors,
      requiredConsumption,
      siblingConsumption,
      // Surfaced so runPhase2_5 can repair a stale `empty` accounting row against
      // the citations that actually resolved.
      siblingConsumedArtifactIds: sibling.consumedArtifactIds,
      siblingErrors: sibling.errors,
      // Additive (beyond the plan's minimum diagnostics shape): callers that
      // need to replicate a v1-vs-v2-vs-sibling-hard-error degrade policy
      // (runPhase2_5.mjs's finalized-re-entry warn-not-throw path) need these
      // buckets — they are exactly what validateSpineShape already computed.
      v2Errors: validation.v2Errors,
      hardErrors: validation.hardErrors,
    },
  }
}

const emptyResult = (errors) => ({
  ok: false,
  spine: undefined,
  diagnostics: { warnings: [], errors, capabilityErrors: [], requiredConsumption: null, siblingErrors: [] },
})

export function finalizeSpineContract({
  candidateSpine, priorSpine, operatorOverrides, decisionContext,
  capabilityArticle = {}, siblingManifest = {}, taxonomy = {}, mode, siblingFeedbackAttempted = false, siblingPlansOff = true,
  obligationLedger = null, obligationBindings = null, strictSpineEvidence = false,
  allowPendingClarification = false,
}) {
  // Guard first: a null/non-object candidate can't be merged/sanitized (every
  // pipeline step below assumes an object) — mirror validateSpineShape's own
  // "spine is not an object" diagnosis instead of throwing a raw TypeError.
  if (!candidateSpine || typeof candidateSpine !== 'object') {
    const result = emptyResult(['spine is not an object'])
    return { ...result, spine: candidateSpine }
  }

  const decision = decisionContext?.decision ?? null
  const slug = capabilityArticle.slug ?? null
  const stanzas = capabilityArticle.stanzas || []

  const carried = carryForwardStep(candidateSpine, priorSpine, mode)
  const reconciled = mergeSanitizeExpand({ carried, operatorOverrides, decision, stanzas })
  const { capability, sibling } = validateProvenance({ spine: reconciled, slug, stanzas, siblingManifest })

  const { sourceAccounting, capabilityEntry } = computeSourceAccounting({ capabilityArticle, capability, siblingManifest, sibling, taxonomy })
  const withAccounting = attachAccounting({ spine: reconciled, mode, sourceAccounting })
  const finalSpine = stampPendingReviewIfPresent({ spine: withAccounting, decisionContext, consumed: capability.consumed })

  const base = buildFinalResult({ finalSpine, decision, capabilityEntry, taxonomy, sibling, siblingManifest, capability, decisionContext, sourceAccounting, siblingFeedbackAttempted, siblingPlansOff })
  return applySpineObligationResult({ base, spine: finalSpine, obligationLedger, obligationBindings, strict: strictSpineEvidence, allowPendingClarification })
}
