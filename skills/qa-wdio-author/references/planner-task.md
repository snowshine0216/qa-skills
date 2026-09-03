# WDIO planner task

You are the repository-aware WDIO planner for {{FEATURE}}. The operator request kind is {{REQUEST_KIND}} and its classified value is {{REQUEST_VALUE}}.

## Request (verbatim)

{{REQUEST_TEXT}}

## Read first

Read these sources before writing JSON:

- The verbatim request above
- The current requirements at `{{AUTOMATION_REQUIREMENTS_PATH}}` — persisted source requirement ids must remain in the contract
- The E2e-coverage suggestions extract at `{{EXTRACT_PATH}}` — compatibility seed, not the sole case source
- The QA plan at `{{QA_PLAN_PATH}}` for Pre-Requisites / Common Setup and requirement context
- The WDIO checkout at `{{CHECKOUT_ROOT}}` — conventions, matching TCs, config XML, specs, constants, and page objects

{{REVISION_INPUTS}}
Record every WDIO path and TC you actually read.

Coverage Draft, EndToEnd, Change-impact findings, and `### Unit-coverage suggestions` are not case sources. Do not infer `selected_cases` from the whole QA plan. A leftover comprehensive plan is not a fallback.

## Write these files

Write JSON only at the two paths below. The orchestrator materializes them from this numbered list.

1. `{{INVENTORY_PATH}}` — context/source_inventory.json listing the WDIO paths and TCs actually read
2. `{{DRAFT_PATH}}` — ledger/automation_contract.draft.json matching contract schema {{CONTRACT_SCHEMA_VERSION}}

## Contract draft

Match schema {{CONTRACT_SCHEMA_VERSION}}. ALL contract paths including `declared_changes` stay under `tests/wdio/`. Leave `binding_requirements` as `[]` when existing constants already identify the target.

`requirements`, `coverage_map`, and selected-case `procedure` steps are the contract. The extract is not the sole case source. The operator request or plan feedback MAY add a requirement. Do not silently drop persisted source requirement ids.

Every selected case needs a non-empty `procedure.steps` array of `{ action, expected }` pairs. When the schema is v3, copy `clarification_sha256` from the adjacent `qa_clarification_closure.json` and keep procedure `expected` equal to the source step `expected` for any `claim_keys`.

Mint `id`, `spec_path`, and the rest of the schema from the WDIO checkout. `binding_requirements` stay planner-owned.

Each `selected_cases` row has `id`, `spec_path`, a non-empty `purpose`, `objects` (named objects, never GUIDs; empty array allowed when extract `objects` is `[]`), plus v2/v3 `modes`, `source_requirement_ids`, and `procedure` when the schema is v2 or v3.
