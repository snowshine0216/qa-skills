# qa-browser-test Enhancements — P2 Fixes, Cost Tracker, Improvement Suggester, GitHub Issue Stage

**Status:** Draft
**Date:** 2026-04-18
**Scope:** qa-browser-test skill, strategy-knowledge content, shared `lib/cost-tracker/` and `lib/github-issue-creator/` modules
**Related:** TODOS.md → `## qa-browser-test` P2 items; HANDOFF.md 2026-04-18

---

## Motivation

Three user-driven needs:

1. Two P2 correctness bugs in `progressReconciler` remain from the BCIN-2681 run: running `--reconcile-progress` twice overstates step-level failure glyphs, and the per-scenario `**Status:**` header line is never flipped from `⏳ Pending` even after scenarios complete. Both are cosmetic/inspection defects but misleading when triaging runs.
2. A recurring QA footgun discovered during recent runs: setting a **language preference** in MicroStrategy Library does not take effect until the user logs out and back in. This keeps surfacing as confusion in test scenarios — it belongs in operational knowledge.
3. The team has no way to see where time and tokens are spent across the pipeline. Adding a cost tracker gives us:
   - data to justify prompt/pipeline optimizations,
   - an auto-generated list of improvement suggestions per run,
   - a user-facing prompt to file those suggestions as GitHub issues on the spot.

Shared-lib placement means `qa-plan-orchestrator` (and any future multi-stage skill) inherits both the cost tracker and the GitHub-issue filer without duplication.

---

## Architecture

### Module layout

```
lib/
  cost-tracker/
    index.mjs                 # pure: startStage, endStage, mergeUsage, aggregate
    reportBuilder.mjs         # pure: JSON + markdown formatters
    usageParser.mjs           # pure: parse `## Usage` blocks + usage_*.json sidecars
    suggestionManifest.mjs    # pure: spawn-manifest builder for improvement-suggester agent
    tests/
      index.test.mjs
      reportBuilder.test.mjs
      usageParser.test.mjs
      suggestionManifest.test.mjs
  github-issue-creator/
    index.mjs                 # I/O boundary: thin wrapper around `gh issue create`
    issueBodyBuilder.mjs      # pure: format issue title + body from a suggestion object
    bulkSelector.mjs          # I/O: parse user selection (stdin OR env override)
    tests/
      issueBodyBuilder.test.mjs
      bulkSelector.test.mjs
      index.test.mjs          # uses GH_ISSUE_DRY_RUN=1 — builds command, does not exec

skills/qa-browser-test/scripts/lib/
  costTrackerHook.mjs         # skill-local ~30-line CLI; bash calls it as pre/post
  suggestionAgent.mjs         # wires cost_report.json into the shared suggestionManifest builder
  githubIssuesStage.mjs       # Stage 11 orchestrator
  progressReconciler.mjs      # (modified) idempotency + Status line flip
```

### Data flow

```
run.sh --qa-plan ...
  └── run_stage <name>
        ├── pre:  node costTrackerHook.mjs start  <runDir> <stage>   # writes cost_events.jsonl row
        ├── body: node runStage.mjs <stage> ...                      # unchanged
        └── post: node costTrackerHook.mjs end    <runDir> <stage>   # writes cost_events.jsonl row
                                                                     # + scans for usage.json / ## Usage

After Stage 10 (final_report):
  Stage 10.5 — suggestion_generation
    ├── builds spawn manifest (cost_report.json, final_report.md, lessons_learned.md → agent)
    └── agent writes improvement_suggestions.md  (structured blocks: title, category,
        severity, body, suggested_issue_title)

Stage 11 — github_issues
    ├── parse improvement_suggestions.md
    ├── print numbered list (title + severity)
    ├── prompt: "Enter numbers to file (e.g. 1,3,5 / all / none):"
    ├── for each selected: gh issue create via lib/github-issue-creator/
    └── write github_issues_filed.json  { filed: [...], failed: [...] }
```

### State files (per run, under `${RUN_DIR}`)

| File | Owner | Schema |
|---|---|---|
| `cost_events.jsonl` | `costTrackerHook` | one row per {start, end} per stage/attempt |
| `cost_report.json` | `lib/cost-tracker` aggregate step | final rolled-up summary (see below) |
| `cost_report.md` | `lib/cost-tracker` | human-readable render |
| `improvement_suggestions.md` | suggester agent | numbered sections |
| `github_issues_filed.json` | Stage 11 | `{ filed: [{number,url,title}], failed: [{reason,title}] }` |

### `cost_report.json` schema

```json
{
  "run_id": "BCIN-2681",
  "started_at": "2026-04-18T03:00:00Z",
  "ended_at": "2026-04-18T03:22:00Z",
  "duration_ms": 1320000,
  "stages": [
    {
      "stage": "dependency_classification",
      "attempt": 1,
      "started_at": "...",
      "ended_at": "...",
      "duration_ms": 45000,
      "tokens": { "input": 2300, "output": 800, "cache_read": 0, "cache_creation": 0 },
      "tokens_source": "usage.json"
    }
  ],
  "totals": {
    "duration_ms": 1320000,
    "input_tokens": 23000,
    "output_tokens": 9400,
    "cache_read_tokens": 4000,
    "tokens_covered_stages": 4,
    "tokens_missing_stages": 2
  }
}
```

### Improvement suggestion schema (in `improvement_suggestions.md`)

Each suggestion is a level-2 section followed by an HTML-comment metadata block (keeps rendering clean in GitHub + is trivially parseable):

    ## 1. Stage 7 execution dominates wall clock

    <!-- suggestion-meta
    category: performance
    severity: significant
    suggested_issue_title: qa-browser-test — batch scenario dispatch in Stage 7
    -->

    **Finding:** Stage 7 (execution) ran 18 min; only 4 min was on-agent work.
    **Evidence:** `cost_report.json` stage.duration_ms=1080000, sum(scenario_agent_ms)=240000.
    **Suggestion:** Dispatch scenarios in batches of N in parallel instead of sequentially.

`severity` values: `minor` | `significant`. Parser extracts fields by line-prefix match inside the `suggestion-meta` comment; any malformed block is skipped with a warning.

### Agent `## Usage` block — canonical format

Subagent prompts are updated to append this block at the end of their markdown output (when the output format is markdown) or to write `usage_<stage>.json` with the same keys (when output is JSON):

    ## Usage

    - input_tokens: 2300
    - output_tokens: 800
    - cache_read_tokens: 0
    - cache_creation_tokens: 0

`usageParser.mjs` accepts either form. Missing keys default to 0. If neither the block nor the sidecar is present, the stage is recorded as `tokens_source: "not_reported"`.

---

## Components

### P2 fix: progressReconciler double-run idempotency

**File:** `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`

**Fix:** Skip any scenario whose block already contains a `[!]` or `[~]` step marker — `updateScenarioStepBoxes` on an already-ticked block is what causes the 10-marker overstatement. A single line guard at the top of the scenario loop:

```js
const alreadyTicked = hasNonPendingStepBox(md, result.scenario_id)
if (alreadyTicked) continue
```

`hasNonPendingStepBox` is a new pure helper in `progressMdWriter.mjs` that greps the scenario's block for `[!]` or `[~]`.

### P2 fix: reconciler flips scenario Status line

**Fix:** After `updateScenarioStepBoxes`, also call the existing `updateScenarioStatusInFile` helper (already in `progressMdWriter.mjs`, per TODOS) with the mapped status (`pass` → `✅ Pass`, `fail` → `❌ Fail`, `blocked` → `🚫 Blocked`).

### strategy-knowledge article

**Path:** `knowledge/operational/language-preference-requires-relogin.md`
**Catalog entry:** appended to `knowledge/_catalog.json` with tags `[preference, locale, language, authentication, re-login]` and source `qa-browser-test` / observed during BCIN-2681-family runs.

**Body** captures: where the preference toggle lives (My Preferences → Language), that the setting is persisted server-side on save but not applied to the active session, and the required user action — sign out, then sign back in, so the new language bundle loads. Includes a short "how to test this in an automated run" note.

### `lib/cost-tracker/`

Pure functions return new state objects. No mutations. Top-level API:

- `buildStartEvent(stageName, attempt, timestamp) → event`
- `buildEndEvent(stageName, attempt, timestamp) → event`
- `aggregateEvents(events, usageReports) → costReport`
- `renderReportMarkdown(costReport) → string`

I/O is isolated to two tiny wrappers: reading `cost_events.jsonl`, writing `cost_report.json` and `cost_report.md`.

### `lib/github-issue-creator/`

- `buildIssueBody(suggestion, runContext) → { title, body, labels }` — pure
- `parseUserSelection(input, totalCount) → number[]` — pure (accepts `"1,3,5"`, `"all"`, `"none"`, `""` → none)
- `createIssue(title, body, labels, { repo, dryRun }) → { number, url }` — I/O (wraps `gh issue create`)
- `runBulkSelection(suggestions, { stdin, env }) → { filed, failed }` — I/O orchestrator

---

## Error handling

| Failure | Behavior |
|---|---|
| `costTrackerHook` throws | log warning to stderr, exit 0 — never fails parent stage |
| No `## Usage` block in agent output | record `tokens_source: "not_reported"`, continue |
| Suggestion agent fails | write stub `improvement_suggestions.md` with failure note; Stage 11 sees 0 suggestions and exits 0 |
| `gh` binary missing | Stage 11 prints install hint and exits 0 (non-fatal) |
| `gh issue create` fails for one suggestion | record in `github_issues_filed.json.failed`, continue others |
| `improvement_suggestions.md` missing when Stage 11 runs | Stage 11 no-ops with log message |
| `QA_BROWSER_SKIP_CONFIRM=true` (CI/automation) | Stage 11 auto-skips unless `QA_BROWSER_AUTO_FILE_ISSUES=true` also set |

---

## Testing

- **Pure-function unit tests** — `lib/cost-tracker/tests/*` and `lib/github-issue-creator/tests/*` — zero mocks, pass fixtures, assert outputs.
- **Integration tests** at I/O boundary — cost_events.jsonl read/write against `mkdtempSync` temp dirs; `gh` CLI wrapper test uses `GH_ISSUE_DRY_RUN=1` to build the command without spawning.
- **Regression tests** for both P2 fixes — fixture with 5 scenarios → run `reconcileProgress` twice → assert file byte-identical; second assertion that after reconcile, each scenario's `**Status:**` line matches its result status.
- **Stage 11 test** — drives `runBulkSelection` with `GH_ISSUE_SELECTION_OVERRIDE=1,3` env var; asserts correct issues attempted.
- No `vi.mock` of modules under test. CLI entry subprocess smoke tests via `spawnSync(process.execPath, ...)`.

---

All new tests live under `lib/cost-tracker/tests/`, `lib/github-issue-creator/tests/`, and `skills/qa-browser-test/scripts/test/`. Vitest picks them up by existing globs — no new test runner plumbing.

---

## Rollout / backwards compatibility

- New `cost_events.jsonl` + `cost_report.{json,md}` files are additive; absence doesn't break existing runs.
- Stage 11 is new and behind an interactive prompt + skip-confirm guard; default CI behavior is "skip".
- `qa-plan-orchestrator` wires up cost tracker in a follow-up PR (out of scope for this spec, but the lib API is designed for it — explicitly no qa-browser-test-isms in `lib/cost-tracker/`).
- Subagent prompts are updated stage-by-stage to emit `## Usage` blocks; stages without it record `tokens_source: "not_reported"` and the report surfaces the coverage ratio. No hard dependency on prompt migration completing in one PR.

---

## Out of scope

- Changing the spawn bridge to natively capture usage from Claude Code's Agent tool response — this would obsolete the `## Usage` self-report pattern, but is a separate design.
- Cross-run historical cost dashboards (e.g. "BCIN-2681 over time") — we store per-run JSON which makes this trivial to build later.
- P3 items from TODOS.md (`runExecution writes Status Summary per-iteration` and Advisory severity tiers).
- qa-plan-orchestrator integration of the shared libs — lands in a follow-up PR.
