# Handoff: formal coverage, measured and scalable: R6 pilot next (2026-11-24)

Supersedes [2026-11-24-formal-coverage-base-model.md](2026-11-24-formal-coverage-base-model.md).

## State

- Branch `feat/qa-formal-coverage-r6` (local, not pushed). Work folder:
  [../plans/2026-11-24-formal-coverage-scorecard/](../plans/2026-11-24-formal-coverage-scorecard/capability-map.md):
  the capability map and five specs, all owner-approved on 2026-11-24, plus [plan.md](../plans/2026-11-24-formal-coverage-scorecard/plan.md)
  and [todo.md](../plans/2026-11-24-formal-coverage-scorecard/todo.md).
- **Done:**
  - `base-registry`: the base is in `skills/qa-test-plan/references/models/report-editor/`, with `registry.json`
    and `backlog.md` (BG-1..15).
  - `formal-records`: TLC `run.json`, `formal/runs.jsonl` and `coverage.json`, the Results table check,
    able-to-fail, and `pbt-summary.mjs`. The D6 history is imported to `output/qa-formal/pbt/`.
  - `plan-stage-trace`: `skills/qa-test-plan/scripts/stage.mjs` and the run cost split by step.
  - `scorecard-formal-tab`: built and checked on fixtures; screenshots in
    `output/playwright/formal-tab/fixtures/`.
- **Next: `r6-pilot`** ([SPEC-r6-pilot.md](../plans/2026-11-24-formal-coverage-scorecard/SPEC-r6-pilot.md)). After it:
  - check the tab on the pilot's real data (desktop and mobile Playwright);
  - write `r6-results.md`;
  - a PR, when the owner asks for one.

## Start the pilot (owner)

`qa-test-plan` is owner-invoked only (`disable-model-invocation`). Start a **new session** so the pilot's cost is
not mixed with this build session's context. Work from a checkout of this branch, so the skill text and tools match
it. Type:

```text
/qa-test-plan BCIN-6386-formal
Pilot R6 per docs/plans/2026-11-24-formal-coverage-scorecard/SPEC-r6-pilot.md: the feature is BCIN-6386; do not
read output/qa-test-plan/BCIN-6386/ before your skeleton freeze; run the stage trace at every step; do the
behavior-model step on the report-editor base.
```

The agent then:
1. runs `feature-dir.mjs`, the stamp and the stage trace (`node skills/qa-test-plan/scripts/stage.mjs`);
2. does skeleton steps 1–9, with step 6 on the base;
3. adds `BG-n` rows for any base gap;
4. stops at `Status: skeleton` and asks for your review minutes.

**The Bombadil run** goes after the skeleton, in the same session or the next one:
- resolve SPEC Q1 first (which environment has the BCIN-6386 option);
- copy a Tutorial report into `QA_LANE_1`'s My Reports;
- run 10 minutes with the D6 spec plus the feature rule;
- triage each violation and put any user-visible one through the 2-of-3 replay gate;
- then `node skills/qa-test-plan/scripts/pbt-summary.mjs <run-dir> --surface report-editor --target <copy> --feature-key BCIN-6386 --triage ... --replay ...`.

Then:
1. `bash skills/harness-scorecard/scripts/run.sh collect`, and `read skills --dry-run` (compare with
   `output/qa-formal-spike/2026-11-24/r6/scorecard-baseline.json`: 357 `plan-scenario` rows, 13 plan folders).
2. `run.sh serve`, then the Formal verification tab.

## Open items

- **D6 onsets:** the recount gives 7 (M2) and 12 (M3) error onsets, where
  [measure/results.md](../plans/2026-11-24-formal-coverage-base-model/measure/results.md) says 6 and 8. Clicks,
  verdicts and replay match. Decide which count stands, and correct whichever is wrong.
- **B3 able-to-fail:** B3 alone cannot pass able-to-fail; its only feature rule, `INV_DE_CONSUME`, is always true on
  the base. The `with-model` fixture gained a sourced rule.
- **Base run exit code:** the base run exits 1 by design (INV_ASK and INV_NOLOSS break: BG-10, BG-11).
- **Old `BCIN-6386` plan cost:** it shows in the side by side only when its session's single stamped run is that
  plan. Its AI time reads "not recorded".
- **Charts in deuteranopia:** two colour pairs that never share a bar are less distinct (funnel: states vs to Q in
  light; PBT dark: clicks vs real). The PBT screenshots were not retaken after the last palette change.
- **Base-model questions carried from the earlier handoff:** they are now backlog rows (BG-1..15).

## Environment (names only)

`QA_ENV_TEC_L_1183620_LIBRARY_URL`, project `B7CA92F04B9FAE8D941C3E9B7E0CD754`, lane `QA_LANE_1`. Node REST to this
host needs `node --use-system-ca`. Tools: Bombadil v0.8.0 (`~/.local/bin/bombadil`), TLC and Java via mise, the
statechart skill.
