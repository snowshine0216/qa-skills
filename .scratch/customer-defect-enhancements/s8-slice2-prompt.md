# Slice 2 — manager quantitative UI, health, findings, denominator drawers, shared count scale

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s8`
You are an implementer. TDD. Do not commit. Do not bump VERSION/CHANGELOG. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not write production campaign output. Do not add prevention recommendation cards (slice 3). Do not add CLI verbs. Do not edit SKILL.md. Do not run the Playwright spec file (slice 5 owns it).

Read first:
- `.scratch/customer-defect-enhancements/s8-contract.md` §§2, 3, 6
- `static/{theme.css,components.css,app.js,api.js,state.mjs,render-shell.mjs,render-drawer.mjs,render-strip.mjs}`
- `static/charts/trend-model.mjs` and `scripts/test/browser/trend.test.mjs`
- `scripts/test/browser/fixture-server.mjs`
- slice 1 modules: `projection/health.mjs`, `projection/quantitative.mjs`, `http/investigation.mjs`, `http/metrics.mjs`

Create:
- `static/render-health.mjs`
- `static/render-metrics.mjs`
- `static/render-findings.mjs`
- `static/render-members.mjs`
- `static/manager-events.mjs` (extract click/tooltip handlers from `app.js` so `app.js` stays < 200 lines)
- `static/metrics.css` (do not grow `components.css` past 200; it is already 203)
- browser unit tests: `scripts/test/browser/render-health.test.mjs`, `render-metrics.test.mjs`, `render-findings.test.mjs`, `render-members.test.mjs`; extend `trend.test.mjs`, `render-drawer.test.mjs`, `state.test.mjs`

Extend:
- `static/index.html` — link `metrics.css`
- `static/render-shell.mjs` — accept `health`, `metrics`, `findings` HTML; keep existing rank/calendar/rca order; put health in the **header after strip** (not a new main h2 before Delivery surface); put metrics and findings sections in **main after rca**
- `static/render-drawer.mjs` — member-list view for numerator/denominator ids (not only defect keys)
- `static/state.mjs` — drawer kinds: existing bucket/issue plus `members` / `finding`
- `static/api.js` — `loadMetrics`, `loadMetric`, `loadInvestigation`, `loadInvestigationFamily`
- `static/app.js` — wire paint + clicks; stay < 200 lines via `manager-events.mjs`
- `static/charts/trend-model.mjs` — **shared count scale** when both volume metrics are visible
- `scripts/test/browser/fixture-server.mjs` — inject in-memory metrics/investigation readers and health/quantitative fields on the manager projection
- existing `trend.test.mjs` dual-axis cases **must be rewritten** to the shared scale (this is required, not a regression)

Aesthetic: match night-shift foundry ledger (`theme.css` variables, Source Serif 4 / Source Sans 3 / IBM Plex Mono). No Inter, no purple gradients, no new font CDN.

## Shared count scale (blocking)

Today `volumeModel` uses two independent maxima (`niceMax(12)` vs `niceMax(43)`), which equalizes different magnitudes. Plan §9 / v2 S25: use a **common count scale** when comparing ticket magnitudes.

When both `generated` and `fixed` are visible:
- `axes` is **one** left axis `{ key: 'count', side: 'left', label: 'Tickets', max: niceMax(max of all visible volume values) }`
- both series plot against that max
- series labels stay `Report-build` and `Release assignment` so denominators remain labeled
- lead-time tab is unchanged (days, not tickets)

Update `trend.test.mjs` cases:
- `'sets dual-axis maxima...'` → shared max `niceMax(43)` for both series; `axes.length === 1`
- `'renders both volume axes...'` → one `data-trend-axis="count"` with that max; `cy` for 12 uses `plotY(12, niceMax(43))`; `cy` for 43 uses `plotY(43, niceMax(43))`
- tooltip `plotY(43, niceMax(43))` for fixed-all still holds if shared max is niceMax(43)

Single-metric volume still uses one axis keyed by that metric.

## Health / metrics / findings renderers

`renderHealth(health)`:
- `data-health` region
- snapshot id, review revision, refresh status, lastSuccessfulRefreshAt, source failures (or “none”)
- calendar policy caption from `health.calendarPolicyCaption`
- proposed vs accepted/conflicted if `decisions` passed in
- unknown/withheld visible; no invented zeros

`renderMetrics(metrics)`:
- table `data-metrics` with metricId, status, value or `withheld`/`unknown` + reason, numeratorCount, denominatorCount
- withheld value is not rendered as `0`
- each row is a button `data-metric-id` to open the members drawer

`renderFindings(findings)`:
- `data-findings`
- claimKind, nEligible, riskDifference, riskRatio, uncertainty interval or `not-estimable`
- no word `caused` / `causal` as a claim
- row button `data-family-id`

`renderMembers({ metricId, numeratorIds, denominatorIds })`:
- two lists labeled Numerator and Denominator
- ids only (change/family ids allowed; no customer names)

Drawer: when `drawer.kind === 'members'`, render members; when `drawer.kind === 'finding'`, render investigation summary (claimKind, uncertainty, counterexample ids) without names.

## Fixture server

Inject a small in-memory analytics bundle so `/api/manager` includes `health` + `analytics`/`findings` and `/api/metrics` + `/api/investigation` work. Reuse golden metric ids (`test-customer-defect-ratio`) and a withheld metric. Include one association finding with a Wilson interval and one `not-estimable` sparse finding.

Do not plant INC/SN in those payloads.

## Tests

- health caption includes the policy-change sentence from `CALENDAR_POLICY_CAPTION`
- withheld metric shows reason, not `0`
- members drawer lists denominator ids as well as numerator ids
- findings copy has `association` and not `caused`
- existing drawer key tests still pass
- shared scale tests above
- `app.js` and new modules < 200 lines

## Verify

```bash
npx vitest run \
  skills/customer-defect-trends/scripts/test/browser/render-health.test.mjs \
  skills/customer-defect-trends/scripts/test/browser/render-metrics.test.mjs \
  skills/customer-defect-trends/scripts/test/browser/render-findings.test.mjs \
  skills/customer-defect-trends/scripts/test/browser/render-members.test.mjs \
  skills/customer-defect-trends/scripts/test/browser/render-drawer.test.mjs \
  skills/customer-defect-trends/scripts/test/browser/render-release.test.mjs \
  skills/customer-defect-trends/scripts/test/browser/trend.test.mjs \
  skills/customer-defect-trends/scripts/test/browser/state.test.mjs
```

Must exit 0.

When done, print: files created/changed, command output summary, any deviation from the contract.
