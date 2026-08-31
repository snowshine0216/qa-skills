# Stage 2 evidence: actionable v2 contract and coverage reconciliation

Canonical sample: `skills/qa-wdio-author/scripts/test/contract/fixtures/v2-actionable.json`.

The selected case below is the fixture bytes, not reconstructed from memory. Every
new v2 selected case must carry at least one paired `{ action, expected }` step.
Purpose-only cases fail promotion.

## Canonical v2 selected case

```json
{
  "id": "TC81200_1",
  "spec_path": "tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js",
  "purpose": "Authoring filter alteration and consumption round trip",
  "objects": ["SQL View report"],
  "modes": ["authoring", "consumption"],
  "source_requirement_ids": ["operator-request-04"],
  "procedure": {
    "preconditions": ["Reset NormalReport1 and confirm the primary user can edit it"],
    "steps": [
      {
        "action": "Alter a report filter in authoring mode and execute the report",
        "expected": "The grid changes and Last Updated remains a valid timestamp"
      }
    ],
    "cleanup": ["Restore the original report definition even when an assertion fails"],
    "oracle_refs": ["qa_plan_final.md#AC18"]
  }
}
```

`source_requirement_ids` resolves against `requirements[]`. The fixture now carries
the matching `operator-request-04` requirement and a `selected_case` coverage row;
empty `requirements` / `coverage_map` arrays no longer validate.

## Source requirement → coverage disposition

| Source requirement | `source_kind` | Disposition | Target / evidence |
|---|---|---|---|
| `operator-request-04` | `operator_request` | `selected_case` | `case_ids: ["TC81200_1"]`; `rationale` may be `""`; `evidence_refs` may be `[]` |

`requirements[]` exact keys: `id`, `source_kind`, `title`, `priority`, `targets`, `steps`.
`source_kind` is one of `qpo_sidecar`, `e2e_table`, `operator_request`.

`coverage_map[]` exact keys: `requirement_id`, `disposition`, `case_ids`, `evidence_refs`, `rationale`.

No source requirement can disappear without a typed disposition:

- every `requirements[].id` has exactly one `coverage_map` row
- no dangling or duplicate `coverage_map.requirement_id`
- `selected_case` names existing `selected_cases[].id`
- every `selected_cases[].source_requirement_ids` id exists in `requirements`
- `lower_level` requires non-empty `evidence_refs` and empty `case_ids`
- `deferred` / `out_of_scope` require a non-empty `rationale` and empty `case_ids`

Persisted QPO sidecar `e2e_candidate` ids and legacy E2E-table ids must remain a
subset of `contract.requirements`. The planner may add `operator_request` rows; it
may not drop source ids.

QPO `lower_level` / `manual` / `deferred` sidecar rows are not mandatory WDIO
requirements. They are already non-e2e; the planner may still add matching coverage
later.

## Negative fixtures

| Failure | Fixture / test |
|---|---|
| Purpose-only v2 case | `skills/qa-wdio-author/scripts/test/contract/fixtures/v2-purpose-only.json` |
| Zero-step procedure | `skills/qa-wdio-author/scripts/test/contract/fixtures/v2-zero-step.json` |
| Action without expected | `skills/qa-wdio-author/scripts/test/contract/fixtures/v2-action-without-expected.json` |
| Missing coverage row | `validateCoverage.test.mjs` “rejects a missing coverage_map row”; `reconcileCoverage.test.mjs` missing/omitted cases |
| Duplicate coverage row | `validateCoverage.test.mjs` “rejects a duplicate coverage_map row”; `reconcileCoverage.test.mjs` duplicate case |
| Dangling coverage target | `validateCoverage.test.mjs` “rejects a dangling coverage_map requirement_id”; `reconcileCoverage.test.mjs` unknown `requirement_id` |
| Unknown selected-case id | `validateCoverage.test.mjs` “rejects a selected_case that names an unknown case id” |
| lower_level without evidence; deferred/oos without rationale | `reconcileCoverage.test.mjs` and `validateCoverage.test.mjs` disposition payload cases |

## How to reproduce

From the repo root:

```bash
node skills/qa-wdio-author/scripts/lib/contract/validateFile.mjs \
  skills/qa-wdio-author/scripts/test/contract/fixtures/v2-actionable.json
```

Observed: exit 0, stdout contains `ok`.

```bash
npx vitest run skills/qa-wdio-author/scripts/test/contract \
  skills/qa-wdio-author/scripts/test/coverage
```

Observed: v2-actionable validates; purpose-only, zero-step, missing, duplicate, and
dangling fixtures fail closed.
