**Purpose:** Library 26.07 — configure a regular visualization (`.mstrmojo-VIBox`) to act as a filter source via its kebab path (the working alternative to a gated Legend Selector), plus the durable `ut521` LAYERS-row signal that survives save + reopen.
**Related:** [../selector-catalog.md](../selector-catalog.md), [../dashboard-authoring/verification.md](../dashboard-authoring/verification.md), [../dashboard-authoring.md](../dashboard-authoring.md)

## Vis-as-filter — a regular viz acting as a filter source

A regular `.mstrmojo-VIBox` (Grid/Bar/Line/KPI/etc.) can be configured to filter other vizes via its **kebab path** (NOT the Filter submenu). This is the working alternative for any "viz acts as filter source" fixture and is **independent of the Legend Selector blocker** ([../selector-catalog.md § Product gaps](../selector-catalog.md#product-gaps-confirmed-in-library-2607)).

```bash
# 1. Select the source viz
# 2. Open its kebab
playwright-cli --raw eval '() => document.getElementById("<S-id>").querySelector("[aria-label=\"Visualization Options\"]").click()'
sleep 1
# 3. Click the menuitem (sits between "Edit Filter..." and "Create Contextual Link")
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Select Target Visualizations").click()'
sleep 2
# 4. Pixel-click each target viz; class `targeted no-menu` appears on each; Apply un-disables.
# 5. Click Apply.
```

### DOM signal: `ut521` on the LAYERS row

After Apply persists (verified via save + reopen), the LAYERS-panel icon on the source-viz row changes from `mstr-antd-icon ut522` (regular) to `mstr-antd-icon ut521` (filter-source). Targets keep `ut522`. This is the only durable indicator for vis-as-filter sources — there is no equivalent of `.btn-select-targets` on a vis-as-filter source.

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".ant-tree .ant-tree-treenode-draggable")).filter(e => e.offsetHeight > 0).map(r => {
  const label = r.querySelector(".ant-tree-title")?.textContent?.trim();
  const iconCls = r.querySelector(".ant-tree-iconEle .mstr-antd-icon")?.className?.toString()?.trim() || "";
  return { label, isSource: iconCls.includes("ut521"), isRegular: iconCls.includes("ut522") };
})'
```
