// Phase 5a (section-by-section review) description builder. Lifted
// verbatim from promptBuilders.mjs as part of the phase-description
// split (PR #114 follow-up e). The byte-identical snapshot test in
// scripts/test/phaseDescriptions.byteIdentical.test.mjs guards against
// any whitespace drift introduced by this move.
//
// Task 3.4 (spec §4 duplicate gate): promptBuilders.mjs parses the input
// draft's scenarios (I/O at the edge) and passes them in as draftScenarios
// so this module stays pure — findDuplicateCandidates itself is a pure
// token-overlap pre-pass (scripts/lib/duplicateGate.mjs) run here over
// already-loaded data, not against the filesystem.
//
// formatDuplicateCandidatesBlock and DUPLICATE_GATE_THRESHOLD are exported
// so promptBuilders.mjs's buildSinglePhaseReviewAgent — the actual live
// phase5a "qa-reviewer" dispatch path (runPhase.mjs routes phase5a/5b
// through it, NOT through buildSinglePhaseAgent/PHASE_DESCRIPTION_BUILDERS)
// — can render the identical block without duplicating the format string.
import { findDuplicateCandidates } from '../scenarioOps/duplicateGate.mjs'

export const DUPLICATE_GATE_THRESHOLD = 0.6
export const DUPLICATE_PAIR_INLINE_CAP = 50

// Pure cap+slice (item 003, criterion 16 / RD-Q2). Returns { block, overflowPairs }. At or below
// the cap the block is BYTE-IDENTICAL to the pre-003 string (strict no-op) and overflowPairs is [].
// Above the cap, the inline list is the first DUPLICATE_PAIR_INLINE_CAP pairs (current ordering
// preserved) plus a "… and N more pairs in <path>" reference; overflowPairs carries the rest for
// the caller (promptBuilders.mjs) to write to the sidecar. This cap is unconditional (not flag-gated).
export function formatDuplicateCandidatesBlock(pairs, { overflowSidecarPath } = {}) {
  if (pairs.length === 0) {
    return { block: `\n\nDUPLICATE CANDIDATE PRE-PASS (mechanical, hints only — tuned loose, overlapRatio threshold ${DUPLICATE_GATE_THRESHOLD}): the token-overlap pre-pass flagged 0 candidate pairs this round.`, overflowPairs: [] }
  }
  const overCap = pairs.length > DUPLICATE_PAIR_INLINE_CAP && overflowSidecarPath
  const inlinePairs = overCap ? pairs.slice(0, DUPLICATE_PAIR_INLINE_CAP) : pairs
  const overflowPairs = overCap ? pairs.slice(DUPLICATE_PAIR_INLINE_CAP) : []
  const rows = inlinePairs.map((p) => `- "${p.a}" ~ "${p.b}" (overlap ${p.ratio.toFixed(2)})`).join('\n')
  const overflowRef = overCap ? `\n… and ${overflowPairs.length} more pairs in ${overflowSidecarPath}` : ''
  const block = `\n\nDUPLICATE CANDIDATE PRE-PASS (mechanical, hints only — tuned loose, overlapRatio threshold ${DUPLICATE_GATE_THRESHOLD}): the following scenario-title pairs scored above the overlap threshold and are flagged as likely same-behavior-different-title duplicates:\n${rows}${overflowRef}\n\nBLOCKING (see references/review-rubric-phase5a.md "Duplicate Candidate Gate"): each flagged pair MUST be resolved by qa-refactor via a merge disposition (\`merged-into\`/\`superseded-by\`) recorded in the coverage-preservation audit sidecar — an un-merged flagged pair is a blocking finding.`
  return { block, overflowPairs }
}

// Pure: render the overflow sidecar body (same line format as the inline list).
export function formatOverflowSidecar(overflowPairs) {
  return (overflowPairs || []).map((p) => `- "${p.a}" ~ "${p.b}" (overlap ${p.ratio.toFixed(2)})`).join('\n') + '\n'
}

// Item 003 fix round 1 (finding 7): overflowSidecarPath is threaded through to
// formatDuplicateCandidatesBlock so its cap can actually activate here too — without it,
// `overCap` (pairs.length > CAP && overflowSidecarPath) is always false, so an arbitrarily large
// candidate-pair list would render inline unbounded "if ever wired" onto the live dispatch path.
// This function only needs the rendered block; the sidecar body WRITE stays the I/O edge's job
// (promptBuilders.mjs, mirroring RD-Q2's existing pure/impure split).
export function buildPhase5aDescription({ featureId, runDir, paths, draftScenarios = [], overflowSidecarPath } = {}) {
  const { block: duplicateCandidatesBlock } = formatDuplicateCandidatesBlock(
    findDuplicateCandidates(draftScenarios, DUPLICATE_GATE_THRESHOLD),
    { overflowSidecarPath },
  )
  return `First, read the raw source evidence artifacts directly — ${runDir}/context/confluence_design_${featureId}.md, ${runDir}/context/design_contracts_${featureId}.md (when present), ${runDir}/context/jira_issue_${featureId}.md, ${runDir}/context/jira_related_issues_${featureId}.md — and count the distinct testable behaviors described. If the current draft has materially fewer scenario chains than behaviors found in source artifacts, add the missing scenarios before proceeding with the section-by-section audit.

DESIGN-DOC FEATURE INVENTORY AUDIT (BLOCKING): before any other audit, enumerate every top-level feature surface from the design doc — read confluence_design_${featureId}.md §1 (Introduction), §3 (Design / Key UI Components), and §5 (Testing / Testing Suggestions). When the design enumerates multiple parallel capabilities (numbered list like "1. Copy Selectors, 2. Copy Groups"; an "Two features:" / "Two related capabilities:" framing; or distinct subsections under §3.1.1 / §3.1.2 / §3.1.3 with their own §5.1 testing tables), EACH ONE is a separate feature surface and MUST appear as its own feature-level subcategory under EndToEnd AND Core Functional Flows in the draft. Jira AC's are subset evidence — they constrain ONE feature surface at most and DO NOT define the scope ceiling. Author a literal \`## Design Feature Inventory Audit\` section in ${runDir}/context/review_notes_${featureId}.md with one row per feature surface using the schema \`| feature_id | design_doc_section | feature_name | e2e_subcategory_present | core_subcategory_present | mapped_scenario_titles | disposition |\`. Allowed disposition: \`covered\`, \`partial\`, \`missing\`. Any \`partial\` or \`missing\` row is a Round-1 blocking finding (\`BF-FEAT-<n>\`) — the refactor pass must add the missing feature subcategory before \`accept\`. When the design has only one feature surface, emit a single row with disposition \`covered\` referencing the one feature.

AC CONSOLIDATION RULE: when the coverage ledger lists more than 3 AC rows, multiple AC's that share a single golden user journey for the same feature surface MUST be consolidated into ONE EndToEnd scenario whose title carries a composite tag \`[AC1,AC3,AC4,AC5,AC12]\`. Granular per-AC step-by-step verification belongs in Core Functional Flows, NOT in EndToEnd. The \`## Acceptance Criteria Coverage Audit\` table accepts either a single \`[AC<N>]\`-tagged EndToEnd scenario OR a composite-tag scenario OR a \`[AC<N>]\`-tagged Core Functional Flows scenario as a valid \`mapped\` disposition — Phase 5a MAY refactor a draft that has one EndToEnd scenario per AC into a consolidated form when the AC's share a golden journey, recording the consolidation in \`## Rewrite Requests\`. The validator counts AC's as mapped when ANY scenario title in the draft contains \`[AC<N>]\` (including composite tags), regardless of which top layer holds it.

Completeness audit rule: every ## section of every non-excluded artifact under ${runDir}/context/ must have a row in ## Section Review Checklist or ## Context Artifact Coverage Audit. Zero skip. If an artifact is excluded from review, list it in a ## Excluded Artifacts block with a one-line reason and evidence.

Begin review_notes_${featureId}.md with a ## Artifact Inventory block formatted as:

## Artifact Inventory
- artifact_lookup_${featureId}.md
  - ## Section A
  - ## Section B
- confluence_design_${featureId}.md
  - ## Overview
  - ...

One top-level bullet per artifact file, one sub-bullet per ## heading found in that file. This forces enumeration before auditing. Example: artifact_lookup has 13 sections → inventory lists 13 sub-bullets → review_notes must contain 13 coverage rows.

CONTEXT ARTIFACT COVERAGE AUDIT ROW GRANULARITY: emit ONE \`## Context Artifact Coverage Audit\` row per \`(artifact_path, ## section)\` pair enumerated in the Artifact Inventory above. Files with no \`## \` headings use \`(document)\` as the artifact_section. The validator counts rows per pair — fewer rows than the inventory contains is a hard failure.

COVERAGE PRESERVATION AUDIT COLUMN HEADER: the table header MUST be \`| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |\`. The \`disposition\` column accepts \`pass\` or \`rewrite_required\`. Do not put \`present\`/\`drift\` in the disposition column or \`pass\`/\`rewrite_required\` in \`current_round_status\` — see references/review-rubric-phase5a.md for the worked example.

SECTION REVIEW CHECKLIST FORMAT: the table header MUST be \`| section | checkpoint | status | evidence | required_action |\` with one row per canonical top-layer section. Use checkpoint tokens \`Checkpoint 1\` … \`Checkpoint 14\` (or \`supporting_context_and_gap_readiness\`). When \`status = fail\`, \`required_action\` MUST be non-empty.

BLOCKING FINDINGS ↔ REWRITE REQUESTS PAIRING: every \`BF-N\` row in \`## Blocking Findings\` MUST be paired in \`## Rewrite Requests\`. The recommended format is to use the same \`BF-N\` id as the first cell of the rewrite-request row (cleanest). The legacy required-action-substring pairing is still accepted but error-prone — prefer the BF-id form.

COVERAGE COMPLETENESS LENS AUDIT (BLOCKING): when ${runDir}/context/design_contracts_${featureId}.md is present, walk every \`CT<N>\` row first and map each contract to one or more lens ids — Category A (normative clauses) maps most often to PATH_PARITY or NEGATIVE_VISIBILITY; Category B (key risk areas) flags lenses the design author explicitly called out; Category C (internal-state contracts) maps to INTERNAL_MODEL_PARITY; Category D (negative requirements) maps to NEGATIVE_VISIBILITY; Category E (permutation matrices) maps to SET_MEMBERSHIP, COMPOSITION_MATRIX, and CROSS_BOUNDARY_REF_CLEARING. For each lens with mapped contracts, cite the \`CT<N>\` ids in the \`evidence\` column. Then emit a literal \`## Coverage Completeness Lens Audit\` section in ${runDir}/context/review_notes_${featureId}.md. Use the schema \`| lens_id | lens_name | applicable | evidence | gap_summary | status |\`. Apply each of the nine feature-agnostic lenses to the current draft and the evidence under ${runDir}/context/. All nine lens rows MUST be present: SET_MEMBERSHIP (are all-in / none-in / partial set-membership variants tested?), NEGATIVE_VISIBILITY (for every new affordance, is each surface/mode/state/unit-type where it MUST NOT appear asserted?), INTERNAL_MODEL_PARITY (for every internal-state contract surfaced by the design — named registries, mode flags, structural invariants — is there an internal-model assertion paired with the visual outcome?), COMPOSITION_MATRIX (for every heterogeneous composition the design enumerates, is each combination — including no-X and X-alone — exercised?), PATH_PARITY (for every parity path — undo/redo, save-reload, regression of pre-existing flows — is each path the new operation reaches covered?), UNIT_VS_CONTAINER (when same surface exposes both unit-level and container-level operations, is the negative-collision case asserted?), CROSS_BOUNDARY_REF_CLEARING (when cross-references span a boundary the feature does not preserve, are references explicitly cleared on the destination with no broken-reference indicator?), NEGATIVE_OF_POSITIVE (for every positive rule the design enumerates — "rule R applies in context X" — is there an explicit scenario in a non-X context asserting that R does NOT apply?), CROSS_REF_FAMILY_ENUMERATION (when the feature touches an entity that holds multiple distinct families of cross-references — targets, legend associations, vis-as-filter bindings, formula deps — does the draft enumerate every family the surface admits, not just the one most prominently named in the design?). For each lens, set applicable=yes or no based on whether the design exhibits the lens's structural shape; cite the context-artifact section that established applicability (or, when applicable=no, explain why the lens does not apply). When the lens applies and the draft already covers it, status=pass. When the lens applies and the draft has gaps, status=fail, gap_summary names the specific missing scenarios, AND pair the row with a \`BF-LENS-<lens_id>\` Blocking Finding + matching Rewrite Request so the refactor pass adds the missing scenarios before \`accept\`. See references/coverage-completeness-lenses.md for the full lens definitions and a worked example.

DESIGN-VOCAB PLACEMENT: Put design-vocabulary tokens such as \`msDynamicUCAffectedViews\` on an indent-4 subcategory heading (\`- Execution round and <token>\`). Never put them on a \`* <P?>\` scenario-title line (indent-8). \`validateExecutableSteps\` treats that line as an action step.

FINDING TIERING (Round 1 vs Round 2+): use \`## Blocking Findings\` only for items that BLOCK round 1 (validator failures, acceptance-gate violations, missing AC mappings). Recoverable taxonomy concerns, fixture rename suggestions, and missing Out-of-Scope rationale rows go in \`## Advisory Findings\` on round 1 — they may be promoted to blocking on round 2 if unresolved. See references/review-rubric-phase5a.md "Finding Tiering Policy" for the full tier table.

Then: read every intermediate context artifact already present under ${runDir}/context, audit ${runDir}/context/artifact_lookup_${featureId}.md with a section-by-section review, refactor ${paths.inputDraftPath}, and write ${runDir}/context/review_notes_${featureId}.md, ${runDir}/context/review_delta_${featureId}.md, and ${paths.outputDraftPath}. Do not remove, defer, or move a concern to Out of Scope unless source evidence or explicit user direction requires it. The pass must preserve or enrich evidence-backed coverage, self-review against the Phase 5a rubric, may do one bounded supplemental research pass when evidence is insufficient, and must end with an explicit review_delta disposition of either accept or return phase5a.

JOURNEY SYNTHESIS TABLE SYNC: if you rename or retitle any scenario while refactoring ${paths.inputDraftPath}, you MUST update every matching chain segment in the \`## Journey Synthesis Table\` in the same edit. Stale chain titles — chain segments referencing a scenario title that no longer exists in the draft — are now validator failures, not warnings. Scan every \`happy_path_chain\`, \`interruption_chain\`, and \`recovery_chain\` cell for renamed titles before writing ${paths.outputDraftPath}.

GESTURE LINT INTEGRATION: read ${runDir}/context/gesture_lint_${featureId}.md (emitted by the orchestrator before this phase runs). For every warning row in that file, add one entry under \`## Advisory Findings\` in ${runDir}/context/review_notes_${featureId}.md with finding id \`AF-GESTURE-<n>\`, citing the line number, ui_element, and leaked_token. If the gesture lint file contains \`no figma_metadata available\` or \`0 warnings\`, record that under \`## Advisory Findings\` as a single \`AF-GESTURE-0\` row noting that lint was empty or skipped (this satisfies the artifact inventory and avoids the appearance of suppression).

ACCEPTANCE CRITERIA COVERAGE AUDIT: emit a literal \`## Acceptance Criteria Coverage Audit\` section in ${runDir}/context/review_notes_${featureId}.md. Read every \`AC<N>\` row from \`## Acceptance Criteria Traceability\` in ${runDir}/context/coverage_ledger_${featureId}.md and the current draft ${paths.inputDraftPath}. For each AC, write one table row in the format \`| AC<N> | <ac_text> | mapped|unmapped|out_of_scope | <mapped_scenario_titles or em-dash> |\`. Use \`mapped\` when an EndToEnd scenario in the draft begins with \`[AC<N>]\`; use \`unmapped\` when none exists; use \`out_of_scope\` with an evidence-backed justification cell when the AC was explicitly deferred. When the coverage ledger says \`_no acceptance criteria found_\`, emit the section heading followed by \`_no acceptance criteria — gate auto-satisfied_\` and no rows.

RISK TRACEABILITY AUDIT (BLOCKING when ${runDir}/context/coverage_ledger_${featureId}.json carries \`risk_vectors[]\`): emit a literal \`## Risk Traceability Audit\` section in ${runDir}/context/review_notes_${featureId}.md with one row per \`risk_vectors[]\` row, schema \`| risk_id | priority | scenario_titles | coverage | route | disposition |\`. \`coverage\` ∈ \`direct\` / \`partial\` / \`deferred\` / \`none\`. Every P0/P1 risk MUST be \`direct\` before \`accept\`: ONE scenario (or one explicit \`Depends on:\` ordered journey — unrelated adjacent scenarios cannot combine) carrying the risk's preconditions, transitions, boundaries when specified, a declared \`Applies to:\` coordinate, and a verification leaf whose observable kind matches the risk's oracle, tagged with a \`- Risk refs: <risk_id>\` line. Risk priority is route-independent — verified WebStation parity, native-editor, mobile, or manual evidence all satisfy P0/P1 — but a required manual gate without recorded evidence blocks overall completion and blocks \`accept\`. \`partial\` is visible-but-insufficient for P0/P1: nearby coverage is not a reproduction oracle ("checkbox persists after reopen" cannot catch "unchecked checkbox still executes hierarchical sort"). P2/P3 rows may be \`partial\`/\`deferred\` ONLY with an evidence-backed accepted-risk disposition recorded as an approved \`deferred_coverage[]\` ledger entry (\`risk_id\`, \`estimated_cost\`, \`reason\`, \`approval_role\`, \`approved_by\`). Your audit evidence is REVIEWER evidence — re-derive coverage from the draft and the ledger yourself; never copy the implementer's own claims forward. An unresolved source conflict (a ledger \`contradictions[]\` row without a mapped risk) is a blocking finding (\`BF-RISK-<n>\`). When the ledger JSON has no \`risk_vectors[]\`, emit the heading followed by \`_no risk vectors — audit auto-satisfied_\`.${duplicateCandidatesBlock}`
}
