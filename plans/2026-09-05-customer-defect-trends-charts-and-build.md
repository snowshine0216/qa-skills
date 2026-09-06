# Plan: Customer Defect Trends charts, Jira links, overlay drafts, report build

## Context (required)

The paper UX on `:4320` (plan `plans/2026-09-05-customer-defect-trends-ux-fixes.md`, branch `wayfinder/customer-defect-trends-ux-s1`) is live against 938 records. Operator eyeball on 2026-09-05 found six follow-ups.

| # | Symptom | Cause (grounded) |
|---|---|---|
| 1 | Bar charts look fat and eat vertical space | `static/charts/bar.mjs` `BAR_H = 8` in a `160×8` viewBox, then `static/components.css` `.bar-svg, .lead-svg { width: 100%; height: auto }`. On an ~800px plot the rendered height is `8/160 * width ≈ 40px`. |
| 2 | Jira href is `http://localhost:4320/browse/BCDA-11157` | `issueDetail.mjs` `jiraUrlFor` returns `/browse/<KEY>` when `jiraBrowseBase` is empty. `serve.mjs` line 80 passes only `runtime.jiraBrowseBase` and never `jiraConfig.baseUrl`, even though `resolveServeJira` already loads `getJiraConfig()` (`JIRA_BASE_URL=https://strategyagile.atlassian.net`). |
| 3 | Bucket-list key does not open Jira in a new tab | `render-drawer.mjs` Key is a `<button data-issue-key>` that opens in-app issue detail. No `target="_blank"`. |
| 4 | Customer ranking looks like one bar; wants Done / not Done | Ranking already draws a yes/no *pair*, but the pair is the page split (Escalated / Regression). `projectRanking` → `splitCounts` only emits `escalated` and `regression` (`scripts/lib/projection/split.mjs`). Live top bar: Bundesagentur 40 = Escalated 6 / not Escalated 34. No `done` split. Corpus: 848 done / 50 new / 40 indeterminate. |
| 5 | Charts overall too large | Trend SVG is `TREND_W=1040` `TREND_H=280` (`static/charts/trend-model.mjs`) with `.trend { width: 100%; height: auto }`. Same height:auto stretch as the bars. |
| 6 | `/overlay` still empty Delivery surface / Capability / RCA | Clerk already prefills from `item.draft` (`static/overlay-state.mjs` `formFromItem`). Production `output/customer-defect-trends/drafts/` has **0 files**. All **938** records are unlabeled. `draft-overlays` prints `SPAWN_MANIFEST:` and stops; `--resume` writes `drafts/<KEY>.json`. The HTTP server does not invent defaults. |
| 7 | Calendar-shaped is fix-in-release; also want generation vs fix | `defectRelease` is Jira **Release** `customfield_10422` (version). Live **Build Number** is `customfield_10044` (string). Example: BCDA-11157 `customfield_10044 = "MicroStrategy ONE June 2026"`. Operator rule: `MicroStrategy ONE June 2025` → calendar token `25.07`. Not captured on the record today. |

Live Jira browse for the reported ticket is `https://strategyagile.atlassian.net/browse/BCDA-11157` (confirmed via `jira issue view`).

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Bar thickness | Keep log/linear *length* scale. Cap rendered bar/lead SVG **height at 6px** (`height: 6px`, not `height: auto`). Do **not** bring back `max-width: 160px`. | Shrink `PLOT_W`. Stacked-segment bars. | One CSS rule + Playwright. |
| Chart scale | Trend `TREND_H` 280 → **168**; `.trend { width: 100%; max-height: 168px }`. Tighter `.chart-row` / `.block` vertical rhythm. | CSS zoom on `.release-stack`. | Constants + CSS + trend tests. |
| Jira browse base | Live `serve` sets `jiraBrowseBase` from `jiraConfig.baseUrl` (`JIRA_BASE_URL`). Tests with no config still get `/browse/<KEY>`. | Hard-code `strategyagile.atlassian.net`. Relative links + `<base>`. | `serve.mjs` + `issueDetail` tests. |
| Bucket Key click | Key is `<a href="{jiraUrl}" target="_blank" rel="noopener noreferrer">`. In-app detail moves to a **Details** control (keeps `data-issue-key` for Playwright). | Key still opens the drawer; only the detail-pane Jira link is external. | `render-drawer.mjs` + spec clicks. |
| Customer ranking split | Customer ranking **ignores** the page Escalated/Regression toggle. Always two bars: **Done** (`statusCategory === 'done'`) and **not Done** (new + indeterminate). Delivery surface / Capability / calendar detail keep the page split. Clicking a side opens that customer’s keys in that status. | Third page-level split. One stacked bar with two segments. | `splitCounts` + `matchesSplit` + `render-rank.mjs`. |
| Overlay empty form | Not a clerk bug. Ship an empty-draft banner. Fill defaults by running `draft-overlays` (batches of 25) → orchestrator dispatch → `--resume`. Do **not** auto-accept. Do **not** add an HTTP draft-dispatch route. | Server-side stub drafts. Auto-accept. | Banner is CSS/copy. 938 drafts are an operator campaign (~38 spawns). |
| Report build on the record | Add raw `reportBuild` string. Schema **`customer-defect-trends-record/v2`**. Parse to a calendar token at **project** time (derived, not stored). | Keep Build Number only on `live/` (like summary). | Schema + refresh of 938; live/ avoids the bump but then charts die when the live file is missing. |
| `MicroStrategy ONE June 2025` → `25.07` | Parser: `YY = year % 100`, `MM = monthIndex + 1`, December wraps to next year `.01`. So January 2025 → `25.02`, June 2025 → `25.07`, December 2025 → `26.01`. Product name is captured but is **not** a chart axis in this plan. | Calendar month (June → `25.06`). | One pure function `parseBuildNumber`. |
| Unparsed builds | Raw string stored. Tokens that do not match `Product Month Year` (e.g. `11.4.1200.01506`, `2021 Update 12`) are **unlabeled** on the generation series; caption shows the unlabeled count. | Force-parse `11.x` / `YY.MM` substrings. | Caption + tests. |
| Generation vs fix chart | Volume-tab chronological trend becomes **two lines on one SVG**: Generated (parsed Build Number) and Fixed (calendar-shaped Defect Release). X is the union of those calendar tokens, oldest → newest. Lead / Regression tabs stay fix-in-release. Detail volume bars stay Defect Release. Click a Generated point → bucket of keys whose parsed build equals that token. | Separate generation section. Grouped bars per month. | `trend-model.mjs` + membership kind `generated`. |

## Assumptions & open questions (required)

- Operator mapping June 2025 → `25.07` is intentional (month+1), not a slip for `25.06`. Locked from the 2026-09-05 request. Live ticket BCDA-10311 has Build Number `MicroStrategy ONE June 2025` and can serve as the parser example.
- `customfield_10044` catalog name is **Build Number** (confirmed against StrategyAgile field metadata). `customfield_10422` remains Defect Release / fix-in-release.
- Overlay drafts are not chart state. Clerk only **reads** `drafts/<KEY>.json`.
- Filling 938 drafts is ~38 overlay-drafter dispatches. That campaign can run in parallel with Stage 4; it does not block the Build Number schema work.
- Customer ranking Done/not Done uses Jira `statusCategory`, same as strip `stillOpen` / lead time.
- CSP `style-src 'self'` still forbids inline `style=`. Chart sizing stays in CSS + SVG attributes.
- Previous UX-fix stages 1–4 stay on `wayfinder/customer-defect-trends-ux-s1` (not yet PR’d). This plan branches from that branch so paper type / calendar tabs are not lost.

## Out of scope (required)

- Auto-accepting overlay drafts onto the Trends record.
- Putting names, summaries, or ServiceNow ids on the durable record.
- Changing Customer Defect Triage `:4319`.
- Product-name as a second chart axis (ONE vs other).
- Re-parsing legacy `11.x` / `2021 Update` Build Number strings onto the calendar axis.
- Replacing the Escalated / Regression page toggle on Delivery surface, Capability, or calendar detail bars.
- Google / CDN fonts; reintroducing `repeat(3, …)` or `max-width: 160px` on bars.

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/customer-defect-trends` — worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-04-87d0fc68`.

This plan starts from **`wayfinder/customer-defect-trends-ux-s1`** (paper UX already on that branch). Stage sub-branches are `wayfinder/customer-defect-trends-charts-s1` … `-s4`. Each is PR’d into the integration branch (or into ux-s1 then that into integration) and closed with `/stage-done`.

Parent stays orchestrator. Each stage is one `implementer` spawn. TDD. Do not mix unrelated dirty worktree files (`.superpowers/sdd/`, inventory JSON, leftover `output/verification/`).

### Stage 1 — Thinner bars, smaller charts, real Jira links

**Milestone:** On `:4320`, bar/lead SVGs render 6px tall; the calendar trend is at most 168px tall; issue-detail and bucket-list Key links are `https://strategyagile.atlassian.net/browse/<KEY>` and open a new tab; in-app issue detail is still reachable via Details.

**Branch:** `wayfinder/customer-defect-trends-charts-s1`

**Files touched:** `static/charts/bar.mjs`, `static/charts/lead-mark.mjs`, `static/charts/trend-model.mjs`, `static/components.css`, `static/trend.css`, `static/render-drawer.mjs`, `static/app.js`, `scripts/lib/http/serve.mjs`, `scripts/lib/http/issueDetail.mjs`, `scripts/lib/http/reads.mjs`, `scripts/lib/customer/membership.mjs` (pass `jiraUrl` onto bucket rows), `scripts/test/http/issueDetail.test.mjs`, `scripts/test/http/server.test.mjs`, `scripts/test/browser/render-drawer.test.mjs`, `scripts/test/browser/render-rank.test.mjs`, `scripts/test/browser/customer-defect-trends.spec.mjs`

**Steps**

1. Red: `issueDetail` with `jiraBrowseBase: 'https://strategyagile.atlassian.net'` → `https://strategyagile.atlassian.net/browse/BCFR-T001`. Missing base still `/browse/KEY`.
2. Green: `createTrendsHttpOptions` sets `jiraBrowseBase: runtime.jiraBrowseBase ?? runtime.jiraConfig?.baseUrl ?? ''`.
3. Red: bucket row HTML contains `<a … target="_blank" rel="noopener noreferrer" href="https://…/browse/KEY">`. `data-issue-key` lives on a Details control, not the Key link.
4. Green: `bucketWithCustomers` / `toRow` attach `jiraUrl` using the same `jiraUrlFor`. `renderDrawer` Key = that href. Playwright that today clicks `[data-bucket-list] [data-issue-key]` switches to Details.
5. Red: `.bar-svg` CSS has `height: 6px` and not `height: auto`. `TREND_H === 168`.
6. Green: CSS + `TREND_H`. Keep `PLOT_W` as the length scale. No `max-width: 160px`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Jira URL | `npx vitest run skills/customer-defect-trends/scripts/test/http/issueDetail.test.mjs skills/customer-defect-trends/scripts/test/http/server.test.mjs` | Exit 0. With base `https://strategyagile.atlassian.net`, `jiraUrl` is that host + `/browse/<KEY>`. Without base, still `/browse/<KEY>`. |
| A2 | Drawer Key | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-drawer.test.mjs` | Exit 0. Key is an `<a target="_blank" rel="noopener noreferrer">`. Details still has `data-issue-key`. |
| A3 | Bar/trend size | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-rank.test.mjs skills/customer-defect-trends/scripts/test/browser/trend.test.mjs` | Exit 0. CSS matches `height:\s*6px` on `.bar-svg`. No `max-width:\s*160px`. `TREND_H` is 168. |
| A4 | Playwright | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` | Exit 0. Details still opens issue detail. Bucket Key is an `a[target="_blank"]`. Fixture may inject `jiraBrowseBase`. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Bar thickness + trend size | `http://127.0.0.1:4320/` at 1440px | Customer / overlay / calendar bars are slim (~6px). Trend does not dominate the fold. Labels still readable. | `docs/handoffs/evidence/customer-defect-trends/charts-s1/charts-scale.png` |
| E2 | Jira new tab | Open a volume bucket, click a Key | New tab to `https://strategyagile.atlassian.net/browse/<KEY>`, not `localhost:4320/browse/…`. Details still opens the drawer. | `docs/handoffs/evidence/customer-defect-trends/charts-s1/jira-link.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Bars render 6px tall | A3, E1 |
| Trend ≤ 168px | A3, E1 |
| Jira URL uses strategyagile host | A1, A2, E2 |
| Key opens a new tab | A2, A4, E2 |
| In-app detail still works | A2, A4, E2 |

### Stage 2 — Customer ranking Done / not Done

**Milestone:** Customer ranking always shows two bars per customer, labeled Done and not Done, using `statusCategory`. Clicking Done lists that customer’s done keys; not Done lists the rest. Delivery surface and Capability rankings still follow the page Escalated/Regression toggle.

**Branch:** `wayfinder/customer-defect-trends-charts-s2`

**Files touched:** `scripts/lib/projection/split.mjs`, `scripts/lib/projection/rank.mjs`, `scripts/lib/projection/membership.mjs`, `scripts/lib/customer/membership.mjs`, `scripts/lib/customer/rank.mjs`, `static/render-rank.mjs`, `static/state.mjs`, `static/app.js`, `scripts/test/projection/split.test.mjs`, `scripts/test/projection/rank.test.mjs`, `scripts/test/projection/membership.test.mjs`, `scripts/test/customer/membership.test.mjs`, `scripts/test/customer/rank.test.mjs`, `scripts/test/browser/render-rank.test.mjs`, `scripts/test/browser/state.test.mjs`, `scripts/test/browser/customer-defect-trends.spec.mjs`

**Steps**

1. Red: `splitCounts` includes `done: { yes, no }` with `yes = statusCategory === 'done'`.
2. Green: extend `split.mjs`. `matchesSplit` treats `{ kind: 'done', side: true/false }` via `statusCategory`, not `record.done`.
3. Red: `renderRank('customer', …)` HTML contains `Done` / `not Done` and does not use Escalated labels even when `state.split === 'escalated'`.
4. Green: customer overlay forces `split = 'done'` in `render-rank.mjs`. `clickFromMark` for `overlay=customer` sends `split: 'done'`.
5. Red: membership for `{ kind: 'rank', overlay: 'customer', slug, split: { kind: 'done', side: true } }` returns only done keys for that identity.
6. Green: `customerBarKeys` + router already pass `split.kind` / `side`. Playwright: customer Done click → bucket statuses are done.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | splitCounts done | `npx vitest run skills/customer-defect-trends/scripts/test/projection/split.test.mjs skills/customer-defect-trends/scripts/test/projection/rank.test.mjs` | Exit 0. Fixture 3 done + 2 not done → `done: { yes: 3, no: 2 }`. Escalated/regression counts unchanged. |
| A2 | Customer membership | `npx vitest run skills/customer-defect-trends/scripts/test/customer/membership.test.mjs skills/customer-defect-trends/scripts/test/projection/membership.test.mjs` | Exit 0. Customer + done/yes returns only `statusCategory === 'done'` for that slug. |
| A3 | Render + Playwright | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-rank.test.mjs` && `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` | Exit 0. Customer block text includes `Done` and `not Done`. Delivery surface block still includes `Escalated` when that split is selected. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Customer ranking | `http://127.0.0.1:4320/` Customer ranking | Each customer has two slim bars, Done and not Done. Toggling Escalated/Regression does **not** relabel those bars. | `docs/handoffs/evidence/customer-defect-trends/charts-s2/customer-done.png` |
| E2 | Bucket from Done | Click a customer Done bar | Bucket keys show Status in a Done category. not Done click shows open/indeterminate. | `docs/handoffs/evidence/customer-defect-trends/charts-s2/customer-done-bucket.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Customer bars are Done / not Done | A1, A3, E1 |
| Page split does not relabel customer bars | A3, E1 |
| Done click filters `statusCategory === 'done'` | A2, E2 |
| Other rankings still use Escalated/Regression | A3, E1 |

### Stage 3 — Overlay empty-draft banner + draft-overlays campaign

**Milestone:** `/overlay` explains that defaults come from `drafts/<KEY>.json` and how to generate them. The clerk still prefills when a draft exists (fixture `BCFR-A001`). Operator campaign for the 938 live keys is started (not required to finish before Stage 4).

**Branch:** `wayfinder/customer-defect-trends-charts-s3`

**Files touched:** `static/overlay-state.mjs`, `static/render-overlay-form.mjs`, `static/overlay.css`, `skills/customer-defect-trends/SKILL.md`, `scripts/test/http/overlay.test.mjs`, `scripts/test/browser/customer-defect-trends.spec.mjs`

**Steps**

1. Red: overlay form with `item.draft == null` and empty overlays contains `[data-draft-missing]` copy that names `draft-overlays` / `--resume`.
2. Green: `render-overlay-form.mjs` banner. Do not invent tokens in the form.
3. SKILL.md Draft overlays section: 938 unlabeled ≈ 38 batches of 25; serve does not write drafts; GET `/` has no accept.
4. Operator (parent, not the implementer): `bash skills/customer-defect-trends/scripts/run.sh draft-overlays` then dispatch `customer-defect-trends-overlay-drafter` per `SPAWN_MANIFEST:`, then `--resume`. Repeat until `drafts/` is populated. This can continue in the background.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Banner | `npx vitest run skills/customer-defect-trends/scripts/test/http/overlay.test.mjs` plus overlay form unit coverage | Exit 0. Payload with `draft: null` renders `data-draft-missing`. Payload with a draft does not. |
| A2 | Prefill still works | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` | Exit 0. Clerk fixture still stamps `BCFR-A001` without typing. |
| A3 | No auto-accept on GET / | `rg -n "overlay-accept\\|Accept overlay" skills/customer-defect-trends/static/index.html skills/customer-defect-trends/static/app.js` | Exit 1 (no match). |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Live overlay without drafts | `http://127.0.0.1:4320/overlay` before the campaign finishes | Banner visible; fields empty; no invented tokens. | `docs/handoffs/evidence/customer-defect-trends/charts-s3/overlay-empty.png` |
| E2 | Overlay with a draft | After `--resume` for one live key, select that key | Delivery surface, Capability, RCA class, gist prefilled. Stamp still human. | `docs/handoffs/evidence/customer-defect-trends/charts-s3/overlay-draft.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Empty draft is explained, not silently blank | A1, E1 |
| Existing draft still prefills | A2, E2 |
| Serve does not auto-accept | A3 |
| Operator path is `draft-overlays` + dispatch + `--resume` | E2, SKILL.md |

### Stage 4 — Build Number + generation vs fix on one chart

**Milestone:** Refresh stores Jira Build Number (`customfield_10044`) as `reportBuild` on record v2. `MicroStrategy ONE June 2025` projects to calendar token `25.07`. Calendar Volume trend plots Generated and Fixed on one SVG. Clicking Generated opens that build’s keys.

**Branch:** `wayfinder/customer-defect-trends-charts-s4`

**Files touched:** `config/jira-source.json`, `scripts/lib/source/fields.mjs`, `scripts/lib/record/schema.mjs`, `scripts/lib/record/snapshot.mjs`, `scripts/lib/series/buildNumber.mjs` (new), `scripts/lib/projection/release.mjs`, `scripts/lib/projection/membership.mjs`, `scripts/lib/projection/project.mjs`, `static/charts/trend-model.mjs`, `static/charts/trend.mjs`, `static/render-release.mjs`, `static/state.mjs`, `static/app.js`, `static/api.js`, `docs/design/customer-defect-trends/structured-layout.md`, `skills/customer-defect-trends/SKILL.md`, mirrored tests under `scripts/test/series/`, `scripts/test/record/`, `scripts/test/source/`, `scripts/test/projection/`, `scripts/test/browser/`

**Steps**

1. Red: `parseBuildNumber('MicroStrategy ONE June 2025')` → `{ product: 'MicroStrategy ONE', calendar: '25.07' }`. `'11.4.1200.01506'` → `{ product: null, calendar: '' }`. December wrap: `'MicroStrategy ONE December 2025'` → `26.01`.
2. Green: `scripts/lib/series/buildNumber.mjs`.
3. Red: `normalizeRecord` requires `reportBuild` string; schemaVersion `customer-defect-trends-record/v2`. Snapshot copies `fields.customfield_10044` as string (empty if missing).
4. Green: schema + snapshot + `jira-source.json` `requiredFields.reportBuild` (`catalogName: Build Number`, `fieldId: customfield_10044`). `recordSearchFields` includes it. Population fixture rows get a Build Number. `FORBIDDEN_RECORD_KEYS` unchanged (no summary).
5. Red: `projectReleases` calendar pack includes per-token `generated` counts from parsed `reportBuild`. Trend Volume model has series keys `generated` and `fixed`.
6. Green: union of calendar Defect Release names and parsed build tokens, sorted with existing `sortCalendarNames`. Unparsed builds increment `generatedUnlabeled`.
7. Red: membership `kind: 'generated'` + `defectRelease` (token) returns keys whose parsed build equals that token.
8. Green: router + `api.js` + click on Generated trend points.
9. After merge: live `refresh` then `project` so 938 records move to v2. Serve already running must be restarted.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Parser | `npx vitest run skills/customer-defect-trends/scripts/test/series/buildNumber.test.mjs` | Exit 0. June 2025 → `25.07`. December 2025 → `26.01`. `11.4.1200.01506` → empty calendar. |
| A2 | Schema + snapshot + JQL fields | `npx vitest run skills/customer-defect-trends/scripts/test/record/schema.test.mjs skills/customer-defect-trends/scripts/test/record/snapshot.test.mjs skills/customer-defect-trends/scripts/test/source/jql.test.mjs skills/customer-defect-trends/scripts/test/source/refresh.test.mjs` | Exit 0. v2 record has `reportBuild`. `customfield_10044` is on the record field list, not the index list. No `summary` on the record. |
| A3 | Projection + membership | `npx vitest run skills/customer-defect-trends/scripts/test/projection/release.test.mjs skills/customer-defect-trends/scripts/test/projection/membership.test.mjs skills/customer-defect-trends/scripts/test/browser/trend.test.mjs` | Exit 0. Volume trend SVG legend includes Generated and Fixed. `kind=generated` bucket is the matching parsed build. |
| A4 | Playwright + isolation | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` && `npx vitest run skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs` | Exit 0. Volume tab trend has two series. Click Generated point opens bucket. Isolation still forbids triage output root. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Dual trend | `http://127.0.0.1:4320/` after live `refresh` + `project`, Calendar Volume tab | One chart, two lines (Generated / Fixed), X labels are `YY.MM`. Tooltip names the series. Lead/Regression tabs still fix-in-release. | `docs/handoffs/evidence/customer-defect-trends/charts-s4/generation-vs-fix.png` |
| E2 | Generated bucket | Click a Generated point (e.g. `25.07`) | Keys whose Build Number parsed to that token. Raw Build Number visible in the bucket (new column or Details field). | `docs/handoffs/evidence/customer-defect-trends/charts-s4/generated-bucket.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `reportBuild` is Jira Build Number on record v2 | A2 |
| June 2025 → `25.07` | A1 |
| Unparsed builds stay off the calendar axis | A1, A3 |
| Volume trend shows generation and fix together | A3, A4, E1 |
| Generated click lists those keys | A3, A4, E2 |
| Names/summaries still off the record | A2 |

---

## Operator notes (not a stage PR)

After Stage 1, restart `serve` so `jiraBrowseBase` is picked up from `.env`.

After Stage 4:

```bash
bash skills/customer-defect-trends/scripts/run.sh refresh
bash skills/customer-defect-trends/scripts/run.sh project
bash skills/customer-defect-trends/scripts/run.sh serve --host 0.0.0.0 --port 4320
```

Overlay defaults for all 938:

```bash
bash skills/customer-defect-trends/scripts/run.sh draft-overlays
# parent: dispatch SPAWN_MANIFEST via customer-defect-trends-overlay-drafter
bash skills/customer-defect-trends/scripts/run.sh draft-overlays --resume
# repeat; ~38 batches of 25
```
