# E2 — BCIN-9122 proving halt (generic-v2)

Live run (Documents primary checkout, not this worktree):

`/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9122/runs/20260826T100402Z-87c6a8c1`

Supersedes v1 `20260826T014221Z-de286737`. Stopped at `plan-unconfirmed`. Do **not** `--approve-plan`.

Dashboard (this capture): `http://127.0.0.1:4318/#qa-wdio-author/BCIN-9122/20260826T100402Z-87c6a8c1`

Screenshots:

- [dashboard-bcin-9122-plan-halt.png](./dashboard-bcin-9122-plan-halt.png) — analyze open: one folded `qa-wdio-planner` call (grok-4.6, 569+300 estimated tokens, `$0.01 · estimated`)
- [dashboard-bcin-9122-ledger.png](./dashboard-bcin-9122-ledger.png) — collapsed ledger: A1–A3 closed, A4 plan halted, A5–A11 not-run
- Copies also at `output/playwright/qa-wdio-author-generic-v2/s6-bcin-9122-*.png` on the Documents checkout

## Visibility checklist

| Claim | Observed |
|---|---|
| Env `pq2sm` + Library URL | `https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` |
| Primary user `tqmsuser` | `task.json` / plan / operator request |
| Spec `ReportEditor_sqlView_1.spec.js` | contract `spec_paths` + selected case |
| Case `TC81200_1` | `selected_cases` / `local_command.case_ids` |
| Bindings none | `binding_requirements: []`; plan says **none** (existing constants) |
| No bind halt | no `halt_bind.md`; bind stage `not_run` (plan not approved yet) |
| Halt `plan-unconfirmed` | exit 5; `halt_plan.md`; digest `sha256:06f8541e37d0d6c8e2f3edf4a20182be1a00bc8b13bfbe026a32017351030b45` |
| Analyze complete, later not-run | init/inputs/analyze `closed_clean`; author and later `not_run` |
| Planner folded once | `llm_calls_total: 1`; receipt-attested grok-4.6; token_source `estimated` |
| No password value | argv password empty; `role_env` not stamped with a secret |

Dashboard also flags `qa_plan_final.md` as `missing_required` because the QA plan lives **outside** the run directory. Completeness is `not_yet_evaluated` (run not finalized). That is a projection of an external input, not a bind halt.

`run.json` provenance is the Documents checkout (`version_at_start` 0.17.1.25, `git_sha` `cd30ca9f0`) because `QA_SKILLS_MAIN_ROOT` points there.

Analyze used `WEB_DOSSIER_ROOT` = SNAPSHOT fixture `skills/qa-wdio-author/scripts/test/analyze/fixtures/sql-view-checkout` (not Documents `web-dossier`).

## Halt

```
HALT_REASON: plan-unconfirmed
PHASE: plan
EXPECTED_INPUT: ledger/automation_contract.json
EXPECTED_OUTPUT: --approve-plan whose digest matches PLAN_DIGEST
PLAN_DIGEST: sha256:06f8541e37d0d6c8e2f3edf4a20182be1a00bc8b13bfbe026a32017351030b45
NEXT_ACTION: bash skills/qa-wdio-author/scripts/run.sh BCIN-9122 --approve-plan --resume --run-id 20260826T100402Z-87c6a8c1
```

## Automation plan — BCIN-9122

Feature: `BCIN-9122`
Suite slug: `report-sql-view`
Mode: `refactor`
Status: awaiting `--approve-plan`

`--approve-plan` attests the **canonical contract digest**, not these markdown bytes.

## Environment

| | |
|---|---|
| Env | `pq2sm` — `https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` |
| Primary user | `tqmsuser` |

## Selected cases

| id | spec_path |
|---|---|
| `TC81200_1` | `tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js` |

## Bindings

**none** (existing constants)

## Declared changes

**none**

## Spec paths

- `tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js`

## Config path

`tests/wdio/specs/regression/config/reportEditor/reportSqlView.config.xml`

## Local command

Config: `reportSqlView.config.xml`
Cases: `TC81200_1`

## PR / CI identity

| | |
|---|---|
| Repository | `mstr-kiai/web-dossier` |
| Base | `m2021` |
| Head | `codex/bcin-9122-report-sql-view` |
| Title | `BCIN-9122; keep report SQL View coverage` |
| Config file | `reportSqlView.config.xml` |

## Out of scope

This skill does not create objects or users.
