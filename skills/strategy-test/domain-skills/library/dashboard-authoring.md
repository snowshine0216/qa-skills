**Purpose:** End-to-end workflows for creating and configuring Dashboards (Dossiers) in Library — dataset selection, page management, visualization type changes, and Save As to a specific folder.
**Related:** [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md)

## Create a new dashboard

From Library home → "Create New" → "Dashboard" menuitem.

```bash
playwright-cli click e<create-new-ref>    # button "Create New"
playwright-cli click e<dashboard-ref>     # menuitem "Dashboard"
# "Add Data" tab is active — datasets listed in a grid
playwright-cli click e<dataset-checkbox>  # checkbox for the desired dataset row
playwright-cli click e<create-btn-ref>    # button "Create" (exact: true)
# Editor opens at K53--K46/edit?isNew=true
```

**Gotcha:** The Create button text is "Create" (exact match required — `getByRole('button', {name:'Create', exact:true})`).

## Add a page

```bash
playwright-cli --raw eval '() => {
  document.querySelector(".item.btn.addPage").click();
  return "ok";
}'
# New page is automatically activated and becomes the current canvas
```

## Change visualization type

The "Visualization Options" button is hidden by default — hover over the visualization group to reveal it.

```bash
playwright-cli hover e<viz-group-ref>   # group "Visualization 1"
playwright-cli click e<viz-opts-ref>    # button "Visualization Options"
playwright-cli click e<change-viz-ref>  # menuitem "Change Visualization..."
playwright-cli click e<tab-ref>         # tab "Bar" | "KPI" | "Line" | "Pie" | "Map" | "More" | "Custom"
playwright-cli click e<subtype-ref>     # button "Vertical Bar Chart" etc.
```

### Visualization type inventory (complete)

| Tab | Sub-types |
|-----|-----------|
| Grid | Grid, Compound Grid, Grid (Modern) |
| KPI | Iconic KPI, KPI, Multi-Metric KPI, Comparison KPI |
| Bar | Vertical Bar Chart, Horizontal Bar Chart, Vertical Clustered Bar Chart, Horizontal Clustered Bar Chart, Vertical Stacked Bar Chart, Horizontal Stacked Bar Chart, Vertical Percent Bar Chart, Horizontal Percent Bar Chart, Synchronized Axis Bar Chart, Matrix Bar Chart |
| Line | Line Chart, Dual Axis Line Chart, Stacked Area Chart, Absolute Area Chart, Combo Chart |
| Pie | Pie Chart (first) |
| Map | (first available) |
| More | Waterfall, Heat Map, Bubble Chart, Histogram, Box Plot, Network, Sankey Diagram, Time Series |
| Custom | Binary Grid, D3 WordCloud, Demo Bitcoin Visualization, DemoPlugin, Google Timeline, Bar chart with D3js, Sequences Sunburst |

## Add data to a visualization

Double-click attributes/metrics in the Datasets panel to add them to the default slot.

```bash
# Open Datasets panel (left sidebar icon)
playwright-cli click e<datasets-ref>   # generic "Datasets" [cursor=pointer]

# Add attribute then metric (take fresh snapshot between — refs change after each add)
playwright-cli dblclick e<attr-ref>    # e.g. "Airline Name"
sleep 1
# Take fresh snapshot — refs changed
playwright-cli dblclick e<metric-ref>  # e.g. "Number of Flights"
```

**Gotcha:** After double-clicking an attribute, the page refs are regenerated. Always take a fresh snapshot before double-clicking the metric.

## Visualization-specific data slots

- **KPI**: Only needs Metric → renders as large number. Attribute not required.
- **Time Series**: Time Attribute | Open | Close | Lowest | Highest | Volume — `Airline Name` → Time Attribute slot, metric → Open slot.
- **Grid / Modern Grid**: Rows/Columns + Metrics — standard dual-axis layout.
- **Bar / Line / Pie**: Category (attribute) + Value (metric).

## Save As to a specific folder

Uses Ctrl+S for in-place save after the first Save As. First save requires the dialog:

```bash
playwright-cli click e<file-menu-ref>     # generic "File"
playwright-cli click e<save-as-ref>       # link/generic "Save As..."

playwright-cli click e<name-textbox-ref>
playwright-cli press "Control+A"
playwright-cli fill e<name-textbox-ref> "my-dashboard-name"

# Open Save in: dropdown by clicking current location text
playwright-cli click e<save-in-value-ref>
playwright-cli click e<shared-reports-opt>   # generic "Shared Reports"
playwright-cli dblclick e<strategy-test-folder>  # navigate into _strategy-test
playwright-cli dblclick e<dashboard-folder>      # navigate into dashboard

playwright-cli click e<save-btn-ref>      # button "Save"
# URL changes from ?isNew=true to stable dossier path
```

**Shortcut:** Recent folders appear as direct clickable options in the Save in: dropdown (e.g., "dashboard", "report", "My Reports"). Click directly to skip double-click navigation.

## Evidence

Session 2026-04-25 — `airline-viz-dashboard` (ID: 096CC744F642E7EEF93D68A4E3C5DBE5) saved to MicroStrategy Tutorial > Shared Reports > _strategy-test > dashboard. 14 pages, one per visualization type, all using `airline dataset with filter`.
