# Knowledge Inventory Theme Console Design

**Date:** 2026-08-04

**Status:** Approved by the operator on 2026-08-04

**Selected direction:** Dense operations console
**Target:** `tools/knowledge-dashboard`

## Purpose

Refine the knowledge inventory dashboard into a dense, high-signal operations console that follows the review mockup's strongest information-design patterns without copying its monolithic demonstration HTML. The production dashboard must gain an explicit black/white theme toggle, default to black on first use, restore the operator's last explicit choice, and preserve every existing corpus operation.

The redesign is successful when an operator can scan release health quickly, filter and inspect feature records without losing context, move through all six existing views, and complete sync, review, evaluation, retrieval, and feedback workflows in either theme.

## Confirmed product decisions

1. The visual direction is the dense operations console shown as option C in the visual companion.
2. The first visit uses the black theme regardless of operating-system preference.
3. An explicit switch to the white or black theme persists across reloads and browser restarts.
4. The redesign covers Overview, Release inventory, Knowledge artifacts, Evaluation, Retrieval lab, and Feedback.
5. Manual acceptance must use `playwright-cli` to exercise real interactions as well as inspect appearance in both themes.
6. Existing API, synchronization, immutable-preview, approval, feedback, evaluation, and retrieval semantics remain unchanged.

## Current implementation

The production page is not a monolithic HTML document:

- `static/index.html` is a 15-line shell.
- `static/styles.css` contains all theme tokens, components, view layouts, and responsive rules in 131 dense lines.
- `static/render.js` contains shared components and all six view templates in 72 very long lines.
- `static/app.js` owns loading, derived state, event delegation, polling, and re-rendering in 81 lines.
- `server.mjs` serves an explicit five-file static allowlist and enforces a self-only content security policy.

The supplied 2,721-line review mockup is an interactive design artifact. It will remain reference material only. Its compact status cards, connected pipeline, filter toolbar, clear selection state, and focused detail treatment inform the production design.

## Visual design

### Tone

The dashboard should feel like a purpose-built corpus control plane: compact, deliberate, technical, and calm. Density comes from tighter spacing and stronger grouping, not from smaller illegible text or indiscriminate borders.

### Dark theme

The default theme uses a near-black canvas, charcoal surfaces, cool gray dividers, off-white primary text, muted blue-gray secondary text, and saturated blue for selection and primary actions. Green, amber, and red remain reserved for operational meaning. Pure black is limited to depth and shadow so panels remain distinguishable.

### Light theme

The light theme uses a cool white canvas, white and pale gray surfaces, dark slate text, and the same blue selection language. Status colors must retain equivalent meaning and sufficient contrast. The layouts, dimensions, and hierarchy stay identical across themes.

### Typography and density

The interface uses a compact humanist sans-serif stack for operational text and a restrained serif accent only where it improves release-level hierarchy. Headings become smaller than the current editorial overview. Metadata, digests, and snapshot identifiers remain monospace. The desktop shell uses more of the available width and reduces decorative empty space.

### Motion

Theme and control transitions are limited to color, border, and background changes lasting roughly 120-160 ms. No layout motion is required. All nonessential transitions are disabled when `prefers-reduced-motion: reduce` is active.

## Layout and interaction design

### Global shell

The top bar retains the QA Knowledge identity, sync state, latest evaluation status, and sync action. A compact theme button sits before the sync action. It displays a moon or sun glyph and uses one exact assistive-technology contract: `aria-pressed="true"` if and only if the light theme is active. Its accessible name is always action-oriented—`Switch to white theme` while dark is active and `Switch to black theme` while light is active.

Navigation remains a single horizontal row with the current view marked by color, type weight, and an underline. On narrow screens it remains horizontally scrollable instead of wrapping unpredictably.

### Overview

Overview becomes a compact release command summary:

- four small metrics for pages, artifacts, evaluation, and feedback;
- a connected five-stage processing pipeline;
- a dense knowledge-composition panel;
- an evaluation verdict panel with a direct drill-down action.

The current values and semantics remain unchanged. The visual hierarchy emphasizes anomalies and actionable counts rather than headline scale.

### Release inventory

Release inventory receives the main mockup-derived refinement:

1. A compact heading row exposes release, source snapshot, and blocker count.
2. Three summary cards show inventory completeness, knowledge disposition progress, and retrieval evaluation.
3. A connected pipeline shows discovered, mirrored, classified, indexed, and dispositioned counts.
4. A toolbar contains a feature/artifact search and three filters: `All`, `Needs attention`, and `Resolved`.
5. The main area remains a wide master-detail workspace. The inventory table optimizes scanning; the selected record remains visible in a persistent inspection pane.

Search and filter behavior is bound to the current `/api/releases` view model:

| UI concept | Existing payload path | Accepted literals / normalization |
|---|---|---|
| Feature key | `page.feature_key` | Derived today by `releaseReader.mjs`; null becomes an empty search token |
| Title | `page.title` | String; null becomes empty |
| Page ID | `page.page_id` | Converted to string |
| Classification | `page.classification` | Current values include `feature-qa-plan` and `feature-qa-summary`; any string is searchable |
| Knowledge disposition | `page.knowledge_disposition` | Contract values are `staged`, `approved`, `rejected`, `not-eligible`, and `needs-review` |
| XMind state | `page.xmind_status` | Derived values are exactly `blocked`, `converted`, and `not-attached` |
| Golden state | `page.golden_status` | Derived values are exactly `approved`, `candidate`, and `not-admitted` |
| Artifact IDs | `page.generated_artifacts[].artifact_id` | Existing joined artifact view; missing arrays become empty |

All searchable tokens are converted to strings, trimmed, joined, and compared case-insensitively. No nested field outside this table participates.

`Needs attention` is true when any exact predicate is true:

- `page.xmind_status === 'blocked'`;
- `page.knowledge_disposition` is `staged` or `needs-review`;
- `page.knowledge_disposition` is missing or not one of the five contract values;
- `page.golden_status === 'candidate'`.

`approved`, `rejected`, and `not-eligible` are terminal knowledge dispositions for this UI. `not-admitted` is a neutral golden state, not an error. `Resolved` is defined exactly as `!needsAttention(page)` after the normalization above. Attachment relevance is not independently inferred; unresolved release-gate attachments already produce `xmind_status: 'blocked'` in the current view model. The classification is derived entirely in the browser from named existing fields, so no API contract changes are required.

If filtering hides the current table selection, the first visible result becomes selected. If no results remain, the detail pane displays a clear empty result instead of stale details. Clearing the query restores the complete inventory without a request.

### Knowledge artifacts

The artifact index keeps its current search and preview workflow but adopts the console's compact list rows, explicit selected state, sticky inspection pane, and status styling. Artifact content and digest review remain immutable and unchanged.

### Evaluation and retrieval

Evaluation run cards become compact status tiles. Case lists and artifact outputs use the same master-detail treatment as the inventory. Retrieval inputs remain visible as a small control strip, while selected artifacts and ranking trace use denser evidence panels.

### Feedback

Feedback events use compact event cards with prominent action/status, bounded identifiers, timestamps, and notes. No event application or publishing action is introduced.

### Responsive behavior

At desktop widths, master-detail workspaces retain both panes. Below the existing tablet breakpoint, the selected detail becomes a full-width panel positioned before the list for release/evaluation workflows and after the index for artifact browsing. At phone width, metric grids collapse, toolbar controls become full width, and the pipeline becomes vertically readable. The document must not exceed one pixel of horizontal overflow at 768 px.

## Theme architecture

The root element owns `data-theme="dark"` or `data-theme="light"`. CSS tokens are defined explicitly under each value; the design does not use operating-system `light-dark()` selection.

The storage key is `qa-knowledge-dashboard-theme`. Only exact values `dark` and `light` are accepted. Missing, malformed, or inaccessible storage resolves to `dark`.

Theme logic is split into pure transforms and effect boundaries:

- `normalizeTheme(value)` returns `light` only for the exact light value and otherwise returns `dark`.
- `nextTheme(theme)` returns the opposite exact value.
- storage reads/writes and root-attribute updates occur in small explicit functions.
- the current theme flows through application state so rendering the button does not query ambient DOM state.

`index.html` starts as `<html lang="en" data-theme="dark">` and loads an external classic script, `/theme-bootstrap.js`, before either stylesheet. The bootstrap performs only guarded storage access, accepts only exact `dark` or `light`, and updates the root attribute synchronously before first paint. It contains no imports, markup generation, or application state. This avoids a light-theme flash without weakening the content security policy. The full module then owns toggle events, persistence, state updates, and accessible control copy.

If reading or writing storage throws, the dashboard remains usable. It applies the in-memory selection for the current page and does not surface a dashboard-level error for a noncritical preference failure.

## State and data flow

The browser remains Input → Transform → Output:

1. `app.js` loads the same six API payload families in parallel.
2. Pure view-state helpers derive artifact counts, artifact search results, evaluation cases, release search results, filter counts, and the effective selected page.
3. Renderer modules receive one explicit state value and return escaped HTML.
4. Event delegation maps navigation, selection, filter, theme, sync, review, feedback, and replay actions into state transitions or existing API effects.
5. A single draw boundary recomputes derived state and replaces the dashboard markup.

Theme selection does not trigger any API request. Release search/filtering does not mutate source data. API failures continue through the existing protected operation boundary and render an error notice without destroying the last good state.

## File boundaries

The implementation should avoid replacing one monolith with many arbitrary fragments. The proposed boundaries are:

- `static/index.html`: document shell with a hard-coded dark root, external pre-paint bootstrap, stylesheet links, and application entry point.
- `static/theme-bootstrap.js`: allowlisted blocking classic script that restores only an exact persisted `dark` or `light` value before CSS presentation.
- `static/theme.css`: explicit dark/light tokens and theme-transition rules.
- `static/styles.css`: shared shell, controls, operations-console components, view layouts, and responsive rules; keep below the repository's practical 200-line target by formatting related declarations compactly.
- `static/theme.js`: pure theme transforms plus small storage/root effects.
- `static/viewState.js`: pure search, attention classification, filtering, counts, and selected-page derivation.
- `static/renderShared.js`: escaping, badges, header, navigation, sync progress, and shared render primitives.
- `static/renderInventory.js`: Overview and Release inventory renderers.
- `static/renderEvidence.js`: Artifacts, Evaluation, Retrieval, and Feedback renderers.
- `static/render.js`: small view registry and complete-shell composition.
- `static/app.js`: data loading, explicit state transitions, API effects, polling, and event delegation.
- `server.mjs`: the complete final exact allowlist is `index.html`, `app.js`, `api.js`, `theme-bootstrap.js`, `theme.js`, `viewState.js`, `renderShared.js`, `renderInventory.js`, `renderEvidence.js`, `render.js`, `theme.css`, and `styles.css`. Arbitrary filesystem serving remains prohibited.

The server API modules and schemas do not change. The content security policy remains verbatim: `default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`. The design adds no inline-script exception, nonce, `unsafe-inline`, wildcard path, or arbitrary static-file handler.

## Accessibility

- The theme control has a visible glyph and a changing accessible name.
- Status is never conveyed by color alone; text and existing badges remain.
- All search, filter, review, select, and retrieval controls retain programmatic labels.
- View selection uses `aria-current="page"`; release filters use `aria-pressed`; the theme control uses `aria-pressed="true"` exactly when light is active and `false` when dark is active.
- Focus indicators remain highly visible in both themes.
- Keyboard navigation must reach the theme toggle, all six views, filter controls, table/list selections, review controls, and retrieval actions.
- Reduced-motion preferences suppress nonessential transitions.
- Each render retains exactly one `main` landmark.

## Error and empty states

- Storage failure: use dark or the in-memory chosen theme; do not block the dashboard.
- Zero filter results: show the query/filter context and a clear reset action.
- Selection filtered out: select the first visible page, or render the zero-results state.
- API error: preserve the current view and show the existing error notice.
- Sync error/partial/interrupted: retain existing retry and resume actions.
- Missing preview/evaluation selection: retain explicit instructional empty states.

Each state has an executable browser fixture:

- after a successful initial load, route one artifact-preview request to a JSON `500`; selecting it must leave the artifact index and last good selection visible while adding the error notice;
- route `/api/sync-runs` to return `partial`, `failed`, and `interrupted` fixture records in separate tests; `partial` and `failed` expose retry, `failed` and `interrupted` expose resume, and the matching mocked POST must return a queued run that restores progress UI;
- open Artifacts without selecting a preview and Evaluation without selecting a run/case; each exact instructional empty state must be present;
- enter a zero-result release query, verify the result context and reset action, activate reset, and verify all 17 fixture rows return.

## Testing strategy

TDD is required for every behavior change.

### Unit tests

`tools/knowledge-dashboard/test/theme.test.mjs` covers:

- dark fallback for missing and invalid values;
- exact light restoration;
- deterministic theme toggling;
- read/write storage failure handling without mutation of arguments.

`tools/knowledge-dashboard/test/viewState.test.mjs` covers:

- search across every declared field;
- case-insensitive and trimmed matching;
- attention/resolved classification;
- exact filter counts;
- selected-page preservation when visible;
- deterministic first-result selection when hidden;
- empty results without stale detail.

### Automated browser tests

The existing Playwright test suite adds assertions for:

- first load is dark when storage is empty;
- toggle changes root theme, accessible name, and control state;
- light selection survives reload;
- dark can be restored and survives reload;
- a persistent browser-context test selects light, closes the browser context, launches a new context with the same profile, and verifies light restoration; it repeats the close/relaunch proof for dark;
- release search/filter results and selection behavior;
- all existing sync, preview, approval, feedback, evaluation, and retrieval flows;
- routed error fixtures prove last-good-state retention, retry/resume transitions, empty selections, and zero-result reset behavior described above;
- no horizontal overflow at 768 px;
- screenshots in both themes at desktop and tablet widths.

The accessibility runner traverses all six views in both themes and reports zero serious or critical violations, exactly one main landmark, labeled controls, and no more than one pixel of narrow overflow.

## Mandatory Playwright CLI manual verification

Automated tests are necessary but do not close visual acceptance. Before completion, the implementer must start a fixture-mode dashboard and drive a named `playwright-cli` session. This is a real operator interaction pass, not a scripted test-suite substitute.

### Fixture server

Run the dashboard with isolated state so sync and feedback interactions do not touch normal operator state. The dark and light passes use separate state roots. Start the dark server first:

```bash
node --input-type=module -e "import { startServer } from './tools/knowledge-dashboard/server.mjs'; await startServer({ stateRoot: './output/verification/knowledge-dashboard-enhancement/manual-state-dark', port: 4319, syncMode: 'fixture' }); console.log('http://127.0.0.1:4319'); await new Promise(() => {})"
```

After the dark pass, stop that server and run the same command with `manual-state-light`. The separate state prevents dark-pass approval, feedback, and sync records from satisfying or contaminating the light pass.

### Required interaction pass

Use a named persistent-profile session and snapshot-derived element references:

```bash
playwright-cli -s=knowledge-inventory open --profile=output/verification/knowledge-dashboard-enhancement/manual-browser-profile http://127.0.0.1:4319
playwright-cli -s=knowledge-inventory resize 1440 1000
playwright-cli -s=knowledge-inventory localstorage-delete qa-knowledge-dashboard-theme
playwright-cli -s=knowledge-inventory reload
playwright-cli -s=knowledge-inventory snapshot
```

First verify the default dark state. After each required dark interaction, save the named screenshot and snapshot. Then close the CLI browser completely and reopen the same profile; dark must still be active:

```bash
playwright-cli -s=knowledge-inventory close
playwright-cli -s=knowledge-inventory open --profile=output/verification/knowledge-dashboard-enhancement/manual-browser-profile http://127.0.0.1:4319
playwright-cli -s=knowledge-inventory snapshot --filename=output/verification/knowledge-dashboard-enhancement/manual/dark-after-browser-restart.yaml
```

Use the theme button to select light, verify `playwright-cli -s=knowledge-inventory localstorage-get qa-knowledge-dashboard-theme` returns `light`, close the browser, start the isolated light fixture server, and reopen the same profile. Light must be active before any interaction. At the end of the light pass, switch back to dark and repeat the full close/reopen check so both stored values receive browser-restart evidence.

The operator performs every row once in dark and once in light:

| View/workflow | Required interaction in each theme | Acceptance evidence per theme |
|---|---|---|---|
| Overview | Inspect metrics and pipeline, use the evaluation drill-down, return to Overview, and traverse interactive controls with `Tab` | `manual-{theme}-overview-1440.png` and `manual-{theme}-overview.yaml` |
| Release inventory | Search for `BCIN-8194`, activate `All`, `Needs attention`, and `Resolved`, select a visible feature, select an artifact, and inspect the preview | `manual-{theme}-release-1440.png` and post-interaction snapshot |
| Knowledge artifacts | Search, select an artifact, inspect digest/content, submit one isolated approval and one feedback event | `manual-{theme}-artifact-review-1440.png` and post-interaction snapshot |
| Evaluation | Select a run, an output artifact, and a case; verify each detail replacement | `manual-{theme}-evaluation-1440.png` and post-interaction snapshot |
| Retrieval lab | Select/run a case and inspect the returned digest, selected artifacts, and ranking trace | `manual-{theme}-retrieval-1440.png` and post-interaction snapshot |
| Feedback | Confirm the same-theme isolated approval and feedback events are visible, legible, and digest-bound | `manual-{theme}-feedback-1440.png` and post-interaction snapshot |
| Sync | Start fixture sync, observe the disabled action and progress, reload, confirm reconnection, and wait for completion | `manual-{theme}-sync-1440.png` and post-completion snapshot |
| Responsive | Resize to 768×1000, navigate all views, repeat release search/filter/selection, and activate the theme control twice | `manual-{theme}-768.png` and post-interaction snapshot |
| Diagnostics | Inspect the console after completing the theme pass | captured `playwright-cli console error` output contains no application errors |

`{theme}` is replaced with `dark` or `light`, producing a screenshot and snapshot for every view/theme pair rather than representative-only evidence. Screenshots are written under `output/verification/knowledge-dashboard-enhancement/manual/`. Snapshots, both browser-restart checks, storage output, console output, and a short Markdown interaction log record the commands, observed state transitions, and any visual defects found. A screenshot alone is insufficient: each critical screenshot must follow the associated interaction.

The session closes explicitly:

```bash
playwright-cli -s=knowledge-inventory close
```

## Acceptance criteria

1. First visit renders the black theme without consulting system preference.
2. The theme control switches immediately between black and white and restores the last choice after reload/restart.
3. All six views share one coherent dense operations-console visual system.
4. Release search and attention/resolved filters work without API changes or stale detail.
5. Existing sync, preview, approval, feedback, evaluation, and retrieval behavior remains operational.
6. Static serving remains exact-allowlist based and CSP remains self-only.
7. Unit, server, browser, accessibility, and full repository tests pass.
8. Mandatory Playwright CLI manual verification completes in both themes with interaction logs, snapshots, screenshots, responsive checks, and zero application console errors.
9. Production HTML remains a minimal shell; renderer, theme, and derived-state modules stay focused and below practical repository size limits.

## Out of scope

- Corpus schema or API changes.
- Server-side search or pagination.
- New navigation destinations.
- Publication/application of feedback from the dashboard.
- Importing mockup sample data, wrapper code, or browser host integration.
- Additional theme variants or automatic system-theme tracking.
