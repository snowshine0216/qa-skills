**Purpose:** Durable notes for home list context menu on library.
**Related:** [./README.md](./README.md)

## Library Home-list right-click context menu is an antd Dropdown; open it by dispatching a native contextmenu MouseEvent on .ant-dropdown-trigger (a real playwright right-click is blocked by the row link overlay).

```text
row.querySelector('.ant-dropdown-trigger').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,view:window,button:2,buttons:2,clientX:cx,clientY:cy})); then click ".ant-dropdown-menu-item:has-text('Create Snapshot')"
```

Evidence: On the Library Home list (ag-Grid), playwright right-click retries and fails actionability because an <a class="mstrd-DossierItemRow-linkOverlay"> anchor sits on top of the row and intercepts pointer events. elementFromPoint on the row name resolves to that anchor, whose parent is div.ant-dropdown-trigger.mstrd-DossierItemRow-dossierLink. Dispatching a synthetic MouseEvent('contextmenu',{button:2,buttons:2,bubbles:true}) on the .ant-dropdown-trigger element opened the antd context-menu portal (.ant-dropdown / .ant-dropdown-menu-item) showing a '2 items' header plus Open in New Tab / Edit in New Tab / Remove from Favorites / New Group / Move to Group / Create Snapshot. Clicking .ant-dropdown-menu-item:has-text('Create Snapshot') fired the action.
