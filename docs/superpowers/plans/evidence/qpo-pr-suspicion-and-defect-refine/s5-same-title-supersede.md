# Stage 5 eyeball — Same-title supersede keeps the title line

Captured 2026-08-29 this turn from `wayfinder/qpo-pr-suspicion-and-defect-refine-s5` by applying the Slice A fixture through `applyRefine`: leading-tag Coverage Draft leaf (unbound-oracle strengthen-in-place vehicle), `disposition: supersede` with tag-stripped titles equal, `new_matrix` plus one `{action, expected}` step.

## How to get there

```js
import { applyRefine } from './skills/qa-plan-orchestrator/scripts/lib/refine/applyRefine.mjs'
```

Fixture source: `skills/qa-plan-orchestrator/scripts/test/refine/applyRefine.test.mjs` (`applyRefine — same-title supersede replaces the body in place`).

## What good looks like

The title line is byte-identical (indent, `*` marker, leading `<P1>`, text). Nested expected now carries `executionTime` and `L LTS`. The title is not duplicated. `auditSidecar.removed` does not list this title — same-title supersede is not a removal.

## Before

```
- Core Functional Flows
    - Footer presence contract
        * <P1> Truthy Last Updated renders locale-formatted time beside row and column counts
            - Applies to: Library-Report/consumption
            - Follow CS-1 on the normal grid report when last-update time is present and non-zero.
                - The footer uses a formatted date and time beside row and column counts.
```

Baseline nested expected does **not** contain `executionTime` or `L LTS`.

## Disposition

```json
{
  "scenario_title": "<P1> Truthy Last Updated renders locale-formatted time beside row and column counts",
  "disposition": "supersede",
  "target_title": "<P1> Truthy Last Updated renders locale-formatted time beside row and column counts",
  "reason": "bind the footer oracle to executionTime / L LTS",
  "new_matrix": ["Library-Report/consumption"],
  "steps": [
    {
      "action": "Follow CS-1 on the normal grid report when last-update time is present and non-zero.",
      "expected": "The footer uses moment.unix(executionTime) formatted as locale L LTS beside row and column counts."
    }
  ]
}
```

Tagged `scenario_title` with tag-stripped `target_title` is the same pair (both sides tag-stripped).

## After

```
- Core Functional Flows
    - Footer presence contract
        * <P1> Truthy Last Updated renders locale-formatted time beside row and column counts
            - Applies to: Library-Report/consumption
            - Follow CS-1 on the normal grid report when last-update time is present and non-zero.
                - The footer uses moment.unix(executionTime) formatted as locale L LTS beside row and column counts.
```

Title line identical: `        * <P1> Truthy Last Updated renders locale-formatted time beside row and column counts`. Nested expected now carries `executionTime` / `L LTS`. `auditSidecar.removed` is `[]`.
