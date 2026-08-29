// Disposition-application POLICY for the --refine apply step (spec §5 step
// 4): validates the vocabulary, builds the §4 coverage-preservation audit
// sidecar entry for merge-into/supersede rows, and delegates the concrete
// markdown edit to ./applyRefineBlocks.mjs's editScenarioBlocks. Moved
// verbatim out of refine.mjs (batch-7, step 7: scenario transformation /
// apply).
import { isSameTitleSupersede } from '../scenarioOps/scenarioBlockEngine.mjs'
import { KNOWN_DISPOSITIONS } from './refineDispositions.mjs'
import { editScenarioBlocks } from './applyRefineBlocks.mjs'

// Pure: apply refine dispositions to the baseline markdown. merge-into/supersede
// record a coverage-preservation audit entry (disposition names normalized to the
// §4 sidecar vocabulary) so the §4 validators + duplicate gate run on the result.
const DISP_TO_AUDIT = { 'merge-into': 'merged-into', supersede: 'superseded-by' }

// Pure: fatal guard (item 4) — a disposition value outside the known vocabulary would
// otherwise fall through every filter in editScenarioBlocks (never removed, never added,
// never audited) and silently disappear. Validate the whole batch before any row is
// processed so a bad value never produces a partially-applied plan. Deliberately
// permissive/fallback-friendly for its own already-tested direct callers — the
// STRICTER, earlier-run gate is refineDispositions.mjs's validateRefineDispositionsShape.
function validateDispositions(rows) {
  for (const d of rows) {
    if (!KNOWN_DISPOSITIONS.has(d.disposition)) {
      throw new Error(`REFINE_APPLY_UNKNOWN_DISPOSITION: disposition "${d.disposition}" (scenario_title "${d.scenario_title}") is not one of add|merge-into|supersede|no-change`)
    }
    if (isSameTitleSupersede(d) && (!Array.isArray(d.steps) || d.steps.length === 0)) {
      throw new Error(`REFINE_APPLY_STEPS_REQUIRED: same-title supersede of "${d.scenario_title}" needs a non-empty steps array`)
    }
  }
}

export function applyRefine({ baseline, dispositions }) {
  const rows = (dispositions && dispositions.dispositions) || []
  validateDispositions(rows)
  const removed = rows
    .filter((d) => d.disposition === 'merge-into' || (d.disposition === 'supersede' && !isSameTitleSupersede(d)))
    .map((d) => ({ removed_title: d.scenario_title, disposition: DISP_TO_AUDIT[d.disposition], target_title: d.target_title, reason: d.reason }))
  // The concrete markdown edit (same-title supersede replaces the body in place;
  // other merge-into/supersede blocks are stripped; `add` rows are appended) is
  // applied by editScenarioBlocks. plan is the merged markdown.
  const plan = editScenarioBlocks(baseline, rows)
  return { plan, auditSidecar: { round: 'refine', removed } }
}
