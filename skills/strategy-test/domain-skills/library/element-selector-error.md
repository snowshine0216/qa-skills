**Purpose:** Known error behavior for on-canvas element selectors (checkbox-style) in Library dashboards — race condition between "(All)" deselect and individual element selection.
**Related:** [./dashboard-authoring/README.md](./dashboard-authoring/README.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md)
## Library folder deep-link is /MicroStrategyLibrary/app/<projectId>/folder/<folderId> (Browse Folders itself never changes location.href, so the URL cannot be copied from the UI). A non-existent folder GUID surfaces a modal .mstrd-MessageBox[role=alertdialog] 'Server Error / The item you are trying to access cannot be found. It may have been deleted.' whose 'Show details' reveals 'The object does not exist in the metadata.' The MessageBox ROOT has offsetHeight 0, so the usual visible-element filter (offsetHeight>0) on [role=alertdialog] returns EMPTY and reads as 'no error dialog' — gate on the inner .mstrd-MessageBox-text instead.

```text
# folder deep-link (works; SPA then rewrites location back to /app)
playwright-cli goto "$LIB/app/<projectId>/folder/<folderId>"

# WRONG - offsetHeight>0 filter drops the MessageBox root, returns []
[...document.querySelectorAll('[role=alertdialog]')].filter(e=>e.offsetHeight>0)

# RIGHT - read the inner text node's box
document.querySelector('.mstrd-MessageBox').innerText
// => 'Server Error\nThe item you are trying to access cannot be found. It may have been deleted.\nShow details\nOK'
// after clicking 'Show details': '... The object does not exist in the metadata.'
```

Evidence: an earlier run Stage 5 (FLD_NonExistent fixture) on tec-l-1265449, Library 26.x, project MicroStrategy Tutorial BDC3377F7A465C4B51CA23A3ABAA951E. Control: /app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/EDBA2B16A841C59EBD9531B9F94F6DDF rendered breadcrumb 'MicroStrategy Tutorial > Shared Reports > 0_Lizhu' in ~7s. Same route with the never-issued GUID DEADBEEFDEADBEEFDEADBEEFDEADBEEF raised the Server Error MessageBox in ~9s (screenshots 001/002). The GENERIC object route /app/<projectId>/<GUID> with the same GUID differs: it shows a bare centred spinner and an EMPTY document.body.innerText for ~20-25s before rendering 'Page cannot be loaded / Page 1 of 0' plus the same MessageBox - a 20s+ poll budget is required there, a 10s one reads as a blank hang (screenshots 003/004). BI Web servlet evt=2001&folderID=<same GUID> confirms server-side non-existence with the inline banner 'An error has occurred on this page. The object does not exist in the metadata.' (screenshot 005).
## Error: "Cannot retrieve elements of a locked attribute"

Rapidly unchecking **(All)** and then clicking a specific element on an on-canvas checkbox selector triggers `alertdialog "Application Error"` with the message:

> **Cannot retrieve elements of a locked attribute.**

This is **deterministically reproducible in a single selector interaction** — no second filter is needed.

### Repro snippet

```python
# Dashboard @all | Selector chapter | Attribute page
# URL: /MicroStrategyLibrary/app/<project-id>/<dossier-id>/K53--K46
# On-canvas "Airline Name" checkbox selector

snap = snapshot()
all_ref = re.findall(r'checkbox \"Airline Name, \(All\)\" \[checked\] \[ref=([\w]+)\]', snap)[0]
pc('click', all_ref)        # uncheck (All) → server sends zero-element filter request
time.sleep(0.1)             # minimal wait — this cadence reliably triggers the race
snap2 = snapshot()
airtran = re.findall(r'checkbox \"Airline Name, AirTran[^\"]+\" \[ref=([\w]+)\]', snap2)[0]
pc('click', airtran)        # → alertdialog "Application Error": "Cannot retrieve elements of a locked attribute."
```

### Why it happens

Unchecking **(All)** sends an immediate server-side filter request with zero elements selected. If the second click (selecting an individual element) fires before the server finishes processing that first request, the attribute is still mid-evaluation ("locked") and rejects the follow-up call.

### Amplifying factor

When Collaboration Server socket.io polling returns **503** (service down), the race is easier to trigger because the real-time coordination layer is absent. Check network for `?EIO=3&transport=polling` responses — 503s indicate the collab server is down.

```python
# Quick check via eval
result = eval_js('fetch("/MicroStrategyLibrary/api/v2/collaborationServer/status").then(r => r.status).catch(e => "err:" + e.message)')
# 503 or connection error = collab server down = race more likely
```

### Workaround for test scripts

Add a post-click wait after unchecking (All) to let the server complete the empty-selection request before selecting an individual element:

```python
pc('click', all_ref)
time.sleep(1.5)             # wait for the deselect-all request to complete
pc('click', specific_ref)   # safe to select now
```

### Observed post-error behavior

- **Lab env (mstr1 user):** Error dialog appears; after clicking OK the user stays on the same dashboard URL.
- **Customer report (production):** After dismissing the error, user is redirected to the Library homepage. The redirect behavior may depend on Library version or Collaboration Server state.

### Confirmed as genuine product bug (not a locked-attribute artifact)

A concern was raised that Dashboard @all might have Year intentionally locked by the dashboard author, making the error a false positive. This was tested by duplicating Dashboard @all as **BCDA-9359-Test-NoYear** (`694002EEB0402F76EAF742BAF7A12DEC`) and running the same repro sequence. The error fired identically — confirming the bug is a **server-side race condition** in the element-fetching logic, not caused by the Year slider's locked state.

### Test environment

Verified on: `tec-l-1183620.labs.microstrategy.com`  
Dashboard: **Dashboard @all** (`E03FDDB383402D35FF8B3D94E5FDECD8`) and **BCDA-9359-Test-NoYear** (`694002EEB0402F76EAF742BAF7A12DEC`) in MicroStrategy Tutorial  
Page: Selector chapter → Attribute page (`K53--K46`)  
Source: BCDA-9359 reproduction sessions 2026-04-27

---

## Demo environment investigation (demo.microstrategy.com)

Repro was **not achieved** on `demo.microstrategy.com`. The Finance 360 Branch Performance dashboard was explored exhaustively; it does not contain an Attribute Element Filter widget.

### Pages checked

| Page | URL fragment | On-canvas controls | Result |
|---|---|---|---|
| Customers → Customer Analysis | `W8B9F06D770C2493FA76FD4030CC8D7F5--K88` | 6 range sliders (Share of Wallet, Deposits, Deposit Growth, Loans, Loan Growth, Days Until Loan Due); filter panel Employee checkboxes + Branch radio (both require Apply) | No alertdialog after simultaneous slider ArrowRight events, bulk checkbox click, Clear All/Apply sequences |
| Branch Management → Branch Summary | `W62--K46` | Panel Selector (Corporate Communications / Upcoming Events); Metric Selector (Revenue / Expenses / Profit) | No alertdialog after simultaneous click of all 5 listbox options |

### Key finding

The bug requires a **multi-select Attribute Element Filter** widget with an "(All)" option. This widget type:
- Sends a server-side fetch per selection (live, no Apply button)
- Allows the empty-selection race when "(All)" is unchecked and another element is immediately clicked

Neither page in Finance 360 Branch Performance has this widget type. The Customer Analysis filter panel controls (Employee/Branch) use an **Apply button** which batches the request — the race window does not exist.

### Evidence screenshots

`output/qa-browser-test/BCDA-9359-demo/`  
- `customer-analysis.png` — page overview  
- `filter-panel.png`, `sliders-visible.png` — on-canvas slider controls  
- `after-rapid-sliders.png`, `after-checkbox-clicks.png`, `after-apply.png` — after repro attempts  
- `branch-mgmt.png` — Branch Summary page (Panel Selector + Metric Selector)
