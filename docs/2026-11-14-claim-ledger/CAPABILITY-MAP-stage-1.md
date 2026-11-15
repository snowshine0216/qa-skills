# Capability Map: Stage 1 — Harness scorecard baseline

Status: **approved 2026-11-14** with catalog revisions (METRICS-CATALOG §6–§8: evidence-based
defect truth, archived-key tracking, review queue and corrections, storage). Skill name:
`harness-scorecard`. qa-progress retirement approved.
Intent (confirmed 2026-11-14): one read-only dashboard showing how well today's QA harness
performs, for the Grok pipeline end to end and for individual skill calls. Every rate shows
k/n, a 95% CI and coverage, with a changeable time span, breakdowns by project / view /
job / model / week, and a refresh twice daily plus on demand.
Metrics and formulas: [`stage-1-metrics.md`](stage-1-metrics.md). UI reference:
[`prototype/`](prototype/).

## Modules

| Module id | Responsibility | Depends on |
|---|---|---|
| `ledger-core` | Claim-row schema and validation; append-only store (node:sqlite) with one source receipt per read; the pure metric functions defined in [METRICS-CATALOG.md](METRICS-CATALOG.md) with result states (ok / partial / unavailable / error / later-stage), quarantine, runtime invariants and `--trace`; filters and aggregation | — |
| `grok-pipeline-reader` | `~/Work/qa-runs`: normalize the ~10 Review Bot summary-JSON shapes, the HAND-REPORT / REPORT verdict tables, and OWNER_SUMMARY / implement / push artifacts → pipeline TC rows (triage, hand verdict, fallback reason, fix progress) | `ledger-core` |
| `skill-run-reader` | Primary checkout `output/`: qa-wdio-fix-jobs runs, qa-test-plan, qa-test-run (via `lib/qa-plans/run-reader`), qa-wdio-author → skill-call rows; model where recorded | `ledger-core` |
| `jira-github-reader` | Read-only truths that settle claims. **Jira**: AI labels, any project, date ≥ cutoff; resolution; reopened. **GitHub**: Test Automation PRs; merge and revert state; diff scan for risky changes. Plus the next days' Jenkins results from the summary JSON for "stays green" | `ledger-core` |
| `collector` | Runs the readers: incremental local reads (path + hash), re-reads every pending item, writes receipts. CLI `collect` / `status`; optional twice-daily launchd schedule | `grok-pipeline-reader`, `skill-run-reader`, `jira-github-reader` |
| `scorecard-ui` | Loopback-only server plus the prototype UI, reading the store through a small JSON API. **Per-skill scorecard (success / precision / recall) at the top**, then the pipeline, fix, breakdown and drill-down. "Refresh now" runs `collector` | `ledger-core`, `collector` |
| `qa-progress-retirement` *(step 0, approved)* | Retire `skills/qa-progress` like ADR-0051: tag the last commit, move `wilson.mjs` to `lib/`, delete the skill, its tests and its npm `dashboard:*` scripts, and write an ADR (the AVM-1146 dashboard redesign and the reporting bot are dropped). `output/qa-progress/` data is left untouched; `jira-github-reader` imports its AI-label keys once (catalog §6a) | — |

Additional responsibilities from the approved catalog revisions:
- `ledger-core`: the seen-key registry, the defect genuineness rules (catalog §6), and the
  append-only corrections with export and import (§7).
- `jira-github-reader`: archived-key detection, the merged-PR-by-key evidence, and the
  one-time backfill of keys from `output/qa-progress` and `~/Work/qa-runs`.
- `scorecard-ui`: the **Needs your input** review queue.

```
ledger-core ─┬─► grok-pipeline-reader ─┐
             ├─► skill-run-reader ─────┼─► collector ─► scorecard-ui
             └─► jira-github-reader ───┘        ▲
ledger-core ────────────────────────────────────┴──────────► scorecard-ui
```

**Build order:** `ledger-core` → `grok-pipeline-reader` → `collector` (local sources only)
→ `scorecard-ui` = **Milestone 1: real Grok-pipeline numbers on the dashboard** → then
`skill-run-reader` and `jira-github-reader` (in parallel) → `collector` adds them →
**Milestone 2: full Stage 1.**
The dependency direction stays as in the table. The order slices vertically so you see real
data after the first four steps instead of at the end.

## Boundary contract (owned by `ledger-core`, specified in `SPEC-ledger-core.md`)

```js
// One claim row. Readers only emit rows; they never compute metrics.
{ id, lane, date,               // date = the AI action (triage, filing, verification)
  project, view, job, model,    // breakdown dimensions; null when unknown
  facts: { ... },               // lane-specific: triage, hand, defect, fix, label …
  source: { kind, path|url, hash, readAt } }
```

A new lane or dimension means a reader emits new `facts` or fields, plus one registry
entry. The UI picks it up with no change.

## Assumptions (correct any now)

1. **Home:** a new skill `skills/harness-scorecard/` (CLI `bin/qa-skills run harness-scorecard
   collect|status|serve`). Data lives at the primary checkout under
   `output/harness-scorecard/`, per the repo's per-skill output rule. Shared helpers stay
   in `lib/`.
2. **Reuse, not rewrite:**
   - `lib/jira/client.mjs` `searchJqlPages` with the existing `.env` Jira configuration;
   - the `gh` CLI for GitHub;
   - `resolveMainRepoRoot`, `loadNodeSqlite` and `lib/qa-plans/run-reader`;
   - Wilson CI: promote `skills/qa-progress/.../metrics/wilson.mjs` to `lib/` (two consumers),
     with qa-progress re-exporting it so its behavior is unchanged.
3. **Read-only everywhere:** no Jira, GitHub or Jenkins writes, and no edits to files under
   `~/Work`.
4. **Independent of qa-progress:** it reads Jira and GitHub itself and doesn't touch the
   qa-progress store, so ADR-0048 is respected. Some reads are duplicated, in exchange for
   decoupling. An ADR records this at ship time.
5. **Machine:** collection runs on HANM8031-B. The launchd schedule is installed only by an
   explicit command. The dashboard is loopback-only in Stage 1; a hosted read-only view
   comes later.
6. **Label rules:** as in `stage-1-metrics.md` §C. Any project; cutoff 2026-10-01; verify
   labels by resolved / updated date; legacy `ai-fix-confirmation` counts as pass.

## Out of scope for Stage 1

Cost and token receipts (Stage 2); golden sets and model comparison (Stage 3); the
knowledge base (Stage 4); renaming labels in qa-progress or the Jira Bot; a hosted or
shared server.

## Next

When this map is approved, write the module specs in build order, starting with
`SPEC-ledger-core.md` and `SPEC-grok-pipeline-reader.md`, each with its own approval gate.
