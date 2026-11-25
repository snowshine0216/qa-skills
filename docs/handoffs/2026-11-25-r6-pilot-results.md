# Handoff: R6 pilot, SPEC items 5–7 done; owner judgement and TC-25 next (2026-11-25)

Supersedes [2026-11-25-r6-pilot-bcin-6386-skeleton.md](2026-11-25-r6-pilot-bcin-6386-skeleton.md).

## Active work

- **Goal and scope:** [SPEC-r6-pilot.md](../plans/2026-11-24-formal-coverage-scorecard/SPEC-r6-pilot.md), items 1–7 done.
  Results: [r6-results.md](../plans/2026-11-24-formal-coverage-scorecard/r6-results.md).
- **Branch:** `feat/r6-pilot-bcin-6386-formal` (local, not pushed; `main` merged in by the owner).
- **Plan folder (gitignored):** `output/qa-test-plan/BCIN-6386-formal/` (TC-25 decision added to Assumptions);
  PBT runs under its `pbt/`; PBT record `output/qa-formal/pbt/20261125T031634Z-RPT_BOMBADIL_BCIN6386_20261125/summary.json`.

## Evidence and decisions

- **Item 5 (Bombadil):** counted 10-minute run 2026-11-25T03:16Z: 2,464 clicks, boundary held, verdict lead. INV_ERR
  "An unknown error has occurred" (mostly the D6 react-dnd lead); replay gate not completed (3 valid sessions of 26,
  0 reproduced). **INV_GONE_STAYS_GONE was not effectively checked**: its able-to-fail pass did not break, because
  Bombadil's clicks rarely reach the chip "x". Spec as run: `r6-pbt/spec.as-run-20261125T0316Z.ts`; fixed tracker
  in `r6-pbt/spec.ts` (no 10-minute run yet). Safety: inventory identical, password scan 0/1,052 files.
- **Item 7:** ledger lists `plan-scenario:BCIN-6386-formal:plan` (plan-scenario rows 357 → 385, folders 13 → 14).
  Formal tab checked in Playwright, desktop and mobile, light and dark: `output/playwright/formal-tab/pilot/`.
- **Item 6:** r6-results.md written. The comparison read the old plan, defects BCIN-10864..10936 and PRs #25667/#25675
  only after the freeze.
- **Owner decisions this session:** TC-25 kept, manual only. Create a dedicated report-mode app for the run and
  delete it after. Close this run's leaked Library sessions of the lane account.
- **Tool fix:** `pbtLog.mjs` end clock (test-first; formal suite 119/119).
- **Environment:** all custom applications on tec-l-1183620 were deleted by someone else at about 02:41 and 03:28
  UTC. The lane account is shared and hits the per-project session cap. No app created by this run remains.

## Where to look (for questions in a new session)

| Question about | Read |
|---|---|
| Overall outcome, numbers, owner judgement line | [r6-results.md](../plans/2026-11-24-formal-coverage-scorecard/r6-results.md) |
| Old plan vs pilot in detail (120 arrows by start state, old-only/pilot-only cases, 14 defects, PRs, questions) | [r6-comparison.md](../plans/2026-11-24-formal-coverage-scorecard/r6-comparison.md) |
| What the Bombadil spec checks, and what changed after the run | `r6-pbt/spec.as-run-20261125T0316Z.ts` (as run) vs `r6-pbt/spec.ts` (fixed); header comments list the differences |
| How the run was started | `r6-pbt/run.sh` (login onto /edit, boundary, app id override via `APP=`) |
| The pilot plan itself (cases, Q1–Q10, TC-25 decision) | `output/qa-test-plan/BCIN-6386-formal/test-plan.md`, `briefing.md`, `model/coverage.md` |
| Counted run raw log/trace and triage | `output/qa-test-plan/BCIN-6386-formal/pbt/20261125T031531Z-run/` (run.log, run.bin; `err/` screenshots) |
| Replay gate sessions | `output/qa-test-plan/BCIN-6386-formal/pbt/replay-gate/` (results.jsonl, results-invalid-app-deleted.jsonl, screenshots) |
| Able-to-fail passes (grid mode) | `…/pbt/able-to-fail-*/` (1: 04:11, inert; 4: 04:45 with tracker counters in run.log) |
| Failed starts / smokes | `…/pbt/smoke-*`, `…/pbt/*-run-failed-start`, `*-app-deleted`, `*-consumption-start`, `*-half-rendered` |
| Pre-checks (WebStation option, x removes, direct /edit) | `…/pbt/precheck/`, `…/pbt/precheck-newapp/` (JSON + screenshots) |
| Safety evidence | `…/pbt/inventory-{before,after-copy,after-runs}.txt` (identical after copy vs after runs) |
| Helper scripts used (REST probes, app create/delete, session count/close, replay, Formal-tab check) | `…/pbt/*.mjs` (all read `.env`; no secrets inside) |
| PBT record and scorecard | `output/qa-formal/pbt/20261125T031634Z-RPT_BOMBADIL_BCIN6386_20261125/summary.json`; `output/harness-scorecard/ledger.sqlite`; screenshots `output/playwright/formal-tab/pilot/` |
| Durable tool/environment facts | `drafts/inbox.md` (2026-11-25 entry) |

All `output/` paths are in the primary checkout and gitignored.

## Owner decisions after the results (2026-11-25, later session)

- **Integration direction** ([ADR 0059](../adr/0059-formal-integration-direction.md)): TLA+ is integrated to
  (1) stress-test the spec and plan and (2) widen the test plan; Bombadil is made useful with a fixture catalog and
  model rules as properties, to widen testing scope beyond the plan and find more bugs. Proof-based code verification
  is out; trace validation is the implementation check. Roadmap and gates:
  [integration-plan.md](../plans/2026-11-25-formal-integration/integration-plan.md).
- **Tools built next** (branch `feat/formal-integration`, [SPEC](../plans/2026-11-25-formal-integration/SPEC.md)):
  Formal tab heatmap / rule board / storyboard, `model-walks.mjs`, trace-validation spike. Continue from
  [2026-11-25-formal-integration.md](2026-11-25-formal-integration.md).

## Resume

1. **Owner:** run **TC-25** by hand (Workstation desktop client) and fill the judgement line in r6-results.md.
2. Optional: a 10-minute rerun with `r6-pbt/spec.ts` once the chip "x" can be driven (a custom action with a mouse
   move, or a keyboard path). It needs a report-mode application (an owner-approved shared change) and lane sessions
   that log out.
3. PR only when the owner asks.

**Environment (names only):** `QA_ENV_TEC_L_1183620_LIBRARY_URL`, `QA_LANE_1_*`, `QA_LIBRARY_ADMINISTRATOR_*`,
project `B7CA92F04B9FAE8D941C3E9B7E0CD754`, copy `ED312FBBFC445BD96B043A8B2819371D`.
