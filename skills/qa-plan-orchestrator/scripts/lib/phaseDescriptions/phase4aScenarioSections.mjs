// Phase 4a prompt section renderers (scenario-syntax/matrix half),
// extracted out of phase4a.mjs (module decomposition batch 1b). See
// phase4aEvidenceSections.mjs for the shared contract (each function
// returns one section's exact text, no leading/trailing blank line).

export function buildScenarioSyntaxSection() {
  return `Scenario syntax (MANDATORY): Every scenario bullet MUST be prefixed with a priority tag of the form \`* <P0>\`, \`* <P1>\`, \`* <P2>\`, or \`* <P3>\` followed by plain-prose description. The downstream layering validator detects scenario bullet rows by matching \`<P\\d+>\` anywhere on the line (see qaPlanValidators.mjs); a bullet without a \`<P?>\` tag is treated as a non-scenario layer and counts as zero scenario coverage. Use \`<P3>\` for Out of Scope / lowest-signal scenarios that phase4b may group under Out of Scope / Assumptions. Worked example:

    - Report open
        - Happy path
            * <P0> open a saved report linked to a production dashboard and confirm data loads without errors
            * <P1> open a saved report from the library, see the last-saved layout render within 3 seconds
            * <P2> open a saved report with a stale data source, see a clear "refresh needed" banner
            * <P3> open a saved report with an experimental layout toggle and note any rendering differences`
}

export function buildSurfaceModeMatrixSection({ runDir }) {
  return `## Surface×mode matrix (mandatory)

Each scenario states its behavior ONCE — never author a separate scenario per surface for the same behavior. Declare where the scenario must pass with a FIRST leaf line immediately under the scenario bullet, before the atomic action chain: \`- Applies to: <Surface-coordinate>/<mode>; <Surface-coordinate>/<mode>; …\` (one or more coordinate/mode pairs, semicolon-separated). Every pair MUST be selected VERBATIM from this run's \`${runDir}/coverage_spine.json\` \`platform_matrix\` array (\`{token, modes, def}\` entries) — never invent a token or a mode; read the entry's \`def\` to confirm the coordinate matches the scenario's intent. When \`${runDir}/coverage_spine.json\` does not yet exist for this run, describe the surface in the scenario title and steps using the most specific language the evidence supports, and omit the Applies-to line rather than fabricate a coordinate-shaped token.

ROLL-UP BAN: the Applies-to matrix line IS the roll-up mechanism — a scenario listing three coordinates on one Applies-to line already covers all three. Do NOT additionally write a scenario that claims the feature is consistent across surfaces or otherwise summarizes cross-surface behavior in prose instead of a concrete matrix line (banned shapes include "behaves consistently across surfaces" and "renders on every surface it was saved on"). Delete any such scenario and fold its coordinates into the Applies-to line of the scenario(s) it was summarizing.

CLAIM MATRIX, NOT EXECUTION MATRIX: \`Applies to:\` is the scenario's CLAIM matrix — it must NOT imply exhaustive execution on every listed coordinate. Execution downstream selects one master coordinate and covers the other claimed coordinates with risk-driven canaries; never author per-coordinate copies of the same behavior to "guarantee" execution everywhere.`
}

export function buildDimensionIterationSection({ runDir }) {
  return `## Dimension iteration (mandatory when the spine surfaces content dimensions)

Content dimensions — \`${runDir}/coverage_spine.json\` \`dimensions[]\` (each \`{id, values[]}\`, e.g. metric data types, sortable object types, render modes) — are declared with a sibling first-leaf line placed with (after) the \`Applies to:\` line, before the atomic action chain:

    - Iterates: <dimension-id> = <value>; <value>; …

One dimension per line, repeatable (author one \`Iterates:\` line per dimension the scenario exercises). Every \`<dimension-id>\` and every \`<value>\` MUST be selected VERBATIM from this run's \`${runDir}/coverage_spine.json\` \`dimensions[]\` — never invent a dimension id or a value, exactly as the Applies-to line selects tokens from \`platform_matrix\`. When \`${runDir}/coverage_spine.json\` does not yet exist for this run, describe the dimension in the scenario title/steps and OMIT the \`Iterates:\` line rather than fabricate a dimension-shaped token.

For EVERY spine dimension the draft MUST do exactly ONE of:

- **enumerate** — author a separate per-value scenario, when behavior materially differs per value;
- **iterate** — author ONE scenario carrying an \`Iterates:\` line whose steps instruct executing each declared value (e.g. a "for each declared value, …" step), when behavior is uniform across values;
- **disposition** — record a justified \`unconfirmed\` / \`out-of-scope\` / \`deferred: below-budget\` ledger row.

BARE-SAMPLING BAN: exercising ONE value in the steps while the Scenario Mapping Table claims the whole dimension row is a CONTRACT VIOLATION — the phase-6 spine-coverage validator rejects the unproven value rows. The roll-up ban extends here: the \`Iterates:\` line IS the iteration mechanism, so prose like "repeat for all data types" or "for every object type" WITHOUT an \`Iterates:\` declaration line is BANNED (parallel to the Applies-to prose-roll-up ban).

UNIFORM-VALUE RULE: uniform values belong in ONE \`Iterates:\` scenario; separate per-value scenarios are allowed only when behavior or the oracle DIFFERS per value. No single value dimension may exceed 15% of the draft's executable checks without distinct-path evidence.

API-ROUTE IS NOT A CLIENT SKIP: an API route on a spine value is evidence origin, not a skip for the client journey. If \`feasibility.authoring_surfaces\` includes a client host (Library, Workstation, Webstation, BIWeb) and \`feasibility.routes\` includes \`api\`, the draft MUST include a Core Functional Flows (not extra EndToEnd) client journey that Saves/exercises that kind on that host. \`## Automation suggestions\` unit rows are additional, never a substitute: unit-coverage suggestions are additional. Hide-gates, operator Out of Scope, and unused API \`type: replace\` remain skippable.

## Value roles (mandatory when dimensions[].values[] carry role metadata)

When a spine dimension's \`values[]\` entries are OBJECTS carrying \`role\` metadata (\`representative\` / \`promoted\` / \`collapsed\` — the Task 4B value-equivalence contract), the enumerate-vs-iterate choice is already decided per value; draft exactly:

- **One scenario per representative.** That scenario's \`Iterates:\` line lists the representative FIRST, then every value collapsed into it (\`collapsed_into\` = the representative), e.g. \`- Iterates: metric-data-type = Integer; Long\`. The collapsed members on that line are a VISIBLE EQUIVALENCE CLAIM — the representative's execution stands in for them via the recorded shared-path evidence — not extra execution units. Never silently drop a collapsed member from the line, and never author a separate scenario for a collapsed value.
- **One direct scenario per promoted value**, carrying its declared \`boundaries[]\` as explicit boundary checks: each boundary (e.g. \`zero-falsy\`) gets its own step and an observable verification leaf in that scenario. A promoted value never hides inside the representative's \`Iterates:\` line.
- **Representatives are fixed upstream** — each was chosen as authorable with verified typed observability (with substitution already applied by the partitioner). Do NOT swap in a different value at drafting time; if a representative looks infeasible, that is a finding for review, not a silent rewrite.

## Risk refs (mandatory when the coverage ledger carries risk_vectors[])

Declare which ledger risk vectors a scenario directly covers with a sibling first-leaf line placed with (after) the \`Applies to:\` / \`Iterates:\` lines, before the atomic action chain:

    - Risk refs: risk_7e3f2a1c; risk_a81d9b20

Each id MUST be a \`risk_<8hex>\` semantic id copied VERBATIM from \`risk_vectors[]\` in \`${runDir}/context/coverage_ledger_<FEATURE_ID>.json\` — display ordinals like \`RISK-3\` are optional human labels and never valid in this line. The phase-5a/6 traceability gate verifies each claim STRUCTURALLY: the scenario must carry that risk's preconditions, transitions, boundaries when specified, one declared coordinate on its \`Applies to:\` line, and a verification leaf whose observable kind matches the risk's oracle. A multi-scenario journey may satisfy one risk only when each later scenario declares \`- Depends on: <exact previous scenario title>\` forming one ordered journey — unrelated adjacent scenarios cannot combine. Risk priority is route-independent (verified WebStation parity, native-editor, mobile, or manual evidence all satisfy P0/P1), but a required manual gate without recorded evidence blocks overall completion. When the ledger JSON has no \`risk_vectors[]\`, omit this line.`
}

export function buildCommonSetupSection() {
  return `## Common Setup (mandatory when preambles repeat)

When two or more scenarios share an identical sign-in / open / navigate-to preamble, factor it into a \`## Common Setup\` section — its own top-level heading placed immediately after \`## Pre-Requisites\`, before the first canonical/subcategory bullet — instead of restating the preamble per scenario. Grammar (parsed verbatim by \`skills/qa-browser-test/scripts/lib/commonSetup.mjs\`):

    ## Common Setup

    ### CS-1
        - Sign in as USR_Author with ENV_Default
        - Navigate to the target dashboard
    ### CS-2
        - Open the target dashboard in edit mode

- Each \`### CS-N\` sub-heading is followed by one or more INDENTED bullet steps (at least one leading space) — a flush-left bullet ends the Common Setup section.
- CS steps carry ACTION TEXT ONLY — there is no per-step expected-result slot; do not add an "Expected:" line under a CS step.
- An empty CS block (a \`### CS-N\` heading with zero indented steps beneath it) is FORBIDDEN — the resolver silently drops every scenario step that references it, and the missing setup never runs. Every \`CS-N\` you declare MUST carry at least one step.
- A scenario step references a block instead of restating it: \`- From Common Setup CS-1\` (optionally followed by trailing action text on the same step, e.g. \`- From Common Setup CS-1, then click Edit\`).`
}

// The tail's static intro (before featureTokenBlock is appended).
export function buildTailIntroSection({ runDir }) {
  return `Stay below canonical top-layer grouping (subcategory-first). You may do one bounded supplemental research pass with shared skills when evidence is insufficient, save any new artifact under ${runDir}/context, and update artifact lookup references before finishing.`
}

// The ACCEPTANCE CRITERIA TAGGING + Journey Synthesis Table block — only
// rendered for user-facing features. Returns the block WITHOUT its leading
// "\n\n" (the assembler supplies that, matching the ternary's original
// `\n\nACCEPTANCE CRITERIA...` true-branch opening).
export function buildAcceptanceCriteriaJourneySection({ runDir, featureId, paths }) {
  return `ACCEPTANCE CRITERIA TAGGING (user-facing features only): for every \`AC<N>\` row in \`${runDir}/context/coverage_ledger_${featureId}.md\`'s \`## Acceptance Criteria Traceability\` section, emit ONE EndToEnd-bound scenario whose title is prefixed inline with \`[AC<N>]\` after the priority tag — for example: \`* <P1> [AC1] Free-form Copy Group from canvas group header to a different page lands the entire group on the destination\`. The scenario chain MUST end at an observable outcome that matches the AC's outcome. EndToEnd scenarios that do NOT carry an \`[AC<N>]\` tag MUST be justified in the \`## Journey Synthesis Table\`'s \`na_justification\` column as a "synthesis journey" with an explicit evidence pointer. When the coverage ledger says \`_no acceptance criteria found_\`, this rule does not apply.

## Journey Synthesis Table (user-facing features only)

After identifying user journeys, emit a literal \`## Journey Synthesis Table\` heading in the draft followed by a markdown table with at least one row per journey. Required columns:

    journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification

See references/journey-synthesis-contract.md for the full contract — format rules, N/A justification patterns, and the row-preservation invariant.

VERBATIM CHAIN-SEGMENT RULE (mandatory, source of phase-4b/5a chain-validation failures when violated): every \`→\`-separated segment in a \`happy_path_chain\` / \`interruption_chain\` / \`recovery_chain\` cell MUST be a **verbatim scenario title** from this same draft. "Scenario title" means the text after the \`<P?>\` priority tag on a \`* <P?> …\` bullet, including any \`[AC<N>]\` prefix preserved exactly. Prose chain segments ("Open dashboard in design mode → open three-dot menu …") are forbidden — the chain is a manifest of scenario IDs, not a re-narration. When a journey has no link for a chain (no interruption case, no recovery case), use a single em-dash \`—\` (or \`N/A\`) for the entire cell and document the reason in \`na_justification\`. Do NOT write descriptive prose stubs.

Concrete example row (use the Unicode arrow "→" U+2192, NOT the ASCII "->" digraph; every chain segment is a verbatim scenario title that also appears as \`* <P?> …\` elsewhere in the draft):

| Edit embedded report | [AC1] Open report and edit cell → [AC1] Save draft preserves edit → Last-edited timestamp updates | Network drop mid-save → Retry prompt shown | Save fails → Draft preserved locally | jira_issue_BCIN-7289.md §Acceptance Criteria | — |

CRITICAL — no ASCII arrows anywhere in the draft. validatePhase4aSubcategoryDraft (qaPlanValidators.mjs:1017) fails the draft the moment it sees the literal two-character sequence "->" (dash + greater-than). Use the Unicode arrow "→" (U+2192) or the plain word "then" in every chain step, including rows of the Journey Synthesis Table. Search the finished draft for "->" before signalling completion; if any match, replace each with "→" or "then".

MANDATORY FINAL CHECKLIST before writing ${paths.outputDraftPath}:
(The checklist below is for your own pre-flight verification only. DO NOT copy it into the output draft as a \`## Final Self-Check\` / \`## Self-Check\` / \`## Pre-Flight Check\` section — the validator strips trailing self-check sections defensively but the canonical output draft contains only the QA plan content. Any bullets inside such a leaked section would otherwise be parsed as orphan subcategories and fail validation.)
- [ ] The draft contains \`## Journey Synthesis Table\` as a literal \`## \` heading (copy verbatim — no h3, no renaming).
- [ ] \`## Journey Synthesis Table\` has at least one data row following the pipe-delimited header (\`| journey_name | … |\`); an empty table fails the post-validator at qaPlanValidators.mjs:1730.
- [ ] Every journey identified in the draft appears as its own row; if a journey has no interruption or recovery path, fill the column with an N/A justification rather than leaving the row out.
- [ ] The draft contains zero occurrences of the ASCII "->" digraph (grep for it in the finished file); every chain arrow uses "→" or "then".
- [ ] Every subcategory bullet (indent 2) MUST be followed by at least one scenario bullet (\`* <P?>\`) before the next subcategory or end-of-file. \`validatePhase4aSubcategoryDraft\` iterates each block and fails if a block has zero scenario bullets. Commentary-only subcategories (deferred / out-of-scope / "operational concern") are not allowed — either add a \`<P3>\` scenario bullet or move the text into \`## Explicit Exclusions\` at the end of the draft.
- [ ] Every scenario's first leaf line is an \`Applies to:\` line naming coordinates VERBATIM from \`platform_matrix\`, and no scenario summarizes cross-surface behavior in prose instead of a matrix line. Every \`### CS-N\` under \`## Common Setup\` has at least one indented step.
Do not report completion until every box is checked — the retry loop will fail this phase otherwise.`
}
