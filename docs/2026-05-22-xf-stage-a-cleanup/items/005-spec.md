# Spec — Item 005: Bundled silent-error + CLI-validation cleanup

**Run:** 2026-05-22-xf-stage-a-cleanup
**Skills affected:** `qa-plan-orchestrator`, `qa-plan-gap-miner`, `strategy-knowledge`
**Source issue:** [#212](https://github.com/xuyin_mstr/qa-skills/issues/212), priority tier 5 ("cumulative readability + ops-friendliness wins")
**Sub-fix count:** 10 (master spec lists 11; sub-fix `(a)` is cross-referenced to item 002 and skipped here)

---

## Goal

Tighten ten small, distributed silent-error and CLI-validation sites across three skills before Stage D flips `FQPO_XF_AUDIT_ENABLED=true` by default. Each sub-fix is independent, ≤ 15 LOC of production change, and ≤ 30 LOC of new test code. Bundling is justified by the homogeneous "make a silent failure visible" or "reject an invalid CLI input" shape — splitting into 10 PRs would be reviewer-overhead-dominated.

Acceptance for the bundle: every sub-fix has a dedicated AC block, a failing-then-passing test, and ZERO regressions in adjacent tests. Per-sub-fix sections below.

---

## Bundle-wide constraints

- **Functional-programming discipline preserved.** Sub-fix changes must not introduce mutated parameters, classes with mutable state, or shared module-level state. Pure helpers stay pure.
- **No new env vars.** None of the sub-fixes warrants a runtime toggle; the new behavior is the always-on correct behavior.
- **No schema changes.** No JSON file shape changes; no markdown frontmatter changes; no catalog hash drift.
- **Test placement.** Each new test sits in the existing `scripts/test/` dir for its skill, following the naming convention used in items 001-004 (`<sourceModule>.<concern>.test.mjs` for new files; small additive `it(...)` blocks inside existing files where the concern is a clean extension).
- **Backwards-compatible failure modes.** Sub-fixes that change a silent skip to an error MUST exit with the same code class the surrounding code already uses (gap-miner uses 1 for fatal arg / file errors, 2 for schema errors; strategy-knowledge uses 2 for CLI validation per ADR-0005). Tests pin both the exit code AND a substring of the diagnostic.
- **CONTEXT.md / ADR filters.** Bundle is mechanical hardening — no new term qualifies under the three-of-three CONTEXT.md filter, no new architectural decision qualifies under the three-of-three ADR filter. Item ships docs-free aside from this spec, the grill file, and the plan.
- **No production code change to `forbiddenTokenScanner.mjs` line 21 behavior surface.** Sub-fix (h) is a refactor that moves an inert call without changing observable output. See sub-fix (h) section.
- **All sub-fixes must compose cleanly with item 001-004 changes.** Verified by running each skill's full `npm test` after the bundle implementation lands.

---

## Sub-fix (b) — qpo `loadSeenPatternIds` malformed-JSONL counter

**Site:** `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs:117-127` (the `loadSeenPatternIds` helper; the swallowing `try { ... } catch { /* skip malformed */ }` is on line 124).

**Symptom (today):** Corrupted JSONL lines in `xf_audit_feedback.jsonl` (e.g. truncated write, manual edit) are silently dropped. The dedup `Set` shrinks below the on-disk row count, leading the appender to RE-APPEND rows it already wrote, growing the file unboundedly across resumes.

**Fix shape:** Replace the inline try/catch with a counting variant that (a) records the number of malformed lines, (b) emits ONE `console.warn` per run with the count and the first offending line number, (c) preserves the existing "skip but keep parsing" behavior for the remaining lines.

### Acceptance criteria

- **AC-B-1 (counter exposed via return value):** `loadSeenPatternIds` returns `{ seen: Set, malformedCount: number, firstMalformedLine: number | null }` instead of a bare `Set`. The caller (`emitFeedbackRows`) destructures the new shape. The two existing call sites in the file are the only consumers; no external consumer.
- **AC-B-2 (single-warn-per-run policy):** When `malformedCount > 0`, exactly one `console.warn` line is emitted from `emitFeedbackRows` (NOT from inside `loadSeenPatternIds`, to keep the helper pure-ish — log decision lives in the caller). Warning format: `[phase5b-reconcile] xf_audit_feedback.jsonl: skipped N malformed line(s); first at line M`.
- **AC-B-3 (no double-append regression):** A jsonl file with 2 valid rows + 1 malformed row (between them) followed by a fresh `emitFeedbackRows` call with the same 2 pattern_ids appends ZERO new rows. The malformed line stays in place on disk (no rewrite), and the dedup Set still contains both valid pattern_ids.
- **AC-B-4 (test pins counter + warn):** `runPhase5bReconciliation.malformedJsonl.test.mjs` (new file, ~40 LOC). Seeds a feedback jsonl with one valid row, one malformed row (`'{not json}'`), one more valid row. Calls `emitFeedbackRows(...)` with a fresh override that intersects with the first valid row's `pattern_id`. Asserts: (a) one new row appended (not three), (b) one `console.warn` containing `skipped 1 malformed`, (c) the malformed line untouched.
- **AC-B-5 (existing tests still pass):** `runPhase5bReconciliation.integration.test.mjs` and `xfAuditFeedbackEmitter.test.mjs` continue to pass without modification. The return-shape change is internal; tests already use `result.appended` / `result.skipped` (the public emitFeedbackRows return), which is unchanged.

### Constraints

- Helper stays pure-of-fs after the small line-counting refactor: it returns data, caller logs. No `console.warn` inside `loadSeenPatternIds`.
- Counter is `number`, not `bigint` — a corrupted feedback file with > 2^53 lines is not in scope.
- First-offending-line number is 1-indexed (matches how operators count lines in editors).

---

## Sub-fix (c) — qpo `buildXfAuditorPrompt` draftMarkdown sentinel hardening

**Site:** `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs:96-98`. The `## draft_plan_markdown` section embeds `args.draftMarkdown` directly with NO surrounding fence or sentinel:

```js
'## draft_plan_markdown',
'',
args.draftMarkdown,
'',
```

**Symptom (today):** If a future draft contains a `## feature_context_bundle` heading verbatim (improbable but possible — the model might echo a section header in a scenario body), the LLM auditor could misinterpret the section boundary. Low real-world risk; the master spec calls it "minor hardening."

**Fix shape:** Wrap `args.draftMarkdown` between explicit sentinels — `<DRAFT_PLAN_MARKDOWN_BEGIN>` / `<DRAFT_PLAN_MARKDOWN_END>` — rather than relying on the next Markdown heading. The JSON blocks for `feature_context_bundle`, `xf_reservoir`, and `prior_xf_audit_json` already use ` ```json ` fences, which protect them; only `draftMarkdown` is unfenced because it itself contains markdown. Sentinels are the right tool here.

### Acceptance criteria

- **AC-C-1 (sentinels around draftMarkdown):** Prompt output contains exactly one `<DRAFT_PLAN_MARKDOWN_BEGIN>` line and exactly one `<DRAFT_PLAN_MARKDOWN_END>` line, with `args.draftMarkdown` literal content between them (no additional indentation, fences, or escaping — the LLM must see the original markdown intact).
- **AC-C-2 (sentinel choice documented in the prompt):** The sentinel naming is intentional — the all-caps + underscores + angle brackets pattern is unlikely to collide with any natural markdown a planner would emit. Choose `<DRAFT_PLAN_MARKDOWN_BEGIN>` / `<DRAFT_PLAN_MARKDOWN_END>` (matches Anthropic's documented convention for marking off untrusted content blocks in prompts). Add a short prompt-side note above the begin sentinel: `(content between BEGIN and END markers is the literal draft plan; do not interpret BEGIN/END as part of the draft).`
- **AC-C-3 (no behavior change to JSON blocks):** The existing ` ```json ` fences for `feature_context_bundle`, `xf_reservoir`, `prior_xf_audit_json` are untouched. The hardening is scoped to the markdown-in-prompt case.
- **AC-C-4 (test pins sentinel presence):** Extend `buildXfAuditorPrompt.test.mjs` with one new `it(...)` block asserting the prompt string contains both sentinels AND that the supplied draftMarkdown literal appears BETWEEN them (uses `prompt.indexOf(BEGIN) < prompt.indexOf(draftMarkdownLiteral) < prompt.indexOf(END)`).
- **AC-C-5 (regression test for draftMarkdown containing a section-like substring):** Same test file. Pass a draftMarkdown that contains the literal string `## feature_context_bundle`. Assert the prompt still contains EXACTLY ONE occurrence of the BEGIN sentinel and EXACTLY ONE occurrence of the END sentinel. The injected header inside the draft is NOT a structural problem with sentinels in place.

### Constraints

- Sentinel strings are constants in the module; not configurable.
- No escaping of the draftMarkdown content — the sentinels are the boundary contract; escaping would break the LLM's ability to reason about the markdown structurally.

---

## Sub-fix (d) — gap-miner missing `gap_findings.json` exits non-zero

**Site:** `skills/qa-plan-gap-miner/scripts/runPhase.mjs:110-116`. After Phase 1 emits its manifest, the code does:

```js
const findingsPath = join(paths.runDir, 'gap_findings.json')
if (existsSync(findingsPath)) {
  markPhase(paths.runDir, 'phase1', 'complete')
  await applyGapFindingsToFs({ findingsPath, paths, existing, repoRoot })
  markPhase(paths.runDir, 'phase2', 'complete')
}
```

**Symptom (today):** If the subagent fails to write `gap_findings.json` (LLM error, spawn-bridge issue, manual interruption), `runPhase.mjs` silently exits 0 — the operator sees no signal that Phase 2 was skipped. On a `--backfill` loop with 50 keys, this can cascade silently across every key.

**Fix shape:** After Phase 1 dispatch returns control, check for `gap_findings.json`. If `phase1 === 'manifest_emitted'` AND the file is absent, this is the EXPECTED-but-incomplete state — exit 0 with a structured log line (`[phase1] manifest emitted; awaiting subagent output at <path>`) so the operator knows to invoke the subagent or re-run with `--resume`. If `phase1 === 'complete'` AND the file is absent, this is data corruption / state mismatch — exit non-zero with a clear message. The current code conflates both cases under the silent-skip branch.

### Acceptance criteria

- **AC-D-1 (Phase 1 emit + file absent ⇒ exit 0 with structured log):** When `phase1 === 'manifest_emitted'` and `gap_findings.json` is absent on disk, the script logs `[phase1] manifest emitted; awaiting subagent output at <path>` and exits 0. This is the normal flow for the first run of a key (subagent has not yet executed). The phase marker stays at `'manifest_emitted'`.
- **AC-D-2 (Phase 1 complete + file absent ⇒ exit 1):** When `phase1 === 'complete'` and `gap_findings.json` is absent (i.e. the file was deleted between Phase 1 completion and the current run), the script logs `Error: gap_findings.json missing at <path> but phase1 marked complete — state corrupted; remove run.json to restart` and exits 1.
- **AC-D-3 (Phase 1 emit + file present ⇒ Phase 2 runs as today):** Existing behavior preserved. Phase 2 runs, marks phase1 complete, marks phase2 complete.
- **AC-D-4 (test pins all three branches):** `run.missingFindings.test.mjs` (new file, ~60 LOC). Three `it(...)` cases, one per AC-D-1/2/3. Uses the `spawnSync` pattern from `run.backfill.test.mjs` to invoke `runPhase.mjs` end-to-end with a temp repo root and synthetic plan/defects files. Seeds the relevant `run.json` phase marker via `--resume` to exercise AC-D-2.
- **AC-D-5 (backfill mode propagates exit codes correctly):** When `--backfill` is iterating keys and one key hits AC-D-2 (corruption), the loop... per existing semantics, continues to the next key (current `for (const k of keys)` has no exit-on-error). Sub-fix (d) does NOT change backfill loop semantics — the exit code surface is per-key for `--single` mode only. Backfill mode emits the corruption error to stderr and continues. Document this in the AC-D-4 test as a non-issue.

### Constraints

- The new exit-1 branch is for genuine corruption (phase marker says "complete" but file is gone). The fresh-run case (phase1 just dispatched, subagent not yet run) is exit 0 with a log — that's the most common path.
- Do NOT change the `markPhase(...)` call sequence inside the existing `if (existsSync(findingsPath))` block. The AC-D-2 path executes BEFORE that block, so the markPhase calls there stay intact.
- The new log line on AC-D-1 uses the existing console.log (no special category).

---

## Sub-fix (e) — gap-miner unparseable frontmatter recorded in summary

**Site:** `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs:121-124`. Inside the `for (const a of plan.appends)` loop:

```js
const { frontmatter, body } = parse(existing_content)
if (!frontmatter) {
  console.warn(`Skipping append for '${a.patternId}': could not parse frontmatter`)
  continue
}
```

**Symptom (today):** When an existing knowledge article has unparseable YAML frontmatter (rare but possible — a hand-edited article that left the YAML broken), the append silently skips. The operator sees the warning ONLY if they're tailing stdout; `summary.md` doesn't reflect it. Worse: the skipped append doesn't increment `successCount`, so a single-append run with a broken article exits 1 ("every plan entry was refused") with no breadcrumb pointing to the actual cause.

**Fix shape:** Collect skipped pattern_ids into an array, surface them as a new section in `summary.md` ("Skipped: unparseable frontmatter") via `buildSummary`. The `console.warn` stays for live-tail visibility. The successCount accounting stays as-is (skip is still a no-success for purposes of the every-entry-refused guard) — but the operator now has a clear paper trail.

### Acceptance criteria

- **AC-E-1 (skipped pattern_ids collected):** A new local array `skippedUnparseable` is populated inside the append loop. Each element is `{ patternId, path }`. Passed to `buildSummary` as a new field.
- **AC-E-2 (summary.md has new section):** `buildSummary` (in `summaryBuilder.mjs`) gains a new section `## Skipped (unparseable frontmatter)` between `## Refused entries` and `## Non-gaps`. When the array is empty, emits `_(none)_`. When non-empty, emits one bullet per entry: `- ${patternId} (${path}): unparseable frontmatter`.
- **AC-E-3 (no exit-code regression):** The skip path still does `continue` (no exit code change). If ALL appends skip and `successCount === 0` and `totalEntries > 0`, the existing exit-1 guard still fires — but now the operator sees the skipped articles in `summary.md` AND in the live warn output.
- **AC-E-4 (test pins summary content):** New test in `applyGapFindingsToFs.test.mjs` (additive `it(...)`, ~35 LOC). Seeds one existing knowledge article with broken frontmatter (just `body content` — no `---` fences). Runs `applyGapFindingsToFs` with a single `reinforce_additive` finding targeting that article. Asserts: (a) `summary.md` contains `## Skipped (unparseable frontmatter)`, (b) the line includes the pattern_id and path, (c) `console.warn` was called with the existing "Skipping append" message (regression check), (d) exit code unchanged from today's behavior for the same input.
- **AC-E-5 (no regression in existing summary tests):** `summaryBuilder.test.mjs` extended with one minimal `it(...)` block verifying the new section appears (empty case) without breaking any existing assertion. Naming: `it('emits an empty Skipped (unparseable frontmatter) section when no articles were skipped', ...)`.

### Constraints

- The new array is `let` only at the I/O-boundary function (`applyGapFindingsToFs`); it's passed by reference into the loop. No mutation of the `plan` object itself (plan stays immutable per FP discipline).
- The `summary.md` section title is `## Skipped (unparseable frontmatter)` — not `## Frontmatter errors` or `## Parse failures` — to keep the operator-facing meaning explicit.
- No new fields on `plan.errors` — that array is reserved for SCHEMA errors (fatal, exit-2). Unparseable frontmatter is a runtime skip, not a schema error. They go through different summary sections.

---

## Sub-fix (f) — gap-miner `existsSafe` distinguishes ENOENT from other errors

**Site:** `skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs:42-44`:

```js
function existsSafe(p) {
  try { statSync(p); return true } catch { return false }
}
```

**Symptom (today):** A permission-denied error (`EACCES`) on the ledger path returns `false`, indistinguishable from "file does not exist." If an operator misconfigures file permissions on `ledger.md`, the dispatcher silently builds the prompt WITHOUT ledger context, degrading the subagent's input quality with no signal.

**Fix shape:** Inspect `err.code` inside the catch. If `'ENOENT'`, return `false` silently (the file truly does not exist; this is the normal path). Otherwise, log the error path + code to stderr (`console.warn('[gap-miner] cannot stat <p>: <code>; treating as absent')`) and return `false`. Treating non-ENOENT as absent is the safer default — we don't want to throw out of the dispatcher — but the operator now sees the misconfiguration.

### Acceptance criteria

- **AC-F-1 (ENOENT path: silent false):** When `statSync` throws with `err.code === 'ENOENT'`, `existsSafe` returns `false` and emits NO log line. Matches current behavior.
- **AC-F-2 (non-ENOENT path: warn + false):** When `statSync` throws with any other code (`EACCES`, `EPERM`, `ELOOP`, etc.), `existsSafe` returns `false` AND emits one `console.warn` line containing the path + the error code. Format: `[gap-miner] cannot stat <path>: <code>; treating as absent`.
- **AC-F-3 (no throw):** `existsSafe` does not re-throw any error. The caller's prompt-build path stays robust.
- **AC-F-4 (test pins both branches):** Extend `dispatchGapAnalyzer.test.mjs` with two new `it(...)` cases: (a) ledger path that does not exist (silent false — no warn captured); (b) ledger path that exists but is unreadable (mock `statSync` via `vi.mock` of `node:fs` for the second case OR use `chmod 000` on a temp file when running on a non-root user — choose whichever the test runner supports reliably).
- **AC-F-5 (manifest output unchanged for ENOENT path):** The existing test "writes spawn_manifest_gap_miner.json + _meta.json and logs SPAWN_MANIFEST" continues to pass with no modification. `ledgerMarkdown` stays `null` when ENOENT and `meta.input_byte_counts.ledger_md` stays `null`.

### Constraints

- The implementation prefers `vi.mock('node:fs', ...)` over `chmod 000` for AC-F-4 (b) because chmod on CI runners can be flaky (e.g. some Docker images run as root, which bypasses EACCES). Mock the `statSync` import with a thrower whose `err.code === 'EACCES'`.
- `existsSafe` is module-local (not exported). The test exercises it indirectly via `dispatchGapAnalyzer` with a synthetic ledger path.

---

## Sub-fix (g) — gap-miner `--backfill` accepts `--`-prefixed paths

**Site:** `skills/qa-plan-gap-miner/scripts/runPhase.mjs:36`:

```js
if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
  fatal('Error: --backfill requires a file path')
}
```

**Symptom (today):** A backfill file legitimately named `--keys.txt` (or any path starting with `--`) is rejected because the parser conflates "next arg is a flag" with "next arg starts with `--`." Real-world likelihood is near zero — but the surface mirrors the same shape that ADR-0005's `expectValue` documents as a known footgun in `strategy-knowledge`.

**Important: this sub-fix is a token-shape issue, NOT a substantive validation issue.** The master spec proposes changing the check from "next token starts with `--`" to "next token absent." That weakens the next-flag-stealing guard — a user typing `gap-miner --backfill --resume` would silently consume `--resume` as a file path. Per the grill pass, this sub-fix should be re-shaped to be **consistent with ADR-0005**: keep the `startsWith('--')` guard, AND add a documentation comment explaining the trade-off. Optionally introduce an `expectValue`-style escape (e.g. `--backfill --file=--keys.txt`) — but only if user demand exists, which it does not.

**Fix shape (revised after grill):** Keep the production code logic unchanged. Add a one-line comment documenting why `startsWith('--')` is the right guard for `--backfill` (mirrors ADR-0005's expectValue rationale). Add ONE regression test pinning the current behavior (`gap-miner --backfill --keys.txt` exits 1 with the expected message) so a future refactor can't accidentally weaken the guard.

### Acceptance criteria

- **AC-G-1 (production logic unchanged):** Line 36 in `runPhase.mjs` remains `if (i + 1 >= argv.length || argv[i + 1].startsWith('--'))`. The fatal message remains "Error: --backfill requires a file path."
- **AC-G-2 (comment added):** A one-line comment immediately above line 36 referencing ADR-0005: `// Mirrors ADR-0005 expectValue rule: reject --prefixed args to prevent flag stealing.`
- **AC-G-3 (regression test pins behavior):** Extend `run.backfill.test.mjs` with one new `it(...)` block: `it('rejects --backfill --resume (flag-stealing guard, ADR-0005-aligned)', ...)`. Asserts `r.status === 1` and `r.stderr` matches `/--backfill requires a file path/`.
- **AC-G-4 (rationale documented in spec):** This very section documents the revised fix shape — the master spec's "change to 'next token absent'" is rejected; consistency with `expectValue` wins. Future readers tracing why the guard stayed strict can find this section.

### Constraints

- This is a "document and pin" sub-fix, not a behavior-change sub-fix. Net production change: ONE comment line. Net test change: ONE `it(...)` block.
- The master spec said "Change 'next token starts with `--`' check to 'next token absent.'" That direction is rejected; the spec is wrong here. See grill section for the auto-resolved rationale.

---

## Sub-fix (h) — gap-miner `forbiddenTokenScanner` `loadTokens` lowercase ordering

**Site:** `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs:21`:

```js
function loadTokens(tokensFile) {
  if (!existsSync(tokensFile)) return []
  return readFileSync(tokensFile, 'utf8')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
    .map(t => t.toLowerCase())
}
```

**Symptom (today):** Every token (bare or sigil) gets `.toLowerCase()` applied. For sigil tokens like `\bios\b`, lowercasing is inert (the sigil chars are non-alphabetic; the inner `ios` is already lowercase OR becomes lowercase, but `compileToken` then escapes the result and uses the `'i'` flag anyway). So `toLowerCase()` is a no-op for sigils. But the code reads as if it matters — a future contributor adding a sigil token like `\bIOSDevice\b` might mistakenly think the lowercase preserves case sensitivity inside the sigil. It does not (the `i` flag in compileToken handles case-insensitivity). This is a CODE-CLARITY footgun, not a behavior bug.

**Fix shape:** Move `.toLowerCase()` AFTER `compileToken`, applied ONLY to substring tokens. Sigil tokens skip the lowercase entirely (their inner content is already normalized via the `'i'` regex flag). This makes the code self-documenting: sigils carry their own case-handling, substrings need explicit lowercase normalization for the line-by-line compare at `scanForForbiddenTokens:54`.

### Acceptance criteria

- **AC-H-1 (loadTokens returns raw tokens):** `loadTokens` no longer applies `.toLowerCase()`. Returns the trimmed, non-comment, non-empty lines verbatim.
- **AC-H-2 (compileToken handles normalization for substring kind):** `compileToken` lowercases the `raw` value when constructing a substring token. Sigil tokens keep their raw form; their regex uses the `'i'` flag for case-insensitivity (existing behavior).
- **AC-H-3 (scanForForbiddenTokens line 54 unchanged):** The runtime comparison `lower.includes(tok.raw)` continues to work because `tok.raw` for substring tokens is now pre-lowercased by compileToken (matching the `lower` variable, which is `lines[i].toLowerCase()`).
- **AC-H-4 (existing tests still pass):** All four sigil tests in `noFeatureCoupling.guard.test.mjs` and the substring tests continue to pass without modification. Verified by running `npm test` for the gap-miner skill before and after.
- **AC-H-5 (test pins the new sigil-preservation behavior):** Add one new `it(...)` block in `noFeatureCoupling.guard.test.mjs`: `it('preserves sigil token raw form for the findings.token field (does not lowercase the sigil chars)', ...)`. Seeds a tokens file with `\bIOS\b`, a lib file with `iOS device`, and asserts `findings[0].token === '\\bIOS\\b'` (the uppercase `IOS` is preserved in the finding's token field). Today this test would fail because `loadTokens` lowercases to `\bios\b` before compileToken sees it. After the fix, the finding's token field carries the operator's intended casing.

### Constraints

- This is a clarity refactor with a small observable behavior change (sigil token `token` field in findings preserves case). The change is intentional — operators reading the findings get clearer attribution.
- No public API change. `scanForForbiddenTokens` signature unchanged.

---

## Sub-fix (i) — strategy-knowledge `--include-universal` rejected without `--type cross_functional`

**Site:** `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs:61` (where `includeUniversal = true` is set) and `:104-105` (where `hasUniversalOnlyMode` is checked).

**Symptom (today):** A user invokes `cmd-retrieve.mjs <kb> --query foo --include-universal`. The `--include-universal` flag has no effect (only meaningful with `--type cross_functional`), and the command silently ignores it. The `--help` text documents the constraint, but the runtime doesn't enforce it.

**Fix shape:** After argument parsing, if `includeUniversal` is set AND `type !== 'cross_functional'`, exit 2 with a clear diagnostic. This matches the existing `AC-CR-3` / `AC-CR-4` patterns in the same file.

### Acceptance criteria

- **AC-I-1 (combo rejected):** When `includeUniversal === true` AND `type !== 'cross_functional'`, the script exits 2 with stderr containing `Error: --include-universal requires --type cross_functional`.
- **AC-I-2 (existing valid combos unaffected):** `--type cross_functional --include-universal` works as today (AC-CR-9 path). No regression.
- **AC-I-3 (no-include-universal path unaffected):** Any invocation without `--include-universal` continues to work regardless of `--type`. No regression.
- **AC-I-4 (test pins the new error):** Extend `cmd-retrieve.test.mjs` with one new `it(...)` block in the "enum validation" describe block: `it('AC-I-1: --include-universal without --type cross_functional exits 2', ...)`. Invokes `spawnSync` with `--query x --include-universal` (no `--type`). Asserts `r.status === 2` and `r.stderr` matches `/--include-universal requires --type cross_functional/`.

### Constraints

- The check goes AFTER the existing AC-CR-3/4 validations (so a bad `--type` is still flagged first) but BEFORE the AC-CR-9 multi-input gate (so the include-universal misuse error fires even if the user also forgot `--query`).
- Exit code 2 matches the skill's CLI validation convention.

---

## Sub-fix (j) — strategy-knowledge `--limit 0` validated

**Site:** `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs:56`:

```js
else if (args[i] === '--limit') { const r = expectValue(args, i, '--limit'); limit = parseInt(r.value, 10) || 5; i = r.nextIndex }
```

**Symptom (today):** `--limit 0` parses to `0`, then `0 || 5` evaluates to `5`. The user sees 5 results when they explicitly asked for 0. `--limit abc` also silently defaults to 5 (parseInt returns NaN, NaN is falsy, falls through to 5). Both surfaces hide misuse.

**Fix shape:** Apply the same validation pattern used by `--min-overlap` at lines 88-101. Reject negative values, reject non-integers, accept `0` as "zero results requested" (consistent with how `--min-overlap 0` is accepted).

### Acceptance criteria

- **AC-J-1 (parsing matches --min-overlap pattern):** `--limit <n>` parses `n` via `parseInt(n, 10)`. If `!Number.isFinite(parsed) || parsed < 0 || String(parsed) !== String(rawValue).trim()`, the script exits 2 with stderr containing `Error: --limit must be a non-negative integer`.
- **AC-J-2 (`--limit 0` accepted; produces empty results):** When `--limit 0` is parsed, the value passes through to `retrieve(...)` as 0. The downstream `retrieve` function honors `limit: 0` as "return zero articles." (Verify: the existing `retrieve` implementation in `wikiRetrieval.mjs` handles `limit: 0`; if not, document a NON-GOAL — the parser surface is what this sub-fix tightens. See OQ-J-1 below.)
- **AC-J-3 (default behavior preserved):** When `--limit` is not provided, the default stays 5.
- **AC-J-4 (test pins three cases):** Extend `cmd-retrieve.test.mjs` with one new describe block `cmd-retrieve — --limit parsing (AC-J-1..3)`. Three `it(...)` cases: (a) `--limit -1` exits 2 with the expected message, (b) `--limit abc` exits 2 with the expected message, (c) `--limit 0` exits 0 with zero articles (or — if `retrieve` doesn't support limit:0 — assert the parser accepted the value AND defer the runtime behavior to a separate item).
- **AC-J-5 (no regression in existing limit-based tests):** Any existing test that uses `--limit <n>` (search the file) continues to pass. As of 2026-05-22, no existing test in `cmd-retrieve.test.mjs` exercises `--limit`, so this AC is a trivial pass.

### Constraints

- The validation regex / parse pattern mirrors AC-CR-5 exactly. Code duplication is acceptable here (two CLI flags with the same shape); a shared helper is OUT of scope (would be its own item).

### OQ-J-1 (resolved)

**Q:** Does `retrieve(knowledgeDir, query, { limit: 0, ... })` honor `limit: 0` today?
**A (auto-resolved):** `wikiRetrieval.mjs` uses `articles.slice(0, limit)` after ranking. `slice(0, 0)` returns `[]`. So `limit: 0` is supported by the underlying retrieve. AC-J-4(c) is testable end-to-end. Verified by reading `wikiRetrieval.mjs` during spec authoring (the `slice(0, opts.limit ?? 5)` shape is present at the result-shaping step).

---

## Sub-fix (k) — strategy-knowledge `expectValue` rejects empty strings

**Site:** `skills/strategy-knowledge/scripts/lib/expectValue.mjs:22-27`:

```js
export function expectValue(args, i, flag) {
  const next = args[i + 1]
  if (next === undefined) throw new RequiredValueError(flag, undefined)
  if (next.startsWith('--')) throw new RequiredValueError(flag, next)
  return { value: next, nextIndex: i + 1 }
}
```

**Symptom (today):** `cmd-retrieve.mjs <kb> --query ''` passes the empty string through. The user sees "no results" without a hint that the query was empty. Similar pattern for `--keywords ''`, `--type ''`, `--exclude-type ''`, `--min-overlap ''`, `--limit ''`.

**Fix shape:** Add `if (next === '')` to the guards in `expectValue`. The empty string is operationally equivalent to "no value" — same diagnostic shape as the existing `next === undefined` branch.

### Acceptance criteria

- **AC-K-1 (empty string rejected):** When `args[i + 1] === ''`, `expectValue` throws `RequiredValueError(flag, '')`. The error's `.message` matches `Error: <flag> requires a value (got '')`.
- **AC-K-2 (existing branches preserved):** `undefined` (no next slot) still throws with `requires a value` (no `(got ...)` suffix); `--`-prefixed next still throws with `(got '<next>')`. No regression.
- **AC-K-3 (test pins the new branch):** Extend `expectValue.test.mjs` with one new `it(...)` block: `it('throws RequiredValueError when the next slot is an empty string', ...)`. Asserts `.throw(RequiredValueError)`, the message is `Error: --foo requires a value (got '')`, and `err.exitCode === 2`.
- **AC-K-4 (downstream regression test in cmd-retrieve):** Extend `cmd-retrieve.requiresValue.test.mjs` (the existing file that pins ADR-0005 behavior) with one new `it(...)` block: `it('--query "" exits 2 with the empty-value diagnostic', ...)`. Invokes `spawnSync` with `--query ''`. Asserts `r.status === 2` and `r.stderr` matches `/--query requires a value \(got ''\)/`.
- **AC-K-5 (no regression in other cmd-retrieve tests):** All five describe blocks in `cmd-retrieve.test.mjs` continue to pass. The empty-string rejection only fires when a user explicitly passes `''`; no existing test does that.

### Constraints

- The error message format follows the existing `RequiredValueError` template — `requires a value (got '<n>')` — with `<n>` being the literal empty string. This produces the message `requires a value (got '')`, which is unambiguous.
- The check goes BEFORE `next.startsWith('--')` (empty string `''.startsWith('--')` is false, so order doesn't matter for correctness, but placing the empty check first is more readable).

---

## Bundle-wide acceptance criteria

- **AC-BUNDLE-1 (10 sub-fixes ship together):** All 10 sub-fixes (b through k) land in a single PR. No partial merge. If any one sub-fix fails review, the whole item gets a respin (the bundle's justification IS the reviewer-overhead efficiency).
- **AC-BUNDLE-2 (per-skill test suites pass):** `cd skills/qa-plan-orchestrator && npm test`, `cd skills/qa-plan-gap-miner && npm test`, `cd skills/strategy-knowledge && npm test` all pass after the bundle lands. Aggregate run from the repo root also passes.
- **AC-BUNDLE-3 (no production source change to forbiddenTokenScanner runtime output for non-sigil cases):** The only sub-fix that intentionally changes observable output is (h), and only for the `findings[].token` field in sigil cases (preserving operator-supplied case). All other sub-fixes either (a) tighten an error path (b/d/e/f/i/j/k) or (b) add documentation/test-only changes (g, c is sentinel-only).
- **AC-BUNDLE-4 (issue #212 checklist tracking):** Sub-fixes (b)..(k) collectively close 10 of the 11 boxes in issue #212's "tier 5" section. Sub-fix (a) is closed via item 002's cross-reference. All 11 boxes ticked.
- **AC-BUNDLE-5 (no CONTEXT.md / no ADR):** Per bundle-wide constraints — mechanical hardening doesn't qualify under the three-of-three filters.
- **AC-BUNDLE-6 (per-sub-fix commit OR single bundle commit):** Implementer's choice. The plan (item 005-plan.md) recommends ONE commit per sub-fix on the per-item branch (10 commits total) for git-bisect tractability, but a single squashed commit is also acceptable. Either way, the merge into `autodev/xf-stage-a-cleanup-feature` is one merge.

---

## Sites in scope (exact paths)

| # | File | Type | Sub-fix |
|---|------|------|---------|
| b | `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` | edit | counter for malformed jsonl lines (lines 117-127) |
| b | `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.malformedJsonl.test.mjs` | new (test) | seeds malformed line + asserts warn + no double-append |
| c | `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs` | edit | sentinels around draftMarkdown (lines 96-98) |
| c | `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs` | edit | one additive `it(...)` block (AC-C-4, AC-C-5) |
| d | `skills/qa-plan-gap-miner/scripts/runPhase.mjs` | edit | distinguish manifest-emitted vs complete + missing findings (lines 110-116) |
| d | `skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs` | new (test) | three branches per AC-D-1/2/3 |
| e | `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` | edit | collect skipped unparseable into array (lines 121-124) |
| e | `skills/qa-plan-gap-miner/scripts/lib/summaryBuilder.mjs` | edit | new `## Skipped (unparseable frontmatter)` section |
| e | `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` | edit | one additive `it(...)` block (AC-E-4) |
| e | `skills/qa-plan-gap-miner/scripts/test/summaryBuilder.test.mjs` | edit | one minimal `it(...)` block (AC-E-5) |
| f | `skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs` | edit | distinguish ENOENT from other errors (lines 42-44) |
| f | `skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs` | edit | two additive `it(...)` blocks (AC-F-4) |
| g | `skills/qa-plan-gap-miner/scripts/runPhase.mjs` | edit | one comment line above line 36 (AC-G-2) |
| g | `skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs` | edit | one additive `it(...)` block (AC-G-3) |
| h | `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` | edit | move `.toLowerCase()` from loadTokens into compileToken substring branch |
| h | `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` | edit | one additive `it(...)` block (AC-H-5) |
| i | `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` | edit | reject `--include-universal` without `--type cross_functional` |
| i | `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs` | edit | one additive `it(...)` block (AC-I-4) |
| j | `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` | edit | apply `--min-overlap`-style validation to `--limit` |
| j | `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs` | edit | new describe block with three `it(...)` cases (AC-J-4) |
| k | `skills/strategy-knowledge/scripts/lib/expectValue.mjs` | edit | reject empty-string values |
| k | `skills/strategy-knowledge/scripts/test/expectValue.test.mjs` | edit | one additive `it(...)` block (AC-K-3) |
| k | `skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs` | edit | one additive `it(...)` block (AC-K-4) |
| — | `docs/2026-05-22-xf-stage-a-cleanup/items/005-spec.md` | new (doc) | this file |

**Out of scope (explicitly NOT touched):**
- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` — item 003 covers all silent-error paths there.
- `skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs` — pure module; no I/O.
- `skills/qa-plan-gap-miner/scripts/lib/loadExistingPatterns.mjs` — `_`-prefix filter is intentional (item 004 docs).
- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` — catalog consumer; out of scope.
- `lib/json-io.mjs` — atomic writes landed in item 002; not re-touched.
- All ADR / CONTEXT.md files — no qualifying entries (per AC-BUNDLE-5).

---

## Non-goals

- **Not introducing a shared CLI-arg-validation helper.** Sub-fix (j) duplicates the `--min-overlap` validation pattern verbatim. Extracting a shared helper is a separate refactoring item; bundling it here would inflate sub-fix (j) beyond the < 15 LOC budget.
- **Not changing `gap_findings.json` schema.** Sub-fix (e) collects unparseable-frontmatter skips into a runtime array, not the on-disk findings JSON. The findings schema is owned by the qa-gap-analyzer subagent; touching it requires coordination with the agent file.
- **Not adding a `--strict` env var to any skill.** Sub-fixes (b)..(k) all make a previously-silent failure visible; none introduces an opt-in toggle. The new behavior is always-on.
- **Not changing the `--backfill` guard logic in sub-fix (g).** Per the grill resolution, the master spec's proposed change ("next token absent") is rejected as a footgun. Only documentation + a regression test land here.
- **Not refactoring `forbiddenTokenScanner.mjs:54` (the runtime `lower.includes(tok.raw)` line).** Sub-fix (h) moves `.toLowerCase()` from `loadTokens` to `compileToken`; the runtime compare line is unchanged.
- **Not introducing `process.stderr.write(...)` calls.** Where the spec says "log to stderr," the implementation uses `console.warn`/`console.error` (existing convention across the three skills).
- **Not changing exit-code semantics for `--backfill` loops.** Sub-fix (d)'s AC-D-5 explicitly states the per-key exit-code surface remains the same: backfill mode logs and continues; single mode exits per the new logic.
- **Not adding a "ledger missing" warning to the gap-miner Phase 1 dispatch.** Sub-fix (f) only changes how `existsSafe` distinguishes error codes. The decision of "treat missing ledger as null" stays. The warning fires ONLY for non-ENOENT errors.
- **Not introducing fluent-builder patterns for the `loadSeenPatternIds` return value.** Sub-fix (b) returns a plain object `{ seen, malformedCount, firstMalformedLine }`. No method-chaining.
- **Not changing `xf_audit_feedback.jsonl` file format.** Sub-fix (b) only changes how the file is READ when corrupted; the WRITE side is unchanged.

---

## Open questions resolved during brainstorming

(Autonomy override per autodev directive — recommendations auto-accepted. No live operator in the loop.)

- **OQ-1: Should the 10 sub-fixes be 10 separate items in MASTER-SPEC instead of one bundle?** → **No, bundle.** The bundling justification (master spec quote: "cumulative readability + ops-friendliness wins; no single sub-item warrants its own PR/QA/review pass") holds. Each sub-fix is < 15 LOC of production change. Reviewer overhead per PR is ~30 minutes; for 10 PRs, that's 5 hours of review for ~150 LOC. Bundle into one PR: ~1 hour of review for the same code surface. 5x efficiency.

- **OQ-2: Should sub-fix (a) be addressed here?** → **No, cross-referenced to item 002.** Master spec explicitly says: "Already covered in item 002; cross-referenced." Item 002 ships the Phase 5b state-mutation sequencing fix (move `ctx.state.task.latest_draft_path =` AFTER artifact writes). Re-fixing it here would be redundant and creates merge conflict risk if item 005 lands after item 002 (which it does, per the run ordering). Skipping sub-fix (a) closes the issue #212 row for it via item 002's commit.

- **OQ-3: Should sub-fix (g) follow the master spec's proposed direction?** → **No.** Master spec proposed: "Change 'next token starts with `--`' check to 'next token absent.'" That weakens the flag-stealing guard. ADR-0005's `expectValue` rule (in strategy-knowledge) explicitly rejects this direction for the same reason. Sub-fix (g) is reshaped to "document the existing guard's rationale and pin it with a regression test." Net production change: ONE comment line. This is the most significant MASTER-SPEC disagreement in the bundle.

- **OQ-4: Should sub-fix (h) change the runtime behavior?** → **Yes, slightly.** The `findings[].token` field now preserves the operator-supplied case (e.g. `\bIOS\b` stays as `\bIOS\b` instead of being lowercased to `\bios\b`). Other behavior (match logic, file scanning, regex compilation) is unchanged. The new test AC-H-5 pins this case-preservation as a feature, not a bug.

- **OQ-5: Should sub-fix (e) make the unparseable-frontmatter skip a FATAL error?** → **No, keep it a warn-and-skip.** A single broken article should not abort a 50-article backfill run. The current skip-and-warn is correct; we're only ADDING summary visibility. A future operator who wants fail-fast can add `FQPO_GAP_MINER_STRICT=1` in a separate item.

- **OQ-6: Should sub-fix (d) make Phase 2 retryable in-place?** → **No, out of scope.** AC-D-1 logs the awaiting-subagent state and exits 0. The operator's existing `--resume` flag handles the retry. Adding an in-place retry loop would require timer / polling logic; out of scope for a "make silent failure visible" sub-fix.

- **OQ-7: Should sub-fix (b) auto-quarantine the malformed feedback file?** → **No.** Renaming a corrupted jsonl to `*.broken-<timestamp>.jsonl` would mask the issue from the operator (file disappears). Sub-fix (b) emits a clear warn and skips bad lines; the operator decides whether to delete / restore / leave the file.

- **OQ-8: Should the bundle introduce a shared `cliArgInteger` helper for sub-fix (j)?** → **No, deferred.** A shared helper for "parse a non-negative integer arg" would touch 3+ sites in `cmd-retrieve.mjs` plus future skills. Introducing it as part of (j) inflates the sub-fix beyond < 15 LOC. Defer to a separate refactoring item.

- **OQ-9: Should sub-fix (c) use Markdown fences (` ```` `) instead of XML-style sentinels?** → **Sentinels.** Markdown fences (` ```` ` for a 4-backtick fence) are valid Markdown but rare; an LLM reading the prompt might miss them or echo them in its output. XML-style sentinels (`<DRAFT_PLAN_MARKDOWN_BEGIN>`) are unambiguous, conventional in Anthropic prompts, and visually distinct.

- **OQ-10: Should sub-fix (f) re-throw on `EACCES` to fail loud?** → **No.** The dispatcher's contract is "build a prompt with whatever inputs are available." A missing/unreadable ledger should not block Phase 1 dispatch. The warning is the right level — operator sees the misconfig in stdout, can fix it for the next run.

- **OQ-11: Should sub-fix (i) be a warning instead of an exit-2?** → **Exit-2.** Per master spec: "Reject the combo (exit 2) or warn loudly." The skill's existing convention (AC-CR-3/4) uses exit-2 for CLI misuse. Consistency wins. A `--include-universal` without `--type cross_functional` is misuse, not a deprecation.

- **OQ-12: Should sub-fix (k) accept `--query " "` (single space)?** → **Yes.** `' '.startsWith('--') === false` and `' ' !== ''`, so the new empty-string check does not fire. A single-space query is operationally weird but not invalid — the downstream retrieval treats whitespace-only queries as tokenizing to zero tokens and returns deterministic empty results. The empty-string check is specifically about `''`, not whitespace-only.

- **OQ-13: Should sub-fix (b) emit the malformed-lines count to `xf_audit_summary.json`?** → **No.** That JSON's schema is owned by `summarizeAudit` (in `xfAuditTransformer.mjs`). Adding a field requires coordination with item 002's atomic-write contract and item 003's summary schema changes. Out of scope for a per-PR-cleanup sub-fix; the operator-visible `console.warn` is sufficient.

- **OQ-14: Should the new tests use `vi.mock('node:fs', ...)` or real temp dirs?** → **Real temp dirs, except sub-fix (f) where EACCES is hard to reproduce.** All other sub-fixes have natural temp-dir setups (matching the existing tests in each skill). Only AC-F-4(b) needs `vi.mock` for the EACCES reproduction.

- **OQ-15: Should sub-fix (h) update CONTEXT.md to clarify sigil token semantics?** → **No, this is implementation-detail, not project-language.** The sigil convention is documented in the file's top comment (lines 7-9). A CONTEXT.md entry would imply the convention is more widely consequential than it is.

- **OQ-16: Should sub-fix (d)'s AC-D-2 ("phase complete + file absent") destroy the run.json?** → **No, log and exit 1.** Destroying state on the operator's behalf is too aggressive. The error message explicitly says "remove run.json to restart"; the operator is in the loop for the destructive step.

- **OQ-17: Should the bundle's commit message use one or many commits?** → **Plan-side decision.** The spec lists AC-BUNDLE-6 as "implementer's choice." The plan (item 005-plan.md) recommends 10 commits for git-bisect tractability. Either way, the final PR shows the same diff.

- **OQ-18: Should sub-fix (j) use `Number.parseInt` instead of `parseInt`?** → **Consistency with the rest of the file.** The file uses `parseInt` (line 56 today, line 91 for `--min-overlap`). Sub-fix (j) keeps `parseInt`. A "modernize to Number.parseInt across the file" is a separate cleanup item.

- **OQ-19: Should sub-fix (e)'s new summary section name use "Skipped" or "Warning"?** → **"Skipped (unparseable frontmatter)".** The action that happened is a skip; the cause is the parse failure. Naming the section after the action makes it parallel to "## Refused entries" (refused = a different skip cause).

- **OQ-20: Does the bundle touch any agent files (`.github/agents/*.agent.md`, `.claude/agents/*.agent.md`)?** → **No.** All sub-fixes are scoped to skill scripts and tests. Agent contracts (qa-gap-analyzer, qa-xf-auditor) are unchanged. Sub-fix (c) tweaks the prompt that the orchestrator BUILDS for the auditor, but the agent file itself is untouched.

---

## Test plan (summary)

Total new tests across all 10 sub-fixes: **18 new `it(...)` blocks** (1-3 per sub-fix), split across **3 new test files** + **8 existing test files** (additive blocks).

Breakdown:
- Sub-fix (b): 1 new file (`runPhase5bReconciliation.malformedJsonl.test.mjs`) with ~2 `it(...)` blocks.
- Sub-fix (c): 2 additive `it(...)` blocks in `buildXfAuditorPrompt.test.mjs`.
- Sub-fix (d): 1 new file (`run.missingFindings.test.mjs`) with 3 `it(...)` blocks.
- Sub-fix (e): 1 additive `it(...)` block in `applyGapFindingsToFs.test.mjs` + 1 in `summaryBuilder.test.mjs`.
- Sub-fix (f): 2 additive `it(...)` blocks in `dispatchGapAnalyzer.test.mjs`.
- Sub-fix (g): 1 additive `it(...)` block in `run.backfill.test.mjs`.
- Sub-fix (h): 1 additive `it(...)` block in `noFeatureCoupling.guard.test.mjs`.
- Sub-fix (i): 1 additive `it(...)` block in `cmd-retrieve.test.mjs`.
- Sub-fix (j): 1 new describe block with 3 `it(...)` blocks in `cmd-retrieve.test.mjs`.
- Sub-fix (k): 1 additive `it(...)` block in `expectValue.test.mjs` + 1 in `cmd-retrieve.requiresValue.test.mjs`.

Full run: `npm test` from repo root. Expected: all existing tests pass + 18 new tests pass.

---

## Release notes (for the eventual PR)

> Bundle of ten small silent-error and CLI-validation fixes across `qa-plan-orchestrator`, `qa-plan-gap-miner`, and `strategy-knowledge`:
> - `qpo`: corrupted `xf_audit_feedback.jsonl` lines now logged with count; `qa-xf-auditor` prompt wraps `draft_plan_markdown` in unambiguous sentinels.
> - `gap-miner`: missing `gap_findings.json` distinguishes "awaiting subagent" (exit 0 + log) from "corrupted state" (exit 1); unparseable article frontmatter now surfaces in `summary.md` instead of only stdout; `existsSafe` warns on non-ENOENT errors; `--backfill` flag-stealing guard pinned with a regression test; `forbiddenTokenScanner` preserves sigil-token case in findings.
> - `strategy-knowledge`: `--include-universal` rejected without `--type cross_functional`; `--limit` validates non-negative integer (rejecting `-1`, `abc`, and gracefully handling `0`); `expectValue` rejects empty-string values.
>
> No schema changes, no new env vars, no CONTEXT.md / ADR changes. 18 new tests across 11 test files (3 new files + 8 edited). Each sub-fix < 15 LOC of production change; bundle justification: cumulative reviewer overhead would dominate per-PR work.

---

## Resolved decisions (autonomy override, no live operator)

Auto-resolved per the autodev grill directive. Each RD records a design question raised during the brainstorm and the auto-accepted answer.

- **RD-1 (bundle stays bundled).** OQ-1 captures the 5x efficiency rationale. Master spec's "no single sub-item warrants its own PR/QA/review pass" stands.
- **RD-2 (sub-fix (a) skipped here).** OQ-2 — covered by item 002. Issue #212's tier-5 checklist row for (a) is ticked via item 002's commit.
- **RD-3 (sub-fix (g) reshape).** OQ-3 — most significant MASTER-SPEC disagreement. The proposed "next token absent" change weakens the flag-stealing guard. Reshaped to "document + pin." Net production change: 1 line (comment).
- **RD-4 (sub-fix (h) behavior change is intentional).** OQ-4 — sigil token case preservation in findings is the right operator-facing behavior. AC-H-5 pins it.
- **RD-5 (sub-fix (e) warn-and-skip stays).** OQ-5 — a single broken article should not abort a 50-key backfill.
- **RD-6 (sub-fix (d) no in-place retry).** OQ-6 — `--resume` flag is the retry mechanism.
- **RD-7 (sub-fix (b) no auto-quarantine).** OQ-7 — operator decides.
- **RD-8 (sub-fix (j) duplicates --min-overlap pattern).** OQ-8 — shared helper deferred.
- **RD-9 (sub-fix (c) uses XML-style sentinels).** OQ-9 — unambiguous, Anthropic-conventional.
- **RD-10 (sub-fix (f) warn-not-throw).** OQ-10 — dispatcher contract preserves prompt build.
- **RD-11 (sub-fix (i) exit-2).** OQ-11 — CLI misuse convention.
- **RD-12 (sub-fix (k) whitespace-only allowed).** OQ-12 — empty-string check is specifically `''`.
- **RD-13 (sub-fix (b) no summary-json field).** OQ-13 — `xf_audit_summary.json` schema is item 002/003 territory.
- **RD-14 (vi.mock only for sub-fix (f) EACCES).** OQ-14 — temp dirs preferred elsewhere.
- **RD-15 (no CONTEXT.md entry for sub-fix (h)).** OQ-15 — sigil semantics are file-local, not project-wide.
- **RD-16 (sub-fix (d) no state destruction).** OQ-16 — operator removes `run.json` explicitly.
- **RD-17 (10 commits recommended).** OQ-17 — git-bisect tractability.
- **RD-18 (parseInt over Number.parseInt).** OQ-18 — file consistency.
- **RD-19 (section name "Skipped (unparseable frontmatter)").** OQ-19 — action-named.
- **RD-20 (no agent file change).** OQ-20 — prompt-builder only.

### ADR three-of-three filter (bundle-wide)

- (a) hard to reverse? **NO** — every sub-fix is a 1-15 LOC change; reverting is trivial.
- (b) surprising without context? **NO** — "make a silent failure visible" is documentation of existing intent, not a new direction.
- (c) real trade-off? **NO** — alternatives (RD-3, RD-5, RD-7, RD-10) all rejected with one-line rationales.
- **Result: 0/3. No ADR.** Affirms AC-BUNDLE-5.

### CONTEXT.md three-of-three filter (bundle-wide)

- (a) project-specific terminology? **NO** — sub-fix terms (sentinel, malformed jsonl, ENOENT) are standard.
- (b) collides with general meaning? **NO** — readers using these terms in the standard sense get the right intuition.
- (c) future reader misunderstanding likely? **NO** — the spec + grill + plan files are the durable record for the bundle's design.
- **Result: 0/3. No CONTEXT.md entry.** Affirms AC-BUNDLE-5.
