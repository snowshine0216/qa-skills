# Plan: Calendar types + overlay bucket identity

## Context (required)

Customer Defect Trends on `:4320` already has Calendar-shaped Defect Release as a **three-tab** block (Volume / Fix lead time / Regression) plus a page-wide Escalated-vs-not / Regression-vs-not split. Live corpus: **938 records, 938 drafts, 0 stamped RCA**. `project` applies drafts, so the manager mix and overlay rankings look labeled (RCA unlabeled 0.5%; `missed-test` 394). Bucket GET does not.

Live probes just now:

| Click | Mix / bar count | `GET /api/manager/bucket` rows |
|---|---|---|
| RCA `missed-test` | 394 | **0** |
| Delivery surface `Library-Dashboard` | 522 | **0** |
| Capability `export` | 130 | **0** |
| Volume `25.10` | 17 | 17 |
| Generated `25.10` | 88 | 88 |
| Lead time `25.10` | 17 Done | 17 |
| Customer ranking | 40 | 39 (Done split) |

Empty lists are **not** a slug bug. `writeManagerProjection` feeds `applyDrafts(records, drafts)` into charts (`scripts/lib/projection/write.mjs:54`). `createReadHandlers.bucket` membership-filters raw `listRecords()` (`scripts/lib/http/reads.mjs:32-38`). Every unlabeled record still has `rcaClass: null`, `deliverySurface: []`, `capability: []`. Overlay-backed clicks (RCA, Delivery surface, Capability) therefore open an empty tbody. Volume / generated / lead / customer already return rows. Playwright’s RCA test only asserts the drawer header, not keys, and the browser fixture **stamps** overlays onto records, so it never caught this.

Calendar charts today vs this request:

- Volume **trend** already plots Generated (reportBuild calendar, +2 month shift) vs Fixed (`defectRelease` volume, open+Done) on dual axes, but maxima are **hardcoded 150 / 50** (`static/charts/trend-model.mjs:47-50`).
- Volume **bars** are still Escalated-yes / Escalated-no of assigned volume. Generated is not on the bar row. Right-hand `n` is assigned volume only.
- Lead **trend** is not-Escalated median+p75 plus Escalated median dots. No All, no Escalated p75, no Regression lead.
- Lead **detail** follows the page split (yes vs no), not a type overlay.
- Third tab is Regression count. Requested model drops that tab and treats Regression as a **type** inside Volume and Lead.

RCA `missed-test` vs `no-test` (ticket 07, operator accepted, do not collapse to CDA):

| Token | Meaning | Test attention |
|---|---|---|
| `missed-test` | A suite **existed**; this case was not in it (wrong shape, missing permutation, stale oracle). | Extend or fix an existing test. |
| `no-test` | This behavior **had no coverage**. | Add a test. |

Live split is 394 vs 9. Precedence already prefers `missed-test` over `no-test`. Mix and clerk currently render the raw slug, which is why the pair looks like duplicates.

Base: current worktree `wayfinder/customer-defect-trends-charts-s4` (generated trend already in tree). Integration branch stays `wayfinder/customer-defect-trends`. After approval, copy this plan to `plans/2026-09-06-customer-defect-trends-calendar-types.md`.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Empty overlay buckets | Bucket + Issue detail membership use the **same** `applyDrafts(records, drafts)` set as `project`. Drafts still never write `records/*.json`. | Keep stamp-only buckets (charts lie). Snapshot draft keys into `manager.json` (duplicates identity). | One handler + tests. Reverting restores the live empty lists. |
| Calendar tabs | **Two** tabs: Volume, Fix lead time. Drop the Regression tab. Regression rate stays a caption on Volume when the Regression type is visible. | Keep three tabs. Put types only on lead. | Render + Playwright tab assertions. |
| Types inside each tab | Multi-select chips **All / Escalated / Regression**. Default **all three on**. Clicking one chip in isolation (turn the others off) filters to that type. At least one chip must stay on. Types are **grouped series, never stacked** (Escalated ∩ Regression is nonempty). | Exclusive radio. Default All only. Keep page-split yes/no pairs on calendar. | `state.mjs` + trend-model. Page split remains for ranking + RCA mix only. |
| Volume metrics | Second chip row **Generated / Fixed**, default both on. **Fixed = current Defect Release assignment (open+Done)**, same as today’s `bucket.volume`, not Done-only. Generated = parsed `reportBuild` calendar token (already). Dual-axis when both metrics are on; maxima from `niceMax` of visible values, **not** 150/50. | Treat Fixed as `nDone`. Single axis. | Series mapping in `trend-model.mjs` + bar row. |
| Lead series | For each **visible type**, plot **median (solid) + p75 (dashed)** on the trend, and one range+tick mark (median tick, p75 bar, `median / p75` numbers) on the detail row. All uses `bucket.leadTime`. Escalated / Regression use `splits.*.yes.leadTime`. | Median only on the trend; numbers in a table. Dual marks as today’s yes/no pair. | `toTrendRows` + `lead-mark.mjs`. |
| Dense 3×2 volume | Allow up to 6 trend lines (3 type colors × Generated solid / Fixed dashed) and up to 6 grouped bars per release. Full-width row already exists. | Force one metric when more than one type is on. Small multiples. | CSS + chip disable rules. |
| RCA `no-test` | **Keep the stored token.** Mix + clerk **display** `No coverage`. `missed-test` displays `Missed existing test`. One-line mix caption. Spawn-task text gets the two definitions so later drafts stop collapsing into `missed-test`. | Merge into `test-gap`. Rename the stored token (migrate 938 drafts). | Labels module + copy. Token rename is a schema + draft rewrite. |

## Assumptions & open questions (required)

- Overlay-backed empty drawers (RCA / Delivery surface / Capability) are the “all sections empty” report. Volume / generated / lead / customer already return rows; S1 still covers those overlay ranks so a labeled bar never opens an empty list.
- Page-level “Escalated vs not / Regression vs not” stays for ranking and RCA mix columns. Calendar ignores it and uses its own type chips.
- Generated type filter uses the same Escalated / Regression flags on the **generated** members (reportBuild token), not the assigned-release members. Projection must add `generatedSplits` next to the existing scalar `generated`.
- Lead time stays Done-only; waiting is not subtracted (`LEAD_TIME_CAPTION` unchanged).
- Click-through identity: a Generated+Escalated mark is `kind=generated` + `split=escalated` + `side=yes`. A Fixed+All mark is `kind=volume` with no split. A Lead+Regression mark is `kind=leadTime` + `split=regression` + `side=yes`. Membership already understands those kinds; S1 only adds drafts.
- Not regenerating the 938 drafts in this plan. Spawn-task definition text is for the next `draft-overlays` run.
- `GET /` still must not contain `overlay-accept` / `Accept overlay`. Names/summaries stay off the Trends record.

Open questions (non-blocking; defaults above): none that halt S1. If Fixed should mean Done-only instead of assignment volume, say so before S2.

## Out of scope (required)

- Standing Defect Release section on `/`.
- Merging or renaming stored RCA tokens; CDA `product-code` collapse.
- Auto-stamping drafts onto records.
- Page-level customer filter or customer-as-split.
- Changing `:4319`, the Fix lead time clock, or the Build Number +2-month calendar mapping.
- Re-running `draft-overlays` for 938 keys.
- Unrelated dirty paths (`.superpowers/sdd/`, `output/verification/`, inventory JSON).

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/customer-defect-trends` — worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-04-87d0fc68`.
Stage sub-branches: `wayfinder/customer-defect-trends-calendar-s1`, `…-calendar-s2`. Each is PR’d into the integration branch and closed with `/stage-done`. Parent stays orchestrator; each stage is one `implementer` spawn (TDD). On Grok the child inherits this session’s model.

### Stage 1 — Overlay buckets match the charts; RCA labels

**Milestone:** Clicking an RCA class, Delivery surface bar, or Capability bar whose mix/ranking count is N opens a bucket list of N keys (draft-filled until stamp). Mix shows `Missed existing test` and `No coverage` with a caption that states the extend-vs-add split. Stored tokens stay `missed-test` / `no-test`.

**Branch:** `wayfinder/customer-defect-trends-calendar-s1`

**Files touched:** `scripts/lib/http/reads.mjs`, `scripts/lib/http/serve.mjs`, `scripts/lib/http/issueDetail.mjs`, `scripts/lib/overlay/rcaLabels.mjs` (new), `scripts/lib/overlay/spawnTask.mjs`, `static/render-rca.mjs`, `static/render-overlay-form.mjs`, `scripts/test/http/server.test.mjs`, `scripts/test/http/issueDetail.test.mjs`, `scripts/test/overlay/rcaLabels.test.mjs` (new), `scripts/test/browser/customer-defect-trends.spec.mjs`, `SKILL.md`, `CONTEXT.md`

**Implementation notes**

- `createReadHandlers` takes `listDrafts`. `bucket` and `issue` run `applyDrafts(records, drafts)` (issue: merge the matching draft onto that one record). `serve.mjs` `diskReaders` already can call `listDrafts` from `draftSchema.mjs`.
- Do not persist drafts. `write.test.mjs` contract stays: record JSON `rcaClass` remains null until stamp.
- RCA Playwright must plant **unlabeled records + drafts** (not stamped overlays) and assert `[data-bucket-row]` count ≥ 1 and the gist on Issue detail is the draft gist.
- Display map (token unchanged): `missed-test` → `Missed existing test`; `no-test` → `No coverage`; others stay readable slugs or short labels (`Spec gap`, …). Caption: “Missed existing test = a suite existed and this case was not in it (extend or fix). No coverage = no suite existed (add a test).”
- Clerk `<option>` uses the same labels; `value` stays the token.
- Spawn task: add the two definitions next to `## RCA class values` so the next draft run can separate them. Do not dispatch 938 drafts in this stage.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Draft-filled RCA/rank bucket | `npx vitest run skills/customer-defect-trends/scripts/test/http/server.test.mjs` | Exit 0. New cases: unlabeled record + draft `rcaClass: missed-test` → `GET /api/manager/bucket?kind=rca&rcaClass=missed-test` returns that key; record file still `rcaClass: null`. Same for `kind=rank&overlay=deliverySurface`. |
| A2 | Issue detail uses draft overlay until stamp | `npx vitest run skills/customer-defect-trends/scripts/test/http/issueDetail.test.mjs` | Exit 0. Draft gist/class appear on `GET /api/issue/:key`; record JSON unchanged. |
| A3 | Labels + caption | `npx vitest run skills/customer-defect-trends/scripts/test/overlay/rcaLabels.test.mjs skills/customer-defect-trends/scripts/test/browser/render-rca.test.mjs` | Exit 0. Mix HTML contains `Missed existing test`, `No coverage`, and the caption; `data-rca-class` remains `missed-test` / `no-test`. |
| A4 | Playwright overlay click has rows | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium -g "RCA class"` | Exit 0. Click `missed-test` with draft-only fixture → `[data-bucket-list] [data-bucket-row]` count ≥ 1. |
| A5 | Isolation | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs` | Exit 0. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | RCA mix click | `http://127.0.0.1:4320/` after restart `serve` against the live 938. Click **Missed existing test**. | Drawer lists on the order of ~394 keys, not an empty table. Gist on Details is the draft sentence. | `docs/handoffs/evidence/customer-defect-trends/calendar-s1/rca-missed-test.png` |
| E2 | Overlay ranking click | Same page. Click Delivery surface **Library-Dashboard** Escalated or not-Escalated bar. | Drawer has keys; not empty. | `docs/handoffs/evidence/customer-defect-trends/calendar-s1/rank-library-dashboard.png` |
| E3 | RCA copy | RCA mix heading + first two rows + clerk RCA `<select>` | Caption explains extend vs add. Clerk options show `Missed existing test` / `No coverage`. Tokens unchanged in the DOM `value` / `data-rca-class`. | `docs/handoffs/evidence/customer-defect-trends/calendar-s1/rca-labels.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Overlay bucket keys match draft-filled mix/ranking | A1, A4, E1, E2 |
| Records stay unlabeled until stamp | A1, A2 |
| Issue detail gist follows the draft until stamp | A2, E1 |
| Display labels, stored tokens unchanged | A3, E3 |
| `missed-test` ≠ `no-test` (no merge) | A3, E3 |

### Stage 2 — Two calendar tabs, three types, generated on volume bars

**Milestone:** Calendar-shaped Defect Release has only Volume and Fix lead time tabs. Each tab has All / Escalated / Regression chips (all on, or one). Volume shows Generated and Fixed as both trend series and bar pairs, with data-driven dual axes. Lead shows median and p75 for every visible type. The Regression tab is gone.

**Branch:** `wayfinder/customer-defect-trends-calendar-s2`

**Files touched:** `scripts/lib/projection/release.mjs`, `scripts/test/projection/release.test.mjs`, `static/state.mjs`, `static/app.js`, `static/render-release.mjs`, `static/release-controls.mjs` (new; tabs + type chips + volume-metric chips), `static/charts/trend-model.mjs`, `static/charts/trend.mjs`, `static/charts/lead-mark.mjs`, `static/charts/bar.mjs` (only if grouped-bar helper is required), `static/components.css`, `scripts/test/browser/render-release.test.mjs`, `scripts/test/browser/trend.test.mjs`, `scripts/test/browser/customer-defect-trends.spec.mjs`, `SKILL.md`, `docs/design/customer-defect-trends/structured-layout.md` (layout list if a new static module is added)

**Implementation notes**

- Projection: keep scalar `generated`. Add `generatedSplits: { escalated: { yes, no }, regression: { yes, no } }` counted from records whose parsed `reportBuild` calendar equals the bucket name. Tests: the September-2025 generated-only `25.10` case still has `volume: 0`, `generated: 2`, and splits that sum to 2.
- `toTrendRows` must expose All / Escalated / Regression for both generated and assigned volume, and All / Escalated / Regression median+p75 (use `bucket.leadTime` for All — it is already projected and unused by the UI).
- `trendModel(rows, tab, { types, volumeMetrics })`:
  - Volume: one series per visible `(type × metric)`. Generated solid / Fixed dashed; three type tones. Dual axis iff both metrics are on; `niceMax` per axis from visible values.
  - Lead: two series per visible type (median solid, p75 dashed). No dots-only Escalated-only recipe. No `regression` tab branch.
- Volume **detail**: per release, grouped marks — for each visible type, Generated count and/or Fixed (`volume`) count. Right-hand summary: `gen {n} · fixed {n}`. Click uses the mark’s kind+type. Do not stack types.
- Lead **detail**: per release, one `leadMarkButton` per visible type (label All / Escalated / Regression, numbers `median / p75`). Empty type → `n=0 Done` gap, aligned.
- State: `chartTab: 'volume' | 'lead'` (drop `'regression'`). `releaseTypes: ['all','escalated','regression']`. `volumeMetrics: ['generated','fixed']`. Chip clicks toggle membership with a floor of one selected.
- Page split (`render-shell` Escalated vs not) does **not** feed calendar render. Ranking + RCA mix still use it.
- Drop hardcoded 150/50. Replace the trend.test.mjs case that pins those constants.
- Caption: tabs switch trend + detail; chips filter types (and on Volume, Generated vs Fixed). Unlabeled builds line unchanged.
- Keep modules ≤ 200 lines: pull chips out of `render-release.mjs` into `release-controls.mjs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Generated splits + existing calendar window | `npx vitest run skills/customer-defect-trends/scripts/test/projection/release.test.mjs` | Exit 0. Tracked names still `25.10`–`26.10`. Generated-only month: `volume: 0`, `generated > 0`, `generatedSplits` sides sum to `generated`. |
| A2 | Two tabs, type chips, no Regression tab | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-release.test.mjs skills/customer-defect-trends/scripts/test/browser/trend.test.mjs` | Exit 0. HTML has `data-chart-tab="volume"` and `lead` only. Type chips `all` / `escalated` / `regression`. Volume detail contains Generated and Fixed marks. Lead model series include All + Escalated + Regression median and p75. Axes max is `niceMax` of data, not 150/50. `data-chart-tab="regression"` absent. |
| A3 | Playwright calendar + clicks | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` | Exit 0. Two calendar tabs. Default all three type chips `aria-pressed="true"`. Volume trend has Generated and Fixed. Click Generated point → bucket `kind=generated`. Click Fixed bar → `kind=volume`. Isolate Escalated chip → no All/Regression series. Lead tab shows median and p75 numbers for All. No “Regression” chart tab. Desktop 1440 and 390px. |
| A4 | Isolation | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs` | Exit 0. |
| A5 | No Standing copy | `rg -n "Standing Defect Release" skills/customer-defect-trends/static; rg -n "data-chart-tab=\\"regression\\"" skills/customer-defect-trends/static` | Both exit 1 (no match). |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Volume, all types, both metrics | `http://127.0.0.1:4320/` Calendar-shaped. Volume tab. | Trend: Generated and Fixed, dual axis that fits live generated (~88 on 25.10), not clipped at 50. Bar row for 25.10 shows Generated **88** and Fixed **17**. Three type series distinguishable. | `docs/handoffs/evidence/customer-defect-trends/calendar-s2/volume-all.png` |
| E2 | Volume filtered to Escalated | Turn off All and Regression chips. | Only Escalated Generated/Fixed remain. 25.10 Escalated volume matches the old Escalated-yes bar (~2), not 17. | `docs/handoffs/evidence/customer-defect-trends/calendar-s2/volume-escalated.png` |
| E3 | Lead, all types | Fix lead time tab, all three chips on. | Each type has a median tick + p75 bar and `median / p75` numbers. All is not the Escalated-no series. Regression has its own mark (may be `n=0 Done` on some months). | `docs/handoffs/evidence/customer-defect-trends/calendar-s2/lead-all.png` |
| E4 | Mobile | Same page at 390px width. | Tabs + chips wrap; trend still local-scrolls; bar labels not clipped. | `docs/handoffs/evidence/customer-defect-trends/calendar-s2/mobile.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Only Volume and Fix lead time tabs | A2, A3, A5, E1 |
| All / Escalated / Regression on one chart or filtered to one | A2, A3, E1, E2, E3 |
| Volume bars show generated **and** assigned (Fixed) per release | A2, A3, E1 |
| Generated vs Fixed togglable | A2, A3, E2 |
| Lead shows All + Escalated + Regression, each with median and p75 | A2, A3, E3 |
| Dual-axis maxima follow data | A2, E1 |
| Click-through kinds still open the matching bucket | A3 |
| Standing still absent | A5 |

## RCA copy (for the operator, not a third stage)

Do **not** merge `no-test` into `missed-test`. They answer different test-planning questions:

- **Missed existing test** (`missed-test`): we already tested this area; this permutation / oracle / shape was missing. Action = extend or fix a test that exists.
- **No coverage** (`no-test`): nothing in the suite claimed this behavior. Action = add a test.

If both could apply, precedence already picks `missed-test`. Live 394 vs 9 is a real (if draft-skewed) split; merging would hide it. Stage 1 only changes the **label** and the spawn-task definitions. Token rename would force a 938-draft rewrite for no extra manager value.
