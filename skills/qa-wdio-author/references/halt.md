# Halt / resume contract

Operator-ask halts use QPO `formatStructuredHalt` (`HALT_REASON:` + `PHASE:` + `NEXT_ACTION:`),
a `phase_halt` step, and `halt_<stage>.md`. Do not add `ASK_MARKERS`. Resume is CLI
`--resume` (plus `--run-id` when two unfinalized runs exist). Exit **5**.

Dashboard classifies the halt when stderr/error text contains `HALT_REASON:` AND `NEXT_ACTION:`.

First persisted `--env` / `--qa-plan` / `--automation-user` / `--ineligible-user` /
`--bind-map` / `--ci-job` wins. A different later value is usage exit **1**. Same value
is idempotent. Confirmation fields are stamped only after validation; an invalid bind
map is **not** stamped.

Pipeline order after inputs: **analyze**, then **plan**, then **bind**. Bind does not
run while plan is still halted. Analyze may pause for planner dispatch (`SPAWN_MANIFEST`);
after the draft is fixed, resume re-dispatches or promotes.

## Stage tokens

| `HALT_REASON` | `PHASE` | When | Resume flags |
|---|---|---|---|
| `inputs-unconfirmed` | `inputs` | Missing or unreadable supplied plan/text, missing automation user or required ineligible user, or frozen source integrity failure. Arbitrary filenames and layouts are accepted. Optional QPO sidecar/closure metadata never rejects usable plan text. Attachment extraction and pasted-plan materialization follow [plan input](plan-input.md). Env does not halt. | `--qa-plan <path>` [`--plan-text <reader-output>`] `--automation-user <name>` [`--ineligible-user <name>`] `--resume` `--run-id <id>` |
| `analysis-unconfirmed` | `analyze` | `ledger/automation_contract.draft.json` failed validation after the bounded planner retry. Planner re-dispatch happens on `--resume` once the draft is fixed (or a new attempt is allowed). Planning gaps (including zero automatable cases) are reported here without an executable contract; see [plan input](plan-input.md). | `--resume` `--run-id <id>` |
| `plan-unconfirmed` | `plan` | Analyze completed. `work/automation_plan.md` is a human projection of `ledger/automation_contract.json`. Waiting for `--approve-plan` whose digest matches `PLAN_DIGEST` of the canonical **contract** (not the markdown bytes). Mutating the contract JSON invalidates a previous approval; rewriting the markdown projection does not. `--plan-feedback FEEDBACK_FILE` revises and re-enters analyze; it never approves. `--approve-plan` and `--plan-feedback` are mutually exclusive. | `--approve-plan` `--plan-feedback` `--resume` `--run-id <id>` |
| `bind-unconfirmed` | `bind` | Plan approved and `binding_requirements` is non-empty; `--bind-map` is missing, unreadable, or invalid (schema / extra keys / `password`/`username`/`token`). Packed: missing and invalid share this reason. Invalid does **not** stamp first-wins and does not write `bind_map.json`. The halt skeleton lists **contract-declared keys only**. When `binding_requirements` is empty, bind is skipped (`not_applicable`) with no map and no halt. | `--bind-map <path>` `--resume` `--run-id <id>` |
| `ci-job-unconfirmed` | `ci_job` | `--ci-job` missing **or** the named leaf fails must-match (not a leaf, wrong `scriptPath`, stored ConfigFile / Branch / tcList, or a stored Tester that is not the automation user while an authored spec still reads the run credentials; a tracked shared Jenkinsfile resets Tester every run, so pin the users in a `tests/wdio/constants/` module or pick a job whose stored Tester is the automation user). Stored ConfigFile must equal the contract `ci.config_file` (config path relative to the Jenkinsfile config root, e.g. `customapp/X.config.xml`) at confirm time; a prior pipeline run may have rewritten stored ConfigFile (CustomApp is one example). Missing name and checklist-fail pack the same token. Invalid does **not** stamp first-wins. Job lookup 404 is this halt, not exit 3. | `--ci-job <name-or-token>` `--resume` `--run-id <id>` |

Packed: one halt per stage, listing every missing or invalid field. Password is never a
flag and must never appear as a value in halt files, traces, `task.json`, `bind_map.json`,
`ci_trigger.json`, or `run.json`. `halt_ci_job.md` may say stored TestURL / Password are **not** compared; the stored
Tester is compared only as the pinned-users rule above.

`--approve-plan` or `--plan-feedback` before the plan halt is usage exit **1**, not an operator-ask. Feedback revises; it never satisfies `PLAN_DIGEST`. `--plan-feedback` after `author` (or any later stage) has started is also usage exit **1**: the worktree, PR and CI build already follow the approved contract, so revise through `--supersede-run <id>`.

`local_run` and `ci_run` do not halt (exit 3 on red). CI-red does not finalize.
