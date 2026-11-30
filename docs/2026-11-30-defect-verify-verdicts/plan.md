# Plan: defect-verify verdicts (SPEC.md in this folder)

There are two independent tracks. Each track owns its own files, so they can run in parallel. Each slice runs RED → GREEN
→ commit, and each commit stages only that track's paths.

## Track A: defect-verify (skills/defect-verify, lib/teams, .claude/.github/.codex agents)

- [ ] A1 Fallback toggle (V2): `fallbackEnabledOf(env)` in triage.mjs; with the toggle off, triage puts the run in
  `wait`; the JSON has `fallbackEnabled`; the blocked guard text; SKILL Auto batch steps 2/5; the agent prompt has
  FALLBACK_SLOT only when on.
  Verify: `npx vitest run skills/defect-verify/scripts/test/verify`.
- [ ] A2 Not-testable verdict (V3): verdict.mjs label; notTestableGuard.mjs; taskMetrics NOT_TESTABLE + category fact;
  traceGaps; queue filter in query.mjs; cli usage. Verify: the same tests, plus a subprocess smoke for apply --dry-run.
- [ ] A3 Awaiting owner + notify-owners (V4): apply.json `awaiting_owner`; context facts; a pure card template in
  lib/teams/templates; the notify verb with deps; env toggle; SKILL docs; version 3.7.0.
  Verify: the tests, plus `notify-owners --dry-run` on a temp run dir.

## Track B: harness-scorecard (skills/harness-scorecard, docs/2026-11-14-claim-ledger/METRICS-CATALOG.md)

- [ ] B1 Reader + settle (V1.4): the not-testable verify kind and AI_LABELS; awaiting-owner / owner-rejected in
  defectLists.mjs.
- [ ] B2 Metrics (V1.5): the decided/fallback population; a new verify.not-testable entry in the catalog; precision
  pending/miss.
- [ ] B3 UI (V1.1–1.3): verdict chips + legend + mix strip + Next step column in fnDefectVerify.js and defectVerify.mjs.
  Verify: `run.sh --self-test`, vitest, and Playwright desktop and mobile screenshots under output/playwright/.

## Final

- [ ] The full `npm test`; a reviewer pass over the whole diff.
