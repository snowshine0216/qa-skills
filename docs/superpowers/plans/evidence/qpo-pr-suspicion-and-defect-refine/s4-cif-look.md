# Stage 4 eyeball — Derived Change-impact findings vs approved stub

Captured 2026-08-29 this turn from `wayfinder/qpo-pr-suspicion-and-defect-refine-s4` by minting the BCIN-9016-shaped fixture (`pr1655Row` + `pr13466Row` + `LIBRARY_REPORT_MATRIX`), scoring against `scripts/test/changeImpact/fixtures/coveringLeaves.md` (cloned from prototype 18 covering leaves), pinning the five stub atoms, and rendering through `renderFindings` / `insertChangeImpactSection`.

## How to get there

```js
import { generatorVisibleTraceabilityRows } from './skills/qa-plan-orchestrator/scripts/lib/changeImpact/githubTraceability.mjs'
import { mintFindings } from './skills/qa-plan-orchestrator/scripts/lib/changeImpact/mintFindings.mjs'
import { scoreFindings } from './skills/qa-plan-orchestrator/scripts/lib/changeImpact/scoreFindings.mjs'
import { insertChangeImpactSection, renderFindings } from './skills/qa-plan-orchestrator/scripts/lib/changeImpact/renderFindings.mjs'
import {
  LIBRARY_REPORT_MATRIX, pr13466Row, pr1655Row, traceabilityTable,
} from './skills/qa-plan-orchestrator/scripts/test/changeImpact/fixtures/traceabilityTable.mjs'
```

Compare header + row kinds against `.scratch/qpo-pr-suspicion-and-defect-refine/prototypes/18-change-impact-findings-bcin-9016.md`.

## What good looks like

Eight columns in prototype order. Mixed `covered` / `block` / `oos` allowed. Unbound-oracle subject `executionTime / L LTS`. iServer `unsupported-execution-unit`. No `* <P#>` under the findings heading. Placement after Source Traceability Audit, before Journey Synthesis Table.

## Header (this turn, byte-equal to prototype 18)

```
| change_id | kind | subject | mint | state | status | covers | reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
```

## Pinned rows (this turn)

| change_id | kind | subject | mint | state | status | reason |
| --- | --- | --- | --- | --- | --- | --- |
| PR-1655 | named-coordinate-drop | Library-Report/authoring | surfaces | merged | covered | — |
| PR-1655 | named-coordinate-drop | Library-Report/consumption | surfaces | merged | covered | — |
| PR-1655 | unexercised-fallback | pause mode still returns before that branch | changed_condition | merged | covered | — |
| PR-1655 | unbound-oracle | executionTime / L LTS | regression_oracle | merged | block | stand-in-oracle |
| PR-13466 | named-coordinate-drop | iServer | surfaces | merged | oos | unsupported-execution-unit |

Kinds match prototype 18 in order. Unbound-oracle stays `block` / `stand-in-oracle` while the consumption leaf still says “formatted date and time.” iServer `covers` is the Out of Scope leaf that names iServer.

## Rendered section (pinned atoms)

```
## Change-impact findings

| change_id | kind | subject | mint | state | status | covers | reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PR-1655 | named-coordinate-drop | Library-Report/authoring | surfaces | merged | covered | [happy-path] First Library open of a grid report in authoring shows Last Updated in the existing bottom bar; [interruption] Pause a Library grid in authoring keeps the pause footer and hides Last Updated | — |
| PR-1655 | named-coordinate-drop | Library-Report/consumption | surfaces | merged | covered | [happy-path] First Library open of a grid report shows Last Updated in the existing bottom bar; Truthy Last Updated renders locale-formatted time beside row and column counts | — |
| PR-1655 | unexercised-fallback | pause mode still returns before that branch | changed_condition | merged | covered | [interruption] Pause a Library grid in authoring keeps the pause footer and hides Last Updated | — |
| PR-1655 | unbound-oracle | executionTime / L LTS | regression_oracle | merged | block | [happy-path] First Library open of a grid report shows Last Updated in the existing bottom bar; [happy-path] First Library open of a grid report in authoring shows Last Updated in the existing bottom bar; Truthy Last Updated renders locale-formatted time beside row and column counts | stand-in-oracle |
| PR-13466 | named-coordinate-drop | iServer | surfaces | merged | oos | iServer document-instance JSON last-update emission is out of scope | unsupported-execution-unit |
```

Placement: Source Traceability Audit → Change-impact findings → Journey Synthesis Table. No `* <P#>` under the findings heading (covering leaves stay in Coverage Draft).

## Notes vs the stub look

- Consumption `covers` also lists the Truthy Last Updated leaf (same `Applies to: Library-Report/consumption`). Status/kind/subject still match the stub.
- Full mint of the two-row fixture also produces extra fallback / oracle atoms from other PR-1655 clauses and PR-13466. The eyeball pin is the five stub kinds/subjects, not an exclusive row set.
- PR-1655 `state_transition` (store-copy / omitted-field) does not mint `collapsed-transition`.
