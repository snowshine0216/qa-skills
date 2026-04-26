# qa-browser-test finding-capture contract enforcement

**Date:** 2026-04-26
**Status:** Approved design, awaiting implementation plan
**Owner:** QA tooling
**Approach chosen:** 3A + 3B + 3C bundled (observability + mandatory write-meta + interactive prompt)

## Purpose

Enforce the `strategy-test` finding-capture contract at the
qa-browser-test orchestrator boundary. In run `BCFR-3695`, every spawned
`qa-object-creator` and `qa-scenario-executor` subagent had the contract
in its prompt ("MUST capture findings via `bin/strategy-test-run
capture-finding`"), but the strategy-test run dir at
`output/strategy-test/runs/BCFR-3695/` ended up with no `findings.jsonl`
at all — zero findings captured across the whole run, even for the one
scenario that completed successfully.

The contract today is text-only. There is no post-dispatch verification
on the orchestrator side, so silent zero-capture is invisible.

This design adds three coordinated layers:

- **3A** — observability: the orchestrator records per-subagent finding
  deltas in meta files and surfaces them in the final report.
- **3B** — tooling enforcement: `runStage.mjs write-meta` requires
  `--findings-count <n>`, making the count a literal CLI argument the
  orchestrator must compute and pass.
- **3C** — interactive handoff: when a subagent returns with zero
  findings and the run is interactive, the orchestrator runs an
  `AskUserQuestion` so the human operator can capture a finding manually
  or explicitly decline.

## Background — the actual finding-capture flow

The strategy-test SKILL.md describes two paths:

- **Companion-runner path** (default for qa-browser-test): subagents call
  `bin/strategy-test-run capture-finding <runDir> --from-file <json>`,
  which appends to `<strategyTestRunDir>/findings.jsonl`
  ([`sessionRunner.mjs:116`](lib/strategy-test/sessionRunner.mjs:116)).
  At Stage 7 (`knowledge_save`), `bin/strategy-test-run finalize` reads
  this file, runs consolidation through
  [`consolidator.mjs`](lib/strategy-test/consolidator.mjs), and stages
  promoted findings as edits to real files under
  `skills/strategy-test/`.
- **Manual fallback** (`drafts/inbox.md`): irrelevant for qa-browser-test
  runs, used only for fully-manual exploratory sessions.

Findings live in **`<strategyTestRunDir>/findings.jsonl`**, *not* in
`cost_events.jsonl` and *not* in `drafts/inbox.md`. The earlier
brainstorming-session draft of this plan conflated the cost log with the
findings log; that mistake is corrected here.

## Defect

Subagents are sequential. Each runs in a fresh context. They cannot see
what the previous subagent captured. Only the orchestrator (the main
qa-browser-test session driving `--resume`) has stable visibility on
`findings.jsonl`. If a subagent returns without calling `capture-finding`,
the omission is silent: no warning, no log, no recovery path.

This produced the BCFR-3695 outcome where scenario-01 PASSed and zero
findings were recorded — indistinguishable from "nothing durable to learn"
or "subagent forgot the contract".

## Design

### 3A — observability layer

Add helper `findingsTracker.mjs` under
`skills/qa-browser-test/scripts/lib/`. Three pure functions:

```js
// Pure: count finding lines in <strategyTestRunDir>/findings.jsonl.
// Returns 0 if file is absent.
async function countFindings(strategyTestRunDir) -> Promise<number>

// Pure given a clock: delta between two snapshots.
function deltaFindings(before, after) -> number

// Pure: format a verification result for the meta file.
function buildFindingsAnnotation({ before, after, label }) -> {
  findings_before, findings_after, findings_captured, label
}
```

Used by the orchestrator (and by tests) at the boundary points:

- **Stage 5** — before each `qa-object-creator` / `qa-standalone-file-creator`
  spawn, snapshot count. After spawn, snapshot again. Persist annotation
  in a new file `object_meta_<name>.json`. Annotation includes the
  `findings_captured` integer plus a list of new finding `proposed_destination`
  values for quick triage.
- **Stage 6** — same pattern around each `qa-scenario-executor` spawn.
  Annotation goes into the existing `scenario_meta_<id>.json` (already
  written by `runStage.mjs write-meta` after each scenario completes).

These meta files are read by Stage 8 (`qa-run-summarizer`). The summarizer
adds a new section to `final_report.md`:

```
## Findings captured

| Subagent | Findings | Notes |
| --- | --- | --- |
| object: QA-PromptN-FullAccess-User | 0 | (warning: zero) |
| scenario-01 | 0 | (warning: zero) |
| scenario-18 | 2 | domain-skills/library/prompts.md, interaction-skills/iframes.md |
```

A "Subagents with no findings captured" call-out section lists the
zero-capture entries when there are any.

### 3B — mandatory `--findings-count` on `write-meta`

The orchestrator already calls
`node skills/qa-browser-test/scripts/lib/runStage.mjs write-meta <runDir> <scenarioId>` with
`--agent-name`, `--agent-runtime`, and `--fallback-used`. Add a required
flag:

```
--findings-count <integer>
```

`runStage.mjs write-meta` validates and rejects calls without it. The
orchestrator must compute the count via `countFindings` (or by
`wc -l findings.jsonl` if shelling) and pass it.

This makes the contract a literal CLI requirement, not a prose
suggestion. The skill loop instructions in `SKILL.md` are updated to
include the snapshot/diff step.

For Stage 5 we add a new write-meta subcommand:

```
write-object-meta <runDir> <objectName> --findings-count <n>
                                        --created <true|false>
                                        --object-result-path <path>
```

`write-object-meta` writes `object_meta_<name>.json` and is mandatory
after each Stage 5 subagent in the orchestrator loop.

### 3C — prompt-on-zero handoff (interactive only)

Behaviour controlled by the env var:

```
QA_BROWSER_PROMPT_ON_MISSING_FINDINGS  (default: 1 unless --skip-confirm or
                                        QA_BROWSER_SKIP_CONFIRM=true)
```

When the orchestrator records `findings_captured === 0` after a Stage 6
subagent and the prompt is enabled, it runs
`AskUserQuestion`:

```
Subagent <scenario-id> captured 0 findings.
A) Capture one now (paste finding JSON; orchestrator runs
   `bin/strategy-test-run capture-finding`).
B) Skip — record "nothing durable to learn".
C) View `scenario_result_<id>.json` and decide.
```

On choice (A): the orchestrator collects the JSON via a follow-up
free-text question, validates it against
[`findingSchema.mjs`](lib/strategy-test/findingSchema.mjs), and shells out
to `strategy-test-run capture-finding`. On success, it re-snapshots and
re-records the `findings_captured` annotation.

On choice (B): annotation gains `nothing_durable: true`. The final report
distinguishes "zero (forgotten)" from "zero (deliberate)".

On choice (C): orchestrator prints the file contents (truncated to the
relevant fields), then re-prompts with (A) / (B).

Stage 5 batches the prompt at end-of-stage. After all object subagents
complete, if any have `findings_captured: 0`, the orchestrator runs one
`AskUserQuestion` summarising the gap and offers to address them in
sequence. This avoids 13 prompts in a row for a 13-object plan.

When `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=0` (autonomous CI), no prompt
fires; only the 3A annotations and 3B mandatory count remain. Final
report still surfaces the gap as a soft warning.

## Public artefact changes

- New file per Stage 5 subagent:
  `<runDir>/object_meta_<name>.json`. Schema:
  ```json
  {
    "object_name": "QA-PromptN-FullAccess-User",
    "object_result_path": "<absolute path>",
    "created": true,
    "findings_captured": 0,
    "nothing_durable": false,
    "agent_name": "qa-object-creator",
    "agent_runtime": "claude",
    "fallback_used": false,
    "written_at": "2026-04-26T05:55:00.000Z"
  }
  ```
- Existing `<runDir>/scenario_meta_<id>.json` gains:
  `findings_captured: <n>`, `nothing_durable: bool`, and an optional
  `findings_destinations: [<proposed_destination>, ...]` list.
- `final_report.md` gains a "Findings captured" section.
- New stderr signal `FINDINGS_OMITTED` emitted by `runStage.mjs` when
  reading a meta file with `findings_captured: 0`. Cooperates with the
  existing `SCENARIO_DEGRADED` signal — both are warnings, neither
  fails the run.

## SKILL.md updates

The orchestrator loop section gets a new MANDATORY step explaining the
count snapshot:

> **Findings capture verification (per subagent dispatch):**
> 1. Before dispatch: `before=$(wc -l < <strategyTestRunDir>/findings.jsonl 2>/dev/null || echo 0)`
> 2. Dispatch the subagent.
> 3. After dispatch: `after=$(wc -l < <strategyTestRunDir>/findings.jsonl 2>/dev/null || echo 0)`
> 4. Compute delta = after - before.
> 5. Pass `--findings-count $delta` to `runStage.mjs write-meta` (or `write-object-meta`).
> 6. If delta == 0 and `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=1`, the
>    next `--resume` will surface an interactive prompt; respond per
>    user instruction.

## Tests

### Unit tests

- `findingsTracker.test.mjs` (new)
  - `countFindings` — empty file → 0; absent file → 0; 5-line file → 5.
  - `countFindings` — file with malformed lines counts only valid lines
    OR counts all lines (decision: count newlines, leave validation to
    `capture-finding` upstream).
  - `deltaFindings` — symmetric edge cases.
- `runStage.write-meta` extension test
  - Missing `--findings-count` → exit 2 with clear message.
  - Negative value → rejected.
  - Valid value → annotation written.
- `runStage.write-object-meta` (new subcommand) — full round-trip test.

### Integration tests (subprocess)

- `runStageFindingsCapture.test.mjs` (new) — drive a temp run with a
  fake `findings.jsonl` that grows between resumes, assert
  `scenario_meta` annotations.
- `runStageFinalReport.test.mjs` extension — assert "Findings captured"
  table in the final report when meta files contain findings_captured.
- Manual prompt path is *not* covered by automated tests (orchestrator
  AskUserQuestion is a UI gesture). The `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=0`
  path *is* covered: assert no prompt-related output and the report
  still surfaces the gap.

## Decisions / explicitly out of scope

- **No auto-extraction of findings from `observations[]`.** LLM
  extraction would invent or duplicate; rule-based extraction would
  produce low-signal entries that pollute consolidation. Capture is a
  deliberate act. The user controls capture via 3C.
- **No retry-the-subagent path.** Subagent context is gone after exit;
  re-dispatching is wasteful and the new agent has no memory of what
  was missed. Handoff is to the human, not to a fresh subagent.
- **No change to `bin/strategy-test-run capture-finding` itself.**
  The CLI's contract is fine; the gap is on the qa-browser-test side.
- **No change to consolidator behaviour.** Stage 7 finalize works as
  designed; this plan only ensures Stage 7 has more findings to
  consolidate.

## Migration / backward compatibility

- Existing runs without `object_meta_<name>.json` continue to work; the
  Stage 8 summarizer treats absent meta as "no annotation, count
  unknown".
- Mandatory `--findings-count` is enforced on the runStage CLI — this
  is a breaking change for any out-of-tree caller. In-tree, the only
  caller is the orchestrator-loop instructions in
  `skills/qa-browser-test/SKILL.md`; updating those instructions is
  part of the plan.
- The new env var has a safe default (`1` for interactive,
  auto-derived to `0` when `--skip-confirm` or
  `QA_BROWSER_SKIP_CONFIRM=true`).

## Open questions

1. What if the strategy-test run dir is ENOENT (Stage 1 failed)? The
   orchestrator should treat findings_count as 0 and not block. The
   Stage 1 failure has its own error path.
2. Should `findings.jsonl` be inspected per-finding (filter by
   `captured_at` timestamp window) instead of by line-count delta?
   **Decision:** line count is enough — the file is append-only and
   the delta accurately reflects per-subagent contribution.
3. Should object_meta files include the same agent-name / runtime
   tracking as scenario_meta? **Decision:** yes, for symmetry with the
   existing degraded-fallback infrastructure. Keeps SCENARIO_DEGRADED
   semantics consistent across Stage 5 and Stage 6.
