# Spec: `skill-run-reader` (harness-scorecard, Stage 1 Milestone 2)

Status: **approved 2026-11-14** with the owner decisions below. Module of [CAPABILITY-MAP-stage-1.md](CAPABILITY-MAP-stage-1.md).
Definitions: [METRICS-CATALOG.md](METRICS-CATALOG.md) §3 "Fix" and "Skill calls". Row contract:
[SPEC-ledger-core.md](SPEC-ledger-core.md).

## Objective

Turn the past runs of four skills, called directly or by the Grok bots, into claim rows, so the
per-skill scorecard can show `fixdirect.*`, `plan.*`, `run.detection.*` and `author.*` on real data.
Read-only on every source. Truths these rows need from Jira and GitHub (merged, reverted, CI,
defect verdicts) come from `jira-github-reader`. The collector joins the two in a pure
**settle** step (below).

## Inputs (read-only, primary checkout `output/`, resolved with `resolveMainRepoRoot` / `QA_SKILLS_MAIN_ROOT`)

Survey 2026-11-14 (counts are what is on disk today):

| Source id | Root | What is there | What we take |
|---|---|---|---|
| `qa-wdio-fix-jobs` | `output/qa-wdio-fix-jobs/<job>-<date>/` (~88 job folders, 2026-10-15 → 11-05; plus dated pack folders) | `work/fix_plan.json` (`qa-wdio-fix-plan/v1`: `authorization.selected_cases / declared_changes / assertion_changes_pending_owner`, `approval.approved / approved_at`, `job.failedTcs`), `approval_source.txt`, `events/*.json` (`kind`, `taskKey` = `<job>:<TC>:<date>`, `actor`, `pr-link` with `repository` + `number`, `task-end` with `disposition`), `safety-scan.json` | per TC: handed, plan written, approved, disposition, PR (repo + number), risky flags; actor; model where a routing receipt exists |
| `qa-test-plan` | `output/qa-test-plan/<KEY>[-platform]/` (12 entries, 10-23 → 11-14) | `CURRENT-REVISION.json` (`plan_status`, `case_count`), `test-plan.md`, `revisions/<rev>/`, `skeleton-approval.json`, `approved-contract.json`; a raw AI draft (`main-draft.md`, `detailed-drafts/`) only in some runs | per plan: status (approved / active / abandoned); per scenario (only where a raw draft exists): in draft, in approved plan |
| `qa-test-run` | `output/qa-test-run/<feature>/runs/<id>/test-results.md` (25 runs, 10-24 → 11-14) | `Plan:` / `Run:` / `Run state:` header, `## Results`, `## Defect candidates` (`ID \| Finding \| Severity \| Verdict \| Reason \| Jira`) | per finding: verdict, Jira key; run state; plan link. **Reuse** `lib/qa-plans/run-reader` (`readRunsInWindow`) and `lib/qa-plans/readRun.mjs` (`parseRun`, `realDefectRows`) |
| `qa-wdio-author` | `output/qa-wdio-author/<KEY>/runs/<id>/` (11 keys, 08-25 → 11-14) with `latest` pointers | `pr {status, started_at, completed_at}`, `ci_run`, `ci_job`, repository, contract / bind-map files, model | per run: PR (repo + number when present), contract TCs, model |

Not read: `output/.backup-qa-plan-orchestrator-*` (legacy, pre run-trace); `output/qa-plans/` (2 pilot
keys, superseded by `qa-test-plan`). `<primary>/output/qa-progress/` does not exist on this machine,
so the catalog §6a backfill uses only `~/Work/qa-runs` keys and qa-test-run findings.

## Output rows (lanes already registered in `ledger-core`)

| Lane | Id | Facts (what the metric code reads) |
|---|---|---|
| `fix` (origin `direct`) | `fix:direct:<tc>:<episode start>` | `origin: 'direct'`, `tc`, `step` (handed → planned → approved → implemented → pr), `approved`, `pr` (`<repo>#<n>`), `risky: [{ flag, approved }]`, `outcome` (set by **settle**), `actor` |
| `plan-scenario` | `plan-scenario:<key>:plan:<rev>` / `…:scenario:<case>` | `kind: 'plan'` + `status`; `kind: 'scenario'` + `inDraft`, `inApproved`, `planApproved` |
| `run-finding` | `run-finding:<feature>:<run>:<finding>` / `…:expected:<jira>` | `kind: 'finding'` + `verdict`, `jiraKey`; `kind: 'expected-defect'` + `outcome` (set by **settle**) |
| `author-pr` | `author-pr:<repo>#<n>` | `merged`, `firstCiGreen` (both from GitHub via **settle**), `contract: [{ tc, covered }]`, `key` |

Dimensions: `project` = the Jira project of the key; `model` = the routing receipt's model when
recorded, else `null` (`"unavailable"` is stored as `null`). No cost fields exist anywhere today;
cost stays a Stage 2 item.

## Behavior

- **Grok Fix Bot vs direct call.** The Fix Bot runs qa-wdio-fix-jobs too. A fix-jobs task whose
  `approval_source` names the Fix Bot, or whose actor is `qa-automation-fix-bot`, or whose TC
  has a Grok fix episode within 14 days, **enriches that Grok fix row** (PR, approval, risky
  flags) instead of creating a `direct` row. Only the rest are `fixdirect.*`. One fix is never
  counted twice.
- **Episodes** use the Grok rule: a new episode after a gap of more than 14 days.
- **Risky changes:** flags from `safety-scan.json` (`assertion_removed`, `assertion_loosened`,
  `wait_or_sleep_added`, `retry_added`, `test_skipped`, `timeout_increased`,
  `product_code_touched`). `approved: true` when the flag's change is listed in an approved
  plan's `declared_changes` / assertion table, `false` when the plan is approved but the change
  isn't listed, `null` when there is no approval file (→ pending, review queue).
- **Plan coverage needs the frozen AI draft.** Only plans with a preserved raw draft produce
  scenario rows; the rest give `plan.coverage` = `unavailable` with reason `NO_FROZEN_DRAFT`
  until the qa-test-plan follow-up ships. Scenarios match by case id, then by normalized
  title; unmatched pairs go to the review queue.
- **Settle step (collector, pure):** after all readers run, `settle(rows, asOf)` fills
  - fix `outcome` from the PR's merge date (GitHub) and later daily pipeline rows: `green` = no
    failure of the TC in the next 3 daily reviews after merge and none within 14 days;
    `refailed`; `pending-window` (merged < 14 days ago); `abandoned` (PR closed unmerged, or
    `disposition` no-code / no-pr); `open` otherwise;
  - author `merged` / `firstCiGreen` from GitHub;
  - run `expected-defect` rows from Jira defects on the run's feature or TCs within 30 days
    (`found` / `missed` / `misclassified`).
  It never edits a reader's facts in the store; it writes the settled fields as a new revision.
- **Receipts:** one per source id; a file that can't be parsed is quarantined and makes its
  receipt `partial`. A source root that doesn't exist is `unavailable`, not an error.
- **Safety:** the same file rules as the Grok reader (regular files only, no symlinks, size cap).
  Nothing in `output/` is executed.

## Commands

```bash
bash skills/harness-scorecard/scripts/run.sh read skills --dry-run   # rows, quarantine, receipts as JSON; writes nothing
bash skills/harness-scorecard/scripts/run.sh collect                 # all readers + settle
npx vitest run skills/harness-scorecard
```

## Project structure

```
skills/harness-scorecard/scripts/lib/readers/skills/
  fixJobs.mjs   testPlan.mjs   testRun.mjs   author.mjs   episodes.mjs   index.mjs (I/O edge)
skills/harness-scorecard/scripts/lib/collector/settle.mjs   (pure)
skills/harness-scorecard/scripts/test/readers/skills/*.test.mjs, fixtures/skill-runs/ (sanitized)
```

## Testing strategy

Vitest, test-first. Pure parsers get table tests from sanitized excerpts of real files (one per
schema variant). `index.mjs` gets temp-folder integration tests. `settle` gets table tests for
every outcome. A real-data dry run is recorded in the plan before the receipts are trusted.

## Boundaries

- Always: read-only; primary-checkout `output/`; quarantine instead of guessing; reuse
  `lib/qa-plans` readers.
- Ask first: changing another skill's output format (the two approved follow-ups are the
  only exceptions).
- Never: shell out to an agent CLI; write into another skill's `output/` folder.

## Success criteria

- A dry run reads every run folder listed above with no crash; every unreadable file is a
  quarantine entry.
- No fix is counted in both `fix.*` and `fixdirect.*`.
- `fixdirect.*`, `plan.approved`, `run.detection.precision` and `author.*` show `ok` or `partial`
  with k/n on the dashboard; `plan.coverage` shows `unavailable: NO_FROZEN_DRAFT` where no draft exists.

## Owner decisions (2026-11-14)

1. **Cutoff:** qa-wdio-fix-jobs and qa-wdio-author runs count from **2026-10-01 inclusive**
   (by the run's own date, else the folder date). Earlier runs are skipped and counted in the
   receipt notes.
2. **Fix Bot vs direct:** explicit signals (`approval_source`, actor) **or** a Grok fix episode
   of the same TC within 14 days decide "Fix Bot".
3. **Repeated fixes:** a TC fixed again within 14 days of an earlier fix (a new PR or a new
   fix-jobs task) means the earlier fix **failed**: its `outcome` is `refailed`.
4. **Authoring repos:** `author.*` counts all three repos (`web-dossier`,
   `visualization-googlemaps`, `types-mojo`).
5. **Plan coverage:** cases added to a plan after a review suggestion count as `missing`
   (catalog: added by the human). Today revisions only edit the original cases, so none exist yet.
