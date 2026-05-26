# Phase 4a Contract

## Purpose

Write a subcategory-only QA draft.
Do not introduce canonical top-layer grouping in this phase.

## Required Inputs

- `context/artifact_lookup_<feature-id>.md`
- `context/coverage_ledger_<feature-id>.md`
- `context/coverage_ledger_<feature-id>.json` when a knowledge pack is active
- `context/knowledge_pack_summary_<feature-id>.md` when a knowledge pack is active
- `context/knowledge_pack_retrieval_<feature-id>.md` when a knowledge pack is active
- `context/supporting_issue_summary_<feature-id>.md` when support-only Jira keys were requested
- `context/deep_research_synthesis_report_editor_<feature-id>.md` for report-editor planning

## Output

- `drafts/qa_plan_phase4a_r<round>.md`
- reruns must advance to the next real round instead of reusing `r1`

## Required Structure

- H1 title plus `| Field | Value |` metadata table (NOT a bulleted header — bullets are parsed as orphan subcategories and fail validation)
- `## Pre-Requisites` section with each `### …` subsection containing a markdown table (NOT a bulleted list)
- central topic
- subcategory
- scenario
- atomic action chain
- observable verification leaves

## Forbidden Structure

- canonical top-layer categories such as `Security`, `Compatibility`, `EndToEnd`, `i18n`
- compressed `A -> B -> C` bullets
- verification text mixed into action bullets
- fixture identifiers (any token shaped like `PREFIX_Name`, e.g. `RPT_NoFilter`, `USR_Editor`, `ATTR_LargeElementCount`, `HIER_Geography`, `DSH_BasicGrid`) appearing verbatim inside action step bullets — describe the object by its **role** instead
- bulleted metadata header (`- Feature: …`) — must be a `| Field | Value |` table
- bulleted Pre-Requisites entries — each subsection must contain a markdown table
- trailing `## Final Self-Check` / `## Self-Check` / `## Pre-Flight Check` sections leaked from the agent's pre-flight checklist — the validator strips them, but the canonical draft contains only QA plan content

## Implementation-Heavy Wording Rules

`validateExecutableSteps` rejects leaf-level lines that contain:

- Any explicit banned token (`service`, `bridge api`, `bridge function`, `internal api`, `hook`, `sdk`, `renderproxy`, `updatefuncreactcomponent`) — case-insensitive substring match.
- Any of the all-caps acronyms `DOM`, `API`, `CSS`, `SDK`, `XSS` as a whole word.
- Any whitespace-bounded token matching the camelCase heuristic `/[a-z]+[A-Z][A-Za-z0-9]+/` (lowercase run → uppercase letter → more letters/digits — e.g. `responsiveBehavior`). The allowlist is `CAMEL_CASE_PRODUCT_NAME_ALLOWLIST` in `qaPlanValidators.mjs`; consult that constant for the authoritative set. Brands not on that list (e.g. `PowerBI`, `OneDrive`) are NOT exempt — they are rejected at leaf depth.
- The other exception is the **fixture-name convention** `/^[A-Z]{2,}(_[A-Za-z0-9]+)+$/` — tokens like `FX_MultiPageDashboard`, `USR_DashboardDesigner`, `PV_RemoveControl_Single`, `ENV_LibraryWeb2607`, `DSH_BasicGrid` are permitted at leaf depth so scenarios can reference fixture rows verbatim. The dead-fixture sweep (`stripDeadFixtures.mjs`) only keeps a `## Pre-Requisites` row when its name appears somewhere in the draft body; verbatim leaf-step references are the mechanism that protects fixtures from being stripped.

Translation rule: rewrite implementation identifiers as user-observable language at leaf depth. Reserve the identifier for the subcategory title at indent 4 if it must appear at all.

## Design-Vocabulary Exemption (model-state assertions)

The orchestrator extracts a per-feature **design vocabulary** from `design_contracts_<feature-id>.md` — every identifier the design author wrapped in backticks (mode flags, named registries, lifecycle hooks, dotted paths, enum members). These tokens describe internal-state contracts the design promises will hold after the operation runs. The mechanism is implemented in `lib/designVocabulary.mjs` and threaded into the validator via the `{ designVocab }` option.

The validator AUTO-EXEMPTS these tokens from the camelCase / all-caps bans at leaf depth. The drafter MUST take the inverse responsibility:

- **Permitted at leaf depth.** Use the vocabulary token verbatim when asserting an internal-state invariant. Backticks are recommended; not required for the validator pass.
- **Mandatory coverage.** Every vocabulary token MUST appear verbatim somewhere in the draft. `validateInternalStateInvariants` runs after the ordinary leaf check and surfaces missing tokens as warnings — Phase 5a's INTERNAL_MODEL_PARITY lens refuses to mark `pass` while any vocabulary token is missing.
- **Model-state form lives alongside UI-observable form, not in place of it.** A UI assertion ("the new panel is in free-form layout mode") covers the user-visible regression; a model-state assertion (`` `layoutMode` `` equals 1 before the first `` `insertNewBox` `` call) catches the silent-render regression where the panel renders right but downstream operations break. Both are required.

Generic across features: a feature without `design_contracts_<feature-id>.md` has an empty vocabulary, the exemption is a no-op, and the existing camelCase ban remains in force.

## Journey Synthesis Table Format

See `references/journey-synthesis-contract.md`. The most-violated rule is the **verbatim chain-segment rule** — every `→`-separated segment in any chain cell MUST be a verbatim scenario title from the same draft (the text after the `<P?>` priority tag, with any `[ACn]` prefix preserved exactly). Prose chain segments produce 50+ downstream validator errors when later phases run.

## Embedded Scaffold

Feature QA Plan (<FEATURE_ID>)

- Authentication
    * Incorrect password blocks sign-in
        - Open the login page
            - Enter a valid username
                - Enter an incorrect password
                    - Click Sign in
                        - Inline password error appears
                        - The user remains on the login page

## Scenario Priority Tag Placement

The `<P?>` priority tag belongs on the `*` scenario bullet (indent 4 in the phase 4a
subcategory-first scaffold above), NOT on the `-` subcategory grouping bullet. Phase
4b and phase 6 parsers locate scenarios by matching `<P\d+>` on the `*` bullet row;
the same tag on a subcategory bullet is ambiguous and downstream grouping may
misclassify the row. Prefix the tag, don't suffix it: `* <P1> Scenario title` — not
`* Scenario title <P1>`. Valid tags are `<P0>`, `<P1>`, `<P2>`, and `<P3>` (use
`<P3>` for Out of Scope / lowest-signal scenarios).

## Embedded Few Shots

Bad (top-category leakage, priority on subcategory bullet, compressed steps):
- Security
    - Login <P1>
        * Incorrect password blocks sign-in
            - Login -> input wrong password
                - Error appears

Good (subcategory-first, priority on scenario bullet, atomic nested steps):
- Login
    * <P1> Incorrect password blocks sign-in
        - Open the login page
            - Enter a valid username
                - Enter an incorrect password
                    - Click Sign in
                        - Inline password error appears

Bad (fixture identifiers leaked into step text):
- Hierarchy Tree Expansion
    * <P1> Expand a large attribute element list
        - Open RPT_NoFilter in edit mode as USR_Editor
            - Expand ATTR_LargeElementCount within its parent hierarchy

Good (fixture role described, identifier reserved for Pre-Requisites):
- Hierarchy Tree Expansion
    * <P1> Expand a large attribute element list
        - Open a report with no existing filters in edit mode as an editor user
            - Expand an attribute that has many child elements within its parent hierarchy

## Supplemental Research Rule

If current evidence is insufficient, do one bounded research pass with `confluence`, `jira-cli`, or `tavily-search`, save the artifact under `context/`, and update `artifact_lookup_<feature-id>.md` before finalizing the draft.

## Support And Gap Coverage

- Support-derived risks must remain visible in the Phase 4a scenario set.
- Report-editor Workstation behavior and Library-vs-Workstation gap implications must be represented as evidence-backed scenarios or explicit exclusions.
- When a knowledge pack applies, each required capability must map to a scenario, a release gate, or an explicit exclusion.
- Pack-backed mappings must preserve the source `knowledge_pack_row_id` from `coverage_ledger_<feature-id>.json` whenever a draft scenario, explicit exclusion, or release gate is seeded from a retrieved row.
- SDK/API visible outcomes declared in the active knowledge pack (e.g. `setWindowTitle`, `errorHandler`) must each map to at least one scenario with a testable, observable verification leaf. Implicit mentions without explicit observable outcomes are insufficient.
- State transitions declared in the active knowledge pack must each appear as a scenario chain (from-state → trigger → to-state → observable outcome). A transition that has no scenario chain is a coverage gap.
- When the active knowledge pack declares `i18n dialogs` as a required capability, each dialog whose string keys are added or changed in the release must have locale-aware verification leaves in the scenario set.
