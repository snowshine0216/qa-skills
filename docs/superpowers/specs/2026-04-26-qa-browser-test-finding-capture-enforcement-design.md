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

### 3B — `--findings-count` on `write-meta` (transition mode → mandatory)

The orchestrator already calls
`node skills/qa-browser-test/scripts/lib/runStage.mjs write-meta <runDir> <scenarioId>` with
`--agent-name`, `--agent-runtime`, and `--fallback-used`. Add a flag:

```
--findings-count <integer>
```

**Two-phase rollout** to avoid breaking in-flight orchestrator loops on
upgrade:

**Phase 1 (transition, this plan):** the flag is *optional*. When
omitted, `runStage.mjs write-meta` writes `findings_captured: null`
to the meta file and emits a stderr warning
`FINDINGS_COUNT_MISSING\n  scenario_id: <id>\n  Recovery: orchestrator must
compute findings.jsonl line delta and pass --findings-count`. `--status`
output marks scenarios with `findings_captured: null` distinctly from
`0` so the operator sees which dispatches were stale-loop. SKILL.md is
updated immediately to include the snapshot/diff step; new orchestrator
loops always pass the flag.

**Phase 2 (next minor version):** the flag becomes required. Calls
without it exit 2 with `MISSING_FINDINGS_COUNT`. Phase 2 ships only
after we observe one full release cycle with no `FINDINGS_COUNT_MISSING`
warnings in real runs.

Phase 1 lands as part of this plan. Phase 2 is a follow-up commit that
flips the validator default and bumps the minor version.

For Stage 5 we add a new subcommand:

```
write-object-meta <runDir> <objectName> [--findings-count <n>]
                                        --created <true|false>
                                        --object-result-path <path>
```

Same Phase 1 / Phase 2 rules as `write-meta`.

### 3C — prompt-on-zero handoff (interactive only)

`runStage.mjs` is a Node CLI invoked between resumes; it cannot run
`AskUserQuestion` itself. The actual prompt happens in the orchestrator
session (the main Claude Code conversation driving `--resume`). The
contract between `runStage.mjs` and the orchestrator is a manifest
artefact, not in-process UI.

Behaviour controlled by the env var:

```
QA_BROWSER_PROMPT_ON_MISSING_FINDINGS  (default: 1 unless --skip-confirm or
                                        QA_BROWSER_SKIP_CONFIRM=true)
```

#### Stage 6 — per-scenario prompt protocol

Stage 6 is already sequential per scenario (orchestrator dispatches one
scenario subagent at a time, then `--resume`s). After the orchestrator
writes `scenario_meta_<id>.json` with `findings_captured: 0` and calls
`--resume`, `runStage.mjs` does the following at re-entry:

1. If `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS != 1` → no manifest emitted;
   continue normal Stage 6 flow.
2. If the just-completed scenario has `findings_captured: 0` AND
   `nothing_durable !== true` → emit a manifest and exit 0:

```
<runDir>/spawn_manifest_findings_prompt_scenario-<id>.json:
{
  "type": "findings_prompt",
  "scope": "scenario",
  "scenario_id": "scenario-XX",
  "findings_count": 0,
  "result_path": "<absolute path to scenario_result_<id>.json>"
}
```

The orchestrator reads the manifest, runs `AskUserQuestion`:

```
Subagent <scenario-id> captured 0 findings.
A) Capture one now (paste finding JSON; orchestrator runs
   `bin/strategy-test-run capture-finding`).
B) Skip — record "nothing durable to learn".
C) View `scenario_result_<id>.json` and decide.
```

- On (A): orchestrator collects JSON via a follow-up free-text question,
  validates against [`findingSchema.mjs`](lib/strategy-test/findingSchema.mjs),
  shells out to `strategy-test-run capture-finding`, then re-runs
  `runStage.mjs write-meta` with the new `--findings-count` value.
- On (B): orchestrator updates `scenario_meta_<id>.json` to set
  `nothing_durable: true` (additive; uses an `update-meta` subcommand
  added in this plan), then `--resume`s.
- On (C): orchestrator prints the file (truncated), re-prompts (A)/(B).

After the user-chosen action, orchestrator calls `--resume`. On
re-entry `runStage.mjs` sees the updated meta and proceeds to the next
scenario.

#### Stage 5 — end-of-stage batched prompt protocol

Stage 5 dispatches up to N objects (13 in BCFR-3695). Per-object
prompts would produce 13 interruptions; we batch at the stage
boundary. When Stage 5 reaches its terminal state (all items
`created: true`):

1. `runStage.mjs` enumerates `object_meta_<name>.json` files and
   counts entries with `findings_captured: 0`.
2. If `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS != 1` OR zero such
   entries → finalize Stage 5 normally; no prompt.
3. Otherwise emit:

```
<runDir>/spawn_manifest_findings_prompt_objects.json:
{
  "type": "findings_prompt",
  "scope": "stage_5_objects",
  "items": [
    { "object_name": "QA-...-User", "result_path": "<path>", "object_result_path": "<path>" },
    ...
  ]
}
```

and exit 0 with the spawn signal.

The orchestrator reads the manifest, runs one summary
`AskUserQuestion`:

```
Stage 5 finished — N objects created. M of them captured 0 findings.

A) Review each missing-finding now (orchestrator iterates per item:
   capture | skip | view).
B) Skip all — mark all as "nothing durable".
C) Defer to the final report; do not capture now.
```

On (A): orchestrator iterates the `items[]` array, prompting per object
with the same 3-option pattern (capture / skip / view).

On (B): orchestrator runs `update-meta` for each object setting
`nothing_durable: true`, then `--resume`s.

On (C): orchestrator `--resume`s without changes; final report
surfaces the gap as a warning.

After completion, orchestrator deletes the manifest file (or
`runStage.mjs` ignores stale manifests on subsequent resumes — TBD;
current other manifests are removed by the orchestrator after action).

#### Autonomous-mode behaviour

When `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=0`:

- No findings_prompt manifests are emitted.
- The 3A annotations are still written.
- The 3B `--findings-count` flag is still required (Phase 2) /
  recommended (Phase 1).
- Final report surfaces the gap as a soft warning.

This keeps the autonomous CI path identical to today (no new gates),
adds no new manifests to spawn, and treats the prompt as opt-in
interaction.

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
count snapshot, and a new manifest-handling block.

### Findings capture verification (per subagent dispatch)

> 1. Before dispatch: `before=$(wc -l < <strategyTestRunDir>/findings.jsonl 2>/dev/null || echo 0)`
> 2. Dispatch the subagent.
> 3. After dispatch: `after=$(wc -l < <strategyTestRunDir>/findings.jsonl 2>/dev/null || echo 0)`
> 4. Compute delta = after - before.
> 5. Pass `--findings-count $delta` to `runStage.mjs write-meta` (or `write-object-meta`).
>    Phase 1: omitting the flag emits a `FINDINGS_COUNT_MISSING` warning
>    but does not fail. Phase 2 (next minor): omission is fatal.

### Findings prompt manifest handling

> When `runStage.mjs` emits `spawn_manifest_findings_prompt_*.json`,
> the orchestrator reads `manifest.type === "findings_prompt"` and:
>
> - `scope: "scenario"` → prompt once for the named scenario.
> - `scope: "stage_5_objects"` → prompt once with summary, then per-item
>   if user chose "review each".
>
> For each prompt, run `AskUserQuestion` with options:
> - **Capture** — collect JSON via free-text follow-up; validate against
>   `lib/strategy-test/findingSchema.mjs`; shell to
>   `bin/strategy-test-run capture-finding`; re-run `write-meta` with
>   updated `--findings-count`.
> - **Skip** — call `runStage.mjs update-meta <runDir> <id-or-name>
>   --nothing-durable true`.
> - **View** — print `result_path` content (truncated), re-prompt.
>
> After the manifest is fully handled, call `--resume <RUN_ID>`.

## Tests

### Unit tests

- `findingsTracker.test.mjs` (new)
  - `countFindings` — empty file → 0; absent file → 0; 5-line file → 5.
  - `countFindings` — file with malformed lines counts only valid lines
    OR counts all lines (decision: count newlines, leave validation to
    `capture-finding` upstream).
  - `deltaFindings` — symmetric edge cases.
- `runStage.write-meta` extension test (Phase 1)
  - Missing `--findings-count` → exit 0, writes
    `findings_captured: null`, emits `FINDINGS_COUNT_MISSING` to stderr.
  - Negative value → exit 2.
  - Zero → annotation written with `findings_captured: 0`.
  - Positive integer → annotation written with the value.
- `runStage.write-object-meta` (new subcommand) — full round-trip test
  with same Phase 1 semantics for `--findings-count`.
- `runStage.update-meta` (new subcommand) — set `nothing_durable: true`
  on an existing meta file; reject if file missing.
- Phase-2-flip test — guarded by an env var or a flag in `runStage.mjs`
  config so the same test suite locks in Phase 2 once flipped.

### Integration tests (subprocess)

- `runStageFindingsCapture.test.mjs` (new) — drive a temp run with a
  fake `findings.jsonl` that grows between resumes, assert
  `scenario_meta` annotations.
- `runStageFinalReport.test.mjs` extension — assert "Findings captured"
  table in the final report when meta files contain findings_captured.
- `runStageFindingsPromptManifest.test.mjs` (new) — for both Stage 5
  and Stage 6 boundaries:
  - With `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=1` and at least one
    zero-finding meta entry, assert
    `spawn_manifest_findings_prompt_*.json` is written with the right
    `type`, `scope`, and contents.
  - With `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=0`, assert no prompt
    manifest is emitted regardless of zero entries.
  - Stale prompt manifest from a prior resume → orchestrator-side
    handling is documented; runStage tolerates the file's presence
    (does not reject it).
- Manual prompt path is *not* covered by automated tests (orchestrator
  `AskUserQuestion` is a UI gesture). The autonomous path is covered.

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
- Phase-1 `--findings-count` is **optional**, with a stderr warning
  when omitted. No in-flight orchestrator loops break on upgrade.
  Phase-2 (mandatory) ships in a follow-up minor version after the
  warning has been observed in production runs.
- The `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS` env var has a safe default
  (`1` for interactive, auto-derived to `0` when `--skip-confirm` or
  `QA_BROWSER_SKIP_CONFIRM=true`).
- Findings prompt manifests are additive artefacts that orchestrators
  may ignore; SKILL.md is updated so new orchestrator loops handle
  them, but existing manifest types continue to work unchanged.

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
