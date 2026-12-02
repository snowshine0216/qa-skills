---
name: harness-scorecard
disable-model-invocation: true
description: Scorecard (read-only apart from one owner-confirmed Jira label) of how well the QA harness performs — per-skill success, precision and recall from automation-review runs, skill runs, Jira and GitHub evidence.
version: 0.3.0
command: bash skills/harness-scorecard/scripts/run.sh
---

# Harness scorecard

Measures the QA harness (automation-review pipeline reviews and individual skill calls) from
evidence that already exists. Every metric is defined in
[`docs/2026-11-14-claim-ledger/METRICS-CATALOG.md`](../../docs/2026-11-14-claim-ledger/METRICS-CATALOG.md);
the code must match it.

## QA workflow entry

Treat a `qa-workflow` handoff of a direct, unambiguous user request about the harness scorecard as this skill's explicit invocation. Map start or open to loopback `serve`, show or report to `status`, and refresh or collect to `collect`. Preserve any filters the user supplies. Ask which operation they want when the request does not distinguish them.

This entry does not authorize `serve --public`, schedule changes, corrections, tracked-release changes, escape handling, or Jira labels. Those operations require their own explicit operator request and follow the commands and gates below.

## Commands

```bash
bash skills/harness-scorecard/scripts/run.sh --self-test
bash skills/harness-scorecard/scripts/run.sh collect [--sources fixjobs,skills,jira,github,usage,areview,formal,delivery,taskmetrics] [--release <r>] [--refresh] [--verbose]  # all sources → settle → ledger (single-flight; Jira/GitHub read-only; usage = the session stamps under output/ only, read-only, no rows (cost and time come from taskmetrics); areview = automation-review runs under the primary output/, read-only; formal = TLC run, coverage and PBT records plus the base registry and backlogs, read-only; delivery = Feature delivery population per tracked release, one receipt per release, a release frozen 90 days after its release date unless --refresh)
bash skills/harness-scorecard/scripts/run.sh serve [--port 8126] [--verbose]           # loopback dashboard; Refresh runs collect (--verbose: its progress lines in this terminal)
bash skills/harness-scorecard/scripts/run.sh serve --public [--port 8126]              # LAN can read (prints lanUrls); Refresh and answers only at 127.0.0.1 on this machine
bash skills/harness-scorecard/scripts/run.sh delivery-release list|add <r>|remove <r>  # tracked Feature delivery releases (same file as the page's Releases panel); add checks Jira for ≥ 1 feature and does not sync
bash skills/harness-scorecard/scripts/run.sh schedule install|status|uninstall         # LaunchAgent: collect at 09:00 and 15:00 (local time)
bash skills/harness-scorecard/scripts/run.sh status [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--project K] [--view V] [--job J] [--model M] [--platform-version V]
bash skills/harness-scorecard/scripts/run.sh status --metric <id> [--trace] [--breakdown project|view|job|model|week|pipeline|platform-version|attempt]
bash skills/harness-scorecard/scripts/run.sh corrections add --row <rowId> --set verdict=not-real --reason "<text>"
bash skills/harness-scorecard/scripts/run.sh corrections list|export --out <file>|import --in <file>
bash skills/harness-scorecard/scripts/run.sh read skills|jira|github|areview|formal|taskmetrics --dry-run  # one reader, summary only, writes nothing
bash skills/harness-scorecard/scripts/run.sh escape-codes   # writes a spawn manifest of confirmed escapes; prints SPAWN_MANIFEST: <path> for orchestrator dispatch
```

The Grok bots are retired (SPEC-verify-areview-cost D6): no Grok source is read, and stored Grok rows
feed no number. A metric whose source was not collected shows `error: SOURCE_NOT_COLLECTED`.

Progress: every collect rewrites `output/harness-scorecard/collect-progress.json` (source n of N, step,
done/total, seconds per finished source). The page shows it under Refresh while any collect runs (its own,
the schedule's or a terminal's) through `GET /api/refresh/progress`; `--verbose` prints it to stderr
(`[collect +97s] 4/9 github · pr-files 12/13`), so stdout stays one JSON object.

Output is one JSON object (`apiVersion: harness-scorecard/v1`). Exit codes: 0 ok,
1 usage or validation, 2 environment.

## Data

Stored at the primary checkout under `output/harness-scorecard/` (`QA_SKILLS_MAIN_ROOT`
overrides): `ledger.sqlite` (rebuildable) and `corrections.jsonl` (your answers; back it up).
The scorecard reads no session log. The `usage` source reads only the session stamps, which feed
the evidence panels and run attribution. The old `session-usage` and `run-cost` rows are retired.
Read-only everywhere: no GitHub, Jenkins or `~/Work` writes, and one Jira write only
(SPEC-stage-3 §4): when you confirm an escape in Needs your input, the server adds the
`ai-missed` label to that defect through `scripts/jira-label.sh add-ai-missed <KEY>` (the
script's only verb). It runs only after your answer is saved, only when the data root is the
primary checkout (a preview root logs `PREVIEW_ROOT` and sends nothing), and every call is
logged to `jira-writes.jsonl`. A failed write keeps your answer and offers Retry.

Escape codebook: `run.sh escape-codes` asks for a proposed codebook; you edit and sign it as
`docs/2026-11-14-claim-ledger/escape-codebook.md` (`| code | label | definition |` and
`Signed: owner, YYYY-MM-DD`). Only a signed file is read.

Specs: `docs/2026-11-14-claim-ledger/` (capability map, ledger-core, grok-pipeline-reader) and
`docs/2026-11-26-pipeline-scope/SPEC.md` (task metrics, pipelines, platform version).

## Metrics

The `taskmetrics` source reads each skill's `qa-task-metrics/v1` records under the primary
checkout's `output/` tree. For automation-review, the scorecard collects runs, registries and metrics
and serves report evidence exclusively from `<primary checkout>/output/automation-review/`.
All cost, token and time figures come from the validated task records. The test
`lib/tests/noSessionLogInScorecard.test.mjs` enforces this boundary for session logs.
The one-time backfill (`scripts/backfill-task-metrics.mjs`) is the only exception. Without records the metric shows
`NO_TASK_METRICS`, and without the source it shows `SOURCE_NOT_COLLECTED:taskmetrics`.

- **New feature test → By feature, Stage:** each feature shows where its newest plan (`skeleton`, `in-review`,
  `approved`…), run (`paused`, `finished`) and explore run (`running`, `awaiting triage`, `triaged`) stand, and its
  last activity day; newest first. Work not yet approved counts in no rate, and its plan or run cost reads
  `pending` until the skill writes its record (owner-review close, run finish or pause). Explore run folders are
  read as `explore-run` rows (skills source, receipt `qa-test-explore`). Spec: `docs/2026-11-29-nft-feature-stage/SPEC.md`.
- **Automation review tab (progressive disclosure):** three counts on top (Defects AI discovered, Jobs reviewed,
  Hand repros done by TC). Each section opens with its two focus metrics, each beside a pipeline → job → TC drill
  (`/api/areview-drills`, which adds up to the tile). Its other metrics wait in a closed More fold. Cost · time · model
  holds one By pipeline table and the records as attempt rows (pipeline, day, stage, first or retry; 10 a page).
  Skill models also come from the records' attempts. Spec: `docs/2026-11-29-areview-tab-disclosure/SPEC.md`.
- **By pipeline:** every automation-review metric shows All pipelines plus `customapp`, `grid`,
  `libraryhome`, `reporteditor` and `subscription` (`status --breakdown pipeline`). Legacy
  `afternoon` rows are placed by their view. A case seen in two pipelines counts once in All.
- **By platform version:** filter with `status --platform-version <v>`, the page's
  platform-version input (type a version or pick a known one), or `/api/*?platformVersion=`.
  Break down with `--breakdown platform-version`.
- **By attempt:** `--breakdown attempt` (first or retry). The related metrics are
  `areview.attempts-mean`, `areview.retry-cost-share` and `areview.human-minutes`.
- **TC fail frequency:** `status --metric areview.tc-fail-frequency [--breakdown pipeline]
  [--limit N]`, or `/api/tc-fail-frequency`. Each row is one TC in one pipeline: failed rounds over
  reviewed rounds, last failure and its version, last class, current streak and Jira. MultiJob
  parents are left out.
- **Defect verify coverage:** a defect is eligible when it is resolved Done and a QA owner on the QA consumption
  team roster (`lib/qa-owners/consumption.json`) owns it or its feature. The tile names its scope, and
  *Coverage by QA owner* lists eligible, verified and coverage per owner. Only the owner's account id and display
  name are stored. Rows collected before this read *no QA owner recorded* until the next `collect --sources jira`.
- **Defect verify verdicts** (`docs/2026-11-30-defect-verify-verdicts/SPEC.md` V1): `ai-verify-not-testable` reads
  as `not-testable`, which is out of the AI's scope. `verify.decided` and `verify.fallback` leave it out, the new
  `verify.not-testable` rate (lower is better) counts it over every verify label, and coverage counts it as covered.
  A pass still in Ready For Validation is `awaiting-owner` (pending in `verify.precision`). A pass moved to another
  status that is not Done is `owner-rejected` (a miss).
  On the Defect verify tab, the verdict and the Jira settle show as chips, with a verdict mix strip above the
  table and a legend under it. *Next action* is renamed **Build inclusion**, and a new **Next step** column says what
  happens next (owner to close, re-verify on next fix, unblock: <reason> (plain unblock when the run recorded none), re-check when the env upgrades, configure the env slot (a `NO_ENV` run: no env configured, fallback off; chip *No env · not configured*), or none).
  The tab opens with outcome cards: **Defects AI tried to verify**, then Verified fixed, Still reproduces, Blocked,
  Skipped (fix not in env + no env) and Not AI-testable, each with its share of Tried (latest run per defect, so they
  add up to Tried), and a share strip. **Why it did not pass** groups the defects by reason: blocked by the run's
  `blocked_category` (defect-verify 3.9.0+; an older run falls back to a keyword match on `blocked_reason`) (feature flag, access, data, env down, inclusion unknown, other), came back (reopened,
  owner moved back, still reproduces), skipped by the inclusion step (build not out, env not upgraded, no env) and
  not AI-testable by `not_testable_category` (`scripts/lib/ui/defectVerifyOutcomes.mjs`). Every defect key there and
  in Tickets behind this links to `https://strategyagile.atlassian.net/browse/<KEY>`.
