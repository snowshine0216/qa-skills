// Neutral leaf (pre-landing review MINOR finding, docs/2026-07-19-qa-plan-
// orchestrator-module-decomposition/progress.md): a single-purpose
// regex-escaping helper with no dependents of its own. Extracted out of
// mergeXfInjections.mjs so that low-level pure text-grammar leaves
// (qaPlanSectionGrammar.mjs, finalLayeringContract.mjs) do not have to import
// a higher-level XF-merge module just to reach a generic string helper — that
// was a live cycle risk for Batches 6-9, which are already constrained by the
// pre-existing runPhase<->refine cycle. mergeXfInjections.mjs re-exports this
// for backward compatibility (facades stay until Batch 9).
export function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
