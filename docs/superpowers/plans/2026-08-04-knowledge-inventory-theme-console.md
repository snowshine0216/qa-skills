# Knowledge Inventory Theme Console Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refine the knowledge inventory into the approved dense operations console with a persistent black/white theme, client-side release search/filtering, preserved workflows, and recorded two-theme Playwright CLI acceptance evidence.

**Architecture:** Keep the HTTP API unchanged and preserve the exact static allowlist/CSP boundary. Split browser code by responsibility: pure theme and view-state transforms, small effect boundaries in `app.js`, shared/inventory/evidence renderers, and explicit dark/light CSS tokens. Existing server data remains the sole input; all search and attention status are derived in the browser.

**Tech Stack:** Node.js 25+, native ES modules, HTML5, CSS custom properties, Vitest 4, Playwright Test 1.62, `playwright-cli`.

## Global Constraints

- First visit is `dark`, independent of the operating-system theme.
- Persist only exact `dark` or `light` under `qa-knowledge-dashboard-theme`; storage failures are nonfatal.
- The theme button uses `aria-pressed="true"` if and only if light is active and exposes an action-oriented accessible name.
- No API/schema changes and no changes to sync, preview, approval, feedback, evaluation, retrieval, or publication semantics.
- Preserve the CSP verbatim: `default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`.
- Serve only the exact static allowlist enumerated in the approved spec.
- TDD is mandatory; every new behavior starts with a failing test.
- Pure transforms do not perform I/O or mutate arguments.
- Every JavaScript module stays below 200 lines and every function below 50 lines.
- Manual acceptance uses `playwright-cli` in both themes and records interaction logs, snapshots, screenshots, persistent-browser restarts, responsive checks, and console output.

## Context

The current dashboard shell is `tools/knowledge-dashboard/static/index.html`; `styles.css` mixes automatic system theming with every component/view rule; `render.js` contains shared components and six view templates; `app.js` holds derived state and all effects. Browser coverage lives in `tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs`, and accessibility coverage lives in `tools/knowledge-dashboard/test/run-a11y.mjs`. The approved design is `docs/superpowers/specs/2026-08-04-knowledge-inventory-theme-console-design.md`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Theme bootstrap | External blocking `theme-bootstrap.js` before CSS | Inline script or deferred module | Low, but inline would violate CSP |
| Preference contract | Exact `dark`/`light`, default `dark` | Follow system preference | Low |
| Renderer split | Shared / inventory / evidence modules | One large renderer or one file per view | Low now; medium after expansion |
| Search/filter location | Pure client-side transform | Server query API | Medium |
| Attention predicate | Exact current payload literals | Inferred domain heuristics | Low |
| Manual evidence | Full view/theme interaction matrix | Representative screenshots | Low to specify; high to reconstruct later |

## Assumptions & open questions

- The approved design resolves all product decisions; there are no open questions.
- `playwright-cli` is available globally or through `npx --no-install playwright-cli`.
- The committed corpus remains the fixture data source; isolated state roots contain only sync/feedback mutations.

## Out of scope

- API or corpus-schema changes.
- Server-side search or pagination.
- New views, automatic system-theme tracking, or additional themes.
- Publishing or applying feedback from the dashboard.

---

## Steps

### Task 1: Deterministic theme foundation and secure static serving

**Files:**
- Create: `tools/knowledge-dashboard/static/theme-bootstrap.js`
- Create: `tools/knowledge-dashboard/static/theme.js`
- Create: `tools/knowledge-dashboard/static/theme.css`
- Create: `tools/knowledge-dashboard/test/theme.test.mjs`
- Modify: `tools/knowledge-dashboard/static/index.html`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Modify: `tools/knowledge-dashboard/test/server.test.mjs`

**Interfaces:**
- Produces: `THEME_STORAGE_KEY`, `normalizeTheme(value)`, `nextTheme(theme)`, `readStoredTheme(storage)`, `writeStoredTheme(storage, theme)`, and `applyTheme(root, theme)`.
- Produces: exact static responses for the current five assets plus the three Task 1 theme assets without changing API routes or CSP; later tasks extend the same immutable allowlist only when their files exist.

- [ ] **Step 1: Write the failing unit tests**

```js
import { describe, expect, it } from 'vitest'
import { applyTheme, nextTheme, normalizeTheme, readStoredTheme, writeStoredTheme } from '../static/theme.js'

describe('knowledge dashboard theme', () => {
  it('defaults missing and invalid values to dark', () => {
    expect(normalizeTheme()).toBe('dark')
    expect(normalizeTheme('system')).toBe('dark')
    expect(normalizeTheme('light')).toBe('light')
  })

  it('toggles exact themes', () => {
    expect(nextTheme('dark')).toBe('light')
    expect(nextTheme('light')).toBe('dark')
  })

  it('survives storage failures', () => {
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(readStoredTheme(broken)).toBe('dark')
    expect(writeStoredTheme(broken, 'light')).toBe(false)
  })

  it('applies normalized state without replacing the root object', () => {
    const root = { dataset: {} }
    expect(applyTheme(root, 'light')).toBe('light')
    expect(root.dataset.theme).toBe('light')
  })
})
```

- [ ] **Step 2: Run the tests and confirm RED**

Run: `npx vitest run tools/knowledge-dashboard/test/theme.test.mjs`

Expected: FAIL because `static/theme.js` does not exist.

- [ ] **Step 3: Implement the pure theme contract**

```js
export const THEME_STORAGE_KEY = 'qa-knowledge-dashboard-theme'
export const normalizeTheme = value => value === 'light' ? 'light' : 'dark'
export const nextTheme = theme => normalizeTheme(theme) === 'dark' ? 'light' : 'dark'
export const readStoredTheme = storage => {
  try { return normalizeTheme(storage?.getItem(THEME_STORAGE_KEY)) } catch { return 'dark' }
}
export const writeStoredTheme = (storage, theme) => {
  try { storage?.setItem(THEME_STORAGE_KEY, normalizeTheme(theme)); return true } catch { return false }
}
export const applyTheme = (root, theme) => {
  const normalized = normalizeTheme(theme)
  root.dataset.theme = normalized
  return normalized
}
```

Create `theme-bootstrap.js` as a guarded classic script that reads the same storage key and assigns only `dark` or `light` to `document.documentElement.dataset.theme`. Set `<html lang="en" data-theme="dark">`, load `/theme-bootstrap.js` before `/theme.css` and `/styles.css`, and remove automatic `color-scheme: light dark` behavior.

- [ ] **Step 4: Add failing server assertions for every new static asset and the unchanged CSP**

Extend `server.test.mjs` to request each file that exists after Task 1 and assert HTTP 200:

```js
const staticAssets = [
  'index.html', 'app.js', 'api.js', 'render.js', 'styles.css',
  'theme-bootstrap.js', 'theme.js', 'theme.css',
]
```

Assert a non-allowlisted path returns 404 and an allowlisted response has the unchanged CSP string.

- [ ] **Step 5: Extend the exact server allowlist and make tests GREEN**

Replace the five-name literal check with an immutable `Set` containing those eight exact names. Tasks 2 and 3 add their files to this same set and the server test in the commit that creates each file. Do not add directory traversal, wildcard serving, or fallback file reads.

Run: `npx vitest run tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/server.test.mjs`

Expected: PASS.

- [ ] **Step 6: Commit the theme foundation**

```bash
git add tools/knowledge-dashboard/static/index.html tools/knowledge-dashboard/static/theme-bootstrap.js tools/knowledge-dashboard/static/theme.js tools/knowledge-dashboard/static/theme.css tools/knowledge-dashboard/server.mjs tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/server.test.mjs
git commit -m "feat(knowledge-dashboard): add persistent explicit themes"
```

### Task 2: Pure release search, attention filters, and selected-page derivation

**Files:**
- Create: `tools/knowledge-dashboard/static/viewState.js`
- Create: `tools/knowledge-dashboard/test/viewState.test.mjs`
- Modify: `tools/knowledge-dashboard/static/app.js`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Modify: `tools/knowledge-dashboard/test/server.test.mjs`

**Interfaces:**
- Produces: `needsAttention(page): boolean`.
- Produces: `filterReleasePages(pages, query, filter): Page[]` where filter is `all`, `attention`, or `resolved`.
- Produces: `selectVisiblePage(pages, selected): Page|null`.
- Produces: `deriveViewState(state): object` with `artifactKinds`, `filteredArtifacts`, `evalCases`, `filteredPages`, and `releaseFilterCounts`.

- [ ] **Step 1: Write failing filter/selection tests**

```js
const page = overrides => ({
  page_id: '1', feature_key: 'BCIN-8194', title: 'Snapshot subscription',
  classification: 'feature-qa-summary', knowledge_disposition: 'approved',
  xmind_status: 'not-attached', golden_status: 'not-admitted', generated_artifacts: [], ...overrides,
})

it('searches exact declared fields case-insensitively', () => {
  const rows = [page({ generated_artifacts: [{ artifact_id: 'source:snapshot:1' }] })]
  expect(filterReleasePages(rows, ' SNAPSHOT:1 ', 'all')).toEqual(rows)
})

it('classifies attention from exact payload literals', () => {
  expect(needsAttention(page({ knowledge_disposition: 'staged' }))).toBe(true)
  expect(needsAttention(page({ golden_status: 'candidate' }))).toBe(true)
  expect(needsAttention(page({ xmind_status: 'blocked' }))).toBe(true)
  expect(needsAttention(page({ knowledge_disposition: 'approved' }))).toBe(false)
})

it('selects the first visible row when the previous selection is hidden', () => {
  const rows = [page({ page_id: '2' })]
  expect(selectVisiblePage(rows, page({ page_id: '1' }))).toBe(rows[0])
  expect(selectVisiblePage([], page({ page_id: '1' }))).toBeNull()
})
```

- [ ] **Step 2: Run the tests and confirm RED**

Run: `npx vitest run tools/knowledge-dashboard/test/viewState.test.mjs`

Expected: FAIL because `static/viewState.js` does not exist.

- [ ] **Step 3: Implement immutable derived-state functions**

Use `map`, `filter`, `flatMap`, and `Object.fromEntries`; never mutate `state`, pages, or argument arrays. Normalize unknown knowledge dispositions as attention, treat `candidate` and `blocked` as attention, and define resolved as the exact inverse.

```js
const DISPOSITIONS = new Set(['staged', 'approved', 'rejected', 'not-eligible', 'needs-review'])
export const needsAttention = page => page.xmind_status === 'blocked'
  || ['staged', 'needs-review'].includes(page.knowledge_disposition)
  || !DISPOSITIONS.has(page.knowledge_disposition)
  || page.golden_status === 'candidate'
```

- [ ] **Step 4: Thread query/filter state through `app.js`**

Add `releaseSearch: ''`, `releaseFilter: 'all'`, and `theme: readStoredTheme(globalThis.localStorage)` to initial state. Change the local state binding from `const` to `let`, then replace the mutable `refreshDerived()` assignments with `state = deriveViewState(state)` at the explicit draw boundary; do not mutate payload arrays. Add `viewState.js` to the exact static allowlist and server test in the same change.

- [ ] **Step 5: Run tests and commit**

Run: `npx vitest run tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs`

Expected: PASS.

```bash
git add tools/knowledge-dashboard/static/viewState.js tools/knowledge-dashboard/static/app.js tools/knowledge-dashboard/server.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/server.test.mjs
git commit -m "feat(knowledge-dashboard): derive release filters"
```

### Task 3: Split renderers and build the dense operations console

**Files:**
- Create: `tools/knowledge-dashboard/static/renderShared.js`
- Create: `tools/knowledge-dashboard/static/renderInventory.js`
- Create: `tools/knowledge-dashboard/static/renderEvidence.js`
- Modify: `tools/knowledge-dashboard/static/render.js`
- Modify: `tools/knowledge-dashboard/static/styles.css`
- Modify: `tools/knowledge-dashboard/static/theme.css`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Modify: `tools/knowledge-dashboard/test/server.test.mjs`
- Modify: `tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs`

**Interfaces:**
- `renderShared.js` produces `escapeHtml`, `badge`, `tags`, `empty`, `header`, `nav`, and `syncPanel`.
- `renderInventory.js` consumes shared primitives and produces `overview(state)` and `release(state)`.
- `renderEvidence.js` consumes shared primitives and produces `artifacts`, `evaluation`, `retrieval`, and `feedback`.
- `render.js` exports only `render(state)` and owns the immutable view registry.

- [ ] **Step 1: Add failing browser assertions for the approved UI contract**

Add assertions before implementation:

```js
await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
await expect(page.getByRole('button', { name: 'Switch to white theme' })).toHaveAttribute('aria-pressed', 'false')
await page.getByRole('button', { name: 'Release inventory' }).click()
await expect(page.getByRole('searchbox', { name: 'Search feature or artifact' })).toBeVisible()
await expect(page.getByRole('button', { name: /Needs attention/ })).toHaveAttribute('aria-pressed', 'false')
await expect(page.locator('.operations-summary')).toHaveCount(1)
await expect(page.locator('.pipeline')).toHaveCount(1)
```

Run: `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --workers=1`

Expected: FAIL on the missing theme/filter/console contract.

- [ ] **Step 2: Extract renderers without changing behavior**

Move escaping/shared components first, then inventory views, then evidence views. Keep every interpolated payload value behind `escapeHtml`; preserve existing `data-action`, `data-id`, element IDs, accessible names, and view labels so current browser workflows remain valid. Add the three renderer module names to the exact static allowlist and server test in the same change, completing the approved twelve-file list.

- [ ] **Step 3: Render the dense console controls**

Add the theme control in `header(state)`, release summary cards, `.pipeline`, a labeled searchbox, and `All`/`Needs attention`/`Resolved` buttons with exact `aria-pressed` state and counts. Render `state.filteredPages`, a zero-result panel with `data-action="reset-release-filter"`, and no stale detail when `state.page` is null.

- [ ] **Step 4: Implement explicit theme tokens and compact layout**

Define the full color vocabulary in `theme.css` under `[data-theme='dark']` and `[data-theme='light']`; set `color-scheme: dark`/`light` respectively. In `styles.css`, implement the approved wide shell, compact typography, summary cards, connected pipeline, filter toolbar, sticky master-detail panes, status/focus states, 980 px/680 px responsive layouts, and reduced-motion override. Do not use `light-dark()`.

- [ ] **Step 5: Verify module size, behavior, and visual selectors**

Run:

```bash
wc -l tools/knowledge-dashboard/static/*.js tools/knowledge-dashboard/static/*.css
npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --workers=1
```

Expected: every new JavaScript module is below 200 lines and browser tests pass.

- [ ] **Step 6: Commit the console renderer**

```bash
git add tools/knowledge-dashboard/static/renderShared.js tools/knowledge-dashboard/static/renderInventory.js tools/knowledge-dashboard/static/renderEvidence.js tools/knowledge-dashboard/static/render.js tools/knowledge-dashboard/static/styles.css tools/knowledge-dashboard/static/theme.css tools/knowledge-dashboard/server.mjs tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs
git commit -m "feat(knowledge-dashboard): refine dense operations console"
```

### Task 4: Theme/filter interactions, persistence, error fixtures, and accessibility

**Files:**
- Modify: `tools/knowledge-dashboard/static/app.js`
- Modify: `tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs`
- Modify: `tools/knowledge-dashboard/test/run-a11y.mjs`

**Interfaces:**
- Consumes Task 1 theme functions and Task 2 derived-state functions.
- Produces delegated actions `theme`, `release-filter`, and `reset-release-filter`, plus input handling for `release-search`.

- [ ] **Step 1: Add failing interaction and persistence tests**

Cover exact button name/`aria-pressed` changes, root attribute changes, localStorage value, reload persistence, dark restoration, search results, filter counts, hidden-selection replacement, and zero-result reset. Add a separate persistent-profile Playwright test that closes and relaunches a browser context for both stored values.

- [ ] **Step 2: Add failing routed error-state tests**

After a successful load, route one preview API to JSON 500 and assert the last good list/selection remains with an error notice. Route sync list/POST calls through `partial`, `failed`, and `interrupted` fixtures and assert exact retry/resume controls and queued progress recovery. Assert initial artifact/evaluation empty states and zero-result reset.

- [ ] **Step 3: Implement delegated state transitions**

The theme action computes `nextTheme(state.theme)`, applies it, attempts storage write, returns a new state, and redraws. Filter/search actions update only their explicit state keys. Preserve search focus after redraw. The reset action returns `{ releaseSearch: '', releaseFilter: 'all' }` and restores the full list.

- [ ] **Step 4: Extend accessibility traversal to both themes**

For each theme and each of the six views, assert one `main`, no unnamed buttons/unlabeled inputs/images without alt, the exact theme accessible name/state, and no more than one pixel of overflow at 768 px. Write the result JSON with separate dark/light view entries.

- [ ] **Step 5: Run targeted verification and commit**

Run:

```bash
npx vitest run tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/syncFeedback.test.mjs
npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --workers=1
node tools/knowledge-dashboard/test/run-a11y.mjs --output output/verification/knowledge-dashboard-enhancement/a11y.json
```

Expected: all commands exit 0 and `a11y.json` has `valid: true`.

```bash
git add tools/knowledge-dashboard/static/app.js tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/run-a11y.mjs
git commit -m "test(knowledge-dashboard): cover themes and console interactions"
```

### Task 5: Recorded Playwright CLI acceptance, regression verification, review, and progress evidence

**Files:**
- Create: `docs/superpowers/plans/2026-08-04-knowledge-inventory-theme-console-progress.md`
- Create: `output/verification/knowledge-dashboard-enhancement/manual/*.yaml`
- Create: `output/verification/knowledge-dashboard-enhancement/manual/*.png`
- Create: `output/verification/knowledge-dashboard-enhancement/manual/interaction-log.md`
- Modify: `CHANGELOG.md` and `VERSION` only if required by the ship workflow.

**Interfaces:**
- Produces a durable progress ledger and local verification evidence referenced from the PR.
- Produces a review-ready, verified branch with no unresolved critical findings.

- [ ] **Step 1: Create and maintain the progress ledger**

Record every task/commit, RED and GREEN command result, targeted/full-suite result, manual evidence filename, code-review disposition, PR URL, merge commit, and any environment limitation. Never claim a check passed without the same-turn command output.

- [ ] **Step 2: Execute the approved Playwright CLI matrix in dark**

Start the isolated dark fixture server, open the named persistent profile, clear the theme key, reload, and use snapshot references to exercise Overview, Release inventory, Artifacts, Evaluation, Retrieval, Feedback, Sync, keyboard focus, and 768 px responsive behavior. Save each required snapshot/screenshot after the interaction and capture `playwright-cli console error`.

- [ ] **Step 3: Prove browser-restart persistence and execute the complete light matrix**

Close/reopen the profile to prove dark restoration, toggle light, verify storage, close the browser, restart the server with the isolated light state root, reopen the same profile, and repeat every interaction/evidence row. Finish by selecting dark and closing/reopening once more to prove both persisted values.

- [ ] **Step 4: Run all automated checks**

```bash
git diff --check
npx vitest run tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/syncFeedback.test.mjs
npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --workers=1
node tools/knowledge-dashboard/test/run-a11y.mjs --output output/verification/knowledge-dashboard-enhancement/a11y.json
npm test
```

Expected: all exit 0; browser tests have zero failures; accessibility `valid` is true; full repository suite exits 0.

- [ ] **Step 5: Run independent code review and fix every P0/P1 issue**

Request review against the approved design, repository functional-programming rules, CSP/static serving, theme persistence/accessibility, search/filter semantics, responsive behavior, test completeness, and evidence integrity. Apply valid findings with a new RED/GREEN cycle and rerun affected checks.

- [ ] **Step 6: Commit progress/evidence references**

Evidence under ignored `output/` remains local and is linked by exact path in the progress ledger; commit the durable progress ledger and any intentional test-produced documentation.

```bash
git add docs/superpowers/plans/2026-08-04-knowledge-inventory-theme-console-progress.md
git commit -m "docs: record knowledge dashboard verification"
```

- [ ] **Step 7: Ship and merge**

Use the `ship` skill: detect `main`, merge the latest base into the feature branch, rerun required checks, audit plan completion, review the final diff, apply any required patch version/changelog update, push `codex/knowledge-inventory-theme-console`, open a ready PR, and commit the PR URL to the progress ledger before the final push. Wait for required checks and merge the PR to `main`; record the resulting merge commit in the final task response because it cannot exist in the pre-merge branch ledger.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Theme and view-state units | `npx vitest run tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs` | Exit 0 |
| A2 | Server/readers/sync regressions | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/syncFeedback.test.mjs` | Exit 0 |
| A3 | Browser workflows, persistence, errors | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --workers=1` | 0 failures |
| A4 | Both-theme accessibility and overflow | `node tools/knowledge-dashboard/test/run-a11y.mjs --output output/verification/knowledge-dashboard-enhancement/a11y.json` | Exit 0 and `valid: true` |
| A5 | Full repository regression | `npm test` | Exit 0 |
| A6 | Patch hygiene | `git diff --check` | Exit 0 |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Every dark desktop view after interaction | Playwright CLI dark matrix at 1440×1000 | Dense, readable, no clipping, correct status hierarchy | `output/verification/knowledge-dashboard-enhancement/manual/manual-dark-*-1440.png` |
| E2 | Every light desktop view after interaction | Playwright CLI light matrix at 1440×1000 | Equivalent hierarchy/contrast and complete interactions | `output/verification/knowledge-dashboard-enhancement/manual/manual-light-*-1440.png` |
| E3 | Dark/light responsive console | Playwright CLI resize 768×1000 and repeat controls | No horizontal overflow; navigation/detail/actions usable | `output/verification/knowledge-dashboard-enhancement/manual/manual-{theme}-768.png` |
| E4 | Theme restart persistence | Close/reopen same persistent profile for light and dark | Root theme and accessible control state restore correctly | `output/verification/knowledge-dashboard-enhancement/manual/*after-browser-restart.yaml` |
| E5 | Interaction and diagnostics record | Read the recorded CLI log | Every view/theme workflow recorded; no application console errors | `output/verification/knowledge-dashboard-enhancement/manual/interaction-log.md` |
