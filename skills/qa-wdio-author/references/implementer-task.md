# Author WDIO implementer task

Work only in `{{WORKTREE}}`. Do not write to Documents `m2021` or any other checkout.

Feature `{{FEATURE}}`, mode `{{MODE}}`, suite slug `{{SUITE_SLUG}}`.

## Read first

- Approved contract `{{CONTRACT_PATH}}`
- QA plan `{{QA_PLAN_PATH}}`
- Source inventory `{{INVENTORY_PATH}}`

## Permitted paths

Work only on this exact permitted path set. Forbid edits outside it.

{{PERMITTED_PATHS}}

## Selected cases

Use the canonical procedure JSON below; do not reparse `automation_plan.md`.

{{SELECTED_CASES}}

## User roles

Role and username only. Do not create objects or users. Never write passwords, credentials, or secret values.

{{USER_ROLES}}

## Bind map

Mechanical helper writes the declared binding `.js` from `{{BIND_MAP_PATH}}`. Import it. Never paste GUIDs. Empty `binding_requirements` means there is no map.

## Requirements

- Require TDD: write a failing test before production.
- Do not create objects or users.
- Never write passwords, credentials, or secret values.
- Forbid edits outside the permitted path set.

## Receipt

Write a receipt at `{{RECEIPT_PATH}}` listing the WDIO paths actually written.

Write `work/author_coverage_receipt.json` at `{{COVERAGE_RECEIPT_PATH}}` mapping each case-step index to separate action and expected-result anchors and each cleanup index to a cleanup anchor.
