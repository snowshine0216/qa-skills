**Purpose:** The cross-surface visualization catalog — type taxonomy, per-type data slots, and the "double-click to bind + re-find between binds" rule. Applies to BOTH BI Web (mstrmojo Viz Gallery) and Library (`Change Visualization...` dialog) — surface-specific selectors live in the BI Web `dashboard-authoring.md` and the Library `dashboard-authoring/` folder.
**Related:** [./README.md](./README.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../library/dashboard-authoring/README.md](../library/dashboard-authoring/README.md)

## Visualization type inventory

Every dashboard supports the same visualization catalog. The surface differs only in *how* the picker opens (Library: `Change Visualization...` dialog with tabs; BI Web: canvas Viz Gallery with category tiles); the types themselves are server-side and identical.

| Tab/Category | Sub-types |
|-----|-----------|
| Grid | Grid, Compound Grid, Grid (Modern) |
| KPI | Iconic KPI, KPI, Multi-Metric KPI, Comparison KPI |
| Bar | Vertical Bar Chart, Horizontal Bar Chart, Vertical Clustered Bar Chart, Horizontal Clustered Bar Chart, Vertical Stacked Bar Chart, Horizontal Stacked Bar Chart, Vertical Percent Bar Chart, Horizontal Percent Bar Chart, Synchronized Axis Bar Chart, Matrix Bar Chart |
| Line | Line Chart, Dual Axis Line Chart, Stacked Area Chart, Absolute Area Chart, Combo Chart |
| Pie | Pie Chart |
| Map | (first available) |
| More | Waterfall, Heat Map, Bubble Chart, Histogram, Box Plot, Network, Sankey Diagram, Time Series |
| Custom | Binary Grid, D3 WordCloud, Demo Bitcoin Visualization, DemoPlugin, Google Timeline, Bar chart with D3js, Sequences Sunburst |

## Per-type data slots

What attributes/metrics each visualization needs. Apply this before double-clicking dataset items.

- **Grid / Modern Grid** — Rows/Columns (attributes) + Metrics. Standard dual-axis layout.
- **Bar / Line / Pie** — Category (attribute) + Value (metric).
- **KPI** — Metric only; attribute not required. Renders as large number.
- **Time Series** — `Time Attribute | Open | Close | Lowest | Highest | Volume`. Bind the date attribute to Time Attribute; metric to Open.
- **Map** — Geography attribute + metric (size or color).

## Binding rule: double-click + re-find between binds

In both surfaces, the recipe to add data to a visualization is identical in shape:

1. Make the target viz **active** (real-mouse click; verify by `selected` class / Editor panel header).
2. Double-click an attribute/metric in the Datasets panel — the item binds to the viz's default slot.
3. **Between binds, the dataset-panel widget/refs are destroyed and recreated.** Reusing the previous reference throws (`Invalid state.`, `submitUndoRedoUpdates → handleError`, or a stale-snapshot ref error).
4. Re-snapshot (Library) / re-find by `cssClass.includes('VIUnitList')` (BI Web) before the next bind.

The surface-specific code lives in:
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md) § "Bind data to the active viz"
- [../library/dashboard-authoring/lifecycle.md](../library/dashboard-authoring/lifecycle.md) § "Add data to a visualization"

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../library/dashboard-authoring/README.md](../library/dashboard-authoring/README.md)
