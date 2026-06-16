**Purpose:** The required pre-flight check before ANY "Create Dashboard" / "New Dashboard" click. Cross-surface rule — applies to both BI Web and Library.
**Related:** [./README.md](./README.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../library/dashboard-authoring/README.md](../library/dashboard-authoring/README.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md)

## Pre-flight: dataset selection (REQUIRED before any dashboard create)

Decide the underlying data BEFORE clicking "Create Dashboard" / "New Dashboard". Three branches, in order:

1. **User specified a dataset / report** → use it. Skip to "Create dashboard and add dataset" below.
2. **User did NOT specify a dataset** → STOP and ask the user. Do not pick one silently.
   - Surface 2–3 concrete candidates you can see in `Shared Reports > Datasets`, `Shared Reports > Subject Areas`, or any folder named in the spec.
   - Confirm the choice in chat, then proceed.
3. **No suitable existing dataset / report exists** → fall back to creating a report first via [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), then come back here with the new report as the dataset.

**Why:** Wrong dataset is expensive to undo. Many "Sample" datasets in Tutorial are unpublished and reject the bind with `"publish them first"`. Once the editor opens, swapping datasets wipes any selectors, view-filter bindings, or grid shelves already added. A 30-second clarifying question is cheaper than rebuilding the dashboard. The "Blank Dashboard" path also forces a dataset choice on first save anyway.

**How to apply:** Apply at the start of every dashboard-creation scenario, including batch fixture creation driven by `objects_to_create.json`. The plan rarely names the underlying data source — silence is NOT consent. If the chosen dataset exposes fewer attributes than the spec needs (e.g. spec calls for 4 attribute selectors but the dataset has only 3), surface that mismatch *before* building, not after saving.

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../library/dashboard-authoring/README.md](../library/dashboard-authoring/README.md)
