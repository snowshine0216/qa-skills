# SAMPLE-1 — in-house inspect

## How to reproduce in-house

**Env:** `https://example.labs.microstrategy.com/MicroStrategyLibrary` (Tutorial, user `mstr1`).

**Object:** Sample crosstab (`0200173071462A2430EC59B688711A6A`), Shared Reports / SAMPLE.

1. Open the editor URL.
2. Resume Data Retrieval once if paused.
3. Positive control: drag a working header.
4. Perform the failing action.
5. Close with **Don’t Save**.

## Workaround

1. Drag Metric Names onto Columns **under** the column attribute.
2. Resize the metric-name header, not the group title.

If no path exists, say none and list what was tried.

## Which PR introduced it, and why

**Introducing PR:** https://github.com/mstr-kiai/mojojs/pull/2381 — `US420850` (merged 2022-05-06).

The PR gated `colDef.resizable` to `isObjHeader`, so column-axis element headers cannot be dragged.
