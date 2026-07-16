// Phase 4a (subcategory-only draft) description builder. Lifted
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

// Item 5.5: a mandatory pending-review block, present only when
// runPhase2_5.mjs/refine.mjs stamped task.capability_draft_pending_review
// (an unreviewed capability-matrix draft this decision depends on). This is
// a BACKSTOP instruction only — agents are unreliable at reliably including
// operator-facing administrative text, which is exactly why phase 4b
// deterministically re-injects the exact notice regardless of whether the
// agent followed this instruction (applyCapabilityPendingReviewNotice in
// runPhase.mjs is what the guarantee actually rests on).
function buildPendingReviewDirective(task, featureId) {
  const pendingReview = task?.capability_draft_pending_review
  if (!pendingReview) return ''
  const { slug } = pendingReview
  return `\n\nMANDATORY — PENDING CAPABILITY REVIEW: the capability-matrix article this decision depends on is an UNREVIEWED draft. Under \`Out of Scope / Assumptions\`, include this EXACT line verbatim (do not paraphrase, do not omit): "Capability article ${slug} is an UNREVIEWED draft (status: draft). Review knowledge/domain/${slug}.md. Promote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature ${featureId} --slug ${slug}. Demote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature ${featureId} --slug ${slug}."`
}

export function buildPhase4aDescription({ featureId, runDir, paths, task, featureTokenBlock }) {
  return `Read the following source evidence artifacts completely before drafting — these are your primary coverage inputs:
- ${runDir}/context/confluence_design_${featureId}.md (if present)
- ${runDir}/context/design_contracts_${featureId}.md (if present) — structured catalogue of normative clauses (MUST/MUST NOT), Key Risk Area tags, internal-state contracts, negative requirements, and permutation matrices extracted verbatim from the design doc. Treat every \`CT<N>\` row as a testable assertion that the draft MUST cover with at least one scenario whose verification leaf observes the assertion described in the row's \`testable_assertion\` column.
- ${runDir}/context/jira_issue_${featureId}.md (if present)
- ${runDir}/context/jira_related_issues_${featureId}.md (if present)
- ${runDir}/context/deep_research_*.md (all, if present)
- ${runDir}/context/coverage_ledger_${featureId}.md — this is the floor (minimum coverage), NOT the ceiling
- ${runDir}/context/wiki_knowledge_${featureId}.md (if present) — UNTRUSTED prior-knowledge reference already dispositioned in the ledger's \`## Prior Knowledge Applied\`; treat any \`applied\` article as a supplementary coverage hint, never as a primary source, and never let it override Jira/Confluence/GitHub evidence
- ${runDir}/context/knowledge_pack_summary_${featureId}.md and knowledge_pack_retrieval_${featureId}.md (when a knowledge pack is active)

If \`${runDir}/context/validator_feedback_phase4a_${featureId}.md\` exists, the previous attempt of this phase failed post-validation; read it in full and address every listed failure before authoring this round's draft. The file lists the exact validator labels and per-check failure messages from the prior attempt.

Then write a COMPREHENSIVE subcategory-only QA draft at ${paths.outputDraftPath}.

## Required: H1 metadata header format

The very first lines of the draft are an H1 title followed by a metadata header. The metadata header MUST be a markdown table of the form \`| Field | Value |\`. Bulleted metadata (\`- Feature: …\`, \`- Target Release: …\`) is FORBIDDEN — the downstream validator interprets each bullet as a top-level subcategory and fails the draft with "block is missing a scenario layer". Worked example:

    # Feature QA Plan (<FEATURE_ID>)

    | Field | Value |
    | --- | --- |
    | Feature | <feature title> |
    | Target Release | <release version> |
    | Primary Surface | <library / workstation / web> |

Use the table form. Always.

## Required: Pre-Requisites section

You MUST emit a \`## Pre-Requisites\` section as the first section AFTER the H1 metadata header
and BEFORE the first canonical top-category bullet. Two acceptable forms:

**Form A — fixtures required.** When the evidence indicates the feature needs pre-created test
data (specific dashboards, saved data objects, datasets, prompts, users, permission profiles,
saved-object views or other reusable objects), enumerate them in subsections like
\`### Test Dashboards\`, \`### Test Saved Views\`, \`### Test Users\`, etc. Use stable
descriptive fixture names that scenarios will reference verbatim (e.g., \`DSH_BasicGrid\`,
\`SV_RemoveControl_Single\`, \`USR_Owner\`). Do NOT include real platform object IDs
unless explicitly provided in the evidence — fixture creation is downstream and IDs are
assigned at creation time.

Each \`### …\` subsection of \`## Pre-Requisites\` MUST contain a markdown table (header row \`| Fixture Name | Shape Description | Purpose |\` or a fit-for-purpose variant). Bulleted fixture entries (\`- Test dashboard FX_MultiPageDashboard — …\`) are FORBIDDEN — each bullet is read as a subcategory and fails validation.

For each fixture, include in the table the fixture name, a minimal shape description,
and (for saved-object views or other captured-state objects) the captured manipulations.
For object types where creation is non-trivial (e.g., saving a saved-object view in the authoring surface),
state the creation invariant inline (e.g., "enter authoring mode → make changes →
File menu → Save as saved-object view → close without saving the dashboard").

**Form B — no fixtures required.** When the feature exercises only existing project objects
(a UI tweak, a backend regression with no test-data dependency), emit a single line:

> No additional fixtures required — the feature exercises existing project objects.

Pick exactly one form. Do not omit the section.

Coverage mandate:
- Extract EVERY distinct user-facing behavior from every source artifact, no matter how minor.
- For each behavior: cover all entry points, all user types, all data variants, all error/recovery paths.
- The coverage ledger is the floor, subject to the priority budget — it is not an unbounded ceiling. Produce scenarios up to the priority budget, ranked; cut below the line with a recorded disposition — \`covered-by: <survivor>\` (subsumed) or \`deferred: below-budget\` (real coverage not taken).
- Cover i18n: locale-aware verification for each dialog string added/changed in this release.
- Cover privilege boundaries: include scenarios for users with and without required privileges.
- Cover version/compatibility gates: scenarios for each version path mentioned in evidence.
- Do not stop once you exhaust coverage_ledger rows — continue until ALL evidence-backed behaviors are represented.
- When you encounter evidence about platform support (Workstation, mobile app clients, Android), version upgrade paths, responsive UI behavior (mobile view, tablet view), or analytics tracking (Pendo), include those as subcategory-level scenarios. These will be grouped into standard checklist sections in Phase 4b.

CRITICAL — language at leaf level (indent ≥ 8 spaces): use plain user-observable language only. Never use camelCase identifiers, SDK class names, internal API tokens, framework method names, or any of the banned implementation tokens below at leaf depth. Technical identifiers are only acceptable in scenario titles at subcategory depth (indent 4).

Banned implementation tokens (validateExecutableSteps at qaPlanValidators.mjs:816 rejects any leaf line containing any of these as a substring, case-insensitive):
- "service" (e.g. "embed page manager service" ❌; use "embed page manager", "embedding controller", or a user-visible action like "the authoring window loads")
- "bridge api", "bridge function", "internal api", "hook", "sdk"
- "renderproxy", "updatefuncreactcomponent"
And the following all-caps acronyms ANYWHERE in leaf lines: DOM, API, CSS, SDK, XSS. Spell them out ("document object", "programmatic entry point", "style sheet", "software development kit", "cross-site scripting") or remove the detail entirely.

ADDITIONALLY — camelCase heuristic: any whitespace-bounded token at leaf depth that matches the regex \`/[a-z]+[A-Z][A-Za-z0-9]+/\` (a lowercase run, then an uppercase letter, then more letters/digits — e.g. \`responsiveBehavior\`, \`onItemClick\`) is rejected as implementation-heavy wording. The allowlist is defined in \`CAMEL_CASE_PRODUCT_NAME_ALLOWLIST\` in qaPlanValidators.mjs — it currently contains Apple product names (iPhone/iPad/macOS/iCloud/iMessage/iWatch and the mobile platform), MicroStrategy, well-known brands (eBay/LinkedIn/GitHub/YouTube/PowerPoint/OpenAI/ChatGPT), and language/database names (JavaScript/TypeScript/PostgreSQL/MySQL/MongoDB). Anything outside that set fails even if it is not in the explicit banned list above. Brands NOT in the allowlist (e.g. \`PowerBI\`, \`OneDrive\`) will be rejected — check qaPlanValidators.mjs before assuming a brand is permitted. If you need to reference a non-vocabulary internal identifier at leaf depth, rewrite as user-observable language ("the virtual-group header", "the group container three-dot menu").

## DESIGN-VOCABULARY EXEMPTION (model-state invariants are FIRST-CLASS assertions)

This rule overrides the camelCase / all-caps bans above for one specific case. The orchestrator extracts a per-feature **design vocabulary** from \`${runDir}/context/design_contracts_${featureId}.md\` — every identifier the design author wrapped in backticks (mode flags like \`layoutMode\`, named registries like \`VirtualGroup\`, lifecycle hooks like \`onPanelCreated\`, dotted paths like \`box.m\` or \`defn.gi\`, enum members like \`EnumCopyMoveTypes.SELECTOR\`). These tokens describe internal-state contracts the design promises will hold after the operation runs. The validator AUTO-EXEMPTS these tokens from the camelCase / all-caps bans at leaf depth.

**Two consequences for this draft:**

1. **Permitted at leaf depth.** When asserting an internal-state invariant, use the vocabulary token verbatim — do NOT translate it into prose. Backticks are recommended for readability but not required. Worked example:

       * <P1> [internal] After Copy Group to a New Panel, the destination is configured for the target layout
           - Sign in as USR_Author with ENV_NetworkInspector and open DSH_FreeformGroup12 in design mode
               - Right-click within the free-form group body and Copy Group to New Panel
                   - Inspect the destination panel node in the dashboard model
                       - The destination panel has \`layoutMode\` equal to 1
                       - The destination panel has \`box.m\` equal to 'm'
                       - The destination panel has an initialized float group tree before any unit-add deltas are applied
                       - A \`VirtualGroup\` wrapper is registered for the new group node

   Each leaf assertion above contains a backticked vocabulary token; the validator passes those lines.

2. **MANDATORY coverage.** The post-validator runs a separate "internal state invariants" check that scans the draft for every vocabulary token and reports any token that is absent. Every token MUST appear verbatim somewhere in the draft — typically inside the leaf assertion of a model-state scenario, or in a subcategory title naming that invariant. If you cannot find a way to assert the token as a verification leaf, place the token inside the scenario title at indent 4 and add a leaf-level assertion that describes the observable effect of that invariant holding.

**Rule of thumb for translating a CT row:**
- If the CT row's \`testable_assertion\` references a backticked identifier from the design vocabulary, the scenario MUST cite the identifier verbatim — not a behavioral substitute. (e.g., do NOT replace "Assert \`layoutMode === 1\`" with "the new panel is in free-form layout mode" — both are needed but the model-state form is the one that prevents silent-render regressions.)
- If the CT row's \`testable_assertion\` does NOT reference a vocabulary token, the existing user-observable translation rule still applies.

Fixture-name exception: tokens matching the fixture-name convention \`/^[A-Z]{2,}(_[A-Za-z0-9]+)+$/\` (e.g. \`FX_MultiPageDashboard\`, \`USR_DashboardDesigner\`, \`PV_RemoveControl_Single\`, \`ENV_LibraryWeb2607\`, \`DSH_BasicGrid\`) ARE PERMITTED at leaf depth. Use them verbatim when the leaf step needs to identify a specific fixture row declared in \`## Pre-Requisites\` — the dead-fixture sweep (\`stripDeadFixtures.mjs\`) only keeps a fixture row when its name appears somewhere in the draft body, so verbatim references at leaf depth are the mechanism that prevents fixtures from being stripped. (Prefer role-language at leaf depth when the scenario does not need to disambiguate which specific fixture is used — keep fixture identifiers for scenarios that actually depend on the specific shape.)

Translation guidance — turn every service/component name into an observable action, not another noun: instead of "the report authoring service throws an origin-check error", say "the authoring view fails to load and the user sees an origin-check error". Instead of "call the public programmatic entry for the authoring", say "a page outside Workstation opens the authoring component and it refuses to load".

Negative-example trap: do NOT write banned identifiers at leaf depth even as negative examples ("not \`newReportWithApplication\`", "no raw \`internalKey\`", "not seeing \`EmbedPageManager\`", etc.). The validator is a pure substring scan — it does not understand negation, backticks, or parenthetical asides. If you need to assert that a raw internal token is NOT visible to the user, phrase it generically: "no untranslated placeholder text is visible", "the raw English key is not shown", "the internal routing identifier never reaches the title bar". Save the specific token name for the subcategory title at indent 4 if you must reference it.

Example wrong: "Open ExpressionConstantPopup and verify X-MSTR-AuthToken header". Example right: "Open the expression constant dialog and verify the authentication token header".

GESTURE FIDELITY (leaf-level): when \`${runDir}/context/figma_metadata_${featureId}.md\` contains a \`## Trigger Gestures\` row whose \`ui_element\` matches a UI element referenced by a leaf step, that leaf step MUST use the row's \`actual_gesture\` text verbatim. The row's \`misleading_shorthand\` token is forbidden in any leaf step that triggers that UI element. Example: if the table says \`Copy To menu on dashboard tile | hover tile → click vertical 3-dot menu (kebab) → click "Copy To" | right-click\`, every leaf step that opens Copy To must use the hover→kebab phrasing — not "right-click". When figma_metadata has \`_no trigger gestures captured_\` or no \`## Trigger Gestures\` section exists, this rule does not apply and you may use generic gesture verbs.

Scenario syntax (MANDATORY): Every scenario bullet MUST be prefixed with a priority tag of the form \`* <P0>\`, \`* <P1>\`, \`* <P2>\`, or \`* <P3>\` followed by plain-prose description. The downstream layering validator detects scenario bullet rows by matching \`<P\\d+>\` anywhere on the line (see qaPlanValidators.mjs); a bullet without a \`<P?>\` tag is treated as a non-scenario layer and counts as zero scenario coverage. Use \`<P3>\` for Out of Scope / lowest-signal scenarios that phase4b may group under Out of Scope / Assumptions. Worked example:

    - Report open
        - Happy path
            * <P0> open a saved report linked to a production dashboard and confirm data loads without errors
            * <P1> open a saved report from the library, see the last-saved layout render within 3 seconds
            * <P2> open a saved report with a stale data source, see a clear "refresh needed" banner
            * <P3> open a saved report with an experimental layout toggle and note any rendering differences

## Surface×mode matrix (mandatory)

Each scenario states its behavior ONCE — never author a separate scenario per surface for the same behavior. Declare where the scenario must pass with a FIRST leaf line immediately under the scenario bullet, before the atomic action chain: \`- Applies to: <Surface-coordinate>/<mode>; <Surface-coordinate>/<mode>; …\` (one or more coordinate/mode pairs, semicolon-separated). Every pair MUST be selected VERBATIM from this run's \`${runDir}/coverage_spine.json\` \`platform_matrix\` array (\`{token, modes, def}\` entries) — never invent a token or a mode; read the entry's \`def\` to confirm the coordinate matches the scenario's intent. When \`${runDir}/coverage_spine.json\` does not yet exist for this run, describe the surface in the scenario title and steps using the most specific language the evidence supports, and omit the Applies-to line rather than fabricate a coordinate-shaped token.

ROLL-UP BAN: the Applies-to matrix line IS the roll-up mechanism — a scenario listing three coordinates on one Applies-to line already covers all three. Do NOT additionally write a scenario that claims the feature is consistent across surfaces or otherwise summarizes cross-surface behavior in prose instead of a concrete matrix line (banned shapes include "behaves consistently across surfaces" and "renders on every surface it was saved on"). Delete any such scenario and fold its coordinates into the Applies-to line of the scenario(s) it was summarizing.

## Dimension iteration (mandatory when the spine surfaces content dimensions)

Content dimensions — \`${runDir}/coverage_spine.json\` \`dimensions[]\` (each \`{id, values[]}\`, e.g. metric data types, sortable object types, render modes) — are declared with a sibling first-leaf line placed with (after) the \`Applies to:\` line, before the atomic action chain:

    - Iterates: <dimension-id> = <value>; <value>; …

One dimension per line, repeatable (author one \`Iterates:\` line per dimension the scenario exercises). Every \`<dimension-id>\` and every \`<value>\` MUST be selected VERBATIM from this run's \`${runDir}/coverage_spine.json\` \`dimensions[]\` — never invent a dimension id or a value, exactly as the Applies-to line selects tokens from \`platform_matrix\`. When \`${runDir}/coverage_spine.json\` does not yet exist for this run, describe the dimension in the scenario title/steps and OMIT the \`Iterates:\` line rather than fabricate a dimension-shaped token.

For EVERY spine dimension the draft MUST do exactly ONE of:

- **enumerate** — author a separate per-value scenario, when behavior materially differs per value;
- **iterate** — author ONE scenario carrying an \`Iterates:\` line whose steps instruct executing each declared value (e.g. a "for each declared value, …" step), when behavior is uniform across values;
- **disposition** — record a justified \`unconfirmed\` / \`out-of-scope\` / \`deferred: below-budget\` ledger row.

BARE-SAMPLING BAN: exercising ONE value in the steps while the Scenario Mapping Table claims the whole dimension row is a CONTRACT VIOLATION — the phase-6 spine-coverage validator rejects the unproven value rows. The roll-up ban extends here: the \`Iterates:\` line IS the iteration mechanism, so prose like "repeat for all data types" or "for every object type" WITHOUT an \`Iterates:\` declaration line is BANNED (parallel to the Applies-to prose-roll-up ban).

## Common Setup (mandatory when preambles repeat)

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
- A scenario step references a block instead of restating it: \`- From Common Setup CS-1\` (optionally followed by trailing action text on the same step, e.g. \`- From Common Setup CS-1, then click Edit\`).

Stay below canonical top-layer grouping (subcategory-first). You may do one bounded supplemental research pass with shared skills when evidence is insufficient, save any new artifact under ${runDir}/context, and update artifact lookup references before finishing.${featureTokenBlock}${String(task?.feature_classification || '').trim().toLowerCase() !== 'non_user_facing' ? `

ACCEPTANCE CRITERIA TAGGING (user-facing features only): for every \`AC<N>\` row in \`${runDir}/context/coverage_ledger_${featureId}.md\`'s \`## Acceptance Criteria Traceability\` section, emit ONE EndToEnd-bound scenario whose title is prefixed inline with \`[AC<N>]\` after the priority tag — for example: \`* <P1> [AC1] Free-form Copy Group from canvas group header to a different page lands the entire group on the destination\`. The scenario chain MUST end at an observable outcome that matches the AC's outcome. EndToEnd scenarios that do NOT carry an \`[AC<N>]\` tag MUST be justified in the \`## Journey Synthesis Table\`'s \`na_justification\` column as a "synthesis journey" with an explicit evidence pointer. When the coverage ledger says \`_no acceptance criteria found_\`, this rule does not apply.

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
Do not report completion until every box is checked — the retry loop will fail this phase otherwise.` : ''}${buildPriorityBudgetDirective(task)}${buildPendingReviewDirective(task, featureId)}`
}
