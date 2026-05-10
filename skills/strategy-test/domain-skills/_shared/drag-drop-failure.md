**Purpose:** Drag-and-drop fallback protocol for binding attributes to filter / selector widgets. Cross-surface rule.
**Related:** [./README.md](./README.md), [./selector-recipe.md](./selector-recipe.md), [../bi-web/filter-panel.md](../bi-web/filter-panel.md), [../library/search-box-selector.md](../library/search-box-selector.md)

## Drag-and-drop failure protocol

If both `playwright-cli drag` and the pixel-coordinate sequence fail (widget still shows "Drag objects here." after 1–2 attempts each), **stop and ask the user to perform the drag manually**. Do not loop or attempt DataTransfer injection — the dossier editor requires a trusted browser drag event that the automation layer cannot reliably synthesise in all builds.

Prompt the user:

> "Drag-and-drop failed to bind the attribute to the Search Box selector widget. Please drag `<attribute name>` from the Datasets panel on the left onto the 'Drag objects here.' zone in the selector widget on the canvas, then confirm when done."

After the user confirms, take a new snapshot and verify the widget shows the attribute name (not "Drag objects here.") before continuing.

## Used by
- [../bi-web/filter-panel.md](../bi-web/filter-panel.md)
- [../library/search-box-selector.md](../library/search-box-selector.md)
