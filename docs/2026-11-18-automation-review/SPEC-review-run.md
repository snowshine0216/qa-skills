# Spec: `review-run` (automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on every module before it in the build order. This is the first manually usable slice.

## Objective

The skill's entry point: `SKILL.md`, the CLI, profiles, the run folder and its state machine, the
history the rules need, the registry commands, session stamps and phase timings. A run can stop at
any point (a dispatch, a crash, a closed laptop) and resume where it stopped.

## Commands

```bash
bash skills/automation-review/scripts/run.sh run    --profile <p> [--date YYYY-MM-DD] [--dry-run]   # L0–L2, then judge manifest
bash skills/automation-review/scripts/run.sh resume --run <dir>                                    # next state onwards
bash skills/automation-review/scripts/run.sh scheduled --profile <p>     # what the scheduled session runs: run → dispatch → resume to handed-off
bash skills/automation-review/scripts/run.sh hand   --run <dir>          # hand-check manifest (SPEC-hand-check); hand-resume afterwards
bash skills/automation-review/scripts/run.sh status [--profile <p>] | list | show --case <caseId>
bash skills/automation-review/scripts/run.sh pending --run <dir>        # read-only: which outputs the awaited manifest still needs
bash skills/automation-review/scripts/run.sh known  seed --from <file> | list | activate <id> | add --from-case <caseId> --reason … [--jira K] [--review-by D] | retire <id>
bash skills/automation-review/scripts/run.sh approve --run <dir> --case <caseId> --for diagnose|jira|hand-action --note "<owner words>" [--cluster]
bash skills/automation-review/scripts/run.sh handoff status --run <dir>   # handoff/QUEUE.md (read-only)
bash skills/automation-review/scripts/run.sh outcome add --case <caseId> --event hand-verdict --verdict "<Test Bot verdict>" --note …  # a hand check done by a person
bash skills/automation-review/scripts/run.sh schedule status|set|due --profile <p>   # no install / uninstall since F2 (SPEC-scheduler "F2")
bash skills/automation-review/scripts/run.sh --self-test
```

Output: one JSON line per command (`apiVersion: automation-review/v1`), plus `SPAWN_MANIFEST: <path>`
and `RESUME: <command>` lines when a dispatch is needed. Exit codes: 0 ok (including "stopped for
dispatch"), 1 usage or validation, 2 environment (network, git, lock held).

Clarified 2026-11-26 (#1268): `pending --run <dir>` is a read-only poll for the orchestrator (an Agent call may
return before its agent has written). It prints the run's state and the manifest the state awaits outputs for
(awaiting-judgment: `judgment/manifest.json`; awaiting-repair: `judgment/repair/manifest.json`; awaiting-synthesis:
`judgment/synth-manifest.json`, or `judgment/repair/synth-manifest.json` inside the repair round; awaiting-hand: the
current batch's manifest, or its retry manifest in the retry round; none in any other state), the dispatch time
(`dispatchedAtSource`: run.json `judgment.preparedAt`, `judgment.repair.preparedAt`, `synthesis.preparedAt`,
`synthesis.repair.preparedAt` or `hand.startedAt` for hand batch 1; else the manifest's mtime, for hand batch n > 1
and retry rounds, which record none) and, per request, `label`, `caseId` / `cluster`, `output_file` and `status`:
`missing` (no file), `written-since-dispatch` (mtime at or after the dispatch) or `stale` (older: an invalid first
output still in place). A judge request whose output is missing or stale also names its frozen input (`bytes`,
`images`), to set a missing output against the prompt size. `summary { total, missing, written, stale, ready }`;
`ready` = nothing missing or stale. It takes no lock, writes nothing and judges no output's validity (resume does).
Exit 0, or 1 for USAGE, NOT_A_RUN and INVALID_RUN_FILES (the awaited manifest unreadable).

## Profiles (`skills/automation-review/profiles/<id>.json`, committed, no secrets)

```json
{ "id": "afternoon", "title": "Afternoon", "adapter": "wdio-jenkins", "timeZone": "Asia/Shanghai",
  "ci": "web_dossier_ci", "network": { "proxy": "http://10.23.37.244:8888" },
  "sources": [{ "kind": "jenkins-view", "name": "CustomAppWebTest" },
              { "kind": "jenkins-view", "name": "LibraryHome" },
              { "kind": "jenkins-view", "name": "SubscriptionWebTest" }],
  "testRepo": { "path": "~/Documents/Repository/web-dossier", "branch": "m2021", "specRoot": "tests/wdio" },
  "spectre": { "baseUrl": "http://10.23.33.4:3000" },
  "rulePack": "rules/wdio-jenkins.json",
  "handoff": { "fix": { "mode": "plan-only" } },
  "handCheck": { "maxCases": 6, "maxAttempts": 1 },
  "publish": { "copy": true },
  "schedule": { "at": "13:30" } }
```

(`schedule` changed in T23: `{ at, days? }`, the weekday cadence of SPEC-scheduler "Owner change
2026-11-19"; the 48 h fields are retired.)

`reporteditor` is the same with the ReportEditor view, `fix.mode: plan-only` (the current STOP) and
`at: "10:00"`. A profile is validated before any I/O. The QE display name comes from
`AUTOMATION_REVIEW_QE` in `.env`, not from the committed profile.

## Run folder and state

`<primary>/output/automation-review/<profile>/<reviewDate>[-n]/` (resolved through `mainRoot.sh` /
`resolveMainRepoRoot`; `QA_SKILLS_MAIN_ROOT` overrides).

```
run.json            { runId, profile, state, phases[], versions, lock, errors[] }
snapshot.json       JobSnapshot[]
cases/<slug>.json   Case (full form; holds secrets; never leaves the data root)
evidence/…          consoles, spec sources, Spectre images, hand screenshots
judgment/{in,out}/  frozen judge inputs and outputs, manifests
review-summary.json public RunSummary
report.html  report.sha256  versions/
handoff/  hand/     packets, hand results (SPEC-handoff, SPEC-hand-check)
receipts/           session stamps        trace/   run-trace stage records
```

States: `created → gathered → extracted → decided-by-rules → awaiting-judgment → judged →
synthesized → rendered → handed-off → (hand) awaiting-hand → hand-done → re-rendered`. Each
transition is written atomically before the next phase starts. `resume` runs from the stored state
and re-validates that state's files first. A state whose files are invalid is reported (exit 1),
never silently redone.

Data-root registries: `output/automation-review/registry/known-issues.json`, `outcomes.jsonl`,
`approvals.jsonl`, `schedule-log.jsonl`. Back them up like the scorecard's `corrections.jsonl`.

## History (I/O here, so the rule engine stays pure)

For each `caseKey` in this run, `buildHistory` collects:
- the last 5 calls from earlier runs of the profile;
- hand results (local `hand/*.json` and `outcome add` events);
- outcomes;
- `specChangedSince`: `git log --format=%H <earlierCommit>..<thisCommit> -- <spec> <helpers>` in the
  test repo;
- `productVersionSince`: the earlier and current Library builds.

Missing data stays missing (`null`), never `[]` pretending "no change".

## Measurement

- **Session stamps** (Stage 2): `node lib/run-receipt/stamp.mjs --skill automation-review
  --run-dir <dir> --phase start` when `run` starts, and `--phase end` when `resume` reaches
  `handed-off`. The hand stage stamps `automation-review-hand`. A run touched by several sessions has
  several stamps. That is expected, and the scorecard sums them.
- **Phase timings:** a run-trace stage record (`buildStageRecord`, `appendTraceSync`) per phase
  open and close, also copied into `summary.phases`.
- **Single flight:** a per-profile lock (`lib/processMutex.mjs`). A held lock is exit 2 with the
  holder's run id.
- **Network:** the profile's proxy is exported (`NODE_USE_ENV_PROXY=1`, `HTTP(S)_PROXY`) only into
  the adapter's child processes.

## SKILL.md

Frontmatter `name: automation-review`, `description`, `command: bash
skills/automation-review/scripts/run.sh`. The body covers: the commands; what to do at
`SPAWN_MANIFEST:` for each runtime (Claude, Copilot, Codex, Grok, per CLAUDE.md); the owner gates;
and the telemetry epilogue.

## Testing strategy

- Pure: profile validation, state transitions (legal and illegal), run-id allocation (`-2`),
  history assembly from fake inputs.
- Integration (temp data root, fake `io`): a full materialized run from `run` to `rendered`; a crash
  injected after each state, then `resume` completes with the same result; a held lock → exit 2.
- Subprocess smoke: `run.sh --self-test`, and `run.sh run --dry-run` exits 0 and writes nothing
  outside a temp dir.
- Live check (manual, recorded in the plan): one real `run` + dispatch + `resume` per profile.

## Success criteria

1. CAPABILITY-MAP success criteria 1–3 hold on a live run of each profile.
2. Killing the process at any state and running `resume` gives byte-identical `review-summary.json`
   (time fields aside).
3. Every run has start and end session stamps and phase timings.
