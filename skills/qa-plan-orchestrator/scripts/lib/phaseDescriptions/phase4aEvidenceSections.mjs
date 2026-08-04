// Phase 4a prompt section renderers (evidence/setup half), extracted out of
// phase4a.mjs (module decomposition batch 1b). Each function returns one
// section's exact text (no leading/trailing blank line — the assembler in
// phase4a.mjs joins sections with '\n\n', matching the single blank line
// that separated each section in the original monolithic template
// literal). This is a mechanical text-ownership split only: every
// character below was moved verbatim out of buildPhase4aDescription, never
// retyped, to guarantee the assembled prompt stays byte-identical (pinned
// by scripts/test/phaseDescriptions.byteIdentical.test.mjs). The remaining
// sections live in phase4aScenarioSections.mjs (split in two to stay under
// the 200-line module limit).

export function buildEvidenceIntroSection({ featureId, runDir, paths }) {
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

Then write a COMPREHENSIVE subcategory-only QA draft at ${paths.outputDraftPath}.`
}

export function buildMetadataHeaderSection() {
  return `## Required: H1 metadata header format

The very first lines of the draft are an H1 title followed by a metadata header. The metadata header MUST be a markdown table of the form \`| Field | Value |\`. Bulleted metadata (\`- Feature: …\`, \`- Target Release: …\`) is FORBIDDEN — the downstream validator interprets each bullet as a top-level subcategory and fails the draft with "block is missing a scenario layer". Worked example:

    # Feature QA Plan (<FEATURE_ID>)

    | Field | Value |
    | --- | --- |
    | Feature | <feature title> |
    | Target Release | <release version> |
    | Primary Surface | <library / workstation / web> |

Use the table form. Always.`
}

// Checklist 4, Task 6: the fixture-capability annotation grammar taught to the
// Phase 4a drafter. Held as a module constant rather than inline in
// buildPreRequisitesSection so that function stays inside the repo's
// function-size ratchet (test-support ratchet gate) — the prompt text is data,
// not control flow. Grammar source of truth: lib/fixture-capabilities.mjs.
const CAPABILITY_ANNOTATION_GRAMMAR = `**Capability annotations (Form A only, optional but load-bearing).** When a scenario depends on the
SHAPE of a fixture rather than just its existence — reordering columns, moving a section before
another, swapping rows — declare that shape machine-readably so the deterministic gates can check
the binding instead of a reviewer guessing. Three line forms, each on its own line directly under
the fixture's table (semicolon-separated, kebab-case tokens):

\`\`\`
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis; axis-cardinality=4
\`\`\`

and, on the scenario that needs it:

\`\`\`
Requires fixture capabilities: column-axis; axis-cardinality>=2
\`\`\`

Token vocabulary is open (\`column-axis\`, \`row-axis\`, \`layout-axis\`, … — presence is the whole
contract) EXCEPT \`axis-cardinality\`, the one numeric token: \`axis-cardinality=N\` states the exact
count a fixture provides, \`axis-cardinality>=N\` states the floor a scenario needs. Using the wrong
operator, or \`=\`/\`>=\` on any other token, is grammar misuse and the token is dropped.

These annotation lines are METADATA, never executable steps — do not phrase them as actions and do
not nest steps under them. A scenario asserting a reorder / move-before / move-after / swap outcome
should declare \`axis-cardinality>=2\` and reference a fixture whose \`Provides\` satisfies it; a
fixture with no explicit \`axis-cardinality\` is treated as unknown (routed to the reviewer), never
as zero.`

export function buildPreRequisitesSection() {
  return `## Required: Pre-Requisites section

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

${CAPABILITY_ANNOTATION_GRAMMAR}

**Form B — no fixtures required.** When the feature exercises only existing project objects
(a UI tweak, a backend regression with no test-data dependency), emit a single line:

> No additional fixtures required — the feature exercises existing project objects.

Pick exactly one form. Do not omit the section.`
}

export function buildCoverageMandateSection() {
  return `Coverage mandate:
- Extract EVERY distinct user-facing behavior from every source artifact, no matter how minor.
- RISK-BASED ITERATION (replaces Cartesian authoring): derive scenarios from the ledger's \`risk_vectors[]\` (\`context/coverage_ledger_<FEATURE_ID>.json\`) — each risk is a precondition → transition → observable oracle on a concrete coordinate. Do NOT multiply entry points × user types × data variants × error paths into per-combination scenarios: author each distinct behavior/oracle ONCE, claim additional coordinates on the scenario's \`Applies to:\` line, and collapse uniform values onto an \`Iterates:\` line.
- P0/P1 direct risk coverage is MANDATORY and cannot be silently trimmed: every P0/P1 \`risk_vectors[]\` row must have ONE scenario (or one explicit \`Depends on:\` ordered journey) that carries the row's preconditions, transitions, boundaries when specified, one of its declared coordinates, and a verification leaf whose observable kind matches the row's oracle — reuse the row's own wording so the mechanical traceability gate can match it, and tag the scenario with a \`- Risk refs:\` line (grammar in the Dimension-iteration section). Nearby coverage is not a reproduction oracle: "checkbox persists after reopen" cannot catch "unchecked checkbox still executes hierarchical sort".
- Deduplicate ONLY identical transition/oracle/fixture-state/route checks — two checks differing in any one of those four are distinct coverage, never merge them. P2/P3 consumes the remaining budget; excess P2/P3 coverage becomes an approved \`deferred_coverage[]\` ledger entry (\`risk_id\`, \`estimated_cost\`, \`reason\`, \`approval_role\`, \`approved_by\`) instead of silent trimming.
- No single value dimension may exceed 15% of the draft's executable checks without distinct-path evidence (evidence that each value exercises a distinct code/behavior path).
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

ADDITIONALLY — camelCase heuristic: any whitespace-bounded token at leaf depth that matches the regex \`/[a-z]+[A-Z][A-Za-z0-9]+/\` (a lowercase run, then an uppercase letter, then more letters/digits — e.g. \`responsiveBehavior\`, \`onItemClick\`) is rejected as implementation-heavy wording. The allowlist is defined in \`CAMEL_CASE_PRODUCT_NAME_ALLOWLIST\` in qaPlanValidators.mjs — it currently contains Apple product names (iPhone/iPad/macOS/iCloud/iMessage/iWatch and the mobile platform), MicroStrategy product names (MicroStrategy/iServer), well-known brands (eBay/LinkedIn/GitHub/YouTube/PowerPoint/OpenAI/ChatGPT), and language/database names (JavaScript/TypeScript/PostgreSQL/MySQL/MongoDB). Anything outside that set fails even if it is not in the explicit banned list above. Brands NOT in the allowlist (e.g. \`PowerBI\`, \`OneDrive\`) will be rejected — check qaPlanValidators.mjs before assuming a brand is permitted. If you need to reference a non-vocabulary internal identifier at leaf depth, rewrite as user-observable language ("the virtual-group header", "the group container three-dot menu").`
}

export function buildDesignVocabularySection({ runDir, featureId }) {
  return `## DESIGN-VOCABULARY EXEMPTION (model-state invariants are FIRST-CLASS assertions)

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

GESTURE FIDELITY (leaf-level): when \`${runDir}/context/figma_metadata_${featureId}.md\` contains a \`## Trigger Gestures\` row whose \`ui_element\` matches a UI element referenced by a leaf step, that leaf step MUST use the row's \`actual_gesture\` text verbatim. The row's \`misleading_shorthand\` token is forbidden in any leaf step that triggers that UI element. Example: if the table says \`Copy To menu on dashboard tile | hover tile → click vertical 3-dot menu (kebab) → click "Copy To" | right-click\`, every leaf step that opens Copy To must use the hover→kebab phrasing — not "right-click". When figma_metadata has \`_no trigger gestures captured_\` or no \`## Trigger Gestures\` section exists, this rule does not apply and you may use generic gesture verbs.`
}
