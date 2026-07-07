**Purpose:** End-to-end recipe for creating report-based dashboards and report-based documents in BI Web. Covers 4 variants: simple (no prompt) and prompted, for both dashboard and document. Read the linked domain skills — do not duplicate their content here.

> **Non-negotiables:** No REST/`fetch()` without explicit user confirmation. Never `click <x> <y>` (raw-coordinate click crashes the CLI). Pace browser actions 2–4s apart.

**Read before starting:**
- [../interaction-skills/named-session.md](../interaction-skills/named-session.md) — shared session bootstrap + session-loss warning
- [../interaction-skills/login.md](../interaction-skills/login.md) — BI Web login
- [../domain-skills/bi-web/prompt-authoring.md](../domain-skills/bi-web/prompt-authoring.md) — prompt create/re-use
- [../domain-skills/bi-web/report-authoring.md](../domain-skills/bi-web/report-authoring.md) — report create/re-use, add metrics, add prompt to filter, save
- [../domain-skills/bi-web/dashboard-authoring.md](../domain-skills/bi-web/dashboard-authoring.md) — dashboard create, ObjectBrowser, dataset add, save
- [../domain-skills/bi-web/document-authoring.md](../domain-skills/bi-web/document-authoring.md) — document create, dataset add, save
- [../interaction-skills/mstrmojo-events.md](../interaction-skills/mstrmojo-events.md) — captureDomEvent bypass for isTrusted

---

## Variant A — Simple report-based dashboard (no prompt)

> Use when: you want a dashboard backed by a plain report that runs without user input.

```
Step 1  Create / re-use report
Step 2  Save report
Step 3  Create dashboard
Step 4  Add report as dataset
Step 5  Save dashboard
```

### Step 1 — Create or re-use the report

**Re-use:** If a suitable report already exists in `Shared Reports > _strategy-test > report`, note its name. Skip to Step 3.

**Create:**

```bash
# Open Design Mode
playwright-cli goto "mstrWeb?evt=3110&src=mstrWeb.3110"
```

- Navigate the object browser to the desired metrics folder (e.g. Sales Metrics).
- Add metrics to the report grid — see [../domain-skills/bi-web/report-authoring.md](../domain-skills/bi-web/report-authoring.md) § Add objects from object browser to grid.

### Step 2 — Save report

```bash
playwright-cli click "text=File"
playwright-cli click "text=Save As..."
```

- Navigate the Save As dialog to `Shared Reports > _strategy-test > report` (ID: `60723D5F6B43E7B183529B91268C29A9`).
- Enter a report name. Click Save.
- **Wait** for the page title to update (confirms save succeeded).

### Step 3 — Create dashboard

```bash
playwright-cli goto "mstrWeb?evt=3187&src=mstrWeb.3187"
# Page title: "New Dashboard. Strategy"
```

The "Add Existing Objects" modal auto-launches. Close it:

```javascript
mstrmojo.all["mstr418"].close();  // widget ID may vary — capture on live run
```

### Step 4 — Add report as dataset

- In the Datasets panel, click **Add Dataset** → **Existing Dataset**.
- The ObjectBrowser dialog opens. Navigate to `Shared Reports > _strategy-test > report`.
- See [../domain-skills/bi-web/object-browser.md](../domain-skills/bi-web/object-browser.md) for pagination and widget map.
- Single-click the saved report → **Select**.

### Step 5 — Save dashboard

```bash
playwright-cli click "text=File"
playwright-cli click "text=Save As..."
```

- Navigate to `Shared Reports > _strategy-test > dashboard` (ID: `06CCA1233543F4FA6F3CDA96157BBBD1`).
- Enter a dashboard name. Click Save.

---

## Variant B — Simple report-based document (no prompt)

Same as Variant A but use the Document editor.

```
Step 1  Create / re-use report          ← same as Variant A steps 1-2
Step 2  Save report
Step 3  Create document                 ← evt=3001 instead of evt=3187
Step 4  Add report as dataset section
Step 5  Save document
```

```bash
# Step 3 — open new document
playwright-cli goto "mstrWeb?evt=3001&src=mstrWeb.3001"
```

- See [../domain-skills/bi-web/document-authoring.md](../domain-skills/bi-web/document-authoring.md) for dataset add and Save As.
- Save to `Shared Reports > _strategy-test > document`.

---

## Variant C — Prompted report-based dashboard

> Use when: the dashboard should prompt the user for a filter value at runtime (e.g. a Revenue threshold).

```
Step 1  Create / re-use prompt
Step 2  Create / re-use report  (with prompt added to filter)
Step 3  Save report
Step 4  Create dashboard
Step 5  Add report as dataset
Step 6  Save dashboard
```

### Step 1 — Create or re-use the prompt

**Re-use:** If a suitable prompt already exists in `Shared Reports > _strategy-test > prompt`, note its name and ID. Navigate there via the ObjectBrowser (browse mode, page through if needed — see [../domain-skills/bi-web/object-browser.md](../domain-skills/bi-web/object-browser.md) § 50-item pagination).

Existing: `strategy-test numeric value prompt` (ID: `E200DEA1D54D5C25480EF49302D8014F`).

**Create:** See [../domain-skills/bi-web/prompt-authoring.md](../domain-skills/bi-web/prompt-authoring.md) § Create prompt — UI flow (primary browser path).

### Step 2 — Create report with prompt in filter

```bash
playwright-cli goto "mstrWeb?evt=3110&src=mstrWeb.3110"
```

- Add metrics to grid (Variant A Step 1).
- Navigate object browser to the prompt folder (`Shared Reports > _strategy-test > prompt`).
- Add the prompt to the **REPORT FILTER** section — see [../domain-skills/bi-web/report-authoring.md](../domain-skills/bi-web/report-authoring.md) § Add metric to REPORT FILTER via drag (same drag pattern applies to prompts).

### Step 3 — Save report

Same as Variant A Step 2. Save to `reportFolderId`.

### Steps 4–6 — Create and save dashboard

Same as Variant A Steps 3–5.

> **At runtime:** When the dashboard is opened, it will prompt for the filter value before rendering. The prompt panel uses standard BI Web prompt interaction.

---

## Variant D — Prompted report-based document

Same as Variant C but replace Steps 4–6 with the Document flow (Variant B Steps 3–5).

```
Step 1  Create / re-use prompt
Step 2  Create / re-use report  (with prompt in filter)
Step 3  Save report
Step 4  Create document         ← evt=3001
Step 5  Add report as dataset section
Step 6  Save document
```

---

## Decision tree

```
Need to create a dashboard or document?
├── Dashboard → use Variant A or C (evt=3187)
└── Document  → use Variant B or D (evt=3001)

Does it need a user-supplied value at runtime?
├── No  → Variant A (dashboard) or B (document)
└── Yes → Variant C (dashboard) or D (document)

Does a suitable report already exist?
├── Yes → re-use it (skip report creation steps)
└── No  → create it first (Step 1–2 / Step 2–3)

Does a suitable prompt already exist?
├── Yes → re-use it (check prompt folder first)
└── No  → create it via the UI flow (see ../domain-skills/bi-web/prompt-authoring.md
          § Create prompt — UI flow). The task API is last resort only, and only
          with explicit user confirmation (see ../SKILL.md § Non-negotiables).
```

---

## Known folder IDs (from env.json)

| Path | ID |
|---|---|
| `Shared Reports > _strategy-test > report` | `60723D5F6B43E7B183529B91268C29A9` |
| `Shared Reports > _strategy-test > dashboard` | `06CCA1233543F4FA6F3CDA96157BBBD1` |
| `Shared Reports > _strategy-test > prompt` | `6E677589CC42E49F55AEBF90AF9129B4` |
| `Shared Reports > _strategy-test > document` | `5AE4FB0CF5477B83C0FB6A80D868CB8C` (see [../domain-skills/bi-web/document-authoring.md](../domain-skills/bi-web/document-authoring.md)) |

## Capture anything new

Append to `../drafts/inbox.md` with any new widget IDs, task parameters, or prompt-panel selectors discovered during a live run.
