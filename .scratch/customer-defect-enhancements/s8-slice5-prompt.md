# Slice 5 — clerk packet, Playwright A2, SKILL/layout, E1

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s8`
You are an implementer. TDD. Do not commit. Do not bump VERSION/CHANGELOG. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not start a production refresh. Do not write campaign records. Playwright output must go to the s8 evidence root below.

Read first:
- `.scratch/customer-defect-enhancements/s8-contract.md` §§6–7 and E1
- `static/render-overlay-panels.mjs`, `overlay-form.mjs`, `evidence/summary.mjs`
- `scripts/test/browser/customer-defect-trends.spec.mjs`, `journeys.mjs`, `fixture-server.mjs`, `clerk-server.mjs`
- `skills/customer-defect-trends/SKILL.md`
- `docs/design/customer-defect-trends/structured-layout.md`

## Clerk remaining

Extend `evidenceSummary` with `failedGate`, `sourceVersion`, `testedIdentity`, `deliveredIdentity`, `nextAction` as the contract. Render on the evidence packet (`data-failed-gate`, `data-source-version`, `data-tested-identity`, `data-delivered-identity`, `data-next-action`). Keep exact-test-not-run copy. Keep blind audit hiding RCA. Keep paused refresh banner.

Extend clerk fixture so one item has those fields. Add/extend `scripts/test/browser/render-overlay-form.test.mjs` (or a small overlay-panels test) and a Playwright clerk test.

Do not grow `overlay.css` (233). Add `overlay-evidence.css` if needed.

## Playwright A2

Set capture via `PLAYWRIGHT_JSON_OUTPUT_FILE` so `journeys.mjs` CAPTURE_DIR is:

`/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s8/`

Also pass `--output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s8/test-results`.

Add tests (keep existing ones passing):

- manager desktop 1440: health visible; metrics table; withheld not shown as 0; click a metric → denominator **and** numerator member lists; findings association wording; prevention card with unmet conditions and “Automatic release clearance: no”; calendar policy caption visible; **shared volume scale** (`data-trend-axis="count"` when both volume metrics on)
- manager mobile 390: same regions visible, no clip (`assertNoClip`), keys unclipped if a drawer opens
- clerk: failed gate / next action / identities visible; existing blind + correction + paused refresh still pass
- snapshot pin: manager and overlay queue share the fixture snapshotId if the fixture server supplies `current`
- existing `majority-labeled standing page at 1440` heading assertions: keep Delivery surface as first **main** h2; update `toHaveLength` to include new main sections after RCA (metrics, findings, prevention). Do not insert those before Delivery surface.

Explicit screenshots (at least):
- `manager-desktop-quantitative.png`
- `manager-mobile-quantitative.png`
- `manager-denominator-drawer.png`
- `manager-prevention.png`
- `clerk-next-action.png`
- plus existing captures still written into the s8 directory when this spec runs with the env above

Update `journeys.mjs` default CAPTURE_DIR fallback from `s5` to the s8 path only if that is still the unused default; prefer env-driven path.

## SKILL.md + layout

SKILL.md: one short paragraph that manager/clerk/drawers/export pin the same snapshot; quantitative metrics, investigation, and prevention recommendations (trial/expand/revise/retire with unmet conditions and costs) are on `/`; no automatic release clearance; calendar series that compare ticket counts share one scale; shadow-migrate/cutover/rollback exist and do not invent legacy hashes.

structured-layout.md: list new static files, `http/{investigation,prevention,diskReaders}.mjs` if present, `prevention/recommend.mjs`, `projection/{health,quantitative}.mjs`, `migration/`, and snapshot `migration/events.jsonl` if slice 4 added it.

Document CLI verbs in SKILL.md Verbs table: `shadow-migrate`, `cutover`, `rollback`.

## E1

Screenshots from the Playwright run **are** E1. Do not invent a separate markdown that duplicates them. Ensure the s8 directory contains desktop and mobile manager + clerk captures.

## Verify

```bash
npx vitest run \
  skills/customer-defect-trends/scripts/test/browser/render-overlay-form.test.mjs \
  skills/customer-defect-trends/scripts/test/evidence/summary.test.mjs

PLAYWRIGHT_JSON_OUTPUT_FILE=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s8/results.json \
npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs \
  --project=chromium --workers=1 \
  --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s8/test-results
```

If `summary.test.mjs` does not exist, add it or fold summary assertions into the overlay test. Playwright must exit 0.

When done, print: files created/changed, vitest + Playwright summaries, screenshot paths, any deviation.
