# qa-browser-test execution source-of-truth

**Date:** 2026-04-26
**Status:** Approved design, awaiting implementation plan
**Owner:** QA tooling
**Approach chosen:** 2A (replace input source — read `test_progress.md` only)

## Purpose

Fix the scenario-truncation defect: in run `BCFR-3695`, `scenario-18`'s
spawn manifest contained one step instead of seven, and the title was wrong
("Enable the flag" vs the real "E2E: Full-Access User Sees All Prompt
Answers"). The same pattern occurs for any scenario whose source plan does
not happen to follow strict 4-space indentation.

The fix changes the execution stage to read the canonical structured plan
(`test_progress.md`, produced by `qa-test-planner` in Stage 3 and reviewed
by the user at Stage 4.5) instead of the original Jira hierarchical input
(`context/qa_plan_input.md`). The strict input parser
(`parseQaPlan.mjs`) is retained only for `qa-test-planner`'s own use.

## Defect in detail

### Root cause

`runExecution` ([`runStage.mjs:721-724`](skills/qa-browser-test/scripts/lib/runStage.mjs:721))
parses the original input file:

```js
const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
const qaPlanText = await readFile(qaPlanPath, 'utf8')
const parsedPlan = parseQaPlan(qaPlanText)
const scenarios = (parsedPlan.scenarios || []).map(s => ({ ...s, testable: true }))
```

`parseQaPlan` ([`parseQaPlan.mjs`](skills/qa-browser-test/scripts/lib/parseQaPlan.mjs))
strictly assumes 4 spaces per indent level. Real Jira plans contain:

- Scenarios at level 1 *or* level 2 depending on grouping.
- "Steps" appearing at level 3, 4, or 5 depending on how the author
  nested expected results.
- Subcategory lines that themselves carry priority tags
  (`<P1>`) and act as scenarios in some plans.

The parser silently captures only level-2 lines as scenarios and only the
first level-3 line under each as a step, dropping everything else.

### Why `test_progress.md` is the right source

`test_progress.md` ([example: `output/qa-browser-test/BCFR-3695/test_progress.md`](output/qa-browser-test/BCFR-3695/test_progress.md))
is produced by the `qa-test-planner` subagent in Stage 3. It is:

- Structured with stable headers (`### scenario-NN — Title (PX)`).
- Has a clean `**Steps:**` section followed by numbered checkboxes
  (`1. [ ] Action ...`).
- Carries `**Status:**`, `**Uses:**`, `**Expected:**`, and `**Notes:**`
  sections per scenario.
- Already reviewed and approved by the user at Stage 4.5 (the user-plan
  approval gate).
- Updated post-execution by `progressMdWriter.mjs` to tick step
  checkboxes.

The artefact is therefore the *contract* — the input plan is just the
wishlist `qa-test-planner` consumed.

## Design

### New parser: `parseTestProgress`

Add `skills/qa-browser-test/scripts/lib/parseTestProgress.mjs`. Pure
function:

```js
parseTestProgress(markdownText) -> {
  scenarios: [
    {
      id: "scenario-NN",         // from header
      title: "<title without priority tag>",
      priority: "P1" | "P2" | "P3",
      status: "pending" | "pass" | "fail" | "blocked" | "skipped" | "in_progress",
      uses: ["library.default + library.admin", ...],   // verbatim lines from **Uses:**
      steps: [{ action: "<text>" }],                    // from numbered list under **Steps:**
      expected: "<text>",                               // from **Expected:**
      notes: "<text>",                                   // from **Notes:**
      rawText: "<full scenario block>",
    },
    ...
  ],
  status_summary: { total, completed, failed, blocked, pending },
}
```

### Parsing rules

**Headers and sections.**

- Scenario header: `^### (scenario-\d+) — (.+?)(?:\s*\((P[123])\))?\s*$`.
- Section keys (one per scenario): `**Status:**`, `**Uses:**`,
  `**Steps:**`, `**Expected:**`, `**Notes:**`. All sections optional
  except the header.

**Section bodies are blocks, not single lines.**

A section runs from its header line until the next `**...:**` header
or the next scenario header (`### scenario-`) or end of file. The
parser concatenates all body lines per section, preserving order.
This handles both the inline form (`**Uses:** library.default`) and
the bulleted-block form:

```markdown
**Uses:**
- webstation.default + webstation.admin    (enable feature flag)
- library.default + library.admin          (sign in as full-access user)
```

- `**Uses:**` returns `uses: string[]` — one entry per non-empty line in
  the block (bullet-stripped). The legacy single-line form yields a
  one-element array.
- `**Notes:**` and `**Expected:**` return joined-string bodies.

**Steps.**

- Step pattern: `^\s*(\d+)\.\s*\[(.)\]\s*(.+)$`. The bracket character
  is preserved as `done` boolean (`x` → true, anything else → false).
- Steps are collected from the `**Steps:**` block until the next section
  or scenario boundary.
- `**Steps:** (none)` literal (any case, optional whitespace) yields
  `steps: []`. Used for blocked or reference-only scenarios.
- Steps preserve `{role.slot.*}` placeholders verbatim — slot
  resolution remains the responsibility of
  `scenarioRunner.resolveStepSlots`.

**Status glyph mapping.**

The planner produces these status forms; the parser maps them:

| Glyph form (line content) | Parsed status |
| --- | --- |
| `⏳ Pending` | `pending` |
| `🔄 In Progress` | `in_progress` |
| `✅ Pass` (also `✅ Passed`) | `pass` |
| `❌ Fail` (also `❌ Failed`) | `fail` |
| `⛔ Blocked` | `blocked` |
| `⏭️ Skipped` (also `⏭ Skipped`) | `skipped` |
| `⚠️ Degraded` | `degraded` |
| `📝 Reference` (any `**Steps:** (none)` scenario regardless of glyph) | `skipped` with reason `reference-only` |

If the status line doesn't match any glyph, the parser falls back to
`pending` and records a parse warning. The full glyph inventory is
maintained alongside `progressMdWriter.mjs` so emit-side and parse-side
stay in sync.

**Status preservation across re-parse.**

Status preservation is a first-class responsibility of `runExecution`,
not the parser. Each `--resume` re-reads `test_progress.md`, but the
authoritative status for already-dispatched scenarios is in
`task.scenarios[i].status` (kept in `task.json`). Reconciliation rules:

1. For each parsed scenario, look up the matching entry in
   `task.scenarios` by `id`.
2. If the task entry has terminal status (`pass`, `fail`, `blocked`,
   `skipped`, `degraded`), keep that status; the parsed glyph is the
   *display* state and may already reflect the terminal value.
3. If the task entry is `pending`/`in_progress` and a
   `scenario_result_<id>.json` exists, defer to the consumer block at
   `runStage.mjs:746-784` to derive the new status.
4. New scenarios in the parsed plan but absent from `task.scenarios`
   are appended in `pending` state.

This makes `task.json` the source of truth for execution state and
`test_progress.md` the source of truth for plan content. Re-running the
parser does not regress completed scenarios.

### `runExecution` changes

In `runStage.mjs`:

```js
// Replace the qa_plan_input.md read with:
const testProgressPath = join(opts.runDir, 'test_progress.md')
const testProgressText = await readFile(testProgressPath, 'utf8')
const parsed = parseTestProgress(testProgressText)
const scenarios = parsed.scenarios
  .filter(s => s.status !== 'skipped' && (s.steps || []).length > 0)
  .map(s => ({ ...s, testable: true }))
```

The `testable` flag is now derived from "has at least one step and is not
already marked skipped". Reference-only scenarios (`**Steps:** (none)`)
are dropped from the executable set.

### Failure mode if `test_progress.md` is absent

`test_progress.md` is written by Stage 3 (`qa-test-planner`). The
default behaviour is a hard-fail for fresh Stage 6 entry — the file
must exist before scenarios can be dispatched.

```
test_progress.md is missing — Stage 3 (qa-test-planner) must complete
before Stage 6 can dispatch scenarios.
```

**Legacy-resume escape hatch.** Some pre-upgrade runs may have
execution artefacts (`task.scenarios` populated, `scenario_result_*.json`
files present) but no `test_progress.md`. Hard-failing those runs would
break in-flight resumes for users who upgrade mid-run. The fallback
rule:

1. If `test_progress.md` is absent AND `task.scenarios.length === 0`
   AND no `scenario_result_*.json` files exist → hard-fail (this is a
   workflow bug — fresh Stage 6 entry needs a planner artefact).
2. If `test_progress.md` is absent AND
   (`task.scenarios.length > 0` OR any `scenario_result_*.json` exists)
   → emit a stderr warning `LEGACY_RESUME_NO_TEST_PROGRESS` and continue
   from `task.json` state. New scenarios cannot be added; existing ones
   resume to completion. The warning is sticky in `final_report.md` so
   the legacy run is auditable.

This is a one-time migration concession. Once a run has cycled through
Stage 3 on the new code, `test_progress.md` exists and the fallback
never fires again.

We still do **not** fall back to `qa_plan_input.md`. The two parsers
must not silently diverge — the legacy resume uses the persisted state,
not the input plan.

### `parseQaPlan` retention

`parseQaPlan.mjs` remains in place because `qa-test-planner` itself reads
the raw input plan to seed its planning. We do not delete or rewrite the
strict parser — it stays as the *input-side* parser, used only by the
planner subagent's own scaffolding (if any). qa-browser-test's
`runExecution` no longer calls it.

If audit shows `parseQaPlan` has zero remaining callers in
`runStage.mjs` after the change, we leave the file intact for tests
and document its intended caller in the file header.

## Public artefact changes

- No new artefacts.
- `runExecution` reads `test_progress.md` instead of
  `context/qa_plan_input.md`. The latter is still written for
  reference and audit, but no longer drives execution.
- Spawn manifest content for each scenario now reflects the full step list
  from `test_progress.md`. Scenario IDs and priorities are stable.

## Tests

### Unit tests — `parseTestProgress.test.mjs` (new)

Pure tests over fixture markdown. Cases:

- Single scenario with 7 steps → asserts step list, title, priority.
- Scenario with `**Steps:** (none)` → `steps: []`, status forced to
  `skipped` with reason `reference-only`.
- Multiple scenarios in sequence → asserts ordering and IDs.
- Scenario with `{role.slot.*}` placeholders → preserved verbatim.
- All status glyph forms (Pending, In Progress, Pass, Passed, Fail,
  Failed, Blocked, Skipped, Degraded) round-trip to the right
  `status` value.
- Unknown status glyph → defaults to `pending` with parse warning.
- Mixed checked / unchecked checkboxes (`[x]` vs `[ ]`) → both
  captured with `done` boolean.
- Inline `**Uses:**` (single line) → `uses: [oneEntry]`.
- Bullet-block `**Uses:**` → `uses: [entryA, entryB, ...]`.
- Edge case: missing `**Expected:**` section → returned as `''`.
- Edge case: malformed header (missing priority tag) → priority
  defaults to `'P2'`.

### Reconciliation tests — `parseTestProgressReconcile.test.mjs` (new)

Pure tests over the status-preservation rules. Cases:

- Parsed scenario `pending`, task entry `pass` → keeps `pass`.
- Parsed scenario `pending`, task entry `pending`, no result file →
  keeps `pending`.
- Parsed scenario `pending`, task entry `pending`, result file present
  → consumer logic resolves status (covered in `runExecution` test).
- Parsed scenario absent from task → appended as `pending`.
- Task entry absent from parsed plan → dropped from `task.scenarios`
  with a warning (planner removed a scenario).

### Integration tests

- Snapshot test using
  `output/qa-browser-test/BCFR-3695/test_progress.md` (real fixture
  copied into `scripts/test/fixtures/test_progress_BCFR-3695.md`).
  Assert: ≥ 50 scenarios parsed, scenario-18 has 7 steps and title
  "E2E: Full-Access User Sees All Prompt Answers", priority `'P1'`.
- `scenarioRunner.test.mjs` extension — feed `parseTestProgress` output
  into `buildScenarioPrompt`, assert the manifest contains all 7 steps
  for scenario-18.
- Subprocess test
  `runStageExecutionUsesTestProgress.test.mjs` (new) — drive a temp
  run dir with a `test_progress.md` fixture and a stub
  `qa_plan_input.md` that, if read, would yield wrong scenarios; assert
  the spawn manifest reflects `test_progress.md` content.
- Subprocess test
  `runStageExecutionLegacyResume.test.mjs` (new) — drive a temp run
  dir with NO `test_progress.md`, populated `task.scenarios`, and one
  `scenario_result_<id>.json`; assert `runExecution` continues, emits
  the `LEGACY_RESUME_NO_TEST_PROGRESS` stderr warning, and dispatches
  the next pending scenario from `task.json`.

## Migration / backward compatibility

- Resumed runs from the BCFR-3695 era have stale partial scenario state in
  `task.json`. The first execution call after upgrade will rebuild the
  scenario list from `test_progress.md`. `task.scenarios` is rewritten if
  the new parser yields a different set; existing per-scenario status
  in `task.scenarios` is preserved by ID match where possible.
- The `--resume` semantics for already-completed scenarios (those with
  `scenario_result_<id>.json` files) stay intact: the post-dispatch
  consumer at [`runStage.mjs:746-784`](skills/qa-browser-test/scripts/lib/runStage.mjs:746)
  matches by scenario ID, not by parsed-step count.

## Out of scope

- The format of `test_progress.md` itself. We assume `qa-test-planner`
  produces the documented shape; if it diverges, that's a planner bug to
  fix in the planner skill, not here.
- Multi-tenant test_progress.md (one file per scenario) — not currently
  used.
- Status-summary recomputation in the markdown — that's owned by
  `progressMdWriter.mjs` and not part of this fix.

## Open questions

1. Should `runExecution` warn if `qa_plan_input.md` and
   `test_progress.md` disagree on scenario IDs (planner divergence)?
   **Decision:** no — silently trust `test_progress.md`. Divergence
   detection is the planner-review reviewer's job (Stage 4).
2. Should reference-only scenarios (`**Steps:** (none)`) be visible in the
   final report at all? **Decision:** yes, kept as `skipped` with
   reason `reference-only`. They appear in `final_report.md` for
   completeness but are not dispatched.
