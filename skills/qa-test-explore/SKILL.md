---
name: qa-test-explore
description: Human-invoked exploration of a feature with Bombadil after its main testing — property checks on copies of the run's objects, replay-confirmed candidates for owner triage, and a self-improving explorer.
version: 0.2.0
command: echo "doc-only skill — follow the steps in SKILL.md"
disable-model-invocation: true
---

# QA test explore

Explore a feature's report-editor surface with Bombadil **after its main testing has finished**, and hand the owner
violations that pass the replay gate. It finds what scripted cases miss: random sequences of real editor actions,
checked after every step against general, editor-wide and feature properties. Decision: [ADR 0061](../../docs/adr/0061-qa-test-explore-skill.md);
spec: [SPEC.md](../../docs/plans/2026-11-27-qa-test-explore/SPEC.md).

Only the report editor in V1 (profile `profiles/report-editor/`). Nothing is filed or sent automatically.

## QA workflow entry

Treat a `qa-workflow` handoff of a direct, unambiguous user request for exploratory testing as this skill's explicit invocation. Resolve one completed QA run, or explicit environment and report IDs. Ask when more than one run or report matches. This entry covers only the report editor and preserves the environment and account checks below.

Always begin with the existing `--dry-run`, show its resolved reports, boundary, and run folder, then continue only within the requested limits and this skill's safety rules. A request for exploration authorizes the normal run after that dry-run check succeeds. It does not authorize raising the duration or run limits, removing a STOP file, filing an issue, or sending a result.

## Before you start

- The environment has an entry in `config/environments.json` (its report-mode app and project). A new environment
  needs the owner: a report-mode app (`docs/plans/2026-11-25-formal-integration/infra/create-app.mjs` shows how) and an
  exploration account.
- The account is in the primary checkout's `.env` as `QA_EXPLORE_<ENV>_LIBRARY_USER` / `_PASS` (an empty password is
  allowed). It must pass the account gate; the tec-l-1183620 account keeps its bypass privileges by owner decision
  (ADR 0061 decision 7, `config/environments.json`). The connection sweep logs in as
  `QA_LIBRARY_ADMINISTRATOR_USER` / `_PASS` (both set); a dry run names any of these that is missing.
- `NODE_OPTIONS=--use-system-ca` (the lab CA). Never `NODE_TLS_REJECT_UNAUTHORIZED=0`.
- No `output/qa-test-explore/STOP-<env>` file. A failed safety check writes it; read the last run, then remove it.

## Steps

1. **Plan, no login:**
   `node skills/qa-test-explore/scripts/explore.mjs run --from-run <main>/output/qa-test-run/<KEY>/runs/<RUN_ID> --dry-run`
   (or `--env <id> --report <id> [--report <id>] [--key <KEY>]`). Check the reports, the boundary and the run folder.
   Flags: `--no-save` (Save is on by default), `--minutes` (≤ 10), `--runs` (≤ 2). Raising a limit needs the owner.
   Note the printed `runId` and `exploreDir` (`output/qa-test-explore/<KEY or env>/<runId>`, under `<main>`).
2. **Stamp, run, stamp, record.** The explore folder exists only once a run starts, so create the dry run's folder
   and stamp the session into it first, then run with that same id (`--run-id`):
   `mkdir -p <main>/<exploreDir>` and
   `node lib/run-receipt/stamp.mjs --skill qa-test-explore --run-dir <main>/<exploreDir> --phase start`, then the
   same `explore.mjs run` command without `--dry-run` and with `--run-id <runId>`. It copies each run's report into
   `My Reports/QA_EXPLORE_RUNS/<runId>`, explores each copy for the given minutes, gates at most 2 unknown violation
   classes with `replay-window.mjs --reduce` inside a 90-minute live cap (each replay is stopped at the minutes left
   under the cap and is then INCONCLUSIVE with a reason), and always ends with the postflight (below).
   Output: `<main>/<exploreDir>/` with `summary.json` (`qa-test-explore-run/v1`). Then
   `node lib/run-receipt/stamp.mjs --skill qa-test-explore --run-dir <main>/<exploreDir> --phase end` and
   `node skills/qa-test-explore/scripts/explore.mjs metrics <exploreDir>` (see Metrics).
3. **Triage (loop A):** stamp `--phase start` again (the step 2 command; the same session keeps its first start,
   a new one gets its own stamp), then for each class, against the scripted run's defect candidates:
   `explore.mjs triage <exploreDir> --class <classId>=<real|noise|tool|lead> [--new <classId>] [--found <classId>] [--ref <classId>=<JIRA-KEY>]`.
   `--new` means the scripted run did not find it: a Bombadil-only finding. Real becomes a known defect, noise and
   tool become environment signatures, so later runs do not count them again. Ask the owner how many minutes the
   triage took and record it, best effort (a failure never blocks):
   `node lib/task-metrics/cli/effort.mjs --run-dir <main>/<exploreDir> --skill qa-test-explore --activity triage --minutes <n>`.
4. **Improve (loops B and C):** `explore.mjs improve <exploreDir>` tunes the action weights within fixed bounds and
   prints `SPAWN_MANIFEST: <path>` for the `qa-test-explore-improver` agent. Dispatch it, then
   `explore.mjs improve-resume <exploreDir>`. Each proposal needs the owner's approval and is built test-first.
   `explore.mjs improve <exploreDir> --rollback` undoes the last tuning change. After triage and improve, stamp
   `--phase end` and run `explore.mjs metrics <exploreDir>` again: the record now counts the triage and the improver.
5. **Check of the checks** after any tuning or approved proposal: a grid-mode able-to-fail run on the formal lane
   (`docs/plans/2026-11-25-formal-integration/pbt/run.sh` with `MODE=grid`, see its README), then
   `explore.mjs canary-check <trace.json>`. A failure means roll the change back.

## Safety (automatic in every run)

- Copies only, in the run folder. Save only on the run's own copy; Save As only through the fenced action into the run
  folder (name `XPL_<runId>_<n>`); no click inside the Save As editor otherwise; certify, share, schedule, delete and
  move stay blocked. Originals are never edited.
- Postflight on every path: the originals unchanged, every object the run opened inside the run folder, the run folder
  deleted (only objects re-read as under it), our sessions logged out with their token, only connections created in
  our own login windows closed (the account may be shared), no Chrome on the run's profile root, a password scan of
  the run's output. Any failure writes STOP.
- Credentials only in `.env`: never on argv, in logs or traces. CONFIRMED labels come only from `--reduce`.

## What a result means

- `summary.json` `status`: `ok` (clean safety, every run reached the editor), `invalid` (a run did not reach the editor
  or crashed), `stopped` (a safety check failed; STOP written). `postflightErrors` lists each postflight step that
  threw (`<step>: <message>`, no credential values); its check reads "not checked", which stops the run.
- A replay label `CONFIRMED (auto-reduced)` is a **candidate**. It becomes a finding only when the owner triages it
  `real`; it counts for ADR 0061 only when also `--new` (not found by the scripted run).
- Classes whose replay needs a Save, or a save check (INV_SAVED_CLEAN, INV_SAVE_ROUNDTRIP), come back INCONCLUSIVE:
  the replay tool has no step or oracle for them yet.
- The connection sweep matches each connection's creation time (server clock) to our login windows (laptop clock,
  5 s slack): it assumes the two clocks agree within 5 s, which the X9 live check confirms.

## Metrics

Each run writes one `qa-task-metrics/v1` record (lib/task-metrics), task type `explore_run`
(`task_id explore_run:<runId>`), to `<exploreDir>/metrics/`:
`node skills/qa-test-explore/scripts/explore.mjs metrics <exploreDir> [--dry-run]`. Run it after the run and again
after triage; each write keeps the previous file in `metrics/versions/`. It never blocks the skill: a problem is a
`{"warning"}` line and no record.

- Cost comes from this folder's own session stamps (`receipts/`, skill `qa-test-explore`) and their transcripts. A
  session with no transcript or another runtime, or agent activity outside every stamp window (the summary's start
  and end, the effort entries), makes the cost `unavailable`, never $0. Hence the stamps in steps 2 to 4.
- Attempts: one per stamped session; the last carries the explore status (`ok`, `invalid`, `stopped`), earlier ones
  `continued`.
- Steps: `coordinator` (the main thread), `improver` (the qa-test-explore-improver subagent), `subagents` (any
  other), and `bombadil` (group `machine`: no LLM cost; its machine seconds are the invocation live minutes: setup,
  Bombadil runs, replays, postflight).
- Context: the run's classes, unknown classes, replays, CONFIRMED candidates, deferred classes, invocation live
  minutes (setup, Bombadil runs, replays, postflight), and after triage the triaged count and `bombadil_only`
  (triaged real and `--new`).
- Owner minutes: `lib/task-metrics/cli/effort.mjs` (activity `triage`) becomes `human_intervention_minutes`.
