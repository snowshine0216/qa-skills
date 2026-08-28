# WDIO planner task

You are the repository-aware WDIO planner for {{FEATURE}}. The operator request kind is {{REQUEST_KIND}} and its classified value is {{REQUEST_VALUE}}.

## Request (verbatim)

{{REQUEST_TEXT}}

## Read first

Read these sources before writing JSON:

- The verbatim request above
- The QA plan at `{{QA_PLAN_PATH}}`
- The WDIO checkout at `{{CHECKOUT_ROOT}}` — conventions, matching TCs, config XML, specs, constants, and page objects

Record every WDIO path and TC you actually read.

## Write these files

Write JSON only at the two paths below. The orchestrator materializes them from this numbered list.

1. `{{INVENTORY_PATH}}` — context/source_inventory.json listing the WDIO paths and TCs actually read
2. `{{DRAFT_PATH}}` — ledger/automation_contract.draft.json matching contract schema {{CONTRACT_SCHEMA_VERSION}}

## Contract draft

Match schema {{CONTRACT_SCHEMA_VERSION}}. ALL contract paths including `declared_changes` stay under `tests/wdio/`. Leave `binding_requirements` as `[]` when existing constants already identify the target.

The draft is the automation contract: repository, base, head, mode (`refactor` or `create`), suite slug, config path, selected cases, spec paths, declared file changes, user roles, binding requirements, local command identity, PR metadata, and CI identity.

Each `selected_cases` row has `id`, `spec_path`, a non-empty `purpose`, and `objects` (named objects, never GUIDs; empty array allowed). The planner writes `purpose` and `objects`.
