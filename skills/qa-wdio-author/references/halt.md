# Halt / resume contract

Operator-ask halts use QPO `formatStructuredHalt` (`HALT_REASON:` + `PHASE:` + `NEXT_ACTION:`),
a `phase_halt` step, and `halt_<stage>.md`. Do not add `ASK_MARKERS`. Resume is CLI
`--resume` (plus `--run-id` when two unfinalized runs exist). Exit **5**.

Dashboard classifies the halt when stderr/error text contains `HALT_REASON:` AND `NEXT_ACTION:`.

First persisted `--env` / `--qa-plan` / `--automation-user` / `--ineligible-user` /
`--bind-map` / `--ci-job` wins. A different later value is usage exit **1**. Same value
is idempotent. Confirmation fields are stamped only after validation; an invalid bind
map is **not** stamped.

## Stage tokens

| `HALT_REASON` | `PHASE` | When | Resume flags |
|---|---|---|---|
| `inputs-unconfirmed` | `inputs` | `--qa-plan` missing, unreadable, or basename ≠ `qa_plan_final.md`; `--automation-user` missing; `--ineligible-user` missing when the QA plan has in-scope Library P0/P1 privilege-hide (scenario-26). Env does not halt (default `u6btx`). `--ineligible-user` is ignored when the detector is false. | `--qa-plan <path>` `--automation-user <name>` [`--ineligible-user <name>`] `--resume` `--run-id <id>` |
| `bind-unconfirmed` | `bind` | `--bind-map` missing, unreadable, or invalid (schema / extra keys / `password`/`username`/`token`). Packed: missing and invalid share this reason. Invalid does **not** stamp first-wins and does not write `bind_map.json`. | `--bind-map <path>` `--resume` `--run-id <id>` |
| `plan-unconfirmed` | `plan` | Bind confirmed; `automation_plan.md` written. Waiting for `--approve-plan` whose digest matches `PLAN_DIGEST` of those UTF-8 bytes. A rewrite invalidates a previous approval. | `--approve-plan` `--resume` `--run-id <id>` |
| `ci-job-unconfirmed` | `ci_job` | `--ci-job` missing **or** the named leaf fails must-match (not a leaf, wrong `scriptPath`, stored ConfigFile / Branch / tcList). Stored ConfigFile must be `ItemInfo_Description.config.xml` at confirm time; a prior pipeline run on that leaf may have reset it to CustomApp. Missing name and checklist-fail pack the same token. Invalid does **not** stamp first-wins. Job lookup 404 is this halt, not exit 3. | `--ci-job <name-or-token>` `--resume` `--run-id <id>` |

Packed: one halt per stage, listing every missing or invalid field. Password is never a
flag and must never appear as a value in halt files, traces, `task.json`, `bind_map.json`,
`ci_trigger.json`, or `run.json`. `halt_ci_job.md` may say stored Tester / TestURL /
Password are **not** compared.

`--approve-plan` before the plan halt is usage exit **1**, not an operator-ask.

`local_run` and `ci_run` do not halt (exit 3 on red). CI-red does not finalize.
