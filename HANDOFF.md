# Handoff Document
*Last updated: 2026-04-18 17:10 GMT+8*

## Goal

Get the BCIN-7289 eval benchmark to green on every phase (phase0–phase7).
Structural improvements to the eval harness + prompts are complete this
session; remaining work is phase4a authoring-quality coaching plus driving
phase4b→phase7 interactively.

**Branch:** `claude/affectionate-almeida-4e9ed9` — PR
[#114](https://github.com/xuyin_mstr/qa-skills/pull/114)

---

## What this session shipped (9 commits on the PR)

All commits pushed to `origin/claude/affectionate-almeida-4e9ed9`; tests
green at 451/451 for the qa-plan-orchestrator skill.

### PR #114 Copilot review fixes
- **`a2c2591`** `prependRoundFeedback` — NaN guard for corrupt task.json.
- **`b6a78e8`** `bumpTaskPhaseRound` — NaN guard; `writeFailureReportFile`
  helper creates `runDir/eval/` before writing the failure report.

### Prompt & post-validation hardening from the wet-run observations
- **`b00c150`** phase3 mandatory final check (13 ledger headings, >5 KB,
  no orphan candidates) and phase4a Journey Synthesis Table final check.
- **`f557218`** **phase3 resume-overwrite bug fix** — orchestrator mode
  invokes runPhase.mjs twice per phase; the second invocation was
  clobbering the subagent's 13-heading ledger by re-running
  `preparePhase3Artifacts`. New `isPhase3ResumeAfterDispatch()` helper
  gates the re-seeding on the phase3_output.md signal.
- **`d18cc00`** phase3 prompt preserves the 3 pre-seeded legacy sections
  (`## Scenario Mapping Table`, `## Coverage Distribution Summary`,
  `## Explicit Exclusions`) so production's `validateCoverageLedger` at
  qaPlanValidators.mjs:542 still passes after the subagent rewrite.
- **`f48c978`** phase4a prompt conditional now mirrors the post-validator
  default: feature is treated as `user_facing` unless task.json explicitly
  says `non_user_facing`. Previously the prompt omitted the Journey
  Synthesis Table requirement on absent classification while the validator
  demanded it → guaranteed retry exhaustion.
- **`7e1a398`** phase4a prompt forbids ASCII `->` arrows (qaPlanValidators
  .mjs:1017 rejects the digraph) — must use `→` (U+2192) or "then".
- **`1eac607`** phase4a prompt enumerates the banned IMPLEMENTATION_TOKENS
  (service, bridge api, bridge function, internal api, hook, sdk,
  renderproxy, updatefuncreactcomponent) plus the all-caps acronym list
  (DOM, API, CSS, SDK, XSS) with translation guidance.
- **`519c389`** phase4a prompt explicitly warns the subagent against the
  **negative-example trap** — writing `not \`newReportWithApplication\`` at
  leaf depth still fails because the validator is a pure substring scan.

---

## Current eval state for BCIN-7289

Four wet-run attempts this session; each exposed a different phase4a
authoring bug that was then fixed in the prompt (see commits above).

| Phase | Status after the fixes | Notes |
|-------|-----------------------|-------|
| phase0 | ✅ pass | fixture copy |
| phase1 | ✅ pass | eval-mode bypass |
| phase2 | ✅ pass | |
| phase3 | ✅ pass (4/4 validators green in eval) | 25 KB ledger with 16 headings (13 new + 3 legacy), 16 Cs → 33 Ss no orphans |
| phase4a | ❌ exhausted on each of 4 attempts | See Remaining work below |
| phase4b–7 | not yet reached | |

Run dir from the latest attempt:
`/var/folders/q8/l671j9ws635cvgzy3svvtgmcx2crw6/T/eval-BCIN-7289-Hwv0uT/`
(phase3 artifacts in good state; phase4a drafts r1–r3 on disk after the
exhaustion; task.json has `current_phase: phase_3_coverage_mapping` and
`phase4a_round: 3`.)

---

## Remaining work (next session)

### 1. Drive phase4a to green

The prompt is now roughly 5× stricter than it was at the start of this
session, but the subagent still introduces per-draft landmines:

- Run 1 failure: `->` in journey-table rows → fixed in commit `7e1a398`.
- Run 2 failure: `"the embed page manager service"` at leaf depth (the
  word "service" is banned) → fixed in commit `1eac607`.
- Run 3 failure: `"not \`newReportWithApplication\`"` as a negative
  example at leaf depth → fixed in commit `519c389`.
- Run 4 failure: a subcategory block (`"BCIN-7625 (Stop DevOps
  Observers…) — operational and CI concern"`) written without any
  scenario bullet beneath it → `validatePhase4aSubcategoryDraft` checks
  each block for at least one indent-4 scenario layer.

For the next attempt, add one more guardrail to the phase4a prompt:

> Every subcategory bullet (indent 2) MUST be followed by at least one
> scenario bullet (`* <P?>`) before the next subcategory or end-of-file.
> `validatePhase4aSubcategoryDraft` iterates each block and fails if a
> block has zero scenario bullets. Commentary-only subcategories
> (deferred / out-of-scope / "operational concern") are not allowed —
> either add a `<P3>` scenario bullet or move the text into `## Explicit
> Exclusions` at the end of the draft.

Then reset the phase4a state (`task.phase4a_round=0`,
`rm drafts/qa_plan_phase4a_r*.md phase4a_output.md
eval/failure_report_phase4a.md eval/phase4a*.json context/phase4a_round_feedback.md
.orch-phase4a-phase4a-manifest.json`) and resume
(`MAX_PHASE_ROUNDS=3 npm run eval -- --case BCIN-7289 --allow-stale --run-dir <run-dir>`).

### 2. Drive phase4b → phase7

Once phase4a is green, the harness will emit fresh SPAWN_MANIFEST lines
for each of phase4b, phase5a, phase5b, phase6, phase7. Follow the same
pattern:

1. Read manifest JSON.
2. Dispatch Agent with the task text + ANNEX ("After writing the
   artifact, ALSO write `<output_file>` as a receipt so the harness
   unblocks").
3. Verify the primary artifact on disk before trusting the harness.
4. For retry phases (4b/5a/5b/6), read
   `context/<phase>_round_feedback.md` and prepend to a fresh dispatch
   if the harness emits a second manifest before the agent finishes.

### 3. Run `eval:aggregate` + `eval:dashboard`

After all phases are green, generate the final benchmark report:

```bash
npm run eval:aggregate
npm run eval:dashboard
open <dashboard.html>
```

Confirm every cell in the heatmap is green/amber (no red).

### 4. Consider further validator-prompt alignment

The recurring theme of each phase4a failure was "prompt didn't
pre-empt a validator rule." A systematic pass to make the prompt
literally quote every `validate*` function's banned-phrase list would
probably get phase4a to one-shot green. Candidates for the next
hardening pass:

- Enumerate `GENERIC_EXPECTED_RESULT_PHRASES` (the enhancement-hints
  table already surfaces this suggestion after every phase4a failure).
- Assert every subcategory block ends with at least one `<P?>` scenario
  bullet (the Run-4 failure).
- Forbid commentary-only subcategories; funnel them into `## Explicit
  Exclusions`.

---

## Key files & locations

**Eval command root:** `skills/qa-plan-orchestrator/`

**Phase description prompts:** `scripts/lib/phaseDescriptions/phase3.mjs`,
`phase4a.mjs`, `phase4b.mjs`, `phase5a.mjs`, `phase5b.mjs`, `phase6.mjs`.

**Production post-validators:** `scripts/lib/qaPlanValidators.mjs` —
notable entry points:
- `validateCoverageLedger` (:542) — checks `## Scenario Mapping Table`
- `validatePhase4aSubcategoryDraft` (:1017) — ASCII `->` ban, top-layer
  check, each block has a scenario bullet
- `validateExecutableSteps` (:816) — banned IMPLEMENTATION_TOKENS and
  all-caps acronyms, GENERIC_EXPECTED_RESULT_PHRASES
- `validateJourneySynthesisTablePresent` (:1730) — heading + ≥1 row

**Eval evaluator per phase:**
`benchmarks/qa-plan-v2/perPhase/phase3.mjs` (13-heading, ≥1 scenario row)
and phase4a.mjs, phase4b.mjs etc.

**Retry-loop code (this PR):**
- `benchmarks/qa-plan-v2/lib/roundLoop.mjs` — `runPhaseWithRetries`
- `benchmarks/qa-plan-v2/lib/retryConfig.mjs` — RETRY_PHASES, getMaxRounds
- `benchmarks/qa-plan-v2/lib/feedbackFile.mjs` — feedback-file I/O
- `benchmarks/qa-plan-v2/lib/failureReport.mjs` — deterministic renderer
- `benchmarks/qa-plan-v2/lib/enhancementHints.mjs` — validator → hint map
- `benchmarks/qa-plan-v2/run-eval.mjs` — retry plumbing + exported
  `bumpTaskPhaseRound`, `writeFailureReportFile` helpers

**Last run dir (partially complete):**
`/var/folders/q8/l671j9ws635cvgzy3svvtgmcx2crw6/T/eval-BCIN-7289-Hwv0uT/`

---

## Context & notes

- **Node 22 required:** `source "$HOME/.nvm/nvm.sh" && nvm use 22`.
- **Test suite:** 451/451 passing on this branch
  (`cd skills/qa-plan-orchestrator && npx vitest run`).
- **`SPAWN_BRIDGE=orchestrator`** — you are the orchestrator; the eval
  emits `SPAWN_MANIFEST:` lines on stdout that you read, then dispatch
  an Agent with the task text plus an annex instructing the agent to
  write the `output_file` receipt so the harness unblocks.
- **Resumption:** always reset `task.phase<N>_round = 0` and delete
  `drafts/qa_plan_phase<N>_r*.md`, `phase<N>_output.md`,
  `eval/failure_report_phase<N>.md`, `eval/phase<N>*.json`,
  `context/phase<N>_round_feedback.md`, and
  `.orch-phase<N>-phase<N>-manifest.json` before resuming, so the
  harness re-dispatches fresh rather than re-validating a stale draft.
- **Merge PR #114 once phase4a → phase7 are all green in the eval.**
- **Monitor pattern:** `tail -F /tmp/eval-bcin7289-logs/run.log | grep
  -E --line-buffered "SPAWN_MANIFEST:|FAILURE REPORT|exit
  code|exhausted [0-9]+ round|case.*passed|case.*failed|PHASE_.*_COMPLETE"`
  — every Monitor event is a notification; you do not poll.
