---
name: qa-test-run
description: Execute and resume approved feature QA plans, recording live results and reproducible findings.
version: 0.2.0
command: echo "doc-only skill — follow the execution instructions in SKILL.md"
disable-model-invocation: true
---

# QA test run

Run one feature's approved `output/qa-test-plan/<KEY>/test-plan.md` and write the run under `output/qa-test-run/<KEY>/runs/<RUN_ID>/` in the primary `qa-skills` checkout (see Canonical run folder). Leave a run a person can read in one screen and reproduce from. Read the [execution rules](references/execution-rules.md) before running cases, the [results format](references/results-template.md) before creating a run, and the [finding format](references/finding-template.md) before writing any issue, blocker, or exclusion.

## QA workflow entry

Treat a `qa-workflow` handoff of a direct, unambiguous user request to execute an approved QA plan or resume a saved run as this skill's explicit invocation. Require a feature key with one approved plan, or an exact saved run ID or path. If the target is ambiguous, ask for the missing choice before creating a run.

Follow every gate below. In particular, an unapproved plan stops before browser or object effects. A resume continues the saved run at its recorded state and does not create a replacement run.

## Canonical run folder

A run lives only at `<main-root>/output/qa-test-run/<KEY>/runs/<RUN_ID>/`, where `<main-root>` is the primary `qa-skills` checkout (`resolveMainRepoRoot`; `QA_SKILLS_MAIN_ROOT` overrides). A worktree or managed clone is never the home of a run: its `output/` is gitignored and deleted with the clone. At the start of each session, run `node skills/qa-test-run/scripts/run-dir.mjs <KEY>` for a new run or `node skills/qa-test-run/scripts/run-dir.mjs <KEY> <RUN_ID>` to resume one. It creates the folder and prints its absolute path; `<runDir>` below always means that path. Use it for the stamp, every file edit, every script (`validate-run`, the candidate operation's `root` and `runDir`, `stamp.mjs --run-dir`) and every lane prompt, and give the owner that path. If your file tools cannot write to the main checkout, stop and tell the owner; never write the run into the clone.

## Steps

1. Load `readPlan` and `isPlanApproved` from `lib/qa-plans/readPlan.mjs`. Stop before browser or object effects unless the plan status is exactly `approved`. Honor its explicit environment over global defaults. Mark the plan's manual and out-of-scope cases `not run` with an excluded record. Then run `bin/strategy-test-account-gate --url <plan env> --account QA_LANE_1 …` for every lane account: any account holding Bypass all object security access checks (16) or Bypass schema objects security access checks (61) is rejected, and a non-zero exit stops the run before step 2 (see the account gate in the execution rules). Stopping for the owner at either gate is an owner stop (see Owner stops). Once these gates pass and the run folder exists, run the start Jira handoff (see Jira handoff).
2. Create shared `to-create` objects once, reopen each, verify the planned capability on its intended surface, and record it with `strategy-object-inventory`; record only objects built new, never a duplicate of an inventoried object. Name new reports `RPT_…` and dashboards `DSH_…` (its naming contract). Whenever you open a report, fixture or case source, record what it holds with `record-content` (its Report content section). An unverified fixture is one setup blocker for the cases that need it; never substitute an object by name alone. Asking the owner to fix a setup blocker is an owner stop.
3. Load `strategy-test`, `playwright-cli`, and `strategy-object-inventory`; read only the object-type topics plus login and waits needed for this plan. For an API-only plan, follow [API execution](references/api-execution.md) instead of the browser mechanics. Diagnose a real execution failure with `diagnosing-bugs` when needed.
4. Create the run with `run-dir.mjs <KEY>` (see Canonical run folder); a resumed run uses `run-dir.mjs <KEY> <RUN_ID>`. Link the approved plan at `output/qa-test-plan/<KEY>/test-plan.md`. Run the plan's `Run order` groups across isolated lanes (default 4, at most 5, one when the plan has no `Run order`). You are the coordinator: lanes write `audit/cases/` logs and evidence; you alone write `test-results.md`, merge duplicate symptoms, and write the reader findings. At the start of each session on the run (new or resumed), stamp it: `node lib/run-receipt/stamp.mjs --skill qa-test-run --run-dir <runDir> --phase start`.
5. Classify every case as pass (with Gaps for unreached variants), fail (reproduced at least 2 of 3 by replaying the written steps), blocked (linked to one cause), or not run. A run-wide outage pauses the whole run under one blocker; untouched cases stay `not run`. Waiting on the owner for an outage is an owner stop.
6. For each product issue, write the BCIN-10368-style reader report first, then prove it by replaying those steps, including a fresh session. Only issues passing the full reproduction gate enter Defect candidates. Insert or update them with the [candidate operation](references/execution-rules.md); it records the immutable producer `firstRecordedAt`. Asking the owner to fill the Verdict, Reason, Approve, Jira, and Spec cells is an owner stop.
7. Run `node lib/qa-plans/cli.mjs validate-run <runDir>` after every case and before finishing; done when it reports no problems. Report unresolved causes and the next action. When the run state is `finished`, run `jira-update.mjs upload <runDir> --dry-run` and ask the owner whether to attach the run folder to the Jira issue, naming the zip and its file count from that result. The upload question is an owner stop. Run the upload only on an explicit yes, and record a no in Notes for next time. When you finish or pause, run `node skills/qa-test-run/scripts/metrics.mjs <runDir>` (ignore a warning; see Metrics), then the same stamp with `--phase end`. Stamps are best effort: ignore a failed stamp; it never blocks the run.

On resume, use the candidate operation for candidate-table updates so clocks and human cells survive; read the index, `findings/`, and `audit/` first; continue a paused run in the same folder, and give a selected rerun a new partial folder. Preserve completed evidence and human-edited Verdict, Reason, Approve, Jira, and Spec cells, and never edit the approved plan. Put plan suggestions in Notes for next time and durable real product lessons in `skills/strategy-test/drafts/inbox.md`.

Record the actual environment, build, project, browser, account env-var name and role, URL, runner, tester, and runtime model when available. Use the code-engine status for runner identity when available. Optionally run `node skills/qa-test-run/scripts/benchmark.mjs --root <qa-plans>`; see the [benchmark usage](scripts/lib/benchmark/README.md).

## Owner stops

Whenever you stop for the owner, open the owner-wait stage with `node skills/qa-test-run/scripts/stage.mjs --run-dir <runDir> --stage owner-wait --open`, and close it with `--close` when the owner answers. Then ask the owner how many minutes they spent and record the answer with `node lib/task-metrics/cli/effort.mjs --run-dir <runDir> --skill qa-test-run --activity <start-approval|unblock|candidate-review|upload-confirm|other> --minutes <n> --round <RUN_ID>`: `start-approval` for the plan check and account gate, `unblock` for a setup blocker or outage, `candidate-review` for the candidate cells, `upload-confirm` for the Jira upload question. Both calls are best effort: a failed call never blocks the run.

## Jira handoff

- **Start**: `node skills/qa-test-run/scripts/jira-update.mjs start <runDir>` moves the feature issue to `Validation In Progress` and comments with its QA Owner mentioned (`customfield_10520`; `JIRA_QA_OWNER_FIELD` overrides) about the change. Run it on every session start; it is recorded per run in `output/qa-test-run/<folder>/jira/uploads.jsonl`, so a resumed run does nothing again and a comment that failed after the move is retried. An issue already in that status without this run's record is left alone, and a closed one (Done, Validated, Rejected, Closed) is never reopened: tell the owner.
- **Upload**: only after the owner says yes and the run state is `finished`, `node skills/qa-test-run/scripts/jira-update.mjs upload <runDir>` attaches the run folder as one zip, `<KEY>-qa-run-<RUN_ID>.zip`, written to `output/qa-test-run/<folder>/jira/` (outside `runs/`). The zip leaves out `receipts/`, `trace.jsonl`, dotfiles, `.env` files, `node_modules/` and `capture/`. Unchanged content is not attached twice; changed content gets a time-stamped name.

Exit 2 means refused and nothing was sent: the plan is not `approved`, the run is not `finished`, the package is over 100 MB, or a file looks like it holds a secret (the result names each file; tell the owner, never upload around it). `--dry-run` sends nothing. Exit 1 is a Jira failure: record the reason in the run's Notes and continue; it never blocks the run.

## Metrics

Each run has one `qa-task-metrics/v1` `test_run` record per RUN_ID at `<runDir>/metrics/`, written by `node skills/qa-test-run/scripts/metrics.mjs <runDir>` at finish or pause (step 7). Each session on the run rewrites it; older versions stay in `metrics/versions/`. It has one attempt per session (its receipts stamp window), and steps for the `coordinator`, each `lane-<n>` (the lane subagent whose prompt names `QA_LANE_<n>`), and other `subagents`. Owner minutes come from the effort log written by `lib/task-metrics/cli/effort.mjs` (see Owner stops); the gate clock (`context.gate_wall_seconds`) is the closed owner-wait time in `trace.jsonl`. A run that is not finished or paused gets a warning and no record, and the write never blocks a run (`--dry-run` prints the record and writes nothing). The harness scorecard reads only these records, never the session logs.
