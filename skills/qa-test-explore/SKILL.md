---
name: qa-test-explore
description: Human-invoked exploration of a feature with Bombadil after its main testing — property checks on copies of the run's objects, replay-confirmed candidates for owner triage, and a self-improving explorer.
version: 0.1.0
command: echo "doc-only skill — follow the steps in SKILL.md"
disable-model-invocation: true
---

# QA test explore

Explore a feature's report-editor surface with Bombadil **after its main testing has finished**, and hand the owner
violations that pass the replay gate. It finds what scripted cases miss: random sequences of real editor actions,
checked after every step against general, editor-wide and feature properties. Decision: [ADR 0061](../../docs/adr/0061-qa-test-explore-skill.md);
spec: [SPEC.md](../../docs/plans/2026-11-27-qa-test-explore/SPEC.md).

Only the report editor in V1 (profile `profiles/report-editor/`). Nothing is filed or sent automatically.

## Before you start

- The environment has an entry in `config/environments.json` (its report-mode app and project). A new environment
  needs the owner: a report-mode app (`docs/plans/2026-11-25-formal-integration/infra/create-app.mjs` shows how) and an
  exploration account.
- The account is in the primary checkout's `.env` as `QA_EXPLORE_<ENV>_LIBRARY_USER` / `_PASS` (an empty password is
  allowed). It must pass the account gate; the tec-l-1183620 account keeps its bypass privileges by owner decision
  (ADR 0061 decision 7, `config/environments.json`).
- `NODE_OPTIONS=--use-system-ca` (the lab CA). Never `NODE_TLS_REJECT_UNAUTHORIZED=0`.
- No `output/qa-test-explore/STOP-<env>` file. A failed safety check writes it; read the last run, then remove it.

## Steps

1. **Plan, no login:**
   `node skills/qa-test-explore/scripts/explore.mjs run --from-run <main>/output/qa-test-run/<KEY>/runs/<RUN_ID> --dry-run`
   (or `--env <id> --report <id> [--report <id>] [--key <KEY>]`). Check the reports, the boundary and the run folder.
   Flags: `--no-save` (Save is on by default), `--minutes` (≤ 10), `--runs` (≤ 2). Raising a limit needs the owner.
2. **Run:** the same command without `--dry-run`. It copies each run's report into
   `My Reports/QA_EXPLORE_RUNS/<runId>`, explores each copy for the given minutes, gates at most 2 unknown violation
   classes with `replay-window.mjs --reduce` inside a 90-minute live cap, and always ends with the postflight (below).
   Output: `<main>/output/qa-test-explore/<KEY or env>/<runId>/` with `summary.json` (`qa-test-explore-run/v1`).
3. **Triage (loop A):** for each class, against the scripted run's defect candidates:
   `explore.mjs triage <exploreDir> --class <classId>=<real|noise|tool|lead> [--new <classId>] [--found <classId>] [--ref <classId>=<JIRA-KEY>]`.
   `--new` means the scripted run did not find it: a Bombadil-only finding. Real becomes a known defect, noise and
   tool become environment signatures, so later runs do not count them again.
4. **Improve (loops B and C):** `explore.mjs improve <exploreDir>` tunes the action weights within fixed bounds and
   prints `SPAWN_MANIFEST: <path>` for the `qa-test-explore-improver` agent. Dispatch it, then
   `explore.mjs improve-resume <exploreDir>`. Each proposal needs the owner's approval and is built test-first.
   `explore.mjs improve <exploreDir> --rollback` undoes the last tuning change.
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
  or crashed), `stopped` (a safety check failed; STOP written).
- A replay label `CONFIRMED (auto-reduced)` is a **candidate**. It becomes a finding only when the owner triages it
  `real`; it counts for ADR 0061 only when also `--new` (not found by the scripted run).
- Classes whose replay needs a Save, or a save check (INV_SAVED_CLEAN, INV_SAVE_ROUNDTRIP), come back INCONCLUSIVE:
  the replay tool has no step or oracle for them yet.
