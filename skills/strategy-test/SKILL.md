---
name: strategy-test
description: Knowledge skill for driving playwright-cli against MicroStrategy Library, Webstation, and BI Web surfaces. Snippet-first markdown plus an optional shared cost-recording helper. Consumers invoke via Skill() and read topics lazily via the Topic Map below.
command: echo 'strategy-test is a knowledge skill — invoke via Skill({ skill:"strategy-test" }) to load context'
---

# strategy-test

Human overview: [README.md](README.md).

Pure knowledge skill. Teaches agents how to drive `playwright-cli` against MicroStrategy's three browser surfaces: **Library**, **Webstation** (workstation SPA), and **BI Web**. No in-skill CLI wrapper, no stage pipeline, and no credentials persistence. Optional cost recording uses the shared `strategy-test-cost` helper documented in `interaction-skills/cost-recording.md`.

## Quick start

```bash
# 1. Bootstrap the shared playwright-cli session (a calling orchestrator sets
#    QA_BROWSER_PW_SESSION; standalone manual runs may set it to a fresh string).
: "${QA_BROWSER_PW_SESSION:?set QA_BROWSER_PW_SESSION}"; SESSION="$QA_BROWSER_PW_SESSION"
SESSION_LIST="$(playwright-cli list 2>/dev/null)" || {
  echo "playwright-cli list failed; do not launch a replacement session" >&2
  exit 3
}
if ! printf '%s\n' "$SESSION_LIST" \
  | awk -v wanted="$SESSION" '/^[[:space:]]*-[[:space:]]+/ { name=$0; sub(/^[[:space:]]*-[[:space:]]+/, "", name); sub(/:.*/, "", name); if (name == wanted) found=1 } END { exit(found ? 0 : 1) }'; then
  playwright-cli -s="$SESSION" open
fi
playwright-cli -s="$SESSION" --raw eval '() => 1' >/dev/null 2>&1 || {
  echo "socket probe failed; do not continue" >&2
  exit 3
}
export PLAYWRIGHT_CLI_SESSION="$SESSION"

# 1a. When you need machine-readable output from the page, prefer --raw
#     Example: playwright-cli --raw eval '() => ({ ready: true })'
#     Plain eval/goto output appends page metadata that can bury small JSON results.

# 2. On session-bootstrap failure, consult interaction-skills/named-session.md, then escalate
# 3. Scan the Topic Map (below), read only what the scenario touches
# 4. Capture durable findings in drafts/inbox.md during the run (§ Capture)
# 5. Consolidate drafts/inbox.md into real files before exiting (§ Consolidate)
# 6. Optional: initialize timing + cost recording for a long manual run
strategy-test-cost init output/strategy-test/runs/<run-id> --run-id <run-id>
```

The runtime is `playwright-cli` + bash. Everything below tells the agent which markdown file to read for a given surface or UI mechanic. **Do not bundle the whole tree into context — read lazily.**

### Default run path (companion runner)

The companion runner at `bin/strategy-test-run` is the default lifecycle for
agent-driven runs. It handles stage timing, `<usage>` collection, structured
finding capture, and end-of-run consolidation automatically.

```bash
# 1. Begin — creates output/strategy-test/runs/<run-id>/ and writes usage_instruction.txt
strategy-test-run begin <run-id> --json

# 2. During the run — append candidate findings as JSON (one object per call)
strategy-test-run capture-finding <run-dir> --from-file finding.json --json

# 3. If your runtime returns raw output that may contain <usage>…</usage>,
#    pipe that text through record-usage to accumulate canonical totals.
strategy-test-run record-usage <run-dir> --usage-key main --from-file child-output.txt --json

# 4. Finalize — stages consolidated doc edits and emits cost_report.{json,md}.
strategy-test-run finalize <run-dir> --json
```

Agent contract: every `invoke` or spawned child prompt must end with the literal
`<usage>` block requested in `usage_instruction.txt`. If the runtime does not
return one, token totals remain `not_reported` — no estimator runs by default.

Manual fallback: `drafts/inbox.md` still works for manual sessions. Use it when
you are not running under the companion runner.

## Credential contract

Uses the slot-based credential convention:

```
QA_<ROLE>_<SLOT>_URL     # e.g. QA_LIBRARY_DEFAULT_URL
QA_<ROLE>_<SLOT>_USER    # e.g. QA_LIBRARY_DEFAULT_USER
QA_<ROLE>_<SLOT>_PASS    # e.g. QA_LIBRARY_DEFAULT_PASS
```

`<ROLE>` ∈ `LIBRARY` | `WEBSTATION` | `BI`. `<SLOT>` is caller-defined (`DEFAULT`, `ADMIN`, `TESTUSER`, etc.). This skill never prompts for or persists credentials. Missing env vars → stop and escalate to the user.

### Account gate: no bypass accounts (mandatory, before the browser opens)

A test account holding **Bypass all object security access checks** (privilege 16) or **Bypass schema objects security access checks** (61) never hits an ACL check, so it hides ACL and multi-user defects (BCFR-6784 passed every bypass-user run). Before the first login, gate every slot the run will use:

```bash
bin/strategy-test-account-gate --account QA_LIBRARY_DEFAULT [--account QA_LIBRARY_TESTUSER ...] \
  [--url <library-base-url>] [--project-id <id>]
# reads <PREFIX>_USER / _PASS / _URL (falls back to --url) from the environment or .env
# exit 0 = every account allowed · 2 = an account holds 16 or 61 · 1 = missing credentials or login/read error
```

Any non-zero exit: do not start the run, and report the `REJECTED`/`ERROR` lines to the user. Never substitute another account on your own.

**Declared exemption.** When the ticket or an approved case needs a bypass account on purpose (the account the defect was filed with, or a bypass *control* such as BCFR-6784's `ai-admin-3`), name it: `--allow-bypass <PREFIX> --reason "<ticket> <case>: <why>"`. Only the named prefixes pass (`ALLOWED-BYPASS … reason: …`, exit 0); any other bypass account still exits 2. Put the `ALLOWED-BYPASS` line in the run evidence. Do not use the exemption for the account whose ACL behaviour is under test, with one exception: the same account, with the same privileges, already reproduced the defect before the fix (that pre-fix failure is the control, so a post-fix pass is attributable to the fix). Say so in `--reason`, citing the pre-fix evidence. Example: BCFR-6784's User B `ai-admin-1` holds 61 but not 16 and still got ERR017 pre-fix. A declared but empty `<PREFIX>_PASS=` is a blank password; an absent key is still missing. The gate signs each account in exactly once and logs it out (MSTR locks an account after a few failed logins), and never prints passwords. Behind a proxy, also set `NODE_USE_ENV_PROXY=1`.

`env.json` (gitignored, local-only) is a scratch registry for env URLs and folder IDs discovered during runs — see `env.json.example` for the template. It must never contain real credentials; those always come from the `QA_<ROLE>_<SLOT>_*` env vars above.

## Topic map (read lazily — only what the scenario touches)

### By workflow (cross-surface — read the workflow FIRST, then its linked files)
- [workflows/issue-confirmation.md](workflows/issue-confirmation.md) — defect fix confirmation: prove inclusion with `build-inclusion` (install a mobile build with `mobile-app` when needed), list cases from comments + PR, get approval, then test; results feed the jira-cli Done comment shape
- [workflows/custom-application-banner.md](workflows/custom-application-banner.md) — edit custom app in Webstation → open in Library → verify banner / locale / timezone / schedule
- [workflows/report-based-authoring.md](workflows/report-based-authoring.md) — 4 BI Web variants: simple/prompted × dashboard/document; create prompt → create report → create dashboard or document

### By surface (read the README when the scenario touches this surface)

> **Surface priority for authoring:** Always prefer Library (`/MicroStrategyLibrary/app`) for creating reports, documents, and dashboards. Use BI Web (`/MicroStrategy`) only when the scenario explicitly requires BI Web-specific features (e.g. RWD documents, BI Web prompts). Library's modern editor is more reliable under automation.

- [domain-skills/library/README.md](domain-skills/library/README.md)     — `/MicroStrategyLibrary/app/...`
- [domain-skills/library/report-authoring.md](domain-skills/library/report-authoring.md) — Library report authoring (entry point): create blank report, add objects to rows/columns, view filter, save to folder, sort metric column. Deeper sub-topics in [domain-skills/library/report-authoring/](domain-skills/library/report-authoring/) — see the [sub-folder README](domain-skills/library/report-authoring/README.md) for the index: the **two asymmetric commit paths** (`File > Save` is a **two-click** commit where the User Comments dialog appears — click `.mstrmojo-Button.okBtn` or the save never fires; on some builds/settings it commits in one click, so judge by `POST …/instances/save` 201; `File > Save As` is **one-click**) + the Save-As dirty-flag defect, Set-as-Template/Certified flags, prompted reports (fresh-nav + Resume to read a saved default), object browser, Data Explorer, Report/View Filter model, export macros, Report Properties > Advanced PDF Settings (Done vs Save, editor-load oracle, build-dependent Auto-Text picker), filter summary, panels/grid, report-identity oracles
- [domain-skills/library/document-authoring.md](domain-skills/library/document-authoring.md) — create document from template, add dataset (with prompt handling), Save As to folder
- [domain-skills/library/dashboard-authoring/](domain-skills/library/dashboard-authoring/) — Library dashboard authoring (entry point: [README](domain-skills/library/dashboard-authoring/README.md)). Core lifecycle (create dashboard, dataset, pages, change visualization type, add data, Save As; viz catalog → `_shared/visualization-catalog.md`) in [lifecycle.md](domain-skills/library/dashboard-authoring/lifecycle.md). Library-26.07 advanced authoring (free-form, groups, panel stacks, multi-page, default-grid, verification) in the sibling topic files — see the [sub-folder README](domain-skills/library/dashboard-authoring/README.md) for the index
- [domain-skills/library/dashboard-authoring/contents-panel.md](domain-skills/library/dashboard-authoring/contents-panel.md) — Contents Panel / TOC: menus, multi-selection, drag moves, load-free routing, emptied-source blank pages, and mixed undo/redo; distinguish legacy from upgraded behavior.
- [domain-skills/library/embedding-settings.md](domain-skills/library/embedding-settings.md): REST for Library Embedding / allowed origins (`PUT /api/mstrServices/library/security`). "Allow all" takes two calls, and no server restart is needed (poll GET until it matches). Not the export image whitelist
- [domain-skills/library/export-csv-plaintext.md](domain-skills/library/export-csv-plaintext.md): report CSV / Plain Text export panels; the enclose prefill comes from the application, so open the report under `/app/config/<appId>/…` and reload per case; check BOM/CRLF/quoting in the bytes
- [domain-skills/library/export-url-allowlist.md](domain-skills/library/export-url-allowlist.md): "Allow URLs to Export" (BI Web Preferences → Project Defaults → Security; IServer `urlWhitelist`) decides whether image URLs reach PDF/Excel exports; read it with `GET /api/v2/iserver/settings`, restore the exact string
- [domain-skills/library/consumption-view.md](domain-skills/library/consumption-view.md) — view-mode mechanics: reopen via quick-search (not the home grid), Share-menu toggle + export dialog commit, bookmarks, Auto Narratives `.summary-container` text contract
- [domain-skills/library/document-selectors.md](domain-skills/library/document-selectors.md) — document (RSD) grid/graph-as-selector: click the cell text `<span>` (not the `td`), image-map graph bars via area coords + real mouse, `taskProc` `mojoRWManipulation` oracle, inert selectors in snapshots
- [domain-skills/library/selector-catalog.md](domain-skills/library/selector-catalog.md) — Library 26.07 selector reference (entry point): 5 Filter-submenu subtypes, per-subtype DOM classes, Style picker inventory, source-binding gesture, target-binding flow (`.btn-select-targets` + sequential pixel-click + Apply), product gaps (Legend Apply gated, no Date/Calendar, no Nav Action, no Transaction). Advanced sub-topics in [domain-skills/library/selector-catalog/](domain-skills/library/selector-catalog/): advanced subtype bind-with-data, Duplicate/Copy To/Move, vis-as-filter + `ut521` LAYERS signal
- [domain-skills/library/filter-panel.md](domain-skills/library/filter-panel.md) — insert in-canvas filters, enable Filter Panel sidebar, add widgets into the Filter Panel sidebar
- [domain-skills/library/hierarchy-browse.md](domain-skills/library/hierarchy-browse.md) — Library Report Editor Data Explorer panel: single-click drill contract, search input, report-filter drop zone, Resume Data Retrieval, qualification-card Delete (chip X is insufficient), dataExplorer endpoint + client-side cache contract
- [domain-skills/library/search-box-selector.md](domain-skills/library/search-box-selector.md) — create a Search Box selector widget (Element/Value Filter, Style=Search Box), bind attribute via drag-and-drop (incl. failure protocol: pause and ask user), configure Allow Multiple Selections / Allow Instant Search
- [domain-skills/library/cube-replace.md](domain-skills/library/cube-replace.md) — replace a report's cube dataset in the report editor: kebab → Replace Cube → object browser → Done → second "Replace Objects" remap dialog OK commits; two-dialog gotcha + live-report-instance crash-path repro (BCFR-6318)
- [domain-skills/library/subscriptions/](domain-skills/library/subscriptions/README.md) — the Subscriptions surface, indexed by sub-topic: entry points, the Create/Edit dialog and its Type control, Email Notification, Schedule/recipients, the virtualized grid and its row actions, Snapshot type, Bursting (a PRODUCT_GAP), the REST surface, delivery oracles, alerts, localization
- [domain-skills/library/applications/visualization-settings-api.md](domain-skills/library/applications/visualization-settings-api.md) — application `visualizationSettings` (BCIN-1140) over `/api/v2/applications`: create (POST 204, find ID by name), GET-modify-PUT, read-back fills missing child keys `true`; [postman/](domain-skills/library/applications/postman/README.md) kit creates/resets the six interactivity fixtures (newman-runnable by agents)
- [domain-skills/library/collaboration/](domain-skills/library/collaboration/README.md) — comments, discussions and the moderation (purge) API, indexed by sub-topic: the `collabServerSettings` proxy routes and validation messages, socket.io seeding (there is no REST create), DB/Mailpit/notification oracles, and outage injection on k3s envs
- [domain-skills/library/personal-views.md](domain-skills/library/personal-views.md) — Library PV rows: pre-26.06 read-only (Unsubscribe only, cells non-clickable, browse via BI Web); 26.06+ name cell becomes navigable to the source object with PV state applied
- [domain-skills/library/applications/](domain-skills/library/applications/README.md) — custom applications over REST (fixture setup/teardown only): create (`POST api/v2/applications` → 204 + `Location` id), full-replace PUT with a generic jq patch recipe, delete via `api/objects/{id}?type=78`, and per-release layered POST-body templates (v1 21.12 … v7 26.11) with a composer and an add-next-release recipe
- [domain-skills/library/known-product-gaps.md](domain-skills/library/known-product-gaps.md) — **MUST consult before recording any fail as a product defect** in Library 26.07: on a gap match, run only the listed `confirm_hint`, record `status: blocked` / `PRODUCT_GAP`, and stop
- [domain-skills/library/item-info-description-a11y.md](domain-skills/library/item-info-description-a11y.md) — Home / Browse Folders Add/Edit description keyboard, focus, and ARIA
- [domain-skills/library/pin-filter-summary.md](domain-skills/library/pin-filter-summary.md) — consumption-mode filter-summary pin control: plain `<button aria-label="Pin">`, no privilege gate, no backend call
- [domain-skills/webstation/README.md](domain-skills/webstation/README.md)  — `/MicroStrategyLibrary/apps/workstation` (app slug renamed from `admin-modeling`)
- [domain-skills/webstation/metric-editor.md](domain-skills/webstation/metric-editor.md) — create/edit metrics: `metricEditorNew` iframe, Formula→Validate→OK gate that unlocks Breakdown/Formatting/Options, "Allow smart metric" toggle (not formula-validated — BCSM-6924), insert-fact-to-disambiguate, Save As folder picker
- [domain-skills/webstation/user-authoring.md](domain-skills/webstation/user-authoring.md) — create users: iframe selectors, React input filling, ag-grid groups, Save modal
- [domain-skills/webstation/attribute-editor.md](domain-skills/webstation/attribute-editor.md) — duplicate / rename attributes; set Element display (Unlocked, Locked, Limit); iframe map (`objectsBlade` + `attributeEditor`); the only browser surface that can edit Element display
- [domain-skills/webstation/schema-lock.md](domain-skills/webstation/schema-lock.md) — diagnose `Schema ... cannot be modified` 500s + in-editor lock banner; release via Schemas page Unlock (in-editor `Enable Editing` returns 400 and does not work)
- [domain-skills/webstation/subscription-monitor.md](domain-skills/webstation/subscription-monitor.md) — the admin-side Subscription Monitor at `#/subscriptions`, inside its own same-origin `#subscriptionMonitor` iframe
- [domain-skills/webstation/project-settings.md](domain-skills/webstation/project-settings.md) — project settings: Monitors → Projects → Properties → All Settings (switch rows show the REST key); Save = `PATCH /api/v2/projects/<pid>/settings` (one-key body merges, use it for fixture setup when the GUI is not under test); a new setting stays hidden in REST and GUI until Update Metadata (admin-rest drops unfound properties)
- [domain-skills/webstation/application-editor.md](domain-skills/webstation/application-editor.md) — the Application editor (filter by ID inside the `applicationSmartFolderKey` iframe, right-click > Edit), and the whole-plugin load failure that renders a permanently blank content pane and reads exactly like an access denial
- [domain-skills/bi-web/README.md](domain-skills/bi-web/README.md)      — `/MicroStrategy`
- [domain-skills/bi-web/dashboard-authoring.md](domain-skills/bi-web/dashboard-authoring.md) — BI Web dashboard *lifecycle*: create, add/remove datasets (save → `bi-web/dashboard-save.md`)
- [domain-skills/bi-web/dashboard-viz.md](domain-skills/bi-web/dashboard-viz.md) — canvas Insert toolbar visualization gallery + active-viz double-click binding + VIUnitList re-find rule
- [domain-skills/bi-web/derived-attribute-editor.md](domain-skills/bi-web/derived-attribute-editor.md) — bake a derived attribute into a 26.06 dashboard via the inline Formula Editor (type-into-formula + `@` form-picker)
- [domain-skills/bi-web/dashboard-save.md](domain-skills/bi-web/dashboard-save.md) — BI Web Save mechanics: VIDND-mask clearing and the 26.06 HTML Save As form
- [domain-skills/bi-web/structural-authoring.md](domain-skills/bi-web/structural-authoring.md) — BI Web chapters / pages / freeform overlays: Insert Page, Insert Chapter, rename via EditableLabel, insert TextBox/Shape overlay
- [domain-skills/bi-web/filter-panel.md](domain-skills/bi-web/filter-panel.md) — BI Web canvas Insert-toolbar filter widgets; full 4-step Insert / Bind / Link Target / Verify flow
- [domain-skills/bi-web/object-browser.md](domain-skills/bi-web/object-browser.md) — BI Web ObjectBrowser dialog (`mstr583`): widget map, search vs browse, 50-item pagination
- [domain-skills/bi-web/report-authoring.md](domain-skills/bi-web/report-authoring.md) — create BI Web report in Design Mode, add metrics/attributes/user-hierarchies (single, multi-hierarchy, same-hierarchy duplicate), add prompt to filter
- [domain-skills/bi-web/report-save.md](domain-skills/bi-web/report-save.md) — force-save-as flip + Save As dialog mechanic + two-OK-button gotcha for Design Mode reports
- [domain-skills/bi-web/derived-elements-dialog.md](domain-skills/bi-web/derived-elements-dialog.md) — Sort ▸ Custom... / Derived Elements dialog: Properties-tab option mapping (`#deAggregation`, `#deLevel*`), real-mouse OK, run-mode force-save-as + save-success text
- [domain-skills/bi-web/report-export.md](domain-skills/bi-web/report-export.md) — Export Options page → plain-text CSV download (run-code hook), PDF export that opens inline (injected `download` anchor), mojo-grid readiness signals, tab cleanup
- [domain-skills/bi-web/report-fixture-limits.md](domain-skills/bi-web/report-fixture-limits.md) — fixtures BI Web Design Mode cannot author (User Hierarchy, locked-element-list, per-user ACL); zero-attribute hierarchy verification recipe
- [domain-skills/bi-web/tutorial-i18n-fixtures.md](domain-skills/bi-web/tutorial-i18n-fixtures.md) — OOB non-ASCII attribute/folder fixtures shipped in Tutorial for i18n display tests
- [domain-skills/bi-web/prompt-authoring.md](domain-skills/bi-web/prompt-authoring.md) — create value/element-list/qualification/object prompts via UI; `promptType` URL mapping
- [domain-skills/bi-web/url-api-prompt-answers.md](domain-skills/bi-web/url-api-prompt-answers.md) — pass prompt answers via URL parameters (`valuePromptAnswers`, `elementsPromptAnswers`, `objectsPromptAnswers`, `promptsAnswerXML`, `promptAnswerMode`); separator reference; XML generation for nested prompts
- [domain-skills/bi-web/document-authoring.md](domain-skills/bi-web/document-authoring.md) — create BI Web Report Services Document, add dataset section, save
- [domain-skills/bi-web/personal-views.md](domain-skills/bi-web/personal-views.md) — create, run, edit, and delete Personal Views (saved selector/prompt/filter/sort state); entry points differ by object type and view mode

### By cross-surface rule

> Apply to multiple surfaces — read FIRST for any authoring scenario.

- [domain-skills/_shared/README.md](domain-skills/_shared/README.md)         — index of cross-surface domain rules
- [domain-skills/_shared/dashboard-preflight.md](domain-skills/_shared/dashboard-preflight.md) — required dataset decision before any "Create Dashboard" click
- [domain-skills/_shared/selector-recipe.md](domain-skills/_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [domain-skills/_shared/drag-drop-failure.md](domain-skills/_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [domain-skills/_shared/prompt-on-first-run.md](domain-skills/_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
- [domain-skills/_shared/control-operations.md](domain-skills/_shared/control-operations.md) — operate on existing canvas controls (selectors, vizes) via the framework's own kebab-menu handler closure (Delete, Sort, Include/Exclude, Change Viz, etc.) without relying on hover-to-show; BI Web mechanic verified, Library is a stub
- [domain-skills/_shared/dashboard-formatting.md](domain-skills/_shared/dashboard-formatting.md) — dashboard-level formatting (Theme, Palette, Dashboard Formatting Properties dialog) via the FORMAT menubar; routes through the update bus and IS captured by Personal Views; BI Web verified, Library stub
- [domain-skills/_shared/visualization-catalog.md](domain-skills/_shared/visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the double-click + re-find binding rule (BI Web + Library)

### Benchmarks (read when wiring to the eval harness)
- [benchmarks/README.md](benchmarks/README.md) — future benchmark adapter (no code in v1; read when wiring a consumer to the eval harness)

### By UI mechanic (read when a step hits it)
- strategy-object-inventory `query` — resolve "an existing <type>" to a concrete object: run `bash skills/strategy-object-inventory/scripts/run.sh query --env-id <env> --type <type> [--keywords <k>] [--feature <issue-key>]` and pick a match by name/folder_path before creating a fresh object. A row's optional `grid` records its layout (page-by, rows, columns, Report Objects, subtotals); `--on-grid custom-group` narrows to rows with that unit kind on the grid. The store is the v2 shard directory `environments/<env-id>/inventory/`; the `query` verb is the only supported way to read it — never open the shard files yourself. After opening a report, record what it holds with `record-content` (strategy-object-inventory § Report content); name a report you create `RPT_…` and a dashboard `DSH_…`.
- [interaction-skills/browser-session-routing.md](interaction-skills/browser-session-routing.md) — choose one browser driver; reuse before launch; diagnose and recover named sessions; lane slots share the ai-admin pool accounts (busy accounts, foreign language, edited fixtures)
- [interaction-skills/named-session.md](interaction-skills/named-session.md) — shared playwright-cli session: bootstrap, re-open after crash, cleanup
- [interaction-skills/cost-recording.md](interaction-skills/cost-recording.md) — optional run-artifact helper for timing and run-level cost reports
- [interaction-skills/defect-verify-receipt.md](interaction-skills/defect-verify-receipt.md) — verifying a defect fix for `defect-verify`: `run.sh start` / `step` / `end` open, trace and close `output/defect-verify/<KEY>/<run>/` at the primary checkout so every step's time, tokens and cost are recorded and the scorecard can price the session
- [interaction-skills/login.md](interaction-skills/login.md) — login flow, credential slot usage
- [interaction-skills/waits.md](interaction-skills/waits.md) — waits that the built-in navigation wait misses
- [interaction-skills/dialogs.md](interaction-skills/dialogs.md) — modal dialogs (including parent-document modals from iframe SPAs)
- [interaction-skills/screenshots.md](interaction-skills/screenshots.md) — snapshot vs screenshot, when to use which
- [interaction-skills/tabs.md](interaction-skills/tabs.md) — new tab for constructed URLs, preserving session
- [interaction-skills/iframes.md](interaction-skills/iframes.md) — workstation iframe boundary, locale isolation
- [interaction-skills/dropdowns.md](interaction-skills/dropdowns.md) — virtualized dropdowns, text-append combobox
- [interaction-skills/uploads.md](interaction-skills/uploads.md) — hidden file input + DataTransfer injection
- [interaction-skills/downloads.md](interaction-skills/downloads.md) — download handling
- [interaction-skills/session-handling.md](interaction-skills/session-handling.md) — 30-min timeout, JSESSIONID, re-auth
- [interaction-skills/deploy-timestamp-probe.md](interaction-skills/deploy-timestamp-probe.md) — date a Library deployment without SSH: `?v=<epoch-ms>` cache-buster on login-page assets + unauth `/api/status` `upSince`
- [interaction-skills/mstrmojo-events.md](interaction-skills/mstrmojo-events.md) — bypass isTrusted check in mstrmojo widgets via captureDomEvent
- [interaction-skills/network-injection.md](interaction-skills/network-injection.md) — inject server-side failures via `Response.prototype.json/.text` monkey-patch (`window.fetch` / XHR overrides do NOT work); pristine-prototype restore via same-origin iframe; permitted exception only — explicit user confirmation required

## Capture & consolidate (self-owned evolution)

strategy-test owns its own evolution loop. Findings are captured here — not in any external consumer file.
- `domain-skills/library/create-snapshot.md` — create snapshot
- `domain-skills/library/dashboard-authoring/selector-catalog.md` — selector catalog
- `domain-skills/library/list-view-multiselect.md` — list view multiselect
- `domain-skills/library/notification-aria.md` — notification aria
- `domain-skills/library/home-list-context-menu.md` — home list context menu
- `domain-skills/library/item-info-description-a11y.md` — item-info description a11y
- `domain-skills/library/advanced-sort.md` — advanced sort
- `domain-skills/bi-web/folder-enumeration.md` — folder enumeration
- `domain-skills/library/dashboard-authoring/advanced-sort.md` — advanced sort
- `domain-skills/library/metric-editor.md` — metric editor
- `domain-skills/library/folders.md` — folders
- `domain-skills/webstation/environment-settings.md` — environment settings
- `domain-skills/library/release-governance.md` — release governance
- `domain-skills/webstation/filter-editor.md` — filter editor
- `domain-skills/library/report-identity.md` — report identity

### Entry check (every session)

Before starting any work, check `drafts/inbox.md`. If it exists and has entries, run the **Consolidate** step below first. Leftover entries are prior-session debris — do not stack new captures on top.

```bash
test -s "$(git rev-parse --show-toplevel 2>/dev/null || pwd)/skills/strategy-test/drafts/inbox.md" && echo "Consolidate leftovers before starting new captures"
```

### Capture (during the session — default stance: liberal)

When you encounter a potentially durable finding (a quirky selector, a site-specific wait, a framework trap), append a structured entry to `skills/strategy-test/drafts/inbox.md`. Create the file on first capture.

Template (copy-paste, fill in the fields):

```markdown
---
captured_at: <ISO 8601 timestamp, e.g. 2026-04-22T16:55:00Z>
type: selector | quirk | workflow | url | api | stale
surface: library | webstation | bi-web | cross-surface
proposed_destination: <path RELATIVE TO skills/strategy-test/ — see routing table below>
evidence: <ticket id / run id / 1-line context>
---

**Finding:** <1–3 sentences describing what was observed>
**Snippet:**
```bash
<copy-pasteable command or js block>
```

```


**`proposed_destination` routing table** — pick the correct prefix:

| Finding type | `proposed_destination` prefix | Example |
|---|---|---|
| BI Web domain knowledge | `domain-skills/bi-web/<feature>.md` | `domain-skills/bi-web/dashboard-authoring.md` |
| Library domain knowledge | `domain-skills/library/<feature>.md` | `domain-skills/library/prompt-dialog.md` |
| Webstation domain knowledge | `domain-skills/webstation/<feature>.md` | `domain-skills/webstation/custom-application-banner.md` |
| Browser interaction mechanic | `interaction-skills/<mechanic>.md` | `interaction-skills/mstrmojo-events.md` |
| Cross-surface workflow | `workflows/<workflow>.md` | `workflows/custom-application-banner.md` |
| Cross-surface domain rules | `domain-skills/_shared/<rule>.md` | `domain-skills/_shared/dashboard-preflight.md` |

> ⚠️ **Never use `knowledge/` as a destination.** `knowledge/` is the repo-level cross-skill wiki owned by `strategy-knowledge`. Findings from `strategy-test` sessions always go under `skills/strategy-test/`.

**When in doubt, capture.** Capture is cheap; a lost finding costs the next agent hours. The bar is applied at consolidation, not here.

**Correcting an earlier finding (`type: stale`).** When a later observation contradicts a
finding captured earlier in the same run, capture a `stale` correction that names the
earlier `finding_id` — otherwise the now-false claim is still promoted:

```json
{
  "type": "stale",
  "supersedes_finding_id": "<earlier finding_id>",
  "finding": "Why the earlier claim is no longer true",
  "evidence": "Current contradictory observation",
  "proposed_destination": "domain-skills/.../topic.md"
}
```

`supersedes_finding_id` is required for `type: stale` and must name exactly one finding
captured **earlier** in the same run. `capture-finding` does not return an id, so on the
runner path set `finding_id` yourself on every capture — that self-assigned id is the only
thing a later correction can point at. Both the correction and the finding it supersedes are
excluded from promotion. A stale record is a **control record** — never rendered as a
snippet, never durable on its own. A correction whose target is missing, self-referencing,
forward-referencing, or ambiguous is recorded in `stale_findings_review.json` for review and
suppresses nothing by text similarity — suppression is by explicit id only.

### Consolidate (before exiting — mandatory)

1. Read `drafts/inbox.md`.
2. For each entry, apply the promotion bar:
   - **Durable** — applies beyond this ticket / scenario / lab env.
   - **Non-obvious** — not derivable from existing files.
   - **Actionable** — includes a concrete snippet, not just prose.
   - **Scoped** — maps to one file per the routing rules (§6 of the spec: `docs/superpowers/specs/2026-04-22-strategy-test-design.md`); cross-surface goes to `workflows/`.
3. For qualifying entries:
   - Resolve the write path: `skills/strategy-test/<proposed_destination>`. Verify the prefix is one of `domain-skills/`, `interaction-skills/`, or `workflows/`. **Never write to `knowledge/`.**
   - Edit the real target file per the conventions below (snippet-first, `Related:` line, `Evidence:` block — no `Why:` line; the heading states the problem and the snippet states how).
   - Update `Related:` cross-links on every sibling file now connected.
   - Update the Topic Map in this file (`SKILL.md`) if a new workflow or top-level topic is added.
   - If the edited file now exceeds ~200 lines, apply the Topic Growth Rule (promote to a sub-folder in the same diff — see §5 of the spec, `docs/superpowers/specs/2026-04-22-strategy-test-design.md`).
4. Remove consolidated entries from `drafts/inbox.md`. Leftover below-bar entries stay for next-session triage OR are deleted after explicit review.
5. Stage the edits for a PR. The PR contains **only real file edits** — never `drafts/inbox.md` (it's gitignored).

## Escalation

- **Auth wall** (redirected to login mid-scenario) → stop and ask the user.
- **Element not found** after snapshot → screenshot + consult the relevant interaction skill → retry once → report blocker if still failing.
- **Session disconnect** mid-run → re-open once via the bootstrap snippet in [interaction-skills/named-session.md](interaction-skills/named-session.md); re-run the login flow → report on repeat failure.

## Non-negotiables

- **Never commit `drafts/inbox.md`** — the root `.gitignore` enforces this. Review the rule at PR time.
- **No mid-run writes to real files.** Editing `domain-skills/`, `interaction-skills/`, `workflows/`, or `SKILL.md` during a scenario is forbidden — only during the explicit consolidation step.
- **No raw pixel coordinates** in any file. Describe how to locate the target (selector, `aria-label`, visible text).
- **No run narration** or step-by-step of a specific task you just did. Capture the durable shape, not the diary.
- **No secrets, cookies, or session tokens** anywhere under `skills/strategy-test/`. This tree is shared.
- **Every topic file opens with `purpose` + `Related:`** on lines 1–2 of the body. Body is snippet-first. ≤ ~200 lines. Over-cap → promote to sub-folder (spec §5 Topic Growth Rule).
- **REST API is forbidden in browser tests except as a mock/stub.** The pre-run `bin/strategy-test-account-gate` check (§ Account gate) is not part of the test and is always required. Inside the test, the only permitted exception is mocking a server response to simulate an error state when no browser-only path exists — and that exception requires explicit user confirmation before proceeding. For all other needs (navigation, object discovery, GUID lookup, state verification) you MUST use browser interactions via `playwright-cli`. Never call `fetch()`, REST endpoints, or `playwright-cli eval` with HTTP calls during a browser test run.
- **Workflow files never duplicate selector or API content.** Every detail is a link.

## Contribute back

If the scenario taught you something durable about a site, capture it in `drafts/inbox.md` as you go, then consolidate before exit. The skill gets better only because agents file what they learn. Default to capturing during a session, and always consolidate before you exit.
