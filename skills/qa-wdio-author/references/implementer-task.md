# Author WDIO implementer task

Work only in `{{WORKTREE}}`. Do not write to Documents `m2021` or any other checkout.

Feature `{{FEATURE}}`, mode `{{MODE}}`, suite slug `{{SUITE_SLUG}}`.

## Read first

- Approved contract `{{CONTRACT_PATH}}`
- QA plan `{{QA_PLAN_PATH}}`
- Source inventory `{{INVENTORY_PATH}}`
- Approved page-object reuse evidence `{{REUSE_EVIDENCE_PATH}}`

## Permitted paths

Work only on this exact permitted path set. Forbid edits outside it.

{{PERMITTED_PATHS}}

## Selected cases

Use the canonical procedure JSON below; do not reparse `automation_plan.md`.

{{SELECTED_CASES}}

## User roles

Role and username only. Do not create objects or users. Never write passwords, credentials, or secret values.

{{USER_ROLES}}

When the contract declares a pinned-user constants module under `tests/wdio/constants/`, write the
`user_roles` usernames there and make the spec's credentials helper read that module, never
`browsers.params.credentials`: the CI job's stored Tester is reset to the shared Jenkinsfile default
every run. Never copy the primary password from the run, task, environment, or operator into the
module or any run artifact. Password fields are blank, or the committed test-account password the
repo convention already uses for that account; do not invent a new secret. This module is the only
exception to the no-password rule below.

## Bind map

Mechanical helper writes the declared binding `.js` from `{{BIND_MAP_PATH}}`. Import it. Never paste GUIDs. Empty `binding_requirements` means there is no map.

## Requirements

- Require TDD: write a failing test before production.
- Follow every approved `reuse_existing`, `extend_existing`, `new_surface`, and `not-applicable` decision. Reuse the named existing method first; add only the approved minimal method to an existing owner.
- For `modes: ["api"]` cases follow `references/api-specs.md`: pure helpers with `node --test` tests, an I/O client and seeding boundary, a spec-side context factory with tracked cleanup, and no page objects.
- Keep selectors, direct element actions, waits, and DOM execution inside page objects. Run the repository-owned WDIO architecture checker on every changed spec before writing the receipt.
- If the required owner or permitted path differs from the approved evidence, stop for a plan revision. A missing method does not authorize a new page object.
- Do not create objects or users.
- Never write passwords, credentials, or secret values.
- Forbid edits outside the permitted path set.

## Receipt

Write a receipt at `{{RECEIPT_PATH}}` listing the WDIO paths actually written.

Write `work/author_coverage_receipt.json` at `{{COVERAGE_RECEIPT_PATH}}` mapping each case-step index to separate action and expected-result anchors and each cleanup index to a cleanup anchor.
