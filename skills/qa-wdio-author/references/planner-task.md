# WDIO planner task

You are the repository-aware WDIO planner for {{FEATURE}}. The operator request kind is {{REQUEST_KIND}} and its classified value is {{REQUEST_VALUE}}.

## Request (verbatim)

{{REQUEST_TEXT}}

## Read first

Read these sources before writing JSON:

- The verbatim request above
- The E2e-coverage suggestions extract at `{{EXTRACT_PATH}}` — this is the **case source**
- The QA plan at `{{QA_PLAN_PATH}}` for Pre-Requisites / Common Setup only
- The WDIO checkout at `{{CHECKOUT_ROOT}}` — conventions, matching TCs, config XML, specs, constants, and page objects

Record every WDIO path and TC you actually read.

Coverage Draft, EndToEnd, Change-impact findings, and `### Unit-coverage suggestions` are not case sources. Do not infer `selected_cases` from the whole QA plan. A leftover comprehensive plan is not a fallback.

## Write these files

Write JSON only at the two paths below. The orchestrator materializes them from this numbered list.

1. `{{INVENTORY_PATH}}` — context/source_inventory.json listing the WDIO paths and TCs actually read
2. `{{DRAFT_PATH}}` — ledger/automation_contract.draft.json matching contract schema {{CONTRACT_SCHEMA_VERSION}}

## Contract draft

Match schema {{CONTRACT_SCHEMA_VERSION}}. ALL contract paths including `declared_changes` stay under `tests/wdio/`. Leave `binding_requirements` as `[]` when existing constants already identify the target.

Copy each extract `selected_cases` row into the draft **in order**. `purpose` and `objects` must be byte-equal to the extract. Do not invent, drop, or reorder Library rows. The operator request may name WDIO identity (`id` / `spec_path`) but must not slice or add Library rows.

Mint `id`, `spec_path`, and the rest of `wdio-author-contract/v1` from the WDIO checkout. `binding_requirements` stay planner-owned.

Each `selected_cases` row has `id`, `spec_path`, a non-empty `purpose`, and `objects` (named objects, never GUIDs; empty array allowed when extract `objects` is `[]`).
