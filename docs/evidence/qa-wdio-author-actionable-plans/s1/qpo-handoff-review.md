# Stage 1 evidence: QPO automation-requirements handoff

Sanitized fixture: `skills/qa-plan-orchestrator/scripts/test/automationRequirements/fixtures/bcin9016-shaped.md`.

The numbers and rows below are the actual `projectFromPlan` output for that file,
not reconstructed from memory.

## How to reproduce

From the repo root:

```bash
node --input-type=module -e '
import { readFileSync } from "node:fs"
import { projectFromPlan } from "./skills/qa-plan-orchestrator/scripts/lib/automationRequirements/projectFromPlan.mjs"
const planText = readFileSync("skills/qa-plan-orchestrator/scripts/test/automationRequirements/fixtures/bcin9016-shaped.md", "utf8")
console.log(JSON.stringify(projectFromPlan({ featureId: "FEAT-9016", planText }), null, 2))
'
```

Probe equivalent (Stage 6 A5 uses `verify` on a copied final plan):

```bash
node skills/qa-plan-orchestrator/scripts/automationRequirementsProbe.mjs project \
  --feature FEAT-9016 \
  --plan skills/qa-plan-orchestrator/scripts/test/automationRequirements/fixtures/bcin9016-shaped.md
```

Observed envelope for this fixture:

- `version`: `qa-automation-requirements/v1`
- `feature_id`: `FEAT-9016`
- `plan_sha256`: `347c6d73509c990c13c06b50a8ee6cf315a51adf0f87a442761b5f1c3d339e97`
- `validateAutomationRequirements` against those exact bytes: `{ ok: true, failures: [] }`
- six requirements, one per executable scenario

## Emitted requirements

| Scenario title | Targets | Disposition | First action | First expected | Source lineage |
|---|---|---|---|---|---|
| First-open consumption shows a stamp | Library-Report/consumption | e2e_candidate | Open the catalog item the first time | The stamp is a valid timestamp | `qa_plan_final.md#scenario-01` |
| Cache revisit keeps the same stamp | Library-Report/consumption | e2e_candidate | Reopen the catalog item from cache | The stamp matches the first-open value | `qa_plan_final.md#scenario-02` |
| Filter manipulation updates the consumption grid | Library-Report/consumption | e2e_candidate | Change a filter on the catalog item | The grid changes and the stamp stays a valid timestamp | `qa_plan_final.md#scenario-03` |
| Page-by manipulation updates the consumption grid | Library-Report/consumption | e2e_candidate | Change a page-by on the catalog item | The grid pages and the stamp stays a valid timestamp | `qa_plan_final.md#scenario-04` |
| Subset cube timestamp remains valid | Library-Report/consumption | e2e_candidate | Open a subset cube catalog item | The cube timestamp is a valid timestamp | `qa_plan_final.md#scenario-05` |
| Authoring filter alteration and consumption round trip | Library-Report/authoring; Library-Report/consumption | e2e_candidate | Alter a filter in authoring and execute | The grid changes and Last Updated remains a valid timestamp | `qa_plan_final.md#scenario-06` |

Missed-session dimensions present as executable requirements:

- consumption: scenarios 01–06 (`mode: "consumption"` on every row; scenario 06 also has authoring)
- authoring: scenario 06 (`mode: "authoring"`)
- first-open: scenario 01
- cache revisit: scenario 02
- filter: scenarios 03 and 06
- page-by: scenario 04
- subset/cube: scenario 05

Every Library row is `e2e_candidate` with a paired `{ action, expected }` and a `qa_plan_final.md#scenario-NN` source reference. No Library target has mode `—`.

## Projection source

`projectFromPlan` reads `executionScenariosFromPlan(planText)` only. It has no
`cifFindings` / `githubRows` argument. GitHub aliases and Change-impact
out-of-scope rows are not inputs and cannot erase Library scenarios that still
exist in the reviewed plan. That contract is pinned by
`skills/qa-plan-orchestrator/scripts/test/automationRequirements/githubAliasCannotDrop.test.mjs`.

Unregistered `Library 26.09` surfaces and Library mode `—` fail
`validateAutomationRequirements` rather than emitting mode `—`. Those negative
cases are in
`skills/qa-plan-orchestrator/scripts/test/automationRequirements/validate.test.mjs`.
