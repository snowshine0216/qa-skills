// skills/qa-browser-test/scripts/lib/scenario-execution/executorProbes.mjs
// Pure renderers for the Phase-1 C3 error-channel read loop and the simple C2 adversarial
// probes injected into the Stage-6 executor prompt under a flag. No I/O. (§6.4 / §6.5.)
//
// The C3 block's step 4 names `defect_candidates[]` because that field now EXISTS — it is
// rendered into the same prompt's Output contract whenever this block is (see
// ../defect-detection/defectCandidateContract.mjs). It previously named a `source` field
// that the result contract did not define, so a conforming executor could not obey it: two
// real dispatches read the channels, found real unrequested 404s, and had to put them in
// free-text `observations[]`. The field name is imported rather than retyped so the block
// and the contract cannot come apart again.
import { DEFECT_CANDIDATE_FIELD } from '../defect-detection/defectCandidateContract.mjs'
import { BEHAVIORAL_CANDIDATE_FIELD } from '../exploration/behavioralCandidate.mjs'
import { behavioralCandidateOutputBlock } from './scenarioOutputContract.mjs'
import { unitRelativePaths } from '../unit-commit/unitContainer.mjs'

// Pure: the C3 console/network read loop. Reality (verified): there is NO console/network
// `--clear` — only a ts high-water-mark. Record watermark -> act -> read entries with
// ts > watermark via the structured page.on path; cross-channel dups collapse downstream.
export function renderC3ReadLoopBlock() {
  return `## C3 — Error-channel capture (record runtime console/network errors)

For each scenario step that performs an action:
1. **Record a \`ts\` watermark** before the action (capture the current count of console/network
   events). There is **no console/network \`--clear\`** in playwright-cli — use the watermark only.
2. **Perform the action.**
3. **Read** console errors + network entries that arrived after the watermark, via the structured
   \`page.on('console'|'pageerror'|'requestfinished'|'requestfailed')\` capture (NOT CLI text-parsing).
4. Emit any surviving error into **\`${DEFECT_CANDIDATE_FIELD}[]\`** of your result JSON
   (report-only; never STOP here, and never move one into \`errors[]\`). A console JS exception →
   \`source: "console", channel: "console"\`; a network \`status>=400\` or refused request →
   \`source: "network", channel: "network"\`.
   The full entry shape is in the Output contract below. Do not dedup during capture — dedup
   happens only at Stage 8/9 triage.`
}

const C2_PROBE_LINES = Object.freeze({
  undoRedo: `- **Undo / redo then assert restore:** after the operation, Undo then Redo and
  assert the authored surface is fully restored to the post-operation state. A mismatch is emitted into
  \`${BEHAVIORAL_CANDIDATE_FIELD}[]\`.`,
  residualSweep: `- **Residual sweep of the source:** after a move/delete, sweep the SOURCE
  container and assert no residual copy of the moved/deleted object remains.`,
  configDialog: `- **Config-dialog survival:** open the applicable configuration/properties/settings
  surface and assert it opens AND saves without error.`,
})

// Pure: render only the independently selected C2 adversarial probes. Generic prompt text
// carries no feature-specific defect rationale; a run that needs rationale must source it
// from its own current inputs.
export function renderC2ProbesBlock(selection = {}) {
  const lines = Object.entries(C2_PROBE_LINES)
    .filter(([probe]) => selection[probe] === true)
    .map(([, line]) => line)
  if (lines.length === 0) return selection.disabledReason
    ? `## C2 — Simple adversarial probes (disabled)\n\nReason: ${selection.disabledReason}`
    : ''
  return `## C2 — Simple adversarial probes (run after the scenario's primary operation)

${lines.join('\n')}

**Known-gaps handling (split):** KEEP the affordance suppression — if the operation matches a
catalogued Known Product Gap, run only that gap's \`confirm_hint\` check. REMOVE the global
"confirm and STOP": after confirming a gap, continue the selected C2 probes above; do not halt the scenario.`
}

export const hasSelectedC2Probes = (selection = {}) => Object.keys(C2_PROBE_LINES)
  .some((probe) => selection[probe] === true)

export const renderBehavioralOutputBlock = ({ scenarioId, c2Probes, boundInvariants }) => (
  boundInvariants.length > 0 || hasSelectedC2Probes(c2Probes)
    ? behavioralCandidateOutputBlock({ scenarioId,
      evidencePrefix: unitRelativePaths('scenario', scenarioId).screenshotsDir }) : ''
)

// `renderPersistenceProbeBlock` and its `scenarioPersists` gate are RETIRED (eleventh pass),
// together with the whole `run.preflight` channel that decided whether to inject them. Nothing
// wrote that channel, so this block reached zero prompts; and where it WOULD have applied, the
// QA plan's own steps already say "save … reload … re-read". Full evidence and the
// retirement-rule argument live at the top of ../browser-session/lanePreflight.mjs.

// Pure: render the C1 invariant assertions block for the executor prompt (§6.7).
// Lists each bound invariant, its runtime predicate, and instructs: compute the
// predicate from post-operation facts → if it holds, verify the invariant → on
// violation, capture a product-defect candidate carrying inv_id. Empty list → ''.
export function renderInvariantAssertionsBlock(boundInvariants) {
  const invs = boundInvariants ?? []
  if (invs.length === 0) return ''

  const lines = invs.map((inv, i) =>
    `${i + 1}. **inv_id:** \`${inv.inv_id}\`\n` +
    `   **Invariant:** ${inv.invariant_text}\n` +
    `   **Gate predicate:** \`${inv.runtime_predicate}\``,
  )

  return `## C1 — Invariant assertions (runtime-gated)

For each bound invariant below:
1. **Compute the runtime predicate** from post-operation observed facts.
   - \`always\` → always holds.
   - \`co_copied\` → holds only when a compatible grid was co-copied to the destination (\`co_copied=true\`).
   - \`group_not_lone\` → holds only when the copy/move was a Group operation.
2. **If the predicate holds:** verify the invariant text. On violation, emit a report-only product-defect candidate into **\`${BEHAVIORAL_CANDIDATE_FIELD}[]\`** carrying \`inv_id\` and \`source:"invariant"\` (do not STOP the scenario).
3. **If the predicate does NOT hold:** record intent-only (no assertion, no defect). This is expected — the gate prevents false defects on documented-correct behavior (lone-selector born-un-targeted).

**Bound invariants:**

${lines.join('\n\n')}`
}
