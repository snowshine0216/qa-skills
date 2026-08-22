**Purpose:** Accessibility contract for Library Home and Browse Folders item-info Add/Edit description.
**Related:** [./README.md](./README.md), [./consumption-view.md](./consumption-view.md), [./notification-aria.md](./notification-aria.md), [./home-list-context-menu.md](./home-list-context-menu.md)

Applies to Report/Dashboard item-info. Filter item-info uses the visible panel `descEditBtn` (More options has no Add/Edit description). Intelligent Cube DatasetInfoWindow has no description editor. Never click sibling `[data-feature-id=library-item-info-authoring-enter]` / `aria-label=Edit`. URL must stay `/MicroStrategyLibrary/app` (no `/edit`).

## Home Add description is an icon-only `DIV role=button` with `aria-label=Add description`. Click that control (not Enter on the info toggle); the textarea is focused.

```text
playwright-cli click '[aria-label="Open info window for AllVizTest Dashboard."]'
# do NOT press Enter here — that toggles the panel closed
playwright-cli click '[data-feature-id=library-item-info-edit-description]'
# NOT [aria-label=Edit] / library-item-info-authoring-enter
# textarea.mstrd-RecommendationsMainInfo-descriptionInput is document.activeElement
# aria-label=Edit description; Save/Cancel aria-label Save / Cancel
# location.pathname has no /edit
playwright-cli click '[data-feature-id=library-item-info-cancel-description]'
```

Evidence: tec-l-1183620 as mstr1, AllVizTest Home item-info. Control class `icon-add_description`, tooltip "Add description". After the edit-description click, a11y tree: `textbox "Edit description"`, `button "Save"`, `button "Cancel"`. Authoring stayed closed.

## Browse Folders Report/Dashboard Add/Edit description is the More options menuitem, not a panel icon. ArrowDown does not move; Tab walks export items first. Open the item by exact name, not one Tab.

```text
playwright-cli click '.mstrd-InfoPanelSidebarContainer [data-feature-id=library-item-info-context-menu-trigger]'
# role=menu with no aria-label; first inner role=button is Export to CSV
playwright-cli press ArrowDown
# still Export to CSV (ArrowDown is a no-op — not a path to Edit description)
# Tab walks CSV -> Plain Text -> PDF -> Snapshot -> Edit (AUTHORING) -> …
# do NOT press Enter after one Tab (that exports Plain Text)
# do NOT match menuitem /Edit/ (that is library-item-info-authoring-enter)
playwright-cli click "getByRole('menuitem', { name: /^Add description$|^Edit description$/ })"
# location.pathname has no /edit
```

Evidence: test-report-ws2 item-info at Tutorial > My Reports. Visible items included Export to CSV, Plain Text, PDF, Snapshot, Edit, Manage Access, Rename, Edit description, Copy. Seven ArrowDowns left focus on Export to CSV (2px blue outline). Tab from CSV landed on Plain Text, then PDF. Playwright getByRole with the exact Add/Edit description name opened the textarea.

## Opening folder Edit description leaves focus on More options; do not type until the textarea is focused (three Tabs: Close, title link, textarea).

```text
# after getByRole menuitem Add/Edit description:
# document.activeElement aria-label === 'More options'  (NOT the textarea)
# Tab -> Close, Tab -> title link, Tab -> textarea.mstrd-RecommendationsMainInfo-descriptionInput
# do NOT type or press Enter while activeElement is More options / Close
# Home Add description DOES autofocus the textarea; folder does not
```

Evidence: Screenshot 013-folder-desc-editor.png. Editor stacked (`flex-direction:column`) in 340px `.mstrd-InfoPanelSidebarContainer`; textarea 292x64 fully inside; Save 20x15 and Cancel 20x15 fully inside.

## Save/Cancel have names in the a11y tree but no visible focus ring. Home Save drops focus to `BODY` and does not announce. Tab from the textarea lands on Save; the next Tab is Cancel (Enter there discards).

```text
playwright-cli press Tab  # from focused textarea onto library-item-info-save-description
# :focus-visible true, outlineStyle none, boxShadow none, size ~20x18; tooltip 'Save'
# next Tab is Cancel — do not Enter there if you meant to persist
# after Save Enter: activeElement BODY; .mstrd-FloatNotifications empty; no ant-notification text
# empty toast is NOT proof persist failed; Authoring still closed (/app, no /edit)
```

Evidence: AllVizTest Home save of a temporary description then restore to empty (aria-label returned to Add description). Folder editor cancelled without persist.
