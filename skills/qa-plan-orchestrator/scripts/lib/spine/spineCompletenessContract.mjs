// Item 002 (ADR 0020): the PURE v2 spine-completeness contract — composition
// root over three split-out legs: taxonomy-axis completeness
// (spineTaxonomyCoverage.mjs), mechanically-derived source accounting
// (spineSourceAccounting.mjs), and orchestrator-owned-field carry-forward
// (spineCoveragePreservation.mjs) — plus the required-capability-consumption
// gate (validateRequiredCapabilityConsumption), which stays here. Every
// function here (and in the three legs) is pure (no I/O, no mutation); the
// orchestrator edge (runPhase2_5.mjs / spineResolverInputs.mjs) reads files
// and passes data in. validateSpineShape (runPhase2_5.mjs) delegates its v2
// checks here. Every name below is re-exported for the existing consumers/
// tests that import them from this module's path — physical homes moved,
// the public contract surface did not.
//
// Round-2 review (Minor 4, same staleness class as validateSpineV2's own
// header): this line used to name "the parity-evidence gate" as a member of
// this contract. Task 6 retired that diagnostic (SPINE_PARITY_EVIDENCE_MISSING
// / evaluateParityGate); the surviving gate is the strictly broader
// required-consumption one, which is computed unconditionally rather than
// v2-only.
import { normalizeValue } from './spineValueNormalizers.mjs'
import {
  TAXONOMY_DISPOSITION_VALUES,
  parseTaxonomyAxisValues,
  buildValuePool,
  buildPlatformLegPool,
  computeAxisCoverage,
  taxonomyErrors,
} from './spineTaxonomyCoverage.mjs'
import {
  CONTRACT_SOURCES,
  SOURCE_ACCOUNTING_OUTCOMES,
  deriveSourceAccounting,
  sourceAccountingErrors,
} from './spineSourceAccounting.mjs'
import { carryForwardOrchestratorOwnedFields } from './spineCoveragePreservation.mjs'

export const SPINE_CONTRACT_VERSION = 2

// Re-exported for the existing consumers that import it from here.
export { normalizeValue }

// Re-exported: physical home is spineTaxonomyCoverage.mjs.
export { TAXONOMY_DISPOSITION_VALUES, parseTaxonomyAxisValues, buildValuePool, buildPlatformLegPool, computeAxisCoverage }

// Re-exported: physical home is spineSourceAccounting.mjs.
export { CONTRACT_SOURCES, SOURCE_ACCOUNTING_OUTCOMES, deriveSourceAccounting }

// Re-exported: physical home is spineCoveragePreservation.mjs.
export { carryForwardOrchestratorOwnedFields }

// Pure (ADR 0025 §3): "required means consumed" — gates on the DECIDED
// capability_applicability, never on feature_type. A parity port and an
// enhancement marked `required` are held to the same bar; `empty`/`unreachable`
// cannot finalize.
export function validateRequiredCapabilityConsumption({ decisionContext, accounting }) {
  if (decisionContext?.decision?.capability_applicability !== 'required') return null
  const entry = (Array.isArray(accounting) ? accounting : []).find((e) => e.source === 'capability_matrix')
  if (entry?.outcome === 'used') return null
  return {
    code: 'CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED',
    message:
      `capability_applicability=required (feature_type ${decisionContext?.decision?.feature_type ?? 'null'}) but the capability_matrix ` +
      `source_accounting outcome is "${entry?.outcome ?? 'missing'}"${entry?.reason ? ` — ${entry.reason}` : ''}. ` +
      'A required decision must prove at least one contextually consumed capability pair.',
  }
}

// Pure and deliberately soft: selecting sibling artifacts creates an evidence
// opportunity, not a hard requirement that every resolver must use one. It is
// only actionable when selected evidence was available yet NOTHING in the spine
// cites it. The I/O caller owns the one bounded feedback redispatch; this
// contract merely reports the observable condition.
//
// `consumedArtifactIds` is the load-bearing argument, and it was missing. This
// check used to read source_accounting alone — a DERIVED summary — so the
// 2026-07-27 pilot's promoted spine, carrying five valid sibling tokens across
// dimensions[] and interactions[], was still recorded as non-compliant, and the
// orchestrator then stamped "resolver did not cite after 1 feedback round"
// permanently into the artifact. Self-confirming and durable: every later reader
// of source_accounting would be told no sibling evidence was used.
//
// The citations ARE the evidence. When they disagree with the summary, they win.
export function validateSiblingConsumption({ manifest, accounting, attempted = false, consumedArtifactIds }) {
  const selectedArtifactCount = (manifest?.selected || [])
    .flatMap((selection) => Array.isArray(selection?.artifact_ids) ? selection.artifact_ids : [])
    .filter(Boolean)
    .length
  const siblingAccounting = (accounting || []).find((entry) => entry?.source === 'sibling_plans')
  if (selectedArtifactCount === 0 || siblingAccounting?.outcome !== 'empty') return null
  // At least one citation resolved against the manifest: the spine consumed
  // sibling evidence whatever the accounting row says.
  if ((consumedArtifactIds ?? []).length > 0) return null
  return {
    code: 'SIBLING_EVIDENCE_NOT_CITED',
    attempted: Boolean(attempted),
    message: `The sibling manifest selected ${selectedArtifactCount} artifact(s), but source_accounting.sibling_plans is empty; cite a selected sibling token when it grounds a dimension or interaction.`,
  }
}

// Pure (spec §8, plan Task 17): unknown/rejected/failed/stale-generation
// sibling provenance tokens must FAIL Phase 2.5 validation, never be silently
// accepted. `context.siblingProvenanceErrors` is the caller's
// validateSiblingProvenance({ tokens, manifest }).errors, computed once
// against the SAME finalized spine content this validates (runPhase2_5.mjs) —
// this function stays pure by only formatting what it is handed.
//
// I3 (adversarial review): these are the ONLY v2 errors that must never be
// degraded to a warning, on ANY re-entry path (spec §8 states the fail rule
// unconditionally, with no refine-re-entry carve-out). Kept as its own named
// bucket (`hardErrors` below) rather than folded anonymously into the general
// v2Errors array, so runPhase2_5.mjs's enforceSpineValidation can single it
// out and refuse to degrade it even when degradeV2 is true.
function siblingProvenanceErrors(context) {
  return (context.siblingProvenanceErrors || []).map((e) =>
    `SPINE_SIBLING_PROVENANCE_INVALID: token "${e.token}"${e.artifact_id ? ` (artifact ${e.artifact_id})` : ''} is ${e.reason} against the current sibling manifest`
  )
}

// Pure: the v2 completeness/source checks (criteria 1-8). Returns
// { errors, warnings, hardErrors }; validateSpineShape folds `errors`/
// `warnings` into the v1 result and forwards `hardErrors` separately. Only
// invoked for spines whose spine_contract_version >= 2. `hardErrors` (I3) is
// the sibling-provenance subset of `errors` — taxonomy/source_accounting
// errors remain the softer, degradable-on-refine bucket.
//
// Round-2 review (Minor 4): this header previously said "completeness/source/
// PARITY checks (criteria 1-9)" and referred to a "parity-staleness" error
// bucket. Task 6 retired the parity diagnostic (decision (b), below), so
// criterion 9 and the parity leg no longer exist here — corrected rather than
// left stale. `warnings` is consequently a PERMANENTLY EMPTY array today: it is
// retained for return-shape stability (validateSpineShape spreads it
// unconditionally, and callers iterate it), not because anything still fills
// it. A future v2 warning source would populate it here.
export function validateSpineV2(spine, context = {}) {
  const hardErrors = siblingProvenanceErrors(context)
  const errors = [...taxonomyErrors(spine, context), ...sourceAccountingErrors(spine), ...hardErrors]
  // Task 6 (2026-07-17 capability-evidence-acquisition plan, decision (b)):
  // the SPINE_PARITY_EVIDENCE_MISSING diagnostic (formerly emitted here via
  // evaluateParityGate) is RETIRED, not promoted — it fired on the exact same
  // condition validateRequiredCapabilityConsumption already gates on
  // (spineCompletenessContract.mjs's own `requiredConsumption` export), and
  // now that gate blocks on every leg (runPhase2_5.mjs / refine.mjs), keeping
  // both meant two gates that could disagree about the same fact. See git
  // history for the retired evaluateParityGate function.
  const warnings = []
  return { errors, warnings, hardErrors }
}
