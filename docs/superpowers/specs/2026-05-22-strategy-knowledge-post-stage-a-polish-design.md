# Strategy-Knowledge Post-Stage-A Polish — Design

**Date:** 2026-05-22
**Branch target:** `autodev/xf-augmentation-feature` (PR [#211](https://github.com/xuyin_mstr/qa-skills/pull/211))
**Origin:** Three ⚠️ findings + one 🔍 (regression-coverage) bullet from the `/verify` run on PR #211.

---

## 1. Problem

The `/verify` pass on PR #211 (cross-functional coverage augmentation Stage A) reached PASS but surfaced four bullets worth fixing before Stage B operators start interacting with the new surface:

| # | Finding | Severity | Type |
| - | ------- | -------- | ---- |
| 1 | `cmd-reindex.mjs:29` summary text — `"Indexed N articles (X domain, Y operational)."` — omits the cross_functional count even when XF articles are indexed. Operators will see "Indexed 27 articles (15 domain, 9 operational)" once Stage B seeds XF articles and wonder where the missing 3 went. | ⚠️ cosmetic / observability | code fix |
| 2 | `cmd-retrieve.mjs:19` help text — `--min-overlap` advertises a "token-bag overlap floor" without explaining that ADR-0002 tokenization splits on every non-alphanumeric character. So `--min-overlap 2 --keywords "personal-view"` matches an article whose `applies_to_keywords: [personal-view]` (overlap=2 on `personal` + `view`, not 1). Behavior is spec-correct; the help text is what misleads. | ⚠️ documentation gap | docs fix |
| 3 | `cmd-compile.mjs:52` (and the identical pattern on nine other flags across `cmd-compile.mjs` and `cmd-retrieve.mjs`) — `args[i] === '--foo' && args[i+1]` silently swallows the missing-value case. `--target` at end of args, or `--target --source ...` (next flag stolen as value), falls through to a downstream error instead of a clean "--target requires a value". | ⚠️ argparse UX | code fix |
| 4 | The `/verify` probes for value-missing argparse cases held in the sense that exit codes were non-zero, but they hold by accident (a downstream check happened to fail). After Fix 3 the behavior changes; we want regression tests so the silent-fallthrough cannot return. | 🔍 missing coverage | test fix |

**Out of scope (explicitly):**

- **Finding 5 from verify** — uncommitted working-tree drift (`AUTODEV-LOOP/` deletions, `CLAUDE.md` mods, untracked `CONTEXT.md` + `docs/adr/` + `docs/agents/` + source spec doc). Not in PR #211's diff; needs a separate operational pass.
- **Finding 6 from verify** — Stage C end-to-end QPO run with `FQPO_XF_AUDIT_ENABLED=true` against a real Jira ticket. Gated on a human operator per PR #211's `SKIPPED.md`. The disabled-path invariant is already unit-test-asserted in items 004/005.

---

## 2. Goals

- Make the `reindex` and `list` summary text honest about cross_functional articles, even when zero are present. (`list` breakdown applies only when no `--type` filter is active.)
- Make `--min-overlap` self-explanatory for pattern authors who think in kebab-case phrases.
- Establish a **skill-wide invariant**: every `cmd-*.mjs` entry point in `skills/strategy-knowledge/scripts/lib/` that accepts `--foo <value>` MUST use `expectValue()` from `lib/expectValue.mjs` and fail loudly (exit 2) on missing value, value-stolen-by-next-flag, or invalid enum. Codified in **ADR-0005**.
- Unify exit-code semantics inside this PR: any argparse failure (missing flag, missing value, invalid enum) exits **2**; runtime/IO failures continue to exit **1**.
- Pin the new behaviors with tests so future refactors can't regress them, and lock help-text changes with `toMatch` assertions inside the matching subprocess tests.

## 3. Non-goals

- Changing the underlying ADR-0002 tokenization rule (it's correct; we're documenting it).
- Adding the `--target` write-boundary gate to any other write path (it's already at the right boundary — `cmd-compile`'s pre-spawn check).
- Refactoring the QPO Phase 4.5 or Phase 5b code paths.
- Touching `qa-plan-gap-miner` arg parsing — its argparse is in `runPhase.mjs`, distinct from `strategy-knowledge` and not in the same fall-through pattern (out of scope for this polish round).
- **Backporting** the exit-code unification (1 → 2 for argparse failures) to any released version — none exists; PR #211 is itself unreleased. The unification IS in-PR scope: every argparse failure inside the 5 cmd files we touch exits 2.
- Adopting `node:util.parseArgs` (Node 22 stdlib). Considered and rejected in Q1 of the grilling pass — see ADR-0005 for the reasoning.

---

## 4. Architecture

A single tightly-scoped commit stack pushed onto `autodev/xf-augmentation-feature` (the same branch PR #211 is reviewing), so the polish lands as part of Stage A rather than as a follow-up PR. The grilling pass (Q1–Q11) widened scope from the original 2-file argparse polish to a **skill-wide convention** (5 cmd files, 19 flags, ADR-pinned).

### 4.1 File map

**New files:**

| Path | Purpose | LOC est. |
| ---- | ------- | -------- |
| `skills/strategy-knowledge/scripts/lib/expectValue.mjs` | Pure helper. `expectValue(args, i, flagName) → { value, nextIndex }` or throws `RequiredValueError`. Single source of truth for "--foo requires a value" semantics. Docstring pins the ADR-0005 convention: do not reach for `node:util.parseArgs`. | ~20 |
| `skills/strategy-knowledge/scripts/test/expectValue.test.mjs` | Table-driven unit tests — value present / end-of-args / next-arg-is-flag / exitCode + flag on error. | ~40 |
| `skills/strategy-knowledge/scripts/test/cmd-reindex.crossFunctionalCount.test.mjs` | Integration test (`mkdtempSync`): seeds 1 domain + 1 operational + 2 cross_functional, runs reindex, asserts `(1 domain, 1 operational, 2 cross_functional)` in summary + header-comment `--help` assertion. | ~35 |
| `skills/strategy-knowledge/scripts/test/cmd-list.crossFunctionalCount.test.mjs` | Mirrors the reindex test for `list`. Asserts breakdown on unfiltered call; asserts unchanged `(type: cross_functional)` shape when `--type cross_functional` is supplied (Q8/A asymmetry). | ~40 |
| `skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs` | Subprocess smoke: covers all 6 value-taking flags. Each case asserts exit 2 + stderr `/--<flag> requires a value/`. Also asserts the new ADR-0002 lines appear in `--help`. | ~50 |
| `skills/strategy-knowledge/scripts/test/cmd-collect.requiresValue.test.mjs` | Subprocess smoke for `--source`, `--run`. Also covers the missing-flag-entirely case (today exit 1, now exit 2 per Q4/A). | ~30 |
| `skills/strategy-knowledge/scripts/test/cmd-fuse.requiresValue.test.mjs` | Subprocess smoke for `--source`, `--run`, `--fuse-output`. Distinguishes argparse failure (exit 2) from downstream IO failure (existing `manifest missing` → exit 1, unchanged). | ~35 |

**Modified files:**

| Path | Change | Lines touched |
| ---- | ------ | ------------- |
| `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` | Add `xfCount` derivation; update summary `console.log` to include `Z cross_functional`; update file-header `//` comment at line 3 to mention `cross_functional/`. | 2 + 1 comment |
| `skills/strategy-knowledge/scripts/lib/cmd-list.mjs` | Help text: `--type domain\|operational` → `--type domain\|operational\|cross_functional`. Summary line: add breakdown `(X domain, Y operational, Z cross_functional)` when no `--type` filter is active. Replace 3 inline argparse blocks (`--type`, `--tag`, `--status`) with `expectValue()`. Top-level try/catch maps `RequiredValueError` → exit 2. | ~20 |
| `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` | Add 2 help-text lines under `--min-overlap` explaining ADR-0002 atomic tokenization with the `personal-view → 2 tokens` example. Replace 6 inline argparse blocks (`--query`, `--limit`, `--type`, `--exclude-type`, `--keywords`, `--min-overlap`) with `expectValue()`. Boolean flags (`--include-universal`, `--json`) untouched. Top-level try/catch. | ~30 |
| `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` | Replace 5 inline argparse blocks (`--source`, `--run`, `--llm-output`, `--fuse-output`, `--target`) with `expectValue()`. Top-level try/catch. Change lines 55-58 + 60-62 from `process.exit(1)` to `process.exit(2)` per Q4/A exit-code unification. | ~18 |
| `skills/strategy-knowledge/scripts/lib/cmd-collect.mjs` | Replace 2 inline argparse blocks (`--source`, `--run`) with `expectValue()`. Top-level try/catch. Change line 46 from `process.exit(1)` to `process.exit(2)`. | ~10 |
| `skills/strategy-knowledge/scripts/lib/cmd-fuse.mjs` | Inline the local `parseArgs()` helper (lines 28-34) into the canonical `for (let i = 0; ...)` shape the other cmd files use. Apply `expectValue()` to `--source`, `--run`, `--fuse-output`. Change line 37 `exit(1)` → `exit(2)`. Single-style across the skill. | ~15 |
| `skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs` | Extend with two cases: `--target` (end of args, exit 2 `requires a value`) and `--target --source rca --run TEST` (value-stolen-by-next-flag, exit 2 `(got '--source')`). Add help-text `toMatch` assertions for any new help lines. | ~30 |

Total estimated diff: **~290 LOC across 13 files** (helper + 5 modified cmd files + 7 test files + ADR-0005). Roughly: ~50 new helper/ADR code, ~95 modified cmd-file code, ~145 test code.

### 4.2 Module boundaries

`expectValue.mjs` is the only new abstraction. It is:

- **Pure** — no I/O, deterministic, no module-level state.
- **Single-purpose** — answers exactly one question: "is the value after this flag actually a value?"
- **Throw-and-catch** — pushes the error path up to the caller's top-level try/catch, which is the right boundary for I/O effects (`console.error` + `process.exit`). Keeps arg-loops linear.
- **Skill-internal, by deliberate choice** — placed in `skills/strategy-knowledge/scripts/lib/`, not top-level `lib/`. Per `CLAUDE.md`'s "lib/ vs skills/" decision guide: 5 consumers, all in the same skill, no other skill needs it yet. Promote to top-level `lib/` only when a second skill wants the same behavior.
- **ADR-pinned** — the convention ("any `--foo <value>` in this skill uses `expectValue`; do not reach for `node:util.parseArgs`") is recorded in `docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md`. The helper's docstring points at the ADR.

### 4.3 Data flow

```
argv
  │
  ▼
parse loop in cmd-{compile,retrieve}.mjs
  │
  ├─ flag without value:  → expectValue() → { value, nextIndex } → continue
  │
  └─ flag at end / stolen by next flag: → expectValue() throws RequiredValueError
                                                       │
                                                       ▼
                                              top-level catch in main()
                                                       │
                                                       ▼
                                          console.error(err.message)
                                          process.exit(err.exitCode)  // 2
```

No mutation across the boundary. The `expectValue` return shape is `{ value, nextIndex }` (not `value` alone) so the caller can advance the loop index with `i = nextIndex` rather than mutating `i++` inside the helper.

---

## 5. The four fixes in detail

### 5.1 Fix 1 — `cmd-reindex.mjs` summary count

**Before** (lines 3, 29):
```js
// Rebuilds _catalog.json and _index.md from articles in knowledge/domain/ and knowledge/operational/.
// ...
console.log(`Indexed ${total} articles (${domainCount} domain, ${opCount} operational).${warnings.length > 0 ? ` ${warnings.length} warnings.` : ''}`)
```

**After:**
```js
// Rebuilds _catalog.json and _index.md from articles in knowledge/{domain,operational,cross_functional}/.
// ...
const xfCount = entries.filter(e => e.type === 'cross_functional').length
console.log(`Indexed ${total} articles (${domainCount} domain, ${opCount} operational, ${xfCount} cross_functional).${warnings.length > 0 ? ` ${warnings.length} warnings.` : ''}`)
```

`xfCount` derived from the same `entries` array that already feeds `domainCount` and `opCount`. Zero behavior change beyond the string.

**Test (`cmd-reindex.crossFunctionalCount.test.mjs`):**

- `mkdtempSync` a kb with 1 domain + 1 operational + 2 cross_functional articles.
- `spawnSync(node, [cmd-reindex, kbPath])`.
- Assert stdout matches `/Indexed 4 articles \(1 domain, 1 operational, 2 cross_functional\)\./`.
- Assert exit code 0.

### 5.2 Fix 2 — `cmd-retrieve.mjs` help text

**Before** (lines 19–20):
```js
console.log('  --min-overlap <N>         Token-bag overlap floor (non-negative integer; default 1).')
console.log('                            Per-article minimum_keyword_overlap is a stricter floor when set.')
```

**After:**
```js
console.log('  --min-overlap <N>         Token-bag overlap floor (non-negative integer; default 1).')
console.log('                            Per-article minimum_keyword_overlap is a stricter floor when set.')
console.log('                            Tokens are atomic (split on non-alphanumeric per ADR-0002),')
console.log('                            so "personal-view" counts as 2 tokens (personal, view), not 1.')
```

**Locked** (Q6/A): `cmd-retrieve.requiresValue.test.mjs` invokes `--help` and asserts both new lines via `toMatch(/ADR-0002/)` and `toMatch(/personal-view/)`. The help text becomes semi-load-bearing — a copy-edit pass must co-update the assertions. Accepted trade per Q6.

Parallel help-text fixes locked the same way:

- `cmd-list.mjs:13` — `--type domain|operational` → `--type domain|operational|cross_functional`. Asserted in `cmd-list.crossFunctionalCount.test.mjs` via `toMatch(/cross_functional/)` against `--help`.
- `cmd-reindex.mjs:3` — header comment expanded to mention `cross_functional/`. Asserted in `cmd-reindex.crossFunctionalCount.test.mjs`.
- `cmd-compile.target.test.mjs` extension already asserts new help-text content from prior PR; no new help lines required for cmd-compile.

### 5.3 Fix 3 — `expectValue.mjs` helper, applied across both CLIs

**Helper:**
```js
// skills/strategy-knowledge/scripts/lib/expectValue.mjs
// Pure: validate that the slot after a CLI flag holds a real value, not the next flag.

export class RequiredValueError extends Error {
  constructor(flag, got) {
    super(got === undefined
      ? `Error: ${flag} requires a value`
      : `Error: ${flag} requires a value (got '${got}')`)
    this.flag = flag
    this.exitCode = 2
  }
}

export function expectValue(args, i, flag) {
  const next = args[i + 1]
  if (next === undefined) throw new RequiredValueError(flag, undefined)
  if (next.startsWith('--')) throw new RequiredValueError(flag, next)
  return { value: next, nextIndex: i + 1 }
}
```

**Caller pattern in `cmd-compile.mjs` / `cmd-retrieve.mjs`:**
```js
import { expectValue, RequiredValueError } from './expectValue.mjs'

try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--target') { const r = expectValue(args, i, '--target'); target = r.value; i = r.nextIndex }
    else if (args[i] === '--source') { const r = expectValue(args, i, '--source'); source = r.value; i = r.nextIndex }
    // ... etc
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}
```

**Flags covered (skill-wide invariant per ADR-0005, expanded in grilling Q3+Q5):**

| File | Value-taking flags | Style today |
| ---- | ------------------ | ----------- |
| `cmd-compile.mjs` | `--source`, `--run`, `--llm-output`, `--fuse-output`, `--target` (5) | inline `args[i] === '--foo' && args[i+1]` |
| `cmd-retrieve.mjs` | `--query`, `--limit`, `--type`, `--exclude-type`, `--keywords`, `--min-overlap` (6) | inline (same) |
| `cmd-list.mjs` | `--type`, `--tag`, `--status` (3) | inline (same) |
| `cmd-collect.mjs` | `--source`, `--run` (2) | inline (same) |
| `cmd-fuse.mjs` | `--source`, `--run`, `--fuse-output` (3) | **different** — local `parseArgs()` helper using `argv.indexOf(flag)` + ternary; inlined to canonical shape in this PR |

**Total: 19 flags across 5 files.** Flags that take no value (`--include-universal`, `--json`, `--help`, `-h`) are unchanged.

**Exit-code unification (Q4/A) within this PR:** any argparse failure (missing flag, missing value, value-stolen-by-next-flag, invalid enum, invalid Jira key) exits **2** with an `Error: ...` stderr line. Runtime/IO failures (file not found, parse error, downstream LLM error) continue to exit **1**. Concretely:

- `cmd-compile.mjs` lines 55-58 (`!source || !runKey`): `exit(1)` → `exit(2)`.
- `cmd-compile.mjs` lines 60-62 (`JIRA_KEY_REGEX.test(runKey)`): `exit(1)` → `exit(2)`.
- `cmd-collect.mjs` line 46 (`!source || !runKey`): `exit(1)` → `exit(2)`.
- `cmd-fuse.mjs` line 37 (`!source || !runKey`): `exit(1)` → `exit(2)`.

**Tests (expanded per Q5/A skill-wide scope):**

- `expectValue.test.mjs` — unit tests for the helper:
  - Happy: `expectValue(['--foo', 'bar'], 0, '--foo')` → `{ value: 'bar', nextIndex: 1 }`.
  - Missing: `expectValue(['--foo'], 0, '--foo')` throws with message `"Error: --foo requires a value"`.
  - Stolen-by-flag: `expectValue(['--foo', '--bar'], 0, '--foo')` throws with `"Error: --foo requires a value (got '--bar')"`.
  - `exitCode === 2` and `flag === '--foo'` on thrown error.
- `cmd-compile.target.test.mjs` extension — two new cases:
  - `compile --target` (no value) → exit 2, `/--target requires a value/`.
  - `compile --target --source rca --run TEST` → exit 2, `/--target requires a value \(got '--source'\)/`.
  - Plus a Q4-unification case: `compile kb` (no flags) → exit 2 (was exit 1), `/--source and --run are required/`.
- `cmd-retrieve.requiresValue.test.mjs` — subprocess smokes for all 6 flags. Each: `spawnSync(node, [cmdRetrieve, kbPath, '--<flag>'])` → exit 2, stderr matches `/--<flag> requires a value/`.
- `cmd-list.requiresValue.test.mjs` (embedded inside `cmd-list.crossFunctionalCount.test.mjs`) — covers `--type`, `--tag`, `--status` missing-value cases.
- `cmd-collect.requiresValue.test.mjs` — covers `--source`, `--run` missing-value AND missing-flag-entirely (Q4 case).
- `cmd-fuse.requiresValue.test.mjs` — covers `--source`, `--run`, `--fuse-output` missing-value. Asserts the *existing* downstream `manifest missing` test (cmd-fuse.test.mjs line 44) still exits 1 — proving the argparse/runtime split holds.

### 5.4 Fix 4 — regression tests for the verify probes

Already covered above. Summary:

- `expectValue.test.mjs` (~40 LOC) — unit tests.
- `cmd-reindex.crossFunctionalCount.test.mjs` (~30 LOC) — subprocess integration test.
- `cmd-retrieve.requiresValue.test.mjs` (~30 LOC) — subprocess smoke.
- `cmd-compile.target.test.mjs` extension (~25 LOC) — two new subprocess cases.

---

## 6. Risks & invariants

| Risk | Mitigation |
| ---- | ---------- |
| **Skill-wide exit-code unification (1 → 2) for ALL argparse failures.** Today: missing `--source` value or missing `--source` entirely both exit 1 with "--source and --run are required" (cmd-compile / cmd-collect / cmd-fuse). After this PR: any argparse failure across all 5 cmd files exits 2. Any caller branching on exit code 1 specifically would break. | The change window is owned — `autodev/xf-augmentation-feature` is unmerged. No callers branch on the specific code (they treat any non-zero as failure). Document the contract in PR body and ADR-0005. |
| **Catalog `content_hash` invariant.** Fix 1 touches only the summary `console.log` line, not the catalog-builder or writer. | `_catalog.json` and `_index.md` byte output are unchanged. Existing `catalogBuilder.test.mjs` content_hash invariant tests still cover this. |
| **Argument-as-negative-number / `--` false positive.** `expectValue` rejects any value that starts with `--`. Numbers like `-5` (single dash) still pass; `--5` (which nobody types) would falsely error. No flag in this skill legitimately accepts a value beginning with `--`. | Document the `--` rule in `expectValue.mjs` docstring AND in ADR-0005's "Consequences" section. Accept the edge case. |
| **`cmd-fuse.mjs` `parseArgs()` inlining.** Q5/A requires rewriting the local `parseArgs(argv) → { ... }` helper as the canonical `for (let i = 0; ...)` shape. Risk: existing `cmd-fuse.test.mjs` could break. | Verified during grilling (Q9): `parseArgs` is local to `cmd-fuse.mjs`, not exported, no external consumers. All `cmd-fuse.test.mjs` cases use `spawnSync` black-box CLI invocation — they exercise the entry point, not the helper. Inlining is mechanically safe. The existing `manifest missing → exit 1` test contract holds (downstream IO error, not argparse). |
| **Help text becomes semi-load-bearing.** Q6/A locks every help-text change with a `toMatch` assertion in the matching subprocess test. A future copy-edit pass to help wording will break those tests until co-updated. | Accepted trade. Cost is mild (~5 assertions added to tests we're writing anyway). Reviewers should expect help-text changes to touch tests; document in PR body. |
| **Partial-red intermediate commits on the branch (Q7/B).** Commit 4 (docs) is what turns the help-text assertions in commits 1 and 3 green. Commits 1–3 ship with some assertions still red. `git bisect` against intermediate commits would see failures. | Accepted as branch-level TDD (not commit-level). CI is run at PR head, not per-commit. Bisecting inside this 4-commit stack is unusual; if needed, bisect skips the documented partial-red window. |
| **TDD discipline.** Per `CLAUDE.md`, tests must land before implementation. | 4-commit stack: (1) red argparse tests across 5 files + expectValue unit test, (2) helper + apply across 5 cmds + exit-code unification (commit 1 tests turn green), (3) cross_functional count in reindex/list + their two integration tests (self-contained red→green), (4) docs-only help-text content (commit 1+3 help-text assertions turn green). |
| **Scope creep beyond "Stage A polish."** The grilling expanded scope from 2 files / 11 flags to 5 files / 19 flags + an ADR. The PR title "Stage A polish" undersells the change. | PR body to explicitly call out the skill-wide invariant + ADR-0005. Reviewers will see the expanded scope upfront; the ADR makes the convention discoverable to future contributors. |

---

## 7. Test plan

| Layer | Tests |
| ----- | ----- |
| Unit (no I/O) | `expectValue.test.mjs` — happy / missing / stolen-by-flag / `exitCode + flag` on error (4 assertions). |
| Integration (real temp fs, real subprocess) | `cmd-reindex.crossFunctionalCount.test.mjs`, `cmd-list.crossFunctionalCount.test.mjs` — verify summary format AND `--help` text assertion. |
| Subprocess smoke (CLI entry point — argparse hardening) | `cmd-compile.target.test.mjs` (extended, +3 cases), `cmd-retrieve.requiresValue.test.mjs` (6 flags), `cmd-collect.requiresValue.test.mjs` (2 flags + missing-flag-entirely Q4 case), `cmd-fuse.requiresValue.test.mjs` (3 flags + downstream-IO-still-exits-1 case). |
| Help-text lock (embedded in subprocess tests) | `toMatch(/ADR-0002/)` and `toMatch(/personal-view/)` in `cmd-retrieve.requiresValue.test.mjs`; `toMatch(/cross_functional/)` in `cmd-list.crossFunctionalCount.test.mjs`; header-comment assertion in `cmd-reindex.crossFunctionalCount.test.mjs`. |
| Existing test suite | `cd skills/strategy-knowledge && npm test` must remain green (193+ tests today). `cmd-fuse.test.mjs`'s existing `manifest missing → exit 1` case is the canary that argparse/runtime split holds. |

No new mocks. All I/O at boundaries — `mkdtempSync` for fs, `spawnSync` for CLI entry, per `CLAUDE.md` mocking discipline. Roughly **+25 new test cases** across 7 test files (5 new + 2 extended).

---

## 8. Delivery shape

**Four commits** on `autodev/xf-augmentation-feature`, pushed via the existing PR #211 review cycle (no separate PR). Per Q7/B — preserves red-then-green per concern; the count-feature commit is a self-contained red→green pair.

1. `test(strategy-knowledge): red-phase tests for skill-wide argparse hardening` — adds `expectValue.test.mjs` and all `*.requiresValue.test.mjs` files + `cmd-compile.target.test.mjs` extensions. All failing (helper doesn't exist; cmd files still silent-fall-through).

2. `feat(strategy-knowledge): expectValue helper + apply across 5 cmd files + exit-code unification` — creates `expectValue.mjs`; updates `cmd-{compile,retrieve,list,collect,fuse}.mjs` to use it; inlines cmd-fuse's `parseArgs()`; changes argparse `exit(1)` → `exit(2)` per Q4/A. Commit 1's tests turn green (except help-text assertions tied to commit 4).

3. `feat(strategy-knowledge): cross_functional count breakdown in reindex/list summaries` — adds `cmd-reindex.crossFunctionalCount.test.mjs` and `cmd-list.crossFunctionalCount.test.mjs` (red); updates `cmd-reindex.mjs` and `cmd-list.mjs` summary lines (green). Self-contained red→green pair within one commit. `cmd-list` breakdown only when no `--type` filter is active (Q8/A).

4. `docs(strategy-knowledge): help-text updates + ADR-0005 argparse convention` — `cmd-retrieve.mjs` ADR-0002 explanation; `cmd-list.mjs` `--type` enum update; `cmd-reindex.mjs` header comment; `docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md`. Help-text `toMatch` assertions from commits 1 and 3 turn green here.

**Partial-red intermediate state (accepted per Q7 follow-up):** Commits 1–3 ship with help-text assertions still red; commit 4 closes them. Branch-level TDD, not commit-level.

After push, the PR body of #211 grows a "Post-verify polish — skill-wide argparse hardening" section noting:
- The 4 commits and their roles.
- The 5-file / 19-flag scope.
- The exit-code 1→2 unification contract.
- The new ADR-0005.
- The help-text → test-assertion coupling.

CHANGELOG entry under the unreleased section calls out the exit-code change as the only operator-visible behavior shift.

---

## 9. Open questions

None. The original four scoping questions plus the 11 grilling-pass questions all resolved:

**Original brainstorming (4):**
- Item scope: Findings 1–4 in scope; 5–6 out of scope (operational).
- Delivery: single PR (existing #211 branch).
- Fix 3 generalization: all `--foo <value>` flags in compile + retrieve (later expanded — see Q5).
- Implementation approach: TDD red-then-green commit stack.

**Grilling pass (11) — locked decisions:**

| # | Question | Decision |
| - | -------- | -------- |
| 1 | `expectValue` vs `node:util.parseArgs`? | Hand-roll for error-message consistency (ADR-0005). |
| 2 | `cmd-list.mjs` scope drift in §2 goals? | Add to file map: parallel help-text fix + count breakdown + test. |
| 3 | `--fuse-output` missing from cmd-compile enumeration? | Spec defect; covered (5 cmd-compile flags, not 4). |
| 4 | Exit-code asymmetry (missing flag vs missing value)? | Unify all argparse failures to exit 2 within PR scope. |
| 5 | Argparse hardening blast radius? | 5 files (compile/retrieve/list/collect/fuse), 19 flags, inline cmd-fuse's `parseArgs()`. |
| 6 | Lock help-text changes with assertions? | Every change gets `toMatch` in matching subprocess test. |
| 7 | Commit stack reshape? | 4 commits: red-argparse / argparse-impl+unification / count-feature (self-contained) / docs. Partial-red intermediates accepted. |
| 8 | `cmd-list` breakdown when `--type` filtered? | Breakdown only when unfiltered. Accept asymmetry with `cmd-reindex`. |
| 9 | cmd-fuse `parseArgs()` inlining test risk? | Safe — local helper, black-box `spawnSync` tests, no break. |
| 10 | cmd-collect help-text fix needed? | No — only argparse + exit unification. |
| 11 | Write an ADR? | Yes — ADR-0005 created. |

---

## 10. References

- [PR #211](https://github.com/xuyin_mstr/qa-skills/pull/211) — Stage A landing being polished.
- `ADR-0001` — cross_functional namespace ownership (qa-plan-gap-miner only).
- `ADR-0002` — token-bag tokenization rule (`/[^a-z0-9]+/` split). Referenced by Fix 2's new help-text lines.
- `ADR-0005` — **NEW**: CLI argparse convention for strategy-knowledge (the skill-wide invariant this PR establishes). Created in the grilling pass.
- [docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md](docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md) — Stage A source spec.
- `CLAUDE.md` — repo conventions on FP discipline, TDD, mocking, lib/ vs skills/ boundary.
- `CONTEXT.md` — domain glossary (no updates required — this PR is implementation polish, not domain language).
