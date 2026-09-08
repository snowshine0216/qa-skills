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
- `## Common Setup` section (own top-level heading, immediately after `## Pre-Requisites`) when two or more scenarios share an identical preamble — see [Common Setup Grammar](#common-setup-grammar) below
- central topic
- subcategory
- scenario
- an `Applies to:` first leaf line per scenario, selecting Surface-coordinate/mode pairs VERBATIM from `platform_matrix` — see [Surface×mode Matrix](#surfacexmode-matrix-and-roll-up-ban) below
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
- roll-up scenarios that summarize cross-surface behavior in prose instead of an `Applies to:` matrix line (e.g. "behaves consistently across surfaces", "renders on every surface it was saved on") — see [Surface×mode Matrix](#surfacexmode-matrix-and-roll-up-ban) below
- a spine dimension exercised by bare representative sampling — steps touching one value while the mapping table claims the whole row — or prose like "repeat for all data types" / "for every object type" without an `Iterates:` declaration line — see [Dimension Iteration](#dimension-iteration) below
- an empty `## Common Setup` block — a `### CS-N` heading with zero indented steps beneath it

## Surface×mode Matrix and Roll-Up Ban

Every scenario states its behavior ONCE. The scenario's first leaf line — immediately under the scenario bullet, before the atomic action chain — declares where it must pass:

```
* <P1> Sort control renders the selected column indicator
    - Applies to: Library-Report/authoring; Workstation-Report/authoring
        - Open a report with an active sort and inspect the column header
            - The sort indicator icon matches the active sort direction
```

Each `<Surface-coordinate>/<mode>` pair on the `Applies to:` line MUST be copied VERBATIM from this run's `coverage_spine.json` `platform_matrix` array (`{token, modes, def}` entries, sourced from `references/surface-coordinates.md` by the Phase 2.5 spine resolver) — the drafter SELECTS from the per-run menu, never invents a token or a mode. See `references/surface-coordinates.md` for the token grammar and the seeded registry.

**The matrix IS the roll-up.** A scenario that lists `Library-Report/authoring; Workstation-Report/authoring; iOS-Dashboard/consumption` on one `Applies to:` line already asserts the behavior across all three coordinates — a *separate* scenario summarizing that same claim in prose ("behaves consistently across surfaces", "renders on every surface it was saved on") is redundant and BANNED. Fold any such roll-up scenario's coordinates into the `Applies to:` line of the scenario(s) it was summarizing, then delete it.

## Dimension Iteration

Content dimensions (`coverage_spine.json` `dimensions[]`, each `{id, values[]}`) are declared with a sibling first-leaf line placed with (after) the `Applies to:` line:

```
* <P2> Column-axis sort orders correctly for every sortable object type
    - Applies to: Library-Report/authoring
    - Iterates: <dimension-id> = <value>; <value>; …
        - For each declared value, add a column-axis sort keyed on an object of that type
            - Rows reorder by the sorted metric under every declared object type
```

One dimension per line, repeatable; `<dimension-id>` and every `<value>` selected VERBATIM from this run's `coverage_spine.json` `dimensions[]` — never invented, exactly as the `Applies to:` line selects from `platform_matrix`. For every spine dimension the draft does exactly one of **enumerate** (per-value scenarios when behavior differs), **iterate** (one scenario whose steps execute each declared value), or **disposition** (a justified `unconfirmed` / `out-of-scope` / `deferred: below-budget` ledger row). Bare representative sampling is a contract violation; the phase-6 validator proves each value row per-value (enumerated substring or a matching `Iterates:` declaration).

API-route on a spine value is evidence origin, not a skip for the client journey. If `feasibility.authoring_surfaces` includes a client host (Library, Workstation, Webstation, BIWeb) and `feasibility.routes` includes `api`, the draft MUST include a Core Functional Flows (not extra EndToEnd) client journey that Saves/exercises that kind on that host. `## Automation suggestions` unit rows are additional, never a substitute: unit-coverage suggestions are additional. Hide-gates, operator Out of Scope, and unused API `type: replace` remain skippable.

## Common Setup Grammar

When two or more scenarios share an identical sign-in / open / navigate-to preamble, factor it into a `## Common Setup` section rather than restating it per scenario. This grammar is parsed verbatim by `skills/qa-browser-test/scripts/lib/commonSetup.mjs` (Task 2.2b) — the authoring contract and the consumer parser are the same source of truth:

```
## Pre-Requisites

...

## Common Setup

### CS-1
    - Sign in as USR_Author with ENV_Default
    - Navigate to the target dashboard
### CS-2
    - Open the target dashboard in edit mode
```

- `## Common Setup` is its own top-level heading, placed immediately after `## Pre-Requisites` and before the first canonical/subcategory bullet.
- Each `### CS-N` sub-heading is followed by one or more INDENTED bullet steps (at least one leading space — a flush-left bullet ends the section).
- CS steps carry **action text only** — the grammar has no per-step expected-result slot. Do not add an "Expected:" line under a CS step.
- **An empty CS block is FORBIDDEN.** A `### CS-N` heading with zero indented steps beneath it is an authoring error: the resolver silently drops every scenario step that references it, so the setup never runs and the failure is invisible downstream. Every declared `CS-N` MUST carry at least one step.
- A scenario step references a block instead of restating it: `- From Common Setup CS-1` (optionally with trailing action text on the same step, e.g. `- From Common Setup CS-1, then click Edit`).

## Fixture Capability Annotation Grammar

Optional machine-readable annotations that let the deterministic Phase 5a/Phase 6 gates check a
shape-dependent scenario's binding instead of leaving it to reviewer judgement. Three line forms,
semicolon-separated kebab-case tokens, one annotation per line:

```
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis; axis-cardinality=4
Requires fixture capabilities: column-axis; axis-cardinality>=2
```

- `Fixture:` / `Provides fixture capabilities:` live under the fixture's `## Pre-Requisites` table;
  `Requires fixture capabilities:` lives on the scenario that needs the shape.
- Token vocabulary is open — presence is the whole contract — EXCEPT `axis-cardinality`, the one
  numeric token: `=N` (exact, Provides side) and `>=N` (floor, Requires side). The other line's
  operator, or `=`/`>=` on any other token, is grammar misuse and the token is dropped.
- A fixture with no explicit `axis-cardinality` is UNKNOWN, never zero: the gates route it to the
  Phase 5a reviewer as an advisory rather than failing.
- Annotation lines are **metadata, never executable steps** — the executable-steps lint exempts
  them, and both skills' parsers lift them out of the step stream.
- Grammar source of truth: `lib/fixture-capabilities.mjs` (shared with qa-browser-test).

## Implementation-Heavy Wording Rules

`validateExecutableSteps` rejects leaf-level lines that contain:

- Any explicit banned token (`service`, `bridge api`, `bridge function`, `internal api`, `hook`, `sdk`, `renderproxy`, `updatefuncreactcomponent`) — case-insensitive substring match.
- Any of the all-caps acronyms `DOM`, `API`, `CSS`, `SDK`, `XSS` as a whole word.
- Any whitespace-bounded token matching the camelCase heuristic `/[a-z]+[A-Z][A-Za-z0-9]+/` (lowercase run → uppercase letter → more letters/digits — e.g. `responsiveBehavior`). The allowlist is `CAMEL_CASE_PRODUCT_NAME_ALLOWLIST` in `qaPlanValidators.mjs`; consult that constant for the authoritative set. Brands not on that list (e.g. `PowerBI`, `OneDrive`) are NOT exempt — they are rejected at leaf depth.
- The other exception is the **fixture-name convention** `/^[A-Z]{2,}(_[A-Za-z0-9]+)+$/` — tokens like `FX_MultiPageDashboard`, `USR_DashboardDesigner`, `PV_RemoveControl_Single`, `ENV_LibraryWeb2607`, `DSH_BasicGrid` are permitted at leaf depth so scenarios can reference fixture rows verbatim. The dead-fixture sweep (`stripDeadFixtures.mjs`) only keeps a `## Pre-Requisites` row when its name appears somewhere in the draft body; verbatim leaf-step references are the mechanism that protects fixtures from being stripped.

Translation rule: rewrite implementation identifiers as user-observable language at leaf depth. Reserve the identifier for the subcategory title at indent 4 if it must appear at all.

## Design-Vocabulary Exemption (model-state assertions)

The orchestrator extracts a per-feature **design vocabulary** from `design_contracts_<feature-id>.md` — every identifier the design author wrapped in backticks (mode flags, named registries, lifecycle hooks, dotted paths, enum members). These tokens describe internal-state contracts the design promises will hold after the operation runs. The mechanism is implemented in `lib/promptDrafting/designVocabulary.mjs` and threaded into the validator via the `{ designVocab }` option.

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

If current evidence is insufficient, do one bounded research pass with `confluence`, `jira-cli`, or `tavily-search` and save the artifact under `context/`. Do not edit `artifact_lookup_<feature-id>.md`; the orchestrator regenerates its producer/consumer lineage from trace I/O after the phase completes.

## Support And Gap Coverage

- Support-derived risks must remain visible in the Phase 4a scenario set.
- Report-editor Workstation behavior and Library-vs-Workstation gap implications must be represented as evidence-backed scenarios or explicit exclusions.
- When a knowledge pack applies, each required capability must map to a scenario, a release gate, or an explicit exclusion.
- Pack-backed mappings must preserve the source `knowledge_pack_row_id` from `coverage_ledger_<feature-id>.json` whenever a draft scenario, explicit exclusion, or release gate is seeded from a retrieved row.
- SDK/API visible outcomes declared in the active knowledge pack (e.g. `setWindowTitle`, `errorHandler`) must each map to at least one scenario with a testable, observable verification leaf. Implicit mentions without explicit observable outcomes are insufficient.
- State transitions declared in the active knowledge pack must each appear as a scenario chain (from-state → trigger → to-state → observable outcome). A transition that has no scenario chain is a coverage gap.
- When the active knowledge pack declares `i18n dialogs` as a required capability, each dialog whose string keys are added or changed in the release must have locale-aware verification leaves in the scenario set.
