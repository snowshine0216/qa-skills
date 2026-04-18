# qa-plan-orchestrator — token & timing tracking + GitHub-issue filing

Date: 2026-04-18
Status: approved (brainstorm), awaiting implementation plan
Related: [qa-browser-test cost-tracking PR #115](https://github.com/xuyin_mstr/qa-skills/pull/115)

## Goal

Add per-stage + per-round **timing** and **token-usage** tracking to
`qa-plan-orchestrator` (production `run.sh` flow and `run-eval.mjs` benchmark
flow) by reusing the existing shared libraries `lib/cost-tracker/` and
`lib/github-issue-creator/`. After Phase 7, produce an aggregated cost report
and spawn an `improvement-suggester` agent. Prompt the user to select which
suggestions to log to GitHub. When no token report is available, fall back to
a deterministic character-based estimation so the report never reads
`not_reported` silently.

## Non-goals

- Replacing the existing per-phase `run.json` timestamp bookkeeping.
- Measuring internal sub-steps finer than "one phase, one round" (e.g.
  per-validator time).
- Cross-run aggregation or dashboards beyond what `run-eval.mjs` already does.
- Billing-grade token accounting. The estimator is a best-effort fallback.

## Architecture

Three concentric boundaries; each does one thing only:

```
┌─────────── run.sh (orchestrator shell) ─────────────────┐
│  run_phase <phase>:                                     │
│    ① emit START event (attempt = current round)        │
│    ② node runPhase.mjs <phase>                         │
│    ③ emit END event                                    │
│                                                         │
│  (after phase7)                                         │
│    ④ aggregate   → cost_report.{json,md}               │
│    ⑤ suggest     → improvement_suggestions.md          │
│    ⑥ file-issues → github_issues_filed.json            │
└─────────────────────────────────────────────────────────┘

┌──── lib/cost-tracker (shared) ──────────────────────────┐
│  buildStartEvent / buildEndEvent / aggregateEvents      │  unchanged
│  usageParser    (markdown block + json sidecar)         │  extended
│  reportBuilder  (markdown render)                       │  unchanged
│  tokenEstimator.mjs  (NEW char/4 fallback, pure)        │  new
│  suggestionManifest.mjs                                 │  reused
└─────────────────────────────────────────────────────────┘

┌──── lib/github-issue-creator (shared) ──────────────────┐
│  fileIssuesForSuggestions / isGhAvailable / parser      │  unchanged
│  stageRunner.mjs (NEW — hoisted from qa-browser-test)   │  moved
└─────────────────────────────────────────────────────────┘

┌──── skills/qa-plan-orchestrator ────────────────────────┐
│  scripts/lib/costHookBridge.mjs   (stage→file map)      │  new
│  scripts/lib/costTrackerHook.mjs  (CLI entry)           │  new
│  scripts/lib/promptBuilders.mjs   (usage-block instr)   │  modified
│  scripts/run.sh                   (hook calls)          │  modified
│  benchmarks/qa-plan-v2/run-eval.mjs (same hooks)        │  modified
└─────────────────────────────────────────────────────────┘
```

The cost-tracker library stays skill-agnostic. The only skill-specific logic
is the stage→file map (`costHookBridge.mjs`), which is also where rounds get
resolved.

## Components

### lib/cost-tracker/tokenEstimator.mjs (new, pure)

```js
export function estimateTokensFromText(text, { role = 'output' } = {}) {
  const chars = String(text || '').length
  const est = Math.max(0, Math.round(chars / 4))
  return role === 'input'
    ? { input: est, output: 0, cache_read: 0, cache_creation: 0 }
    : { input: 0, output: est, cache_read: 0, cache_creation: 0 }
}
```

Heuristic: ~4 chars per token for English + markdown. The estimator only
populates the requested role (default `output`) — input-side estimation
requires the prompt, which the hook does not always have on hand.
Source-of-truth stays the agent's own `## Usage` block; this fallback only
kicks in when the block is missing.

### lib/cost-tracker/usageParser.mjs (modified)

Add one function:

```js
// Parses ## Usage blocks + usage_<stage>.json sidecars as before; when a file
// is present but has no parseable block, applies the estimator and tags
// source: 'estimated'. Completely missing files tag 'not_reported'.
export async function collectUsageReportsWithFallback(runDir, {
  stageFiles,   // same shape as collectUsageReports
  estimator,    // injected tokenEstimator.estimateTokensFromText
})
```

`collectUsageReports` stays untouched so qa-browser-test continues to behave
identically.

### lib/cost-tracker/reportBuilder.mjs (unchanged)

Existing table already renders an `Attempt` column (see
`reportBuilder.mjs:26`). For qa-plan-orchestrator, rounds map directly onto
that column — no schema or render change needed.

### lib/github-issue-creator/stageRunner.mjs (moved)

Lifted from `skills/qa-browser-test/scripts/lib/githubIssuesStage.mjs`,
parameterised so `runReportRelPath` is required (no more hard-coded
`output/qa-browser-test/...`). qa-browser-test re-exports from the new
location; its existing test suite stays green.

### skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs (new, pure)

```js
// Builds the stage→file map consumed by costTrackerHook aggregate.
//
// For each phase, maps (phase, round) to the artifact file whose ## Usage
// block we expect. Multi-subagent phases (phase1 source families, phase3
// research topics) produce one entry per subagent, keyed by a sub-stage id
// (e.g. "phase1::jira", "phase3::tavily::report_editor_workstation").
export function buildStageFileMap({ featureId, task, runDir })
```

Pure function — the hook handles I/O.

### skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs (new)

CLI entry point. Supports five subcommands:

| subcommand | reads | writes |
| --- | --- | --- |
| `start <runDir> <stage> [<attempt>]` | — | append to `cost_events.jsonl` |
| `end   <runDir> <stage> [<attempt>]` | — | append to `cost_events.jsonl` |
| `aggregate <runDir> --run-id <id>` | events + stage files | `cost_report.{json,md}` |
| `suggest <runDir> --run-id <id>` | `cost_report.json`, `qa_plan_final.md`, lessons | emits `SPAWN_MANIFEST` for `improvement-suggester` |
| `file-issues <runDir> --run-id <id> [--dry-run]` | `improvement_suggestions.md` | `github_issues_filed.json` |

Every subcommand is fire-and-forget: any exception is logged as a non-fatal
warning, and the process exits 0 so the parent shell never aborts.

### skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs (modified)

A single exported constant `USAGE_REPORTING_INSTRUCTION` is appended to every
phase prompt: phase1 (per source family), phase3, phase4a, phase4b, phase5a,
phase5b, phase6. Wording lifted verbatim from qa-browser-test so agents that
already know the pattern don't need to be re-trained.

### skills/qa-plan-orchestrator/scripts/run.sh (modified)

```bash
CURRENT_ROUND="$(current_round_for_phase "$PHASE_NAME" "$RUN_DIR")"
node "$HOOK" start "$RUN_DIR" "$PHASE_NAME" "$CURRENT_ROUND" || true
run_phase "$PHASE_NAME"
node "$HOOK" end   "$RUN_DIR" "$PHASE_NAME" "$CURRENT_ROUND" || true
```

After phase 7:

```bash
node "$HOOK" aggregate   "$RUN_DIR" --run-id "$ISSUE_KEY"   || true
node "$HOOK" suggest     "$RUN_DIR" --run-id "$ISSUE_KEY"   || true
node "$HOOK" file-issues "$RUN_DIR" --run-id "$ISSUE_KEY" ${DRY_RUN_FLAG} || true
```

The `current_round_for_phase` helper reads `task.json` and returns
`phaseN_round + 1` for round-tracked phases; `1` otherwise.

### benchmarks/qa-plan-v2/run-eval.mjs (modified)

Per-case, the harness invokes the same hook subcommands at identical moments.
Each case's `runDir` gets its own `cost_events.jsonl` / `cost_report.{json,md}`.
The final aggregate output (`benchmarks/qa-plan-v2/results/cost_summary.json`)
cross-joins per-case reports so benchmark drift is visible at a glance.

An env flag `FQPO_AUTO_SKIP_ISSUES=true` is set by the eval harness so the
interactive `file-issues` step is bypassed automatically; suggestions are
still written, just not filed.

## Data flow

### Per phase

1. `run.sh` reads `task.json`, resolves `current_round`.
2. Hook appends `{kind: 'start', stage, attempt, ts}` to `cost_events.jsonl`.
3. Phase executes (`runPhase.mjs`); subagent writes its artifact with a
   `## Usage` block at the end.
4. Hook appends `{kind: 'end', …}` to the same file.

### After phase 7

1. `aggregate` reads `cost_events.jsonl` + calls `buildStageFileMap(task)` to
   know which files to parse.
2. For each mapped stage, try `parseUsageBlock` first; fall back to
   `estimateTokensFromText`; final fallback `not_reported`.
3. `aggregateEvents` merges events + usage; result is written to
   `cost_report.json` + rendered to `cost_report.md`.
4. `suggest` emits a `SPAWN_MANIFEST` built by the existing
   `suggestionManifest.mjs`; the agent writes
   `improvement_suggestions.md`.
5. `file-issues` parses the suggestions file, prints a numbered list, prompts
   the user (`1,3,5` / `all` / `none`), invokes
   `fileIssuesForSuggestions(...)`, and writes `github_issues_filed.json`.

## Error handling

- Cost tracking never blocks: shell hooks suffix `|| true`; the Node hook
  wraps everything in a single try/catch that exits 0.
- Missing `## Usage` block → estimator runs; `tokens_source: 'estimated'`.
- Corrupt `cost_events.jsonl` line → warn + skip (`aggregateEvents` already
  tolerates this).
- `gh` absent or unauthed → `isGhAvailable()` returns false;
  `github_issues_filed.json` records `skipped: 'gh-missing'`.
- User declines filing → `skipped: 'user-declined'`.
- Dry-run mode → existing `lib/github-issue-creator` behaviour: record the
  command that would have been run; don't execute it.
- Benchmark runs (`FQPO_AUTO_SKIP_ISSUES=true`) → auto-skip the prompt;
  suggestions are still written.

## Testing

Per `CLAUDE.md`: tests live in dedicated `test/` subfolders mirroring source
paths. TDD (red → green → refactor).

### New unit tests

- `lib/cost-tracker/tests/tokenEstimator.test.mjs` — heuristic correctness,
  empty / huge / unicode inputs.
- `lib/cost-tracker/tests/usageParser.test.mjs` — new
  `collectUsageReportsWithFallback`: block present, block missing →
  estimated, file missing → not_reported.
- `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs` —
  stage→file map across rounds, multi-subagent phases (phase1 source
  families, phase3 research topics).

### New integration tests

- `skills/qa-plan-orchestrator/scripts/test/costTrackerHook.smoke.test.mjs` —
  subprocess smoke: start/end/aggregate round-trip in a real tmp run-dir.
- `lib/github-issue-creator/tests/stageRunner.test.mjs` — covers the moved
  file; dry-run path asserts the `gh` command string.

### Eval-harness test

- `skills/qa-plan-orchestrator/scripts/test/runEvalCost.test.mjs` — fixture
  run-dir with seeded events + usage files; asserts `cost_report.json`
  exists and token totals are non-zero; asserts `FQPO_AUTO_SKIP_ISSUES=true`
  prevents the interactive prompt.

### Must-stay-green

- qa-browser-test cost-tracker + github-issues suite (re-exports preserved).
- qa-plan-orchestrator `runPhase.test.mjs`, `run-eval.test.mjs`.

## Rollout

1. Land shared-library changes first (`tokenEstimator.mjs`, `usageParser`
   fallback, `stageRunner.mjs` hoist) with re-exports in qa-browser-test so
   its suite stays green on the same commit.
2. Land the qa-plan-orchestrator wiring (prompt instruction, `run.sh` hooks,
   CLI hook script).
3. Land the benchmark wiring (`run-eval.mjs`).
4. Dry-run on one Jira ticket end-to-end; verify `cost_report.md` rendering
   and `github_issues_filed.json` under `--dry-run`.

## Open questions (none blocking)

- Do we want `cost_report.html` (stretch) in addition to `cost_report.md`?
  Not in this spec; revisit if the markdown becomes unreadable.
- Should the estimator derive an input-side estimate from prompt files?
  Possible, but it would need the hook to know each phase's prompt file,
  expanding the stage→file map. Deferred — output-only is enough signal for
  the improvement-suggester.
