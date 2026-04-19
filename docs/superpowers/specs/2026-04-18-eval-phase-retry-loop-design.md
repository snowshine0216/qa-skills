# Eval Harness Per-Phase Retry Loop — Design

*Status: Draft · Issue: [#113](https://github.com/xuyin_mstr/qa-skills/issues/113) · Date: 2026-04-18*

## 1. Problem

`benchmarks/qa-plan-v2/run-eval.mjs` is one-shot per phase: it dispatches the
phase agent once via `SPAWN_MANIFEST`, runs post-validators on the output, and
aborts the whole benchmark on the first validator miss. A single unlucky
phase4a round blocks the dashboard from ever generating, even when the prompt
logic and harness are healthy.

Wet-run evidence (BCIN-7289, 2026-04-18):

- `scenario_count = 183` (well above the ~80–120 baseline).
- `<P?>` distribution P0/P1/P2/P3 = 41/100/37/5 — prompt logic is fine.
- Run aborted at phase4a post-validation because the agent missed the
  `## Journey Synthesis Table` heading and used the banned phrase
  "remains usable" — *agent-round luck*, not a prompt regression.

The contract already anticipates multi-round execution: phase4a–phase6 emit
`drafts/qa_plan_<phase>_r<N>.md`, `phase4a-contract.md:21` says "reruns must
advance to the next real round instead of reusing r1", and production
`run.sh` already re-dispatches via `review_delta` / `checkpoint_delta`
dispositions for phase5a/5b. Only the eval harness is missing this wiring.

## 2. Goals & non-goals

**Goals**

1. Phase4a, phase4b, phase5a, phase5b, phase6 each get up to 3 rounds in the
   eval harness before the benchmark is marked failed for that phase.
2. Each retry receives a bounded, validator-derived feedback artifact so the
   next round has a real chance of fixing the specific miss.
3. When 3 rounds exhaust without passing, the harness emits a deterministic
   markdown report explaining *why* the phase failed and *how to enhance* the
   prompt/harness so the benchmark doesn't stay blocked.
4. Round-1 pass rate stays visible in aggregate output — retries must not
   mask prompt regressions.

**Non-goals**

- Changing phase3 or phase7 behaviour (they stay one-shot).
- Changing production `run.sh` or the workflow state schema beyond the
  `<phaseId>_round` field it already maintains.
- LLM-graded post-mortems (out of scope; bolted on later if the deterministic
  hints prove insufficient).
- Hardening the phase4a prompt to require the Journey Synthesis heading and
  enumerate the banlist — that's a separate PR flagged in HANDOFF.md.

## 3. Scope & configuration

**Phases eligible for retries:** `phase4a`, `phase4b`, `phase5a`, `phase5b`,
`phase6`. Lives as a `RETRY_PHASES = new Set([...])` constant in
`run-eval.mjs`. Any phase not in this set runs through `runPhaseAsync` once,
same as today.

**Cap:** environment variable `MAX_PHASE_ROUNDS`, default `3`. Parsed as an
integer, clamped to `[1, 5]` with a one-line stderr warning if outside range.
`MAX_PHASE_ROUNDS=1` degrades to today's one-shot behaviour (useful for
CI gates that want the old semantics).

Per-phase caps are intentionally deferred; flat cap is sufficient for v1 and
the `RETRY_PHASES` set already narrows scope to where retries matter most.

## 4. Round-loop architecture

### 4.1 New pure helper: `lib/roundLoop.mjs`

```text
benchmarks/qa-plan-v2/lib/roundLoop.mjs

export async function runPhaseWithRetries({
  phaseId, featureId, runDir, fixtureDir,
  maxRounds,          // number
  runPhaseOnce,       // async (phaseId, featureId, runDir, fixtureDir) => { ok, error, stderr, ... }
  postFailureHook,    // async ({roundN, runDir, phaseId, validators}) => void
})
// → { ok, finalRound, rounds: [{round, ok, duration_ms, validators, feedback_written}] }
```

- Pure shell: it does not itself call `spawnSync` or touch stdout directly.
  `runPhaseOnce` is injected so tests can substitute a deterministic fake.
- After each failed round, invokes `postFailureHook` so the harness can write
  the feedback file and bump `task.<phaseId>_round` before the next attempt.
- Exits the loop as soon as a round passes.
- Records every round (pass or fail) in `rounds[]` for downstream reporting.

### 4.2 Integration in `run-eval.mjs`

`runCase` currently calls `runPhaseAsync(phaseId, featureId, runDir, fixtureDir)`.
It will now branch:

```text
if (RETRY_PHASES.has(phaseId)) {
  phaseResult = await runPhaseWithRetries({
    phaseId, featureId, runDir, fixtureDir,
    maxRounds: getMaxRounds(),
    runPhaseOnce: runPhaseAsync,
    postFailureHook: handleRoundFailure,    // new local helper
  })
} else {
  phaseResult = await runPhaseAsync(...)    // today's path
}
```

`handleRoundFailure` (also new, in `run-eval.mjs`):

1. Read the post-validation failure set from the failed `runPhaseAsync`
   result (parsed from stderr — same source production uses; see §5).
2. Call `writeFeedbackFile(runDir, phaseId, roundN, validators)` from
   `lib/feedbackFile.mjs`.
3. Call `bumpPhaseRound(runDir, phaseId)` — reads `task.json`, increments
   `task.<phaseId>_round`, writes back atomically via `workflowState.mjs`
   `saveState`. (Post-validation failures currently leave this field
   unchanged, so we must advance it explicitly for the next round to produce
   `r<N+1>.md` instead of overwriting `r<N>.md`.)

Per-phase evaluation (`evaluatePhase`) runs after each round regardless of
pass/fail so the `eval/<phase>.json` it writes reflects the *latest* draft.
The rounds array, written separately by the round loop, carries the history.

### 4.3 Advancing the round counter

- Success path (unchanged): `postValidatePhase4a` at
  [runPhase.mjs:510](skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:510)
  already calls `updateLatestDraftMetadata(state.task, draftPath, 'phase4a')`,
  which sets `task.phase4a_round = <matched round>`. Next `runSpawnPhase`
  invocation sees `isPhasePast('phase_4a_subcategory_draft') === true` and
  short-circuits with `PHASE_ALREADY_COMPLETE`.
- Failure path (new): harness manually bumps `task.phase4a_round` without
  advancing `current_phase`. Because `current_phase` still indicates the
  phase is in progress, the next `runSpawnPhase` invocation re-enters the
  phase logic. `buildSinglePhaseAgent` → `getNextPhaseRound` returns
  `prev + 1`, so the new prompt and output_file target `r<N+1>.md`.
- To avoid triggering the "skip because phase is past" branch during retry,
  we do **not** set `state.task.current_phase` or `state.task.return_to_phase`
  from the harness. Only `phase4a_round` is mutated.

## 5. Parsing post-validation failures

Post-validators currently throw with a joined failure string (see
`assertValidation` in `runPhase.mjs` ~L443). The phase subprocess exits
non-zero; the failure string is captured on stderr by `spawnSync`.

The round loop needs *structured* validator failures, not just stderr text.
Two options considered:

- **5A. Parse stderr.** Regex-match "assertValidation failed: <label>: <list>"
  lines. Brittle if error text is reworded.
- **5B. Write a post-validation result file.** `runPostValidation` writes
  `<runDir>/context/<phase>_post_validation.json` with
  `{ok, validators: [{name, ok, failures: []}]}` before throwing. Harness
  reads that file; falls back to "unknown validator" note if absent.

**Decision: 5B.** It's a 10-line addition inside `runPostValidation` and gives
the harness a stable schema independent of error prose. The file is also
useful for the dashboard and for reruns via `--validators-only`.

Concretely, `runPhase.mjs` gets a tiny helper:

```text
async function writePostValidationRecord(runDir, phaseId, validators) {
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true })
  await writeFile(
    join(evalDir, `${phaseId}_post_validation.json`),
    JSON.stringify({ ok: validators.every((v) => v.ok), validators }, null, 2) + '\n',
    'utf8',
  )
}
```

`assertValidation` today throws on the first failure
([runPhase.mjs:688](skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:688)),
so to capture *all* misses per round we refactor each
`postValidatePhase*` function to:

1. Call every validator, accumulate `{name, ok, failures}` entries.
2. Write the post-validation record once, unconditionally.
3. Throw the joined failure list (preserving today's exit-code + error
   message contract) only if any entry has `ok:false`.

Validator `name` comes from the existing `label` argument to
`assertValidation` (e.g. `'phase4a subcategory draft'`) — we reuse it so
`enhancementHints.mjs` keys stay aligned with what production logs today.
The refactor is mechanical and keeps the `runPhase.mjs` behaviour
identical for production callers (same failures, same exit codes, same
console messages) while letting the eval harness consume the structured
record.

## 6. Feedback file contract

**Path:** `<runDir>/context/<phaseId>_round_feedback.md`.

**Validator naming.** Feedback/report/hints all key on **snake_case
identifiers derived from the post-validator `label` argument** in
`runPhase.mjs` (e.g. `'phase4a journey synthesis table'` →
`phase4a_journey_synthesis_table`). That's the only authoritative
"which validator gated this round" source — per-phase evaluators in
`perPhase/phase4a.mjs` are observability-only and do not cause exit-code
failures. Conversion is a one-liner (`label.toLowerCase().replace(/\s+/g, '_')`).

**Structure:**

```markdown
---
phase: phase4a
round_failed: 1
next_round: 2
validators_failed:
  - phase4a_journey_synthesis_table
  - phase4a_draft
generated_at: 2026-04-18T10:56:00Z
---

# Phase4a — Round 1 feedback

The previous round (`drafts/qa_plan_phase4a_r1.md`) failed these checks. Fix
them in the next round:

## phase4a_journey_synthesis_table
user_facing draft missing a journey synthesis table.
Enhancement hint: add a `## Journey Synthesis Table` heading with a table of
user journey steps before the subcategory list.

## phase4a_draft
Generic expected-result wording found.
Offending excerpt: `- The editor remains usable`
Enhancement hint: rewrite expected-result leaves in concrete, observable terms.
```

**Bounds:** ≤3 lines per validator, excerpt truncated to 80 chars. Total file
capped at ~60 lines to stay well under prompt token budget.

**Lifecycle:** Overwritten at the start of each failed round (not appended) so
the agent only sees feedback from the *immediately preceding* round. Deleted
on success so a later rerun doesn't pick up stale feedback.

**Consumption:** `promptBuilders.mjs` gains `loadRoundFeedback(runDir, phaseId)`.
When `getNextPhaseRound(task, phaseId) > 1` and the feedback file exists,
`buildSinglePhaseAgent` / `buildSinglePhaseReviewAgent` prepend a
`PRIOR ROUND FEEDBACK — FIX THESE FIRST` block to the task description (same
concatenation point as `buildPhaseTaskText`).

## 7. Enhancement-hints mapping

**File:** `benchmarks/qa-plan-v2/lib/enhancementHints.mjs` (new).

**Shape:**

```text
export const ENHANCEMENT_HINTS = {
  phase4a_journey_synthesis_table: {
    why_summary: 'Agent skipped the `## Journey Synthesis Table` heading required for user_facing features.',
    enhancement_suggestion: 'Strengthen phase4a prompt: move the journey-table requirement into the final checklist (not just tail prose).',
  },
  phase4a_draft: {
    why_summary: 'Executable-steps check failed — likely banned generic phrase or non-atomic leaf step.',
    enhancement_suggestion: 'Enumerate GENERIC_EXPECTED_RESULT_PHRASES inline in the phase4a prompt so the agent self-audits before returning.',
  },
  // … one entry per label passed to assertValidation in postValidatePhase4a/4b/5a/5b/6.
}

export function getHint(validatorName) {
  return ENHANCEMENT_HINTS[validatorName] ?? {
    why_summary: `Validator "${validatorName}" failed. See post-validation record for specific excerpts.`,
    enhancement_suggestion: 'No targeted enhancement hint — inspect the draft and validator output manually.',
  }
}
```

Tested by a unit test that enumerates every validator referenced across
`postValidatePhase4a` … `postValidatePhase6` in `runPhase.mjs` and asserts
`ENHANCEMENT_HINTS[name]` is defined. Missing entries fail the test loudly so
the hints table stays in sync with the validators.

## 8. Failure report (round `MAX_PHASE_ROUNDS` exhausted)

**Path:** `<runDir>/eval/failure_report_<phaseId>.md`.

**Template (deterministic):**

```markdown
# Phase4a failure report — `<featureId>`

All `<maxRounds>` rounds failed post-validation. Benchmark marked red for
this phase.

## Why failed
### Round 1
- phase4a_journey_synthesis_table: user_facing draft missing a journey synthesis table.
- phase4a_draft: Generic expected-result wording found; excerpt: "- The editor remains usable"

### Round 2
- phase4a_draft: Generic expected-result wording found; excerpt: "- Ensure it works end-to-end"

### Round 3
- phase4a_journey_synthesis_table: …

## How to enhance
- (from `phase4a_journey_synthesis_table`) Strengthen phase4a prompt: move the journey-table requirement into the final checklist (not just tail prose).
- (from `phase4a_draft`) Enumerate GENERIC_EXPECTED_RESULT_PHRASES inline in the phase4a prompt so the agent self-audits before returning.

## Artifacts
- drafts/qa_plan_phase4a_r1.md
- drafts/qa_plan_phase4a_r2.md
- drafts/qa_plan_phase4a_r3.md
- context/phase4a_round_feedback.md (from final round)
- eval/phase4a.json (rounds[] for programmatic inspection)
```

**How to enhance** section is deduplicated across rounds — each suggestion
appears once even if the same validator failed in all three rounds.

**Echo:** Full report also written to stderr under a
`===== PHASE4A FAILURE REPORT =====` banner so CI logs contain it verbatim.

**Module:** `benchmarks/qa-plan-v2/lib/failureReport.mjs`, pure function
`renderFailureReport({phaseId, featureId, rounds, maxRounds, runDir})`
returning the markdown string. I/O (write, stderr echo) lives in the harness.

## 9. Eval JSON schema extension

Today's `eval/<phaseId>.json` (from `lib/perPhaseEval.mjs`):

```json
{
  "phase": "phase4a",
  "missing": false,
  "quantitative": {...},
  "validators": [{"name": "...", "ok": true|false, "failures": []}],
  "artifact_paths": ["drafts/qa_plan_phase4a_r1.md"],
  "duration_ms": 18234,
  "evaluated_at": "...",
  "tokens": null
}
```

New top-level fields added by the round loop *after* `persistEvaluation`:

```json
{
  ...existing...
  "rounds": [
    {"round": 1, "ok": false, "duration_ms": 17820,
     "validators": [...round-1 validators...], "feedback_written": true},
    {"round": 2, "ok": true,  "duration_ms": 18110,
     "validators": [...round-2 validators...], "feedback_written": false}
  ],
  "round1_ok": false,
  "final_round": 2,
  "rescue": true,
  "exhausted": false
}
```

`rescue === (final_round > 1 && ok)`. `exhausted === (!ok && final_round === maxRounds)`.

Writing is additive: `lib/perPhaseEval.mjs` keeps its current contract; the
round loop reads the file back, merges the new fields, writes it back.
Existing dashboard code keeps rendering the validators/quantitative from the
final round without changes.

## 10. Aggregate headlines & stderr summaries

### `aggregate.mjs`

New top-level fields computed across all cases and evaluated phases:

- `round1_pass_rate` — fraction of (case × phase) where `round1_ok === true`.
- `retry_rescue_count` — count of (case × phase) where `rescue === true`.
- `exhausted_count` — count of (case × phase) where `exhausted === true`.

### `run-eval.mjs` stderr per-case summary

Replace today's `${icon} ${featureId}${r.ok ? '' : ` — ${r.error}`}` with a
per-phase line showing rescue state:

```text
✓ BCIN-7289
  ✓ phase3
  ✓ phase4a (round 2/3, rescue)
  ✓ phase4b
  ✓ phase5a
  ✓ phase5b
  ✓ phase6
  ✓ phase7
```

Failure line:

```text
✗ BCIN-7289
  ✗ phase4a (exhausted 3 rounds — see eval/failure_report_phase4a.md)
```

### Dashboard (`dashboard.mjs`)

Heatmap cell colors:

- **Green** — `round1_ok === true`.
- **Amber** — `rescue === true` (passed on round 2 or 3).
- **Red** — `exhausted === true`.

Cell tooltip shows `round/max` and links to `failure_report_<phase>.md` when
exhausted.

## 11. Exit code semantics

`run-eval.mjs` exit code logic is unchanged in spirit: non-zero when any
case has `ok === false`. With retries, `ok` flips to `false` only when a
`RETRY_PHASES` phase exhausts all rounds. A rescue pass counts as `ok: true`.

Consequence: benchmarks that were previously red *only* because of agent-
round stochasticity now go green, unblocking the dashboard. Regression
visibility is preserved via `round1_pass_rate` (dashboard + aggregate
headline) — a drop below the historical baseline is the signal to
investigate prompts, even when retries recover.

## 12. Testing strategy

### Unit tests (no network, no LLM)

- `lib/tests/roundLoop.test.mjs` — inject a deterministic `runPhaseOnce`
  fake:
  - Passes on round 1 → `rounds.length === 1`, `rescue === false`,
    `postFailureHook` not called.
  - Fails rounds 1-2, passes round 3 → `rounds.length === 3`,
    `rescue === true`, `postFailureHook` called twice.
  - Fails all 3 rounds → `ok === false`, `exhausted === true`,
    `postFailureHook` called twice (not after final round).
  - `maxRounds === 1` → never calls `postFailureHook`; behaves as one-shot.
- `lib/tests/enhancementHints.test.mjs` — scans `runPhase.mjs` post-validator
  calls and asserts `getHint` returns a non-fallback entry for each validator
  name referenced.
- `lib/tests/feedbackFile.test.mjs` — `writeFeedbackFile` produces file with
  YAML frontmatter, body bounded to the documented shape, overwrites existing
  file, deletes file on success.
- `lib/tests/failureReport.test.mjs` — `renderFailureReport` for 3 failing
  rounds with overlapping validators emits deduped "How to enhance" section.
- `scripts/test/promptBuilders.test.mjs` (extend existing suite) — when
  `task.phase4a_round === 1` and feedback file present, `buildSinglePhaseAgent`
  prompt includes the "PRIOR ROUND FEEDBACK" preamble; when round is 0/absent
  or file missing, preamble is absent.

### Integration test (end-to-end, no real LLM)

- `benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs` — spawns
  `run-eval.mjs` against a fixture whose fake phase subprocess:
  - First invocation writes a draft containing the banned phrase
    "verify expected behavior".
  - Second invocation (after feedback file exists) writes a clean draft.
  - Asserts exit code 0, `eval/phase4a.json` has `rounds.length === 2`,
    `rescue === true`, and `context/phase4a_round_feedback.md` was deleted
    on success.
- Sibling test: fake subprocess always writes a dirty draft — asserts
  exit code 1, `rounds.length === 3`, `eval/failure_report_phase4a.md`
  exists with populated "Why failed" and "How to enhance" sections, stderr
  contains the banner `===== PHASE4A FAILURE REPORT =====`.

### Regression coverage

- Existing `run-eval.mjs` tests must keep passing with `MAX_PHASE_ROUNDS=1`
  (one-shot parity with pre-change behaviour).
- Existing phase4a-6 post-validator tests continue to pass — the change to
  `runPostValidation` wraps assertions in try/catch but re-throws the first
  failure, preserving the exit-code contract production depends on.

## 13. File touch list

### New

- `benchmarks/qa-plan-v2/lib/roundLoop.mjs`
- `benchmarks/qa-plan-v2/lib/enhancementHints.mjs`
- `benchmarks/qa-plan-v2/lib/feedbackFile.mjs`
- `benchmarks/qa-plan-v2/lib/failureReport.mjs`
- `benchmarks/qa-plan-v2/lib/tests/roundLoop.test.mjs`
- `benchmarks/qa-plan-v2/lib/tests/enhancementHints.test.mjs`
- `benchmarks/qa-plan-v2/lib/tests/feedbackFile.test.mjs`
- `benchmarks/qa-plan-v2/lib/tests/failureReport.test.mjs`
- `benchmarks/qa-plan-v2/test/roundLoop.integration.test.mjs`

### Modified

- `benchmarks/qa-plan-v2/run-eval.mjs` — call `runPhaseWithRetries` for
  `RETRY_PHASES`; merge `rounds[]` into `eval/<phase>.json`; new stderr
  per-phase summary lines.
- `benchmarks/qa-plan-v2/aggregate.mjs` — `round1_pass_rate`,
  `retry_rescue_count`, `exhausted_count`.
- `benchmarks/qa-plan-v2/dashboard.mjs` — heatmap green/amber/red +
  tooltip + failure-report link.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — `runPostValidation`
  gains `writePostValidationRecord`; try/catch around `assertValidation` calls.
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` —
  `loadRoundFeedback`; prepend feedback block when round > 1 and file exists.
- `benchmarks/qa-plan-v2/README.md` — document `MAX_PHASE_ROUNDS`, the
  `RETRY_PHASES` set, round1_pass_rate metric, and failure report location.

## 14. Risk & mitigation

- **Risk: bumping `phase4a_round` without advancing `current_phase` leaves
  state in a half-valid shape that a concurrent process might misread.**
  Mitigation: the eval harness owns the run directory exclusively (temp
  directory per case); no concurrent readers. Document the invariant in a
  comment at the bump site.
- **Risk: feedback file grows unbounded if validator list grows.** Mitigation:
  each validator entry is capped at 3 lines + 80-char excerpt. Round loop
  truncates the file to ~120 lines as a hard ceiling and appends a
  `# truncated` marker if trimmed.
- **Risk: round-loop LLM cost triples in the worst case.** Mitigation:
  `MAX_PHASE_ROUNDS=1` degrades to one-shot. Document the cost envelope in
  README. Aggregate `retry_rescue_count` surfaces how often retries actually
  run.
- **Risk: per-phase evaluation (`evaluatePhase`) runs after each round and
  overwrites `eval/<phaseId>.json`.** The round loop must read-then-merge
  (not read-once at start and write-at-end) to avoid clobbering the
  per-round validators the evaluator computed. Codified in the round loop's
  `persistRoundResult` helper.

## 15. Rollout

1. Implement new pure modules (roundLoop, enhancementHints, feedbackFile,
   failureReport) with unit tests — no harness integration yet.
2. Wire `runPostValidation` to write `<phase>_post_validation.json`.
3. Wire `promptBuilders.loadRoundFeedback` + prepend block.
4. Wire `run-eval.mjs` to call `runPhaseWithRetries` for `RETRY_PHASES`.
5. Wire aggregate + dashboard headlines.
6. Run integration tests.
7. Wet-run against BCIN-7289 — confirm phase4a now rescues (or produces the
   failure report if still broken).
8. Commit; open PR referencing issue #113.

## 16. Open questions (none blocking)

- Per-phase caps (e.g. phase4a=3, phase5b=2) — deferred to v2 unless the
  aggregate metric shows phase5b retries are costing more than they save.
- LLM-graded post-mortem when deterministic hints are too generic — deferred
  until we have ≥5 exhausted runs to inspect real gaps in the hint table.
- Cost capture — requires spawn bridges to surface token counts (see
  `lib/perPhaseEval.mjs:loadSpawnMetaIfPresent`). Out of scope for this
  feature; the round loop's `rounds[].duration_ms` gives rough cost visibility
  until token support lands.
