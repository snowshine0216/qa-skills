# PR Review: strategy-knowledge post-Stage-A polish (commits 98cda26..52f963d)

**Verdict: PASS-WITH-NITS**

---

## Summary

The five commits introduce a clean 15-line `expectValue` helper, apply it uniformly across all five `cmd-*.mjs` entry points, unify exit codes (argparse → 2, runtime/IO → 1), add the cross_functional count breakdown to `reindex` and `list`, and land ADR-0005. The implementation is correct, the helper is pure, and all 4183 tests are green on HEAD. Three quality nits are noted; no blockers and no latent bugs.

---

## Blockers

None.

---

## Latent bugs

None.

---

## Quality nits

1. **cmd-fuse.requiresValue.test.mjs omits the "value stolen by next flag" subprocess case.** Every other `requiresValue` test file covers both "flag at end of args" and "flag followed by another flag". The `cmd-fuse` file tests only the end-of-args variant. The `expectValue` unit tests cover the branch, but there is no subprocess-level proof that `cmd-fuse` correctly propagates the `RequiredValueError` with the `(got '...')` message. This is a test-coverage gap, not a code bug — the code path is identical to the other four files. Recommend adding the `followed by another flag` subtests for `--source`, `--run`, and `--fuse-output` for symmetry and regression-safety.

2. **`RequiredValueError` message embeds the `"Error: "` prefix; this is a mild API smell.** The message is `"Error: --foo requires a value"`, so callers must do `console.error(err.message)` (not `console.error("Error:", err.message)`) to avoid a double prefix. All five cmd files get this right. However, a plain `err.message` on an `Error` subclass conventionally does not carry a presentational prefix — the caller decides framing. If a future caller wraps the error differently (e.g., `logger.error({ message: err.message })`), the embedded `"Error: "` will look odd. Not blocking because the current contract is consistent and tested, but worth noting for any future `RequiredValueError` reuse.

3. **`cmd-list.mjs` filtered-summary line silently drops `statusFilter` from the human-readable label.** When a caller passes only `--status reviewed`, the output reads `"N articles"` with no parenthetical hint. The gate condition `!typeFilter && !tagFilter && !statusFilter` correctly routes to the breakdown branch only for the fully-unfiltered call, but the `else` branch only appends `(type: X)` and `(tag: Y)` suffixes — `statusFilter` is never surfaced. This is pre-existing behaviour (noted acceptable in the spec as Q8/A), but the `--status` filter is now exposed via `expectValue` and documented in `--help`, so operators will notice the asymmetry. A one-line addition `${statusFilter ? \` (status: ${statusFilter})\` : ''}` in the filtered branch would close the gap. Not a blocker; the filtering logic itself is correct.

---

## Praise

- The `expectValue` helper is textbook pure-function design: no I/O, no side effects, deterministic, zero dependencies. The `RequiredValueError` class carrying `exitCode` and `flag` as properties makes the catch block a clean one-liner and avoids magic numbers at each call site.
- The `next.startsWith('--')` rejection rule is well-motivated: the comment at the top of `expectValue.mjs` states "No flag in this skill legitimately accepts such a value", and every flag in the five cmd files either takes a keyword/path/enum or a non-negative integer — none of which could start with `--`. The reasoning holds.
- The commit structure (red-phase → green-phase → feature → docs) is an excellent demonstration of the branch-level TDD contract from `CLAUDE.md`. Intentionally red commits are disclosed in commit messages and the intermediate window is narrow (commits 1 and 3 are red; commit 2 turns 1 green; commit 4 turns 3 green). The green-by-HEAD invariant holds.
- The `cmd-fuse.requiresValue` canary test ("missing manifest → still exits 1") is a sharp, targeted test that actively verifies the argparse/runtime exit-code split did not collapse under refactoring. This is the kind of regression guard that pays for itself.
- ADR-0005 is honest and proportionate. It explains the one-line reason for rejecting `node:util.parseArgs` (message dialect mismatch), acknowledges the copy-if-needed promotion path, and calls out the trade-off (no `parseArgs` niceties) rather than overselling the choice.
- The `run-sh.test.mjs` rename from `"exits 1 when raw dir not found"` to `"exits 2 when run key is not a valid Jira key format"` is accurate: `BCIN-NOTEXIST` fails the `JIRA_KEY_REGEX` before the raw-dir check, so the old test was silently asserting the wrong exit code all along. The rename corrects the label and the assertion simultaneously.

---

## Per-area findings

### A. Helper module — `expectValue.mjs`

- **`RequiredValueError` API:** Clean. `exitCode = 2` as a property (rather than a convention baked into catch blocks) is the right abstraction. `flag` property enables callers to build richer diagnostics if needed. The class is 8 lines; appropriate.
- **`--` rejection rule:** Sound. All flags in this skill take paths, Jira keys, keywords, enum strings, or non-negative integers. No legitimate value starts with `--`. The check is also correctly one-sided: `next.startsWith('--')` does not block single-dash values (negative numbers, short flags not used by this skill).
- **Purity:** The function performs no I/O, reads no module state, has no side effects. It throws a deterministic error for the same inputs every time. Fully pure.
- **Test coverage:** Happy path (zero and non-zero index), end-of-args, next-is-flag (value stolen), contains-but-not-starts-with `--`, and single-dash (negative number). The six cases cover every branch. No gaps.

### B. Application across 5 cmd-*.mjs files

- **Pattern consistency:** All five files use the identical `try { for-loop with expectValue } catch (err) { if instanceof RequiredValueError → console.error + exit(err.exitCode); throw err }` shape. No divergence.
- **Re-throw:** The `throw err` in each catch correctly propagates non-`RequiredValueError` exceptions as unhandled, preserving stack traces and not swallowing real bugs.
- **Exit-code consistency:** Argparse failures uniformly exit 2. Runtime/IO paths (missing raw dir, missing fuse output, parse error, LLM error) uniformly exit 1. The `cmd-fuse` canary test verifies the split holds.
- **cmd-fuse inlining:** The old `parseArgs(argv)` inner function (using `indexOf` + array access with no missing-value check) is fully replaced by the canonical for-loop. No dead code remains. The inlining also fixes the silent bug in the old helper: `get(flag)` returned `null` when the value happened to be `undefined` (end of array), silently falling through to the `!source || !runKey` gate with the wrong exit code (was 1, now 2 via the for-loop).

### C. Test files

- **Boundary coverage:** All six new files correctly exercise the missing-value and end-of-args boundaries. The `requiresValue` tests cover exactly the two failure modes that `expectValue` guards.
- **TDD discipline:** Commit 1 lands failing tests (red); commit 2 lands the implementation (green for argparse tests; the ADR-0002 help-text assertion in `cmd-retrieve.requiresValue` remains red); commit 3 lands the XF count feature (green for crossFunctional tests; help-text assertions still red); commit 4 closes all remaining red assertions. The branch-level TDD contract from `CLAUDE.md` is satisfied.
- **Subprocess test conventions:** `spawnSync` with `encoding: 'utf8'` and `timeout: 15000` is consistent across all new files. The cmd-compile tests use `timeout: 15000` with `SPAWN_BRIDGE: 'orchestrator'` in env, correctly matching the runtime requirements of the command.
- **`run-sh.test.mjs` exit-1 → exit-2 flip:** Correct. The old assertions (`exits 1 when --source is missing`) were wrong: the code previously reached the `!source || !runKey` gate and exited 1 (runtime path). After unification, missing required flags exit 2 (argparse path). The rename to `"exits 2 when run key is not a valid Jira key format"` is also accurate — `BCIN-NOTEXIST` fails the regex before the raw-dir check, so the behavior changed from "exit 1 because no raw dir" to "exit 2 because invalid key format".
- **Minor gap (cmd-fuse):** See Quality Nit #1 above.

### D. cmd-list.mjs asymmetric breakdown

- **Q8/A design:** The `if (!typeFilter && !tagFilter && !statusFilter)` branch is the correct predicate for "show full breakdown". Filtered calls preserve `(type: X)` / `(tag: Y)` shape; the asymmetry is intentional and locked in Q8/A per the plan.
- **Test coverage:** `cmd-list.crossFunctionalCount.test.mjs` explicitly tests the unfiltered breakdown and asserts the existing filtered shape is preserved. The asymmetry is tested and documented.
- **`statusFilter` in filtered label:** Pre-existing omission (see Quality Nit #3). Not introduced by this PR.
- **`statusFilter` in breakdown gate:** Including `statusFilter` in the gate condition is correct — a `--status reviewed` call should not show the 3-way type breakdown, because the counts would be misleading (only reviewed articles, not all). This is sound reasoning.

### E. ADR-0005

- **Motivation:** The `parseArgs` rejection is clearly stated: message-dialect inconsistency. The file even references specific line ranges (`cmd-retrieve.mjs:62-99`, `cmd-compile.mjs:65-77`) to ground the argument. This is better than most ADRs which cite the principle abstractly.
- **Consequences section:** Honest. It calls out the copy-vs-promote trade-off (promote to `lib/` only at 2+ external consumers), the lost `parseArgs` niceties, and the exit-2 contract for CI callers. All three consequences are real and acknowledged without spin.
- **Style match:** ADR-0003 and ADR-0004 lack a "Considered options" section; ADR-0001 and ADR-0002 have one. ADR-0005 does not have one (the `## Why not node:util.parseArgs` section serves the same purpose inline). Style is heterogeneous across the series, but ADR-0005 is internally consistent and readable. Not a concern.
- **Length:** At 14 lines, it is proportionate to the decision. Micro-decisions do not need macro-ADRs.

### F. Help-text additions

- **`cmd-retrieve --min-overlap` new lines:** The addition explains atomic tokenization ("personal-view" = 2 tokens, not 1) and cites ADR-0002. This is exactly the operator-context that was missing: callers who pass `--min-overlap 2` need to know the tokenization model to understand what "2 tokens" means. The example is concrete and correct.
- **`cmd-list --type` expanded enum:** The help text now reads `domain|operational|cross_functional`, matching the actual accepted values. No lying about other flags.
- **`cmd-reindex` header comment:** The updated comment now references `knowledge/{domain,operational,cross_functional}/`, which matches the three subdirectories actually scanned by `catalogBuilder.mjs`. Previously it omitted `cross_functional/`. The test `"header comment in cmd-reindex.mjs references cross_functional/ (locked by Q6)"` locks this in.
