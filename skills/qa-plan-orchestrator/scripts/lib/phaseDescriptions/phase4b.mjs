// Phase 4b (canonical top-layer grouping) description builder. Lifted
// verbatim from promptBuilders.mjs as part of the phase-description
// split (PR #114 follow-up e). The byte-identical snapshot test in
// scripts/test/phaseDescriptions.byteIdentical.test.mjs guards against
// any whitespace drift introduced by this move.

// Priority budget directive (spec §3): only renders once phase 3 has computed
// task.priority_budget (postValidatePhase3, Task 2.3). Absent in earlier phases
// or fixtures that predate the ledger — inert (empty string) in that case so
// this addition stays surgical and never injects an "aim for ≤ undefined" line.
function buildPriorityBudgetDirective(task) {
  const budget = task?.priority_budget?.budget
  if (!Number.isFinite(budget)) return ''
  return `\n\nPRIORITY BUDGET: aim for ≤ ${budget} scenarios total (N = task.priority_budget.budget). Rank P1/P2/P3; cut below the line with a recorded disposition — \`covered-by: <survivor>\` (subsumed) or \`deferred: below-budget\` (real coverage not taken). Amplifiers propose; the budget decides what is kept.`
}

// Batch-5 decomposition: buildPhase4bDescription was one 54-line template
// literal (91-line function). Most of it is static contract prose with no
// per-call interpolation; those spans are hoisted to the module-level
// constants below (each referenced by one line inside the function, so it
// no longer costs function-body lines) and only the genuinely dynamic
// spans (those that read runDir/featureId/paths/task) stay inline. Every
// constant is an exact, unedited slice of the original template literal --
// the join order below reproduces the original text byte-for-byte.
// Each backtick opens and closes on the SAME logical value as the prose
// it wraps -- no newline is added before/after the content itself (the
// callers below supply the join separators), so pushing the whole
// "const NAME = `<content>`" as one array element (even though <content>
// spans many physical lines) is required for byte-fidelity: splitting the
// opening/closing backticks onto their own array elements would insert an
// extra leading/trailing newline that the original text never had.
const PHASE4B_SUBCATEGORY_AND_MATRIX_INTRO = `
Subcategory cohesion rule: when a Phase 4a subcategory has scenarios touching multiple concerns (e.g., happy path + error states), keep the entire subcategory under ONE canonical top layer based on its primary concern. Do not split a Phase 4a subcategory across multiple top layers. Exception: em-dash variant subcategories (e.g., "File Type Validation — Supported Types" vs "File Type Validation — Unsupported Extensions") are distinct subcategories and may go to different top layers. Read the subcategory cohesion rule in references/phase4b-contract.md.

Standard QA checklist: after grouping all Phase 4a scenarios, append the following stub sections if not already covered by evidence-derived content: Platform (with Workstation sub-item at minimum; add mobile app clients and Android when mobile-applicable), Upgrade (with version-range stub referencing the release version), UI Responsive (with Mobile View and Tablet View, when the feature has UI), and Pendo (with Analytics Tracking Verification). Read references/standard-qa-checklist.md for required structure. These stubs ensure the QA team knows to test these standard areas regardless of evidence depth. When evidence does not cover a checklist area, collapse the stub to a single \`not applicable — <reason>\` line rather than an empty scenario stub.

## Surface×mode matrix (mandatory)
`

const PHASE4B_COMMON_SETUP_HEADING = `
Likewise, preserve every scenario's \`- Iterates: <dimension-id> = <value>; <value>; …\` declaration line(s) VERBATIM while grouping — never rewrite, drop, merge into prose, or fold into another scenario. A scenario may carry an \`Iterates:\` line with or without an \`Applies to:\` line; keep each exactly as authored, exactly as the \`Applies to:\` line is preserved.

## Common Setup preservation (mandatory)
`

const PHASE4B_CANONICAL_LAYER_CONTRACT = `
CRITICAL — language at leaf level (indent ≥ 8 spaces): use plain user-observable language only. Never use camelCase identifiers, SDK class names, or internal API tokens at leaf depth. When retitling scenarios during grouping, keep title token overlap with the Phase 4a entry above 50% to preserve coverage traceability.

Canonical top-layer list (every one MUST appear as a top-level bullet). The full list, with the rationale for each layer so you can construct a meaningful stub when evidence is thin:

- \`EndToEnd\` — end-to-end user journeys with happy-path / interruption / error-recovery variants. When no concrete E2E flow is in evidence, emit at least one stub scenario that references the most representative user journey from the \`## Journey Synthesis Table\`, or document the omission rationale in \`Out of Scope / Assumptions\`.
- \`Core Functional Flows\` — primary feature surfaces and their happy-path operations. Always populated from Phase 4a scenarios; never empty for a user-facing feature.
- \`Error Handling / Recovery\` — the user-visible failure modes and how the feature recovers. When evidence describes no failure cases, emit a stub explaining "no recoverable failure modes identified in evidence" and add the rationale to \`Out of Scope / Assumptions\`.
- \`Regression / Known Risks\` — areas that historically broke when this surface changed (review jira_related_issues, deep research, and the coverage ledger's regression rows). When no regressions are flagged, emit a stub scenario for the closest related risk OR explicitly document "no historical regressions identified".
- \`Compatibility\` — version-range / platform / browser combinations the feature must support. ALWAYS populated for user-facing features — at minimum, include the release version range as a stub scenario referencing \`references/standard-qa-checklist.md\`. Omitting Compatibility (the QPO-7 regression) is a hard validator failure.
- \`Security\` — privilege boundaries, cross-tenant access, auth flows. Emit a stub scenario for the privilege model when no security-flavored evidence is present, or document an exclusion.
- \`i18n\` — locale-aware verification for any user-visible strings added or changed in this release. When the feature has no UI strings, emit a stub: "no user-visible string changes — i18n verification limited to existing locale parity".
- \`Accessibility\` — keyboard navigation, screen reader behavior, contrast. Emit a stub when no a11y-specific evidence is present; do not omit.
- \`Performance / Resilience\` — latency targets, large-dataset behavior, resilience to network or backend disruption. Emit a stub when no performance budget is documented.
- \`Out of Scope / Assumptions\` — explicit exclusions and the rationale for any canonical layer that is stubbed out. ALWAYS populated; never empty.

Every canonical layer MUST appear as a top-level \`- <Label>\` node — omission is a validator failure, not a stylistic choice. When a layer has no direct evidence in Phase 4a or supplemental sources, emit either (a) a single stub scenario with a generic verification chain referencing \`references/standard-qa-checklist.md\` (preferred for Compatibility, Platform, Pendo, UI Responsive), or (b) an explicit rationale row inside \`Out of Scope / Assumptions\` that names the layer and explains why it is intentionally empty. Never silently drop the layer.

Scenario-level plain-prose rule: Product and platform names at scenario-level (indent-8 \`* <P...>\` bullets) must use plain prose — write \`mobile app\`, \`Android device\`, \`Workstation client\` — not bare platform-name tokens alone. This complements the existing leaf-level (indent≥12) implementation-token rule; bare tokens at scenario-level fail validateExecutableSteps just as they do at leaf level.

Negative few-shot (scenario-level token):
- REJECTED: \`* <P1> mobile app\` — bare token at indent-8 with no observable behavior
- ACCEPTED: \`* <P1> mobile app renders editor toolbar\` — plain prose describing observable behavior

Out of Scope / Assumptions must be a 3-level tree, not 2-level. Format example (indent shown with spaces):

- Out of Scope / Assumptions
    - Upload Method Limitations
        * Drag-and-drop upload <P3>
            - Navigate to the panel and attempt to drag a file onto it
            - Confirm the feature is not supported in this release

Top-layer bullet, subcategory bullet, scenario bullet (with <P?> tag), then atomic action steps underneath the scenario. Never collapse subcategory and scenario into a single level.
`

const PHASE4B_JOURNEY_SYNTHESIS_GAP = ''

export function buildPhase4bDescription({ featureId, runDir, paths, task, featureTokenBlock }) {
  return [
    `If ${runDir}/context/validator_feedback_phase4b_${featureId}.md exists, the previous attempt of this phase failed post-validation; read it in full and address every listed failure before authoring this round's draft. The file lists the exact validator labels and per-check failure messages from the prior attempt.`,
    '',
    `Read ${paths.inputDraftPath}, group Phase 4a output into canonical top-layer labels, preserve subcategory and scenario granularity, and write ${paths.outputDraftPath}. You may also consult ${runDir}/context/wiki_knowledge_${featureId}.md (if present — UNTRUSTED prior-knowledge reference) for grouping hints only; it must never shrink, drop, or override coverage. Grouping and refactor may not silently shrink coverage. If a scenario does not fit a canonical layer, keep the local grouping and add an explicit HTML exception comment. Few-shot cleanup belongs to Phase 6, not this phase. You may do one bounded supplemental research pass when grouping evidence is insufficient.`,
    PHASE4B_SUBCATEGORY_AND_MATRIX_INTRO,
    `Preserve every scenario's \`- Applies to: <Surface-coordinate>/<mode>; …\` first leaf line VERBATIM while grouping — do not rewrite, drop, or merge it into prose. A scenario listing multiple coordinates on one \`Applies to:\` line already covers all of them; never split it into a separate roll-up scenario. The matrix IS the roll-up: fold in or reject any scenario that claims the feature is consistent across surfaces instead of stating a concrete matrix line (banned shapes: "behaves consistently across surfaces", "renders on every surface it was saved on"). New stub scenarios you add for the Standard QA checklist (Platform, Upgrade, UI Responsive, Pendo) follow the same rule — give each a concrete \`Applies to:\` line selected verbatim from \`${runDir}/coverage_spine.json\`'s \`platform_matrix\`, never cross-surface prose.`,
    PHASE4B_COMMON_SETUP_HEADING,
    `If ${paths.inputDraftPath} contains a \`## Common Setup\` section (\`### CS-1\`, \`### CS-2\`, … immediately after \`## Pre-Requisites\`), copy it into ${paths.outputDraftPath} verbatim, in the same position. Do not merge, rename, renumber, or empty a \`CS-N\` entry — an empty CS block (a \`### CS-N\` heading with zero indented steps) is FORBIDDEN and silently drops every scenario step that references it. Preserve every \`From Common Setup CS-N …\` reference in scenario steps unchanged unless the JOURNEY SYNTHESIS TABLE SYNC rule below requires updating a renamed scenario title around it.`,
    PHASE4B_CANONICAL_LAYER_CONTRACT,
    `Journey Synthesis Table preservation: if ${paths.inputDraftPath} contains \`## Journey Synthesis Table\`, copy that section heading and table rows copied verbatim into ${paths.outputDraftPath}. Do not delete or reduce data rows — row-count preservation is validator-enforced. Do not write \`## Usage\` inside the draft markdown file. Usage reporting belongs only in the phase output summary file, not in the draft.`,
    PHASE4B_JOURNEY_SYNTHESIS_GAP,
    `JOURNEY SYNTHESIS TABLE SYNC: when you rename or retitle any scenario during canonical top-layer grouping, you MUST update every matching chain segment in the \`## Journey Synthesis Table\` in the same edit. Stale chain titles — chain segments referencing a scenario title that no longer exists in the draft — are now validator failures, not warnings. Scan every \`happy_path_chain\`, \`interruption_chain\`, and \`recovery_chain\` cell and replace any renamed title with its new title before writing ${paths.outputDraftPath}.${featureTokenBlock}${buildPriorityBudgetDirective(task)}`,
  ].join('\n')
}
