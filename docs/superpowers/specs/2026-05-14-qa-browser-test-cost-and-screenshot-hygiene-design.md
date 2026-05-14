# qa-browser-test cost estimation & screenshot hygiene

**Date:** 2026-05-14
**Driver issues observed in `output/qa-browser-test/BCIN-7624/final_report.md`:**

1. **Cost Summary reports all-zero tokens.** 117 scenarios + 14 object-creation runs all wrote `usage.json` with `input_tokens: 0`, `output_tokens: 0`, etc. The aggregator summed zeros and the final report's per-stage table is uninformative.
2. **PNG files accumulate at the worktree root during testing.** A `git status` snapshot of the current worktree shows 36 loose `*.png` files and 60 stray directories (`.shots-s102/`, `.tmp-screenshots/`, `.screenshots/`, `s25-001-leafnode-opened.png`, `scenario15-002-report-opened.png`, …). The existing `screenshotAuditor` only sweeps strays from the run-dir root; anything that lands at the orchestrator's CWD is invisible to it.

---

## Goals

- Replace the zero-filled per-unit `usage.json` sidecars with **orchestrator-side approximate estimates**: token counts derived from prompt/response character length, real `duration_ms`, and a USD cost estimate. The user explicitly accepted an approximate number over an exact one.
- Stop instructing subagents to write fields they have no way to know. Make the orchestrator the single source of truth for per-unit usage.
- Prevent future runs from sprinkling PNGs at the worktree root, and provide a safe, allow-listed cleanup path for the strays already present.

## Non-goals

- Not parsing Claude Code's session JSONL transcripts to recover exact token counts. The char-based approximation is sufficient and avoids fragile coupling to harness internals.
- Not changing `playwright-cli` (external npm package, out of our control).
- Not touching `lib/strategy-test/usageCapture.mjs`'s standalone-runner path; that path already records valid `<usage>` blocks the orchestrator emits and is not the source of the zero-fill problem.
- Not removing any PNGs automatically when the new cleanup script runs — it is opt-in (`--apply`) and the default dry-run lists what *would* move.
- Backfilling `BCIN-7624` (and other historical runs) with retroactive estimates is **out of scope** for the initial implementation; called out under "Stretch / follow-up" below.

---

## Architecture overview

### Issue 1 — Token estimation

Why the zeros happen: the per-unit `usage.json` is written by the *subagent itself* (`qa-scenario-executor`, `qa-object-creator`, `qa-standalone-file-creator`). The Claude Code agent runtime does not expose the running agent's own token counts back to the agent, so the subagent's only option is what the agent prompt currently tells it: *"Use 0 for any field you cannot determine."* `SKILL.md:297` is already honest that *"the orchestrator session's own Claude Code usage is not measured."* Everything downstream sums those zeros.

What we already have on disk after each subagent returns:

- **Prompt text** — `<runDir>/spawn_manifest_exec_<unit>.json` → `requests[0].openclaw.args.task`
- **Response text** — the path in `requests[0].openclaw.args.output_file` (e.g. `scenarios/<id>/result.json`)
- **Wall-clock** — `started_at` / `completed_at` already present in `result.json` plus matching `events.jsonl` entries

That is everything the orchestrator needs to produce an estimate without any agent cooperation.

#### New module — `skills/qa-browser-test/scripts/lib/usageEstimator.mjs`

Pure functions, target < 80 lines:

- `estimateTokensFromText(text) → integer` — `Math.ceil((text?.length ?? 0) / 4)`. Anthropic's published rule-of-thumb is ~4 characters per token for English; this is documented as the approximation used.
- `MODEL_RATES` — constant table mapping known model id prefixes to `{ inputUsdPerMTok, outputUsdPerMTok }`. Initial entries: `claude-opus-4`, `claude-sonnet-4`, `claude-haiku-4`. Unknown models fall back to opus pricing (the conservative upper bound) and the estimate is flagged `model_rate_source: "fallback_opus"`.
- `estimateUsdCost({ inputTokens, outputTokens, model }) → { usd, rate_source }` — pure.
- `estimateUnitUsage({ promptPath, resultPath, model }) → usageObject` — reads both files, computes tokens + USD + parses `duration_ms` and `tool_uses` (from `result.json` step count when present), returns:

  ```jsonc
  {
    "agent": "qa-scenario-executor",
    "object_name": "scenario-01",
    "input_tokens": <int>,
    "output_tokens": <int>,
    "cache_read_tokens": 0,        // not estimable from text; left 0
    "cache_creation_tokens": 0,    // not estimable from text; left 0
    "tool_uses": <int>,
    "duration_ms": <int>,
    "model": "claude-opus-4-7[1m]",
    "usd_estimate": <float>,
    "tokens_source": "estimated_chars_div_4",
    "rate_source": "model_table" | "fallback_opus"
  }
  ```

#### Wiring into `atomicUnitCommit.mjs`

Just before `aggregateRunUsage(...)` at [atomicUnitCommit.mjs:106](../../skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs:106):

1. Locate the unit's spawn manifest:
   - **Scenarios** → `<runDir>/spawn_manifest_exec_<unitId>.json` (one file per scenario, single `requests[0]`).
   - **Objects** → `<runDir>/spawn_manifest_objects.json` is one file containing all object requests; iterate `requests[]` and select the entry whose `openclaw.env.QA_BROWSER_UNIT_ID === unitId`.
   - **Standalone files** → `<runDir>/spawn_manifest_standalone_*.json` matched the same way (env-based lookup).
2. Call `estimateUnitUsage` with the matched request's `args.task` (prompt) and `args.output_file` (response path).
3. Overwrite `<unitDir>/usage.json` (or the standalone `<file>.usage.json`) with the estimated object — unconditionally when both the prompt and the response exist.
4. **Degraded path** — if the spawn manifest or the response file can't be located/read, write a sidecar with `tokens_source: "estimator_skipped"` and a `skip_reason` enum (`"prompt_not_found"`, `"response_not_found"`, `"manifest_parse_error"`), leaving token fields at 0. This is observable in the final report and signals the orchestrator path was bypassed for this unit.

Function `commitUnit` stays small; the lookup logic goes in a separate helper `resolveUnitPromptPath(runDir, kind, unitId)` to keep file-size discipline (CLAUDE.md: < 200 lines / < 20-line functions).

#### Aggregator updates — `runUsageAggregator.mjs`

- Add `input_tokens` + `output_tokens` + `usd_estimate` to the aggregated `totals` object (`runUsageAggregator.mjs:10-12`).
- When every captured sidecar carries `tokens_source` starting with `"estimated_"`, set `canonical.tokens_source = "estimated"` and `canonical.breakdown_status = "estimated_total_and_io"`. If a mix is observed (unlikely once the subagent sidecar instruction is removed), label `breakdown_status = "estimated_partial"` and include a `mixed: true` marker.

#### Final report changes — `finalReportBuilder.mjs`

- Add a one-line preamble in the Cost Summary section: *"Token counts are estimated from prompt + response character length (≈4 chars/token, Anthropic's published rule-of-thumb). USD cost is a back-of-envelope estimate using public model rates; treat all numbers as ±30%."*
- The per-stage table gains a **`USD est.`** column. Existing columns (`Input tok`, `Output tok`, `Cache read`, `Cache creation`, `Total`) stay; cache columns will read 0 (left explicitly 0 in the estimator) and the preamble notes that.

#### Subagent prompt simplification

Drop the entire usage-sidecar block from the inputs that flow into per-unit prompts:

- Remove `usageSidecarBlock` from [unitPromptBlocks.mjs](../../skills/qa-browser-test/scripts/lib/unitPromptBlocks.mjs) (function deleted) and stop assembling it into per-unit task strings.
- Remove the `## Usage Sidecar` section from [.claude/agents/qa-scenario-executor.agent.md](../../.claude/agents/qa-scenario-executor.agent.md), [.claude/agents/qa-object-creator.agent.md](../../.claude/agents/qa-object-creator.agent.md), and [.claude/agents/qa-standalone-file-creator.agent.md](../../.claude/agents/qa-standalone-file-creator.agent.md). Subagents are no longer asked to write `$QA_BROWSER_USAGE_PATH`; the orchestrator writes it.
- The env var `$QA_BROWSER_USAGE_PATH` is still set by the spawn manifest (the orchestrator uses the same path it would have told the subagent to use), but it's now an orchestrator-internal output target only.

### Issue 2 — Screenshot containment

Three layers, ordered by reliability:

#### Layer A — Pin Bash CWD in the subagent prompt (prevention)

Add a single line to `screenshotBlock` in [unitPromptBlocks.mjs:1-12](../../skills/qa-browser-test/scripts/lib/unitPromptBlocks.mjs:1-12):

> *"As your **first** Bash call, run `cd "$QA_BROWSER_SCREENSHOT_DIR"`. Every subsequent `playwright-cli screenshot --filename=...` should pass an absolute path under `$QA_BROWSER_SCREENSHOT_DIR`. If you forget the absolute path, the relative filename now resolves inside this directory rather than the worktree root."*

This is the cheapest fix but agents drift, so Layer B is the safety net.

#### Layer B — Expand `screenshotAuditor` to sweep the worktree root via an allow-list

Extend [screenshotAuditor.mjs](../../skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs):

- New helper `listAllowListedRepoRootStrays(repoRoot)` — returns *files* (and *files inside flagged directories*) at the repo root that match a fixed allow-list of QA-shaped names:

  ```
  Directories: .shots-*/   .tmp-screenshots*/   .screenshots/
  Files:       NNN-*.png             (^[0-9]{3}-.+\.png$)
               sNN-*.png             (^s\d+-.+\.png$)
               scenarioNN-*.png      (^scenario\d+-.+\.png$)
               scenario-NN-*.png     (^scenario-\d+-.+\.png$)
  ```

  Everything matched is treated as a "stray that QA emitted." Anything else at the worktree root is left alone (a developer's `mock.png` survives).

- Extend the existing `auditScreenshots(runDir, currentUnit)` to call `listAllowListedRepoRootStrays(resolveRepoRoot())` after the existing run-dir pass, and route the matched files through the same rename-into-unit-screenshots-dir logic. The flagged top-level directories (`.shots-*` etc.) are flattened: contents are moved file-by-file, then the now-empty directory is removed.

- The existing comment at [screenshotAuditor.mjs:62](../../skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs:62) about attribution-to-currentUnit being approximate under sequential dispatch still applies. No new parallel-safety guarantees are introduced.
- **Stale-stray caveat:** if a *previous crashed run* left allow-listed strays at the repo root, they will be attributed to the *next* run's first unit that commits. Acceptable trade-off — the user should `bin/qa-cleanup-strays --apply` between runs if they want a clean baseline. The Stage 1 init flow could call the same cleanup at run start, but doing that automatically is out of scope here (one mutation point only — the auditor — for this design).

#### Layer C — `bin/qa-cleanup-strays` + `.gitignore`

New bash script `bin/qa-cleanup-strays`, ~30 lines, dry-run by default, `--apply` to mutate:

- Lists strays at repo root matching the allow-list patterns above.
- For matched files: moves into `output/qa-browser-test/_orphan_screenshots/<ISO-timestamp>/`.
- For `.tmp-screenshots*/` directories specifically: deletes (these are explicitly temporary).
- Prints a one-line-per-stray summary plus a final tally.
- Exits 0 on success, 1 if `--apply` was passed but any move/delete failed.

Append to the repo-root `.gitignore`:

```
/.shots-*/
/.tmp-screenshots*/
/.screenshots/
/[0-9][0-9][0-9]-*.png
/s[0-9]*-*.png
/scenario-[0-9]*-*.png
/scenario[0-9]*-*.png
```

All patterns anchored with `/` so they only match the repo root, not e.g. PNGs deeper in `skills/*/scripts/test/fixtures/`.

---

## Data flow

```
[Orchestrator emits spawn_manifest_exec_<unit>.json]
         |
         v
[Agent({prompt}) ─► subagent writes result.json, screenshots, findings]
         |
         v
[commitUnit() invoked by orchestrator]
   ├── reads spawn_manifest task  (prompt)         } estimateUnitUsage
   ├── reads result.json          (response)       } writes usage.json
   ├── reads result started_at/completed_at        } from orchestrator side
   ├── auditScreenshots(runDir, currentUnit)
   │     ├── sweeps runDir-root strays  (existing)
   │     └── sweeps repo-root allow-list strays  (new)
   ├── reconcileFromDisk(runDir)
   └── aggregateRunUsage({ runDir })
         └── writes run_usage.json (estimated totals)
```

The flow is unchanged for the subagent — only the orchestrator's commit step does more work.

---

## File-by-file change list

**New files:**

- `skills/qa-browser-test/scripts/lib/usageEstimator.mjs` — pure estimator + USD cost helpers.
- `skills/qa-browser-test/scripts/test/usageEstimator.test.mjs` — unit + integration tests.
- `bin/qa-cleanup-strays` — bash cleanup script.
- `tests/qa-cleanup-strays.sh` — bash unit test for the cleanup script.

**Modified files:**

- `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs` — call `estimateUnitUsage`, overwrite `usage.json`, before `aggregateRunUsage`.
- `skills/qa-browser-test/scripts/lib/runUsageAggregator.mjs` — sum `input_tokens` + `output_tokens` + `usd_estimate`; surface `tokens_source` + `breakdown_status` labels.
- `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` — preamble + `USD est.` column.
- `skills/qa-browser-test/scripts/lib/unitPromptBlocks.mjs` — augment `screenshotBlock` with the `cd` instruction; remove `usageSidecarBlock`.
- `skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs` — add allow-listed repo-root sweep.
- `skills/qa-browser-test/SKILL.md` — update the cost-tracking subsection (and the per-unit usage sidecar paragraph) to describe estimator + repo-root sweep.
- `.claude/agents/qa-scenario-executor.agent.md`, `.claude/agents/qa-object-creator.agent.md`, `.claude/agents/qa-standalone-file-creator.agent.md` — remove the `## Usage Sidecar` section.
- `.gitignore` — repo-root anchored allow-list patterns.
- `skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`, `runUsageAggregator.test.mjs`, `screenshotAuditor.test.mjs`, `finalReportBuilder.test.mjs` — extend existing tests.

---

## Testing plan (TDD per CLAUDE.md)

| Layer | Test file | Style |
|---|---|---|
| `estimateTokensFromText`, `estimateUsdCost` (pure) | `usageEstimator.test.mjs` | Pure unit — known input strings + known model → asserted tokens, USD |
| `estimateUnitUsage` (reads files) | `usageEstimator.test.mjs` | Integration — `mkdtempSync` with fixture spawn manifest + result.json |
| `commitUnit` wiring | `atomicUnitCommit.test.mjs` (extend) | Integration — assert usage.json overwritten with `tokens_source: "estimated_chars_div_4"` and non-zero tokens |
| Aggregator labels & totals | `runUsageAggregator.test.mjs` (extend) | Integration — fixture run dir with two estimated sidecars; assert canonical totals + `tokens_source: "estimated"` |
| Allow-list repo-root sweep | `screenshotAuditor.test.mjs` (extend) | Integration — temp repo + run dir; drop matching + non-matching PNGs at repo root; assert matching moved, non-matching untouched |
| Final report cost section shape | `finalReportBuilder.test.mjs` (extend) | Snapshot the new preamble + USD est. column |
| `bin/qa-cleanup-strays` | `tests/qa-cleanup-strays.sh` | Bash unit test — create fixtures, run `--apply`, assert files moved/deleted, dry-run leaves filesystem unchanged |

Per CLAUDE.md: no mocking the module under test; integration tests use `mkdtempSync` and real env vars rather than mocking I/O.

---

## Rollout

Two reviewable PRs, both small:

1. **PR1 — Token estimation.** New `usageEstimator.mjs`, wire into `atomicUnitCommit.mjs`, aggregator labels, final report column, drop subagent usage-sidecar instructions, SKILL.md update, tests. ~10 files touched.
2. **PR2 — Screenshot containment.** Auditor allow-list sweep, `screenshotBlock` `cd` line, `bin/qa-cleanup-strays`, `.gitignore`, SKILL.md update, tests. ~6 files touched.

After PR2 merges: run `bin/qa-cleanup-strays --apply` once in the current worktree to remove the existing 36 PNGs + 60 dirs. This is operational cleanup, not a code change.

---

## Risks and mitigations

- **USD estimate misleads if model is unrecognized.** Mitigation: explicit `rate_source: "fallback_opus"` marker on the sidecar and surfaced in the final report. Opus rates are the upper bound; under-counting is avoided.
- **Char/4 estimate skews high on prompts with lots of code or JSON-heavy responses** (closer to 3 chars/token). Mitigation: documented as ±30% in the report preamble. Acceptable given the user's "approximate is fine" constraint.
- **Allow-list misses a future stray pattern** the harness invents. Mitigation: patterns are easy to extend; adding a new pattern is a single-line change in `screenshotAuditor.mjs` plus `.gitignore`. The allow-list approach is preferred over blanket `*.png` sweep because the worktree root is shared with human-authored content.
- **Subagent regression.** Removing the usage-sidecar instruction means the orchestrator must always run `estimateUnitUsage`. If `commitUnit` is bypassed for some path, the unit's `usage.json` won't exist. Mitigation: `runUsageAggregator` already tolerates missing `usage.json` (`missing_keys` mechanism); test coverage asserts the happy path and the degraded path defined above (`tokens_source: "estimator_skipped"` with a typed `skip_reason`).

---

## Stretch / follow-up (out of scope)

- **`bin/qa-backfill-usage <runDir>`** — retroactive estimator for historical runs. The prompts (`spawn_manifest_*.json`) and results (`result.json`) are preserved on disk for `BCIN-7624` and presumably other completed runs, so backfill is mechanically feasible. Not part of this design's deliverable but called out as a small follow-up.
- **Parallel-dispatch safety for the auditor.** Today's sequential dispatch makes the "attribute all strays to currentUnit" assumption safe. If Stage 6 ever parallelizes, the auditor needs per-subagent attribution (e.g. capture a snapshot of the worktree-root PNG set at dispatch time and diff at commit time).
