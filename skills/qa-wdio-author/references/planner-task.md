# WDIO planner task

You are the repository-aware WDIO planner for {{FEATURE}}. The operator request kind is {{REQUEST_KIND}} and its classified value is {{REQUEST_VALUE}}.

## Request (verbatim)

{{REQUEST_TEXT}}

## Read first

Read these sources before writing JSON:

- The verbatim request above
- If present, the current requirements at `{{AUTOMATION_REQUIREMENTS_PATH}}` — persisted source requirement ids must remain in the contract
- If present, the E2e-coverage suggestions extract at `{{EXTRACT_PATH}}` — compatibility seed, not the sole case source
- The QA plan at `{{QA_PLAN_PATH}}` for Pre-Requisites / Common Setup and requirement context
- The WDIO checkout at `{{CHECKOUT_ROOT}}` — conventions, matching TCs, config XML, specs, constants, and page objects

{{REVISION_INPUTS}}
Record every WDIO path and TC you actually read.

For supplied-plan intake use the whole supplied plan as a case source, including prose, tables, explicit cases, setup, coverage drafts, and change-impact findings. Reconcile every requirement as selected, lower-level, deferred, or out-of-scope, with evidence or an explicit reason. Preserve operator selections. Missing automation markers or producer headings do not restrict scope. For --qa-run use only the approved cases in the extract, preserving its fixed selection.

## Write these files

Write JSON only at the three standard paths below and any conditional normalization path named by the task. The orchestrator materializes named outputs from the numbered list.

1. `{{INVENTORY_PATH}}` — context/source_inventory.json listing the WDIO paths and TCs actually read
2. `{{REUSE_EVIDENCE_PATH}}` — context/page_object_reuse.json matching `wdio-page-object-reuse/v1`
3. `{{DRAFT_PATH}}` — ledger/automation_contract.draft.json matching contract schema {{CONTRACT_SCHEMA_VERSION}}

## Page-object reuse

For every procedure step, search pertinent similar specs by behavior and method names. Trace their actual calls and page-builder/import wiring, then read the candidate owner and inherited methods. Record the exact search, similar-spec line, candidate method, source SHA-256, and compatibility finding.

Write `sourceRevision`, `newPageObjectFiles`, and `operations`. Use canonical step refs `<case-id>#<one-based-step-index>`. Choose `reuse_existing` when an existing method fits. Choose `extend_existing` only for a minimal method in an existing owner and add that owner as a declared `modify`. Choose `new_surface` only when the UI surface itself is new, the rejected candidates are recorded, and the new owner is a declared `create`. Use `not-applicable` explicitly for API/data-only steps, and record the `tests/wdio/api/` client modules you searched as the candidates. A case with only API steps declares `modes: ["api"]`; see `references/api-specs.md`. A new scenario is not a new surface.

Each operation has exact fields `id`, `caseStepRefs`, `behavior`, `searches`, `similarSpecs`, `candidates`, `decision`, `ownerPath`, `method`, `minimalChange`, and `newSurfaceReason`. Every candidate method must resolve at `sourceRevision`; the proposed method for `extend_existing` may be absent. Every procedure step must be covered.

## Contract draft

Match schema {{CONTRACT_SCHEMA_VERSION}}. ALL contract paths including `declared_changes` stay under `tests/wdio/`. Leave `binding_requirements` as `[]` when existing constants already identify the target.

Place the config XML wherever the checkout's convention fits (flat or a subfolder of `specs/regression/config/`). Set `ci.config_file` to `config_path` relative to the CI Jenkinsfile's config root: `specs/regression/config/` for `libraryTest/Jenkinsfile_web.groovy` (so `config/customapp/X.config.xml` → `customapp/X.config.xml`), `specs/regression/config/reportEditor/` for `libraryTest/Jenkinsfile_web_report.groovy`.

Pinned users: Jenkins logs in as the CI job's stored Tester, and a tracked shared Jenkinsfile resets that stored value to its own default Tester every run (`'app'` for `libraryTest/Jenkinsfile_web.groovy`, `'tqmsuser'` for `libraryTest/Jenkinsfile_web_report.groovy`, both read from `mstr-tech/application_jenkins_configfile` master on 2026-11-24). Read the `ci.script_path` Jenkinsfile's `parameters {}` block in that repository. When the primary automation user is not that default Tester, or the default cannot be confirmed from the checkout, add a `create` (or `modify`) entry for a pinned-user constants module under `tests/wdio/constants/` (for example `tests/wdio/constants/<suiteCamel>Users.js`) to `declared_changes`, and plan the spec to read its users from that module instead of `browsers.params.credentials`. It holds the `user_roles` usernames the spec logs in as. See [automation contract](automation-contract.md#pinned-users).

`requirements`, `coverage_map`, and selected-case `procedure` steps are the contract. The extract is not the sole case source. The operator request or plan feedback MAY add a requirement. Do not silently drop persisted source requirement ids.

Every selected case needs a non-empty `procedure.steps` array of `{ action, expected }` pairs. When the persisted capability selects v3, copy its verified `clarification_sha256` and keep procedure `expected` equal to the source step `expected` for any `claim_keys`.

Mint `id`, `spec_path`, and the rest of the schema from the WDIO checkout. `binding_requirements` stay planner-owned.

Each `selected_cases` row has `id`, `spec_path`, a non-empty `purpose`, `objects` (named objects, never GUIDs; empty array allowed when extract `objects` is `[]`), plus v2/v3 `modes`, `source_requirement_ids`, and `procedure` when the schema is v2 or v3.
