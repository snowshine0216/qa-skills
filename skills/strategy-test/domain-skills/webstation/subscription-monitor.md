**Purpose:** Webstation's Subscription Monitor — the admin-side view of every project's subscriptions, in its own same-origin iframe.
**Related:** [README.md](README.md), [application-editor.md](application-editor.md), [../library/subscriptions/README.md](../library/subscriptions/README.md)

## Webstation has a full Subscription Monitor at hash route `#/subscriptions`, rendered inside its own same-origin iframe `#subscriptionMonitor` (plugin `workstation-ds`) — the outer document contains none of the grid, so every read must go through `contentDocument`. It is an ag-Grid with stable `col-id`s (`name`, `index` = Subscription ID, `status`, `type`, `content`, `projectIds`, `applicationName`, `owner`), tabs `My Subscriptions | All Subscriptions | Templates | Schedules | Events`, and a `Create New Subscription` button. Library-created subscriptions list here with a `type` of `Snapshot` / `Email (Library)` / `Email` / `Alert`. The per-row context menu (Run Now, Edit, Change Ownership, Rename, Properties, Pause, Delete) opens from a **synthesised** `contextmenu` MouseEvent dispatched on the row inside the iframe — React honours it (no `isTrusted` gate) — and closes on `playwright-cli press Escape`.

```text
# rows + types (read through the iframe, never the outer document)
playwright-cli --raw eval '() => { const d=document.getElementById("subscriptionMonitor").contentDocument;
  return [...d.querySelectorAll(".ag-center-cols-container .ag-row")].map(r =>
    Object.fromEntries([...r.querySelectorAll("[col-id]")].map(c => [c.getAttribute("col-id"), c.textContent.trim()]))); }'

# open a row context menu (Delete lives here)
playwright-cli --raw eval '() => { const f=document.getElementById("subscriptionMonitor"), d=f.contentDocument;
  const row=[...d.querySelectorAll(".ag-center-cols-container .ag-row")].find(r=>/SUB_DocumentContent/.test(r.textContent));
  const b=row.getBoundingClientRect(), o={bubbles:true,cancelable:true,view:f.contentWindow,
    clientX:Math.round(b.x+b.width/4), clientY:Math.round(b.y+b.height/2), button:2, buttons:2};
  row.dispatchEvent(new MouseEvent("mousedown",o)); row.dispatchEvent(new MouseEvent("mouseup",o));
  row.dispatchEvent(new MouseEvent("contextmenu",o)); return {opened:true}; }'
playwright-cli press Escape   # dismiss without acting
```

Evidence: BCIN-8194 Stage-5 object CLI_Workstation on tec-l-1183620 (26.x)
