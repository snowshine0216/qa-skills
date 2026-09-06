# Plan: Customer Defect Trends UX fixes

## Context (required)

Stages 1–5 of Customer Defect Trends shipped on `:4320`. The operator then used the live corpus (938 records) and asked for a fix pass. The previous cheap prototype — `.scratch/customer-defect-trends/prototypes/11-cheap-manager-view.html` — already had the readable chart geometry. Production drifted from it.

**Ticket 11 vs production (the drift this plan reverses):**

| Surface | Ticket 11 prototype | Production today |
|---|---|---|
| Release charts | `.release-grid` is a **single column** (volume, then lead time, then regression, each full width) | `skills/customer-defect-trends/static/components.css` line 92: `grid-template-columns: repeat(3, minmax(0, 1fr))` |
| Bar width | `%` of the remaining row | `charts/bar.mjs` `PLOT_W = 160` plus `max-width: 160px` on `.bar-svg` |
| Type | Iowan Old Style + Avenir Next on paper | Big Shoulders Display + Red Hat Text on dark foundry |
| Customer labels | n/a (no customer axis yet) | comma-split wreckage: top bar is `}` (551), then `Inc. -` (55) |
| Bucket list | key + release + flags, **no summary** (ticket 10) | same; operator can no longer live with that |
| Overlay | not in ticket 11 | hopper grows the page; clerk must scroll to the bottom to pick a key, then back to the top to stamp; no status, no customer, no summary, no drafts on disk (`drafts/` is empty) |

Live customer field shape (redacted): `{Name} - <id>` and `{Name, Inc.} - <id>`, often semicolon-joined. `parse.mjs` splits on `[,\n]` *before* brace matching, so commas inside `{Pfizer, Inc.}` and the closing `}` become their own “customers”.

Overlay `formFromItem` already prefills from `item.draft` (`static/overlay-state.mjs`), but `draft-overlays` was never run on the 938, and one spawn per key cannot fill them.

Throwaway review prototype: `.scratch/customer-defect-trends/prototypes/12-ux-fixes/` on `http://127.0.0.1:4321/`. **Locked 2026-09-05:** variant **A** with B’s chronological lead-time trend, C’s Volume / Fix lead time / Regression tabs on Calendar-shaped Defect Release, and **no Standing Defect Release section**. Implementation copies that page exactly (layout, type, chart geometry, overlay chrome, field order). No second design pass in the stage PRs.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Chart geometry source of truth | Locked **A hybrid**: paper/type from A; Calendar-shaped tabs switch the chronological trend **and** the detail chart (Volume / Fix lead time / Regression). Trend has axis values/labels and click-to-tooltip. RCA mix clicks open the bucket list. **No Standing section on `/`**. Drop 3-column grid and 160px cap. | Keep standing. Trend only on lead tab. Hover-only tooltip. | Restyling CSS + Playwright. |
| Customer display name | Text **inside `{…}`**, trailing ` - <id>` stripped; comma/newline fallback only when the field has no braces; drop junk tokens (`}`, `{`, `Inc. -`, `LLC -`). | Keep comma-split and post-filter junk. | Parser + `live/customer-index.json` rebuild (`refresh`). Charts follow. |
| Customer bar scale | `log10(count + 1)` mapped onto the **full row width** (prototype A). Linear after the parse fix is still sparse (top ~54 vs 1). | Linear once braces are fixed. | One function in `static/charts/bar.mjs` plus a caption. |
| Fonts | Restore ticket 11 pairing via **self-hosted OFL substitutes** (Iowan is Apple-only): Source Serif 4 display + Source Sans 3 body + IBM Plex Mono keys. No Google fonts (ticket 11 dropped them; CSP + screenshot hangs). | Keep Big Shoulders / Red Hat. Use system Iowan/Avenir stacks without self-hosting. | `@font-face` files under `static/fonts/` + `theme.css`. |
| Summary / status / customer on lists | New `live/issue-preview.json` written at `refresh` (`key`, `summary`, `status` name, `customers`). **Still forbidden on the Trends record** (`FORBIDDEN_RECORD_KEYS` keeps `summary`). Bucket list and overlay queue join this file. | Fetch Jira per bucket/overlay row (N+1). Put summary on the record (violates ticket 09/10). | Schema bump of a live file is cheap. Putting summary on the record is a spec reversal. |
| Overlay chrome | Prototype clerk: `height: calc(100vh - masthead)`; queue rail and work pane **each** `overflow: auto`. Ticket row shows key, summary, customer, latest status. Group-by-customer toggle (default on). | Virtualize 938 rows. Separate overlay pages for list vs stamp. | CSS + `render-overlay-queue.mjs`. |
| LLM defaults | `draft-overlays` batches **25 keys per spawn** (JSON array of drafts). Overlay always prefills Delivery surface, Capability, RCA class, gist. Clerk stamps with one click. Model prefers a starter token over `[]`. | Keep 1 spawn/key (938 dispatches). Auto-accept drafts onto the record (forbidden: overlay accept is human). | Spawn task + drafter agent + `--resume` writer. |
| Judger feedback | On stamp, if the form ≠ draft (or the clerk typed a note), append `output/customer-defect-trends/judger-feedback/<key>-<iso>.json`. Next `draft-overlays` injects the last 12 examples into the task. | Fine-tune a model. Ignore corrections. | Feedback is append-only JSON; dropping it from the prompt is one function. |

## Assumptions & open questions (required)

- Prototype **A hybrid is locked** (operator 2026-09-05): B’s trend + C’s calendar tabs, no Standing section. Chart geometry, overlay split-pane, and field order are not renegotiated in code review.
- Customer names and summaries appear on **live UI only** (preview index, overlay GET, bucket list). They never land in `records/*.json`.
- Latest status is Jira `fields.status.name` (e.g. `Waiting for customer`), not `statusCategory`. Copied onto the preview index at refresh; overlay GET may refresh it when opening an item.
- 938 drafts are generated by orchestrator dispatch of batched manifests, not by the HTTP server. The clerk page only **reads** `drafts/<KEY>.json`.
- Lead-time values like `0.000189` days vs a `371` day spike are a separate clock question. This plan makes the series readable (stack/full width). It does not change `leadTimeDays`.
- Standing Defect Release stays in the projection for now; Stage 2 only stops rendering it. Dropping it from `manager.json` is a follow-up.

## Out of scope (required)

- Auto-accepting overlays onto the Trends record.
- Putting names, summaries, or ServiceNow ids on the durable record.
- Customer-as-split or page-level customer filter (plan review comment `a` on 2026-09-04 still holds).
- Changing `:4319` Customer Defect Triage.
- Shipping `.scratch/customer-defect-trends/prototypes/` as the app.
- Google / CDN fonts.
- Replacing the closed RCA class list.

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/customer-defect-trends` — worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-04-87d0fc68`.
Stage sub-branches are `wayfinder/customer-defect-trends-ux-s1`, `…-ux-s2`, `…-ux-s3`, `…-ux-s4`. Each is PR'd into the integration branch and closed with `/stage-done`.

**Prototype lock:** every stage copies the approved variant of `.scratch/customer-defect-trends/prototypes/12-ux-fixes/`. If a PR restyles away from that variant, it fails the stage.

### Stage 1 — Brace names, log ranking, type, full-width bars

**Milestone:** Customer ranking labels are the `{…}` display names (no `}` / `Inc. -` bars); bars use log scale across the full row; page type is the prototype A OFL pairing; `refresh` writes `live/issue-preview.json`.

**Branch:** `wayfinder/customer-defect-trends-ux-s1`

**Files touched:** `scripts/lib/customer/parse.mjs`, `scripts/test/customer/parse.test.mjs`, `scripts/lib/source/refresh.mjs`, `scripts/lib/source/fields.mjs`, `scripts/lib/http/issueDetail.mjs`, `static/charts/bar.mjs`, `static/render-rank.mjs`, `static/theme.css`, `static/components.css`, `static/fonts/*`, `scripts/test/customer/*`, `scripts/test/browser/*`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Brace parser | `npx vitest run skills/customer-defect-trends/scripts/test/customer/parse.test.mjs` | Exit 0. `{Acme Fixture Co} - INC999` → `['Acme Fixture Co']`. `{Acme Fixture Co, Inc.} - INC999` stays one name. `{A} - INC1;{B} - INC2` → two names. Junk `}` / `Inc. -` dropped. |
| A2 | Preview file | `npx vitest run skills/customer-defect-trends/scripts/test/source/refresh.test.mjs skills/customer-defect-trends/scripts/test/customer/index.test.mjs` | Exit 0. Refresh writes preview entries with `summary` + `status` and still no `summary` on the Trends record. |
| A3 | Log scale | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-rank.test.mjs` | Exit 0. Customer bar width is log-mapped; SVG width is the row, not 160. |
| A4 | Isolation + fonts | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs` | Exit 0. New woff2 files are OFL and referenced from `theme.css`. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Customer ranking | `http://127.0.0.1:4320/` after `refresh` + `project` | Top labels are company names, not `}` or `Inc. -`. Small counts still show a visible bar. Type matches prototype A. | `docs/handoffs/evidence/customer-defect-trends/ux-s1/customer-ranking.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `{…}` is the customer label | A1, E1 |
| Log full-width bars | A3, E1 |
| Prototype A type | A4, E1 |
| Preview index, not the record | A2 |

### Stage 2 — Tabbed calendar, chronological trend, bucket summary, no Standing

**Milestone:** `/` Calendar-shaped Defect Release tabs switch the chronological trend (axes + click tooltip) and the matching detail chart. RCA mix clicks open the bucket list. Standing Defect Release is not rendered. Bucket list shows Summary, Customer, and Status from the preview index.

**Branch:** `wayfinder/customer-defect-trends-ux-s2`

**Files touched:** `static/components.css`, `static/app.js`, `static/state.mjs`, `static/render-release.mjs`, `static/render-shell.mjs`, `static/charts/*`, `static/render-drawer.mjs`, `scripts/lib/projection/membership.mjs`, `scripts/lib/customer/membership.mjs`, `scripts/lib/http/reads.mjs`, `scripts/test/browser/*`, `scripts/test/projection/membership.test.mjs`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | No 3-column grid; no Standing heading | `rg -n "repeat\\(3" skills/customer-defect-trends/static/components.css; rg -n "Standing Defect Release" skills/customer-defect-trends/static` | First rg exit 1 (no match). Second rg exit 1 (no Standing copy in static). |
| A2 | Playwright calendar + drawer | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` | Exit 0. Tablist Volume / Fix lead time / Regression. Trend SVG has Y-axis tick text and X-axis release labels. Clicking a trend point shows a tooltip. Clicking an RCA class opens the bucket list. No “Standing Defect Release”. |
| A3 | Membership join | `npx vitest run skills/customer-defect-trends/scripts/test/customer/membership.test.mjs skills/customer-defect-trends/scripts/test/http/issueDetail.test.mjs` | Exit 0. Bucket rows include `summary`, `status`, `customers` from the preview; record JSON still has no `summary` key. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Calendar section | `http://127.0.0.1:4320/` scroll to Calendar-shaped | Trend line is readable oldest→newest. Tabs are full width. Standing section is absent. | `docs/handoffs/evidence/customer-defect-trends/ux-s2/calendar-lead.png` |
| E2 | Bucket list | Click a volume bar | Summary text is visible without opening Issue detail. Customer column uses brace names. | `docs/handoffs/evidence/customer-defect-trends/ux-s2/bucket-summary.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Chronological trend follows the selected tab | A2, E1 |
| Trend has axis values/labels and click tooltip | A2, E1 |
| Volume / Lead / Regression tabs, full width | A1, A2, E1 |
| RCA mix click opens bucket list | A2, E2 |
| Standing Defect Release not on `/` | A1, A2, E1 |
| Bucket list shows summary + customer + status | A2, A3, E2 |

### Stage 3 — Overlay clerk: independent scroll, status, group-by

**Milestone:** `/overlay` queue and work pane scroll independently. Each ticket shows summary, latest status, and customer. Group-by-customer toggle works. Opening an item still shows comments **and** status.

**Branch:** `wayfinder/customer-defect-trends-ux-s3`

**Files touched:** `static/overlay.css`, `static/overlay-app.js`, `static/overlay-state.mjs`, `static/render-overlay-queue.mjs`, `static/render-overlay-form.mjs`, `static/render-overlay-shell.mjs`, `scripts/lib/http/overlayReads.mjs`, `scripts/lib/overlay/queue.mjs`, `scripts/lib/overlay/spawn.mjs` (status on item GET), `scripts/test/http/overlay.test.mjs`, `scripts/test/browser/*`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Queue payload | `npx vitest run skills/customer-defect-trends/scripts/test/http/overlay.test.mjs skills/customer-defect-trends/scripts/test/http/overlayState.test.mjs` | Exit 0. Queue items include `summary`, `status`, `customers`. Item GET includes `status` next to comments. |
| A2 | Playwright clerk | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` | Exit 0. `.clerk` / `.queue-rail` overflow independently. Group-by toggle renders a customer heading. Clicking a lower ticket does not require scrolling the work pane away. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Overlay hopper | `http://127.0.0.1:4320/overlay` | Left list scrolls; stamp form stays put. Rows show summary + status + customer. Group by customer clusters keys. | `docs/handoffs/evidence/customer-defect-trends/ux-s3/overlay-scroll.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Independent scrolling panes | A2, E1 |
| Status + summary + customer on the ticket | A1, E1 |
| Group by customer | A2, E1 |

### Stage 4 — LLM defaults + judger feedback

**Milestone:** `draft-overlays` emits batched spawns (25 keys). `--resume` writes a draft per key. Overlay prefills every field from the draft so Stamp is one click. Stamping a changed form writes a judger-feedback example that the next draft task includes.

**Branch:** `wayfinder/customer-defect-trends-ux-s4`

**Files touched:** `scripts/lib/overlay/spawn.mjs`, `scripts/lib/overlay/spawnTask.mjs`, `scripts/lib/overlay/draftSchema.mjs`, `.claude/agents/customer-defect-trends-overlay-drafter.agent.md`, `.github/agents/customer-defect-trends-overlay-drafter.agent.md`, `static/overlay-app.js`, `static/overlay-state.mjs`, `static/render-overlay-form.mjs`, `scripts/lib/http/writes.mjs`, `scripts/test/overlay/spawn.test.mjs`, `scripts/test/http/overlay.test.mjs`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Batched manifest | `npx vitest run skills/customer-defect-trends/scripts/test/overlay/spawn.test.mjs` | Exit 0. Without `--key`, request count is `ceil(unlabeled/25)` not unlabeled. Each task lists multiple keys. `--resume` writes one `drafts/<KEY>.json` per key. Stub path still works with `TEST_SPAWN_OUTPUT_MODE=materialize`. |
| A2 | Prefill + feedback | `npx vitest run skills/customer-defect-trends/scripts/test/http/overlayState.test.mjs skills/customer-defect-trends/scripts/test/overlay/accept.test.mjs` | Exit 0. Form is fully filled from draft. Stamp with an edited capability writes `judger-feedback/`. Next `buildOverlayDraftTask` includes that example. Unedited stamp writes no feedback row. |
| A3 | Playwright stamp | `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium` | Exit 0. Fixture draft visible in Delivery surface / Capability / RCA without typing. Stamp overlay succeeds. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Prefill + correction | `http://127.0.0.1:4320/overlay` on a drafted key | All four fields filled. Stamp as-is records. Changing RCA class + a one-line note writes feedback that a second draft task prompt contains. | `docs/handoffs/evidence/customer-defect-trends/ux-s4/stamp-prefill.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Batched drafts for the unlabeled set | A1 |
| Overlay is stamp-ready from the draft | A2, A3, E1 |
| Corrections feed the next judger prompt | A2, E1 |

---

## Prototype lock (implementers)

1. Open `.scratch/customer-defect-trends/prototypes/12-ux-fixes/` at `?variant=A`.
2. Copy **locked A hybrid**: paper/Iowan pairing, log customer ranking, brace names, Calendar tabs switch the chronological trend (axes + click tooltip) and the detail chart, RCA mix opens the bucket list, **no Standing Defect Release**, overlay split-pane and stamp field order.
3. Do not reintroduce `repeat(3, …)` on `.release-grid`.
4. Do not cap bars at 160px.
5. Do not comma-split inside `{…}`.
6. Do not add overlay-accept chrome to `GET /`.
7. Do not render a Standing Defect Release section.
