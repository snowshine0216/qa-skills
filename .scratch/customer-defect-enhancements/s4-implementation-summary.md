# Stage 4 implementation summary

Every active defect now gets a digest-bound current assessment. Manager, clerk, drawer, and export readers expose one effective decision state. Automatic acceptance is implemented as policy machinery only — it cannot fire without a separately approved, unexpired authorization, and none is enabled. No production campaign refresh. Unrelated `docs/handoffs/evidence/qpo-clarification/` dirt was left unstaged.

Branch: `codex/customer-defect-enhancements-s4`

## Files

New `scripts/lib/classification/` (schema, confidence, digest, evidenceFacts, evidenceRules, assessmentValidate, assess, batch, effectiveDecision, readerState, loadSidecars, assessmentTask, spawn) with mirrored `scripts/test/classification/`.

New `scripts/lib/review/` (schema, family, sampling, bounds, qualification, adjudication, authorization, withdrawal, metrics, events) with mirrored `scripts/test/review/`.

Refresh: `evidenceWrite.mjs`, `assess.mjs`; start/resume/status/store integrate evidence sidecars + terminal assessments; optional assessment SPAWN_MANIFEST.

Readers: projection/http/export decorate records with `decision`; conflicted values stay labeled but are excluded from verified aggregates; proposed drafts still fill manager charts.

Clerk: evidence packet, per-field review, blind audit, conflict panel, paused-refresh banner, POST `/api/overlay/review`, `reviews/events.jsonl`. Overlay accept remains human (`positive-unchanged` recorded).

Agents: `customer-defect-trends-assessment-drafter` in `.github/agents`, `.claude/agents`, `.codex/agents`.

SKILL.md and structured-layout.md updated. Auto-accept not enabled.

## Acceptance IDs in tests

- RCA-01–06 evidence gates, digest, batch, effective decision
- REV-01–06 sampling, qualification, authorization, adjudication
- QNT-10 family leakage, Bonferroni/all-K, unresolved/eligibility non-success, CDA batch not an audit sample
- REF-01, REF-07, REF-08, REF-10 assessment lifecycle; existing REF-05/06/09/11/12 still pass

## Commands (parent-verified this close)

```bash
npx vitest run skills/customer-defect-trends/scripts/test
# A1: 111 files, 694 tests, exit 0

npm run test:isolation
# A2: isolation gate PASSED, 12 suites, exit 0

PLAYWRIGHT_JSON_OUTPUT_FILE=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s4/results.json \
npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s4/test-results
# A3: 38 passed, exit 0
```

Full `npm test` (four repo gates) was not run in this close; run it before `/stage-done`.

## E1

`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s4/audit-packet.md`

Playwright captures: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s4/`

Exact-test-not-run copy is distinct from coverage absence. Unknown stays unknown. Conflict shows prior/candidate. Paused refresh banner is visible. Blind audit hides RCA until judgment.

## Not in this stage

- Production refresh or automatic-acceptance authorization
- Live serve wiring of probability-sampled `blind` flags (clerk fixture injects them)
- Quantitative cohorts (Stage 5)
- Prevention (Stage 7)
- Manager quantitative experience / shadow migration (Stage 8)
