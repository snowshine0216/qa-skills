**Purpose:** What BI Web Design Mode cannot author — fixtures that must be pre-created via Workstation or REST. Includes the verify-only recipe for zero-attribute user hierarchies.
**Related:** [./report-authoring.md](./report-authoring.md), [./dashboard-authoring.md](./dashboard-authoring.md), [../workstation/README.md](../workstation/README.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Fixture limitations — what BI Web Design Mode cannot author

Several scenarios commonly assumed to be authorable from BI Web actually require Workstation (or REST) pre-creation. Don't burn time hunting for a hidden affordance — recognize the limit and route the fixture creation elsewhere.

| Fixture | BI Web Design Mode | Pre-create via |
|---|---|---|
| New User Hierarchy (any attribute composition: empty, single, custom) | Read-only — no Create/New/Add on folder header, toolbar, or right-click of an existing hierarchy node (`oty=14`) | Workstation hierarchy editor |
| Locked-element-list attribute inside a user hierarchy | Lock state is invisible in DOM — every attribute row renders with identical `mstrIcon-lv-a mstrIcon-lv` class and `Browse Elements` title regardless of underlying state | Workstation hierarchy editor |
| Per-user read-only Access Control on a report (View-only, Read+Execute, no Modify) | Properties dialog (`OMD_display`) is strictly read-only — only a Cancel button, no Access Control tab, no Edit Permissions affordance. `Share ...` click is inert at the URL level. | Workstation or REST API |

### Detect zero-attribute user hierarchy (verify a pre-created fixture)

Even though BI Web cannot **author** an empty hierarchy, it can **verify** one — useful after a Workstation hand-off:

```bash
# 1. Switch the object browser to All Objects, navigate to Schema Objects > Hierarchies > Data Explorer
playwright-cli --raw eval "() => {
  const link = Array.from(document.querySelectorAll('#FolderObjectBrowser_display a'))
    .find(a => a.textContent.trim() === 'Data Explorer');
  link.click();
}"
# 2. Real-mouse left-double-click the hierarchy node (programmatic dblclick does NOT trigger)
playwright-cli mousemove <x> <y>
playwright-cli mousedown left; playwright-cli mouseup left
playwright-cli mousedown left; playwright-cli mouseup left
# 3. Wait ~3s, then read deb_DataExplorerStyleObjectBrowser to inspect the attribute list
playwright-cli --raw eval "() => document.querySelector('#deb_DataExplorerStyleObjectBrowser').innerText"
# A zero-attribute hierarchy shows ' 0 items found' under its name;
# non-empty hierarchies list each attribute on its own line.
```

> **Gotcha — stale Properties context menu.** The folder right-click menu (`folderAllModes_cmm1`) populates only on the **first** right-click. Subsequent right-clicks return an empty `cmm` container unless the prior node is removed:
> ```javascript
> document.querySelectorAll('[id^=folderAllModes_cmm]').forEach(n => n.remove());
> ```

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
