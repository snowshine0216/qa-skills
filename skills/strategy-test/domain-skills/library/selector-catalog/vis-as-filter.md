**Purpose:** Library 26.07 — configure a regular visualization (`.mstrmojo-VIBox`) to act as a filter source via its kebab path (the working alternative to a gated Legend Selector), plus the durable `ut521` LAYERS-row signal that survives save + reopen.
**Related:** [../selector-catalog.md](../selector-catalog.md), [../dashboard-authoring/verification.md](../dashboard-authoring/verification.md), [../dashboard-authoring/README.md](../dashboard-authoring/README.md)
## The vis-as-filter SOURCE's committed target is NOT stored on the source viz defn (no tks/tg field on the t:521 grid). The target relationship is captured by the SELECTOR side: the target widget carries defn.tks = the source grid's K-key. To authoritatively identify a vis-as-filter source and read its current target, open the grid kebab -> 'Select Target Visualizations': the source grid renders a blue 'SOURCE' badge and each committed target gets the '.targeted' class (query .mstrmojo-VIBox/.UnitContainer with class 'targeted'). LAYERS ut-icons (ut521/ut111/ut107...) encode the widget TYPE CODE (defn.t), NOT a source/regular distinction -- ut521 just means 'visualization type 521', so it is NOT a vis-as-filter-source signal.

```text
playwright-cli --raw eval '() => { const box=document.getElementById("<sourceVizId>"); box.querySelector("[aria-label=\"Visualization Options\"]").click(); }'  // then click .mstrmojo-ui-Menu-item 'Select Target Visualizations'; targets = [...document.querySelectorAll(".targeted")].filter(e=>e.offsetHeight>0).map(e=>e.mstrmojoId); source shows a 'SOURCE' badge. Cancel (not Apply) to leave binding untouched.
```

Why: Corrects the vis-as-filter.md claim that ut521-vs-ut522 in the LAYERS row distinguishes filter-source from regular -- in this build the ut number is just the type code. The real source/target oracle is the SOURCE badge + .targeted class in Select-Target mode, and the committed target lives in the selector's defn.tks (model layer), not on the source viz.
Evidence: QA-BCED4819-TestBench page 7.1 (Group Copy To). Source viz 'Visualization 1' (grid t:521, DOM mstr848). Region Link-Bar selector (FilterBox t:111, mstr874).
## Defect-5982 confirmed FIXED for a VIS-AS-FILTER SOURCE viz (not just FilterBox selectors). Copying ONLY the source grid via kebab Copy to -> New Page (target NOT co-copied) lands the copy BORN UN-TARGETED: in Select Target Visualizations mode the copy shows the blue SOURCE badge but has 0 .targeted elements -- the vis-as-filter binding is CLEARED, no reference to the original Region target (no TARGET_LEAK). Original page 7.1 binding untouched (Region.tks still = grid K-key after Undo). Zero uncaught JS exceptions on window error/unhandledrejection. Undo via .item.btn.undo removed the New Page (27->26 pages) and reverted to 7.1.

```text
// open copied grid kebab -> Select Target Visualizations, then: const targets=[...document.querySelectorAll('.targeted')].filter(e=>e.offsetHeight>0); // length 0 => binding cleared (born un-targeted). Source viz target binding is NOT in its own defn.tks; verify via .targeted count in target-select mode. Cancel (not Apply) to leave untouched.
```

Why: Extends the 5982 born-un-targeted invariant from E/V FilterBox selectors (relocation.md defn.tks oracle) to a regular visualization acting as a filter source. The source-side has no defn.tks to read, so the .targeted-count-in-target-mode oracle is the correct model-state check for vis-as-filter sources. Confirms the C1 lone-copy gate (co_copied=false) must NOT fire here.
Evidence: scenario-92 (xverify-0613b) on QA-BCED4819-TestBench page 7.1 (Group Copy To chapter). Source = grid 'Visualization 1' (t:521, mstr848) configured as a vis-as-filter SOURCE; its committed target was the 'Region' Link-Bar selector (mstr874, t:111).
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
