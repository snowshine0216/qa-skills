**Purpose:** Map of the MicroStrategy Library surface (`/MicroStrategyLibrary/app/...`) — URL shapes, entry page, credential slot, and links to the Library-specific topic files.
**Related:** [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [../webstation/README.md](../webstation/README.md), [./advanced-sort.md](./advanced-sort.md), [./api-patterns.md](./api-patterns.md), [./applications/README.md](./applications/README.md), [./applications/visualization-settings-api.md](./applications/visualization-settings-api.md), [./collaboration/README.md](./collaboration/README.md), [./create-snapshot.md](./create-snapshot.md), [./dashboard-caches.md](./dashboard-caches.md), [./embedding-settings.md](./embedding-settings.md), [./export-csv-plaintext.md](./export-csv-plaintext.md), [./export-url-allowlist.md](./export-url-allowlist.md), [./filter-panel.md](./filter-panel.md), [./folders.md](./folders.md), [./hierarchy-browse.md](./hierarchy-browse.md), [./home-list-context-menu.md](./home-list-context-menu.md), [./item-info-description-a11y.md](./item-info-description-a11y.md), [./known-product-gaps.md](./known-product-gaps.md), [./list-view-multiselect.md](./list-view-multiselect.md), [./metric-editor.md](./metric-editor.md), [./notification-aria.md](./notification-aria.md), [./personal-views.md](./personal-views.md), [./pin-filter-summary.md](./pin-filter-summary.md), [./preferences.md](./preferences.md), [./release-governance.md](./release-governance.md), [./report-editor.md](./report-editor.md), [./report-identity.md](./report-identity.md), [./subscriptions/README.md](./subscriptions/README.md), [./system-status-banner.md](./system-status-banner.md)
## Library home chrome always exposes Workstation (`[data-feature-id=library-sidebar-admin-link]`) and Snapshots (`[data-feature-id=library-sidebar-snapshots]`). Follow a sidebar item only when that surface is in the Environment Pool; leave it alone when webstation or History List is unconfigured.

```text
playwright-cli --raw eval '() => ({href:location.href, wsNav: !!document.querySelector("[data-feature-id=library-sidebar-admin-link]"), snaps: !!document.querySelector("[data-feature-id=library-sidebar-snapshots]")})'
```

Evidence: Library home on tec-l-1183620 always mounts those two sidebar ids (visible or collapsed). Environment Pool with only `envs.library` means they are chrome, not a configured slot. Go-to-home is the `<a>`, not a comma selector that also matches the nested logo div.
## Library Go-to-home is a[data-feature-id=navbar-go-to-home]; a comma selector that also matches [data-feature-id=navbar-go-to-home] hits the nested logo div and is a strict-mode violation.

```text
# WRONG — 2 matches (anchor + nested logo div)
playwright-cli click 'a.mstrd-LibraryNavItem-link[data-feature-id=navbar-go-to-home], [data-feature-id=navbar-go-to-home]'
# RIGHT
playwright-cli click 'a[data-feature-id=navbar-go-to-home]'
```

Evidence: On leftover RPT_LIB_NORMAL consumption, playwright-cli click of 'a.mstrd-LibraryNavItem-link[data-feature-id=navbar-go-to-home], [data-feature-id=navbar-go-to-home]' failed with strict mode violation: resolved to 2 elements (the <a data-feature-id=navbar-go-to-home> and a nested div.mstr-nav-icon.app-theme-webLogo with the same data-feature-id). Recovery: click 'a[data-feature-id=navbar-go-to-home]' landed on /MicroStrategyLibrary/app title Library.
## Library Home from Browse Folders is the sidebar All/Home control [data-feature-id=library-sidebar-all], not a[data-feature-id=navbar-go-to-home] which may be missing on this shell.

```text
playwright-cli click '[data-feature-id=library-sidebar-all]'; /* text Home; aria-selected becomes true; .ReactVirtualized__Grid mounts */
```

Evidence: On /MicroStrategyLibrary/app after a prior Browse Folders unit, a[data-feature-id=navbar-go-to-home] was absent. [data-feature-id=library-sidebar-all] was a visible DIV.mstrd-AllMenuSection-title with innerText Home and aria-selected=false while library-sidebar-content-discovery was aria-selected=true. Clicking library-sidebar-all set homeSel=true, browseSel=false, mounted .ReactVirtualized__Grid (tiles=21) and unmounted .ag-root.
## URL shapes

```
# Library home (renders the built-in "Strategy" app — NOT the custom app)
https://<host>/MicroStrategyLibrary/app

# Rendered custom application (banners/locale/theme live here)
https://<host>/MicroStrategyLibrary/app/config/<application-id>

# Login page (server redirects here when the session is missing)
https://<host>/MicroStrategyLibrary/auth/ui/loginPage?applicationId=<id>
```

**Gotcha:** The default home does NOT render your custom app's System Status banner. Application-scoped UI lives only on `/app/config/<id>`. See [../webstation/application-url-pattern.md](../webstation/application-url-pattern.md) for the construction pattern.

## Credential slot

```
QA_LIBRARY_<SLOT>_URL    # usually matches the host root + /MicroStrategyLibrary
QA_LIBRARY_<SLOT>_USER
QA_LIBRARY_<SLOT>_PASS
```

`<SLOT>` is caller-defined (`DEFAULT`, `ADMIN`, etc.). See [../../interaction-skills/login.md](../../interaction-skills/login.md) for the login flow.

## Topic files

- [system-status-banner.md](./system-status-banner.md) — application-scoped banner rendering surface, DOM selector, iframe-isolation quirks. Source: BCIN-2681.
- [api-patterns.md](./api-patterns.md) — `/api/auth/login` + `X-MSTR-AuthToken`, GET-modify-PUT roundtrip, TZ validation, `objectVersion` staleness. Source: BCIN-2681.
- [embedding-settings.md](./embedding-settings.md): change Library Embedding (allowed origins) and "Keep users logged in" with `PUT /api/mstrServices/library/security`. Covers the two-call "allow all" sequence and why no server restart is needed (poll GET until it matches). Source: web-dossier `tests/wdio/api/admin/libraryEmbedding.js`. **Not** the export image gate: see export-url-allowlist.md.
- [export-csv-plaintext.md](./export-csv-plaintext.md): report CSV / Plain Text export panels: the "Enclose Each Data Item With" prefill comes from the application (open the report under `/app/config/<appId>/…`, reload after each change), and how to check BOM, CRLF and quoting in the file. Source: BCVE-11350.
- [export-url-allowlist.md](./export-url-allowlist.md): "Allow URLs to Export" (BI Web → Preferences → Project Defaults → Security; IServer `urlWhitelist`), the server-wide allowlist that decides whether header/footer image URLs reach a PDF/Excel export. How to read it over REST, entry forms, cache and log notes, exact restore. Source: product help + BCVE-11805/BCVE-11350.
- [report-editor.md](./report-editor.md) — stable selectors for Report Editor (grid / design view, save dialog, filter panel). Source: report-editor-selectors.
- [report-authoring.md](./report-authoring.md) — Library report authoring (entry point): end-to-end workflows — create blank report, add objects to rows/columns, add view filter, save to folder, sort metric column. Deeper sub-topics are split into the [report-authoring/](./report-authoring/) sub-folder — read [report-authoring/README.md](./report-authoring/README.md) for the index: the **two asymmetric commit paths** (`File > Save` is a two-click commit via the User Comments `.mstrmojo-Button.okBtn`; `Save As` is one-click) + the Save-As dirty-flag defect, Set-as-Template/Certified flags and their follow-up requests, prompted-report behavior (fresh-nav + Resume to read a saved default), the ALL OBJECTS object browser, Data Explorer, the Report/View Filter model, export macros, Report Properties > Advanced PDF Settings, the pinned filter summary, panels/grid, and report-identity oracles. Source: strategy-test session 2026-04-25 + BCDA-8653/BCIN-8324 live runs.
- [dashboard-caches.md](./dashboard-caches.md) — dashboard server caches: Workstation web Caches `#/caches` lookup, the editor-to-consumption switch cache and its preconditions, the `initialPageKey` marker on the switch request, `/edit`-opened close behavior, and open questions.
- [document-authoring.md](./document-authoring.md) — end-to-end workflows: create document from template, add dataset (with prompt handling), Save As to a specific folder. Source: strategy-test session 2026-04-25.
- [document-selectors.md](./document-selectors.md) — document (RSD) consumption: grid-as-selector fires only on the cell text `<span>`, graph-as-selector image-map bars, the `mojoRWManipulation` oracle, inert selectors in snapshots.
- [dashboard-authoring/](./dashboard-authoring/) — Library dashboard authoring (entry point: [dashboard-authoring/README.md](./dashboard-authoring/README.md)). Core lifecycle (create dashboard, select dataset, add pages, change visualization type, add data, Save As) in [dashboard-authoring/lifecycle.md](./dashboard-authoring/lifecycle.md); 26.07 advanced authoring (free-form, groups, panel stacks, multi-page, default-grid, verification) in the sibling topic files. Viz sub-type inventory + per-type data slots → [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md). Source: strategy-test session 2026-04-25 + BCED-4819 batch 2026-05-27.
- [selector-catalog.md](./selector-catalog.md) — Library 26.07 selector reference (entry point): 5 Filter-submenu subtypes (Element/Value Filter, Attribute/Metric Selector, Legend Selector, Panel Selector, Parameter Selector), per-subtype DOM classes, Style picker inventory (8 attribute styles), source-binding gesture (pixel-mouse drag canonical), target-binding flow (`.btn-select-targets` + sequential pixel-click + Apply), product gaps (Legend Apply gated, no Date/Calendar, no Nav Action, no Transaction). Deeper sub-topics (advanced subtype bind-with-data, Duplicate/Copy To/Move, vis-as-filter + `ut521` LAYERS signal) are split into the [selector-catalog/](./selector-catalog/) sub-folder — read [selector-catalog/README.md](./selector-catalog/README.md) for the index. Source: BCED-4819 batch 2026-05-27.
- [filter-panel.md](./filter-panel.md) — insert in-canvas filters (Element/Value, Attribute/Metric, Parameter Selector), enable Filter Panel sidebar, bind attributes, configure Search Box style, set Allow Multiple Selections / Allow Instant Search. Source: BCDA-8653 session 2026-05-03.
- [hierarchy-browse.md](./hierarchy-browse.md) — Library Report Editor Data Explorer panel: single-click drill contract, constant `aria-label` search input, `.report-filter-container` drop zone, Resume Data Retrieval, qualification-card RMC → Delete (chip X is insufficient), `POST /api/hierarchies/{GUID}/dataExplorer` endpoint + client-side cache contract. Source: BCIN-7624.
- [preferences.md](./preferences.md) — Language preference requires re-login; inspect API for save confirmation.
- [element-selector-error.md](./element-selector-error.md) — Race condition in on-canvas checkbox selectors: unchecking (All) + immediately selecting an element triggers "Cannot retrieve elements of a locked attribute" error; workaround and amplifying factors. Source: BCDA-9359.
- [subscriptions/](./subscriptions/README.md) — the Subscriptions surface as an INDEX over eleven sub-topics (entry points, Create/Edit dialog, Email Notification, Schedule & recipients, grid & row actions, Snapshot type, Bursting, REST, delivery oracles, alerts, localization). Split from a single 533-line file under the Topic Growth Rule when the BCIN-8194 pilot findings landed. Sources: strategy-test session 2026-05-10 + BCIN-8194 runs 2026-07-25/28.
- [personal-views.md](./personal-views.md) — Personal View rows on the Subscriptions grid: pre-26.06 are read-only (Unsubscribe only, no click handlers — browse via `../bi-web/personal-views.md`); 26.06+ name cell becomes clickable and opens the source object with PV state applied. Source: strategy-test session 2026-05-10 + user 26.06 update.
- [pin-filter-summary.md](./pin-filter-summary.md) — consumption-mode filter-summary pin control: plain `<button aria-label="Pin">`, no privilege gate, no backend call. Source: strategy-test session (BCDA-9233).
- [item-info-description-a11y.md](./item-info-description-a11y.md) — Home vs Browse Folders Add/Edit description keyboard, focus, and ARIA (Home autofocuses the textarea; folder More options ArrowDown is a no-op and Tab is not a one-key path to Edit description).
- [known-product-gaps.md](./known-product-gaps.md) — confirmed Library 26.07 product limits and the executor contract for handling a gap match without misreporting it as a defect.
- [prompt-concepts.md](./prompt-concepts.md) — core prompt object model (IDSSPrompt, IDSSResolution, lifecycle, report/dashboard execution flow, saved-answer re-use). Source: internal "Usage of Prompts" doc, Confluence 863566326.
- **Web SDK prompt model reference** (all 5 `EnumWebPromptType` types + interfaces, programmatic answer patterns, `{&PromptN&}` token behaviour, testing checklist) moved to the **strategy-knowledge** wiki — article `library-web-prompt-sdk-model-reference` (`type: domain`); retrieve via the strategy-knowledge skill. It is reference knowledge, not browser-driving, so it lives in the wiki rather than here.
- [prompt-answering-ui.md](./prompt-answering-ui.md) — end-user UI flows for answering prompts at runtime (entry point): the live-run traps (the editor's `input[type=text][0]` collision, mixed commit contracts in one dialog, the click-swallowing `mstrd-*` validation modal), the prompt-type overview, and the testing checklist. Per-type deep-dives (Available/Selected panels + search syntax, typed-value validation, attribute/metric filter builders) and answer reuse (file import, personal saved answers) are split into the [prompt-answering-ui/](./prompt-answering-ui/) sub-folder — read [prompt-answering-ui/README.md](./prompt-answering-ui/README.md) for the index. Source: MicroStrategy Web Help docs + live runs.

## Cross-surface rules (read FIRST for any authoring scenario)

- [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) — required dataset decision before "Create New" → "Dashboard"
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
