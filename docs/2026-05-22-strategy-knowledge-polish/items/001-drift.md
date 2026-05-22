# Drift Check — 001-plan.md vs 4-commit stack

**Plan file:** `docs/2026-05-22-strategy-knowledge-polish/items/001-plan.md`
**Branch:** `autodev/xf-augmentation-feature`
**Checked:** 2026-05-22

---

## 1. Verdict

**PASS**

Every file in all 4 commits is on the plan's lists (including the documented `run-sh.test.mjs` exception in commit 2). The test suite is green (237/237). All behavioral spot-checks hold. No surprise files.

---

## 2. Per-Commit Scope Check

| Commit | Expected files | Actual files | Status |
|--------|---------------|--------------|--------|
| `98cda26` (commit 1) | `test/expectValue.test.mjs`, `test/cmd-retrieve.requiresValue.test.mjs`, `test/cmd-list.requiresValue.test.mjs`, `test/cmd-collect.requiresValue.test.mjs`, `test/cmd-fuse.requiresValue.test.mjs`, `test/cmd-compile.target.test.mjs` (extend) | Same 6 files, nothing extra | OK |
| `0b0eb2f` (commit 2) | `lib/expectValue.mjs`, `lib/cmd-compile.mjs`, `lib/cmd-collect.mjs`, `lib/cmd-fuse.mjs`, `lib/cmd-list.mjs`, `lib/cmd-retrieve.mjs`, `test/run-sh.test.mjs` (documented expansion) | Same 7 files, nothing extra | OK |
| `b1b14c4` (commit 3) | `lib/cmd-reindex.mjs`, `lib/cmd-list.mjs`, `test/cmd-reindex.crossFunctionalCount.test.mjs`, `test/cmd-list.crossFunctionalCount.test.mjs` | Same 4 files, nothing extra | OK |
| `52f963d` (commit 4) | `docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md`, `lib/cmd-list.mjs`, `lib/cmd-reindex.mjs`, `lib/cmd-retrieve.mjs` | Same 4 files, nothing extra | OK |

No edits to `CLAUDE.md`, `skills/eks-env/*`, `docs/agents/`, or any other out-of-scope file appeared in any commit.

**Commit messages** match the plan's heredoc subjects exactly:
- C1: `test(strategy-knowledge): red-phase tests for skill-wide argparse hardening`
- C2: `feat(strategy-knowledge): expectValue helper + apply across 5 cmd files + exit-code unification`
- C3: `feat(strategy-knowledge): cross_functional count breakdown in reindex/list summaries`
- C4: `docs(strategy-knowledge): help-text updates + ADR-0005 argparse convention`

---

## 3. Behavioral Spot-Checks

### expectValue.mjs structure
- File exists at `skills/strategy-knowledge/scripts/lib/expectValue.mjs` (27 lines).
- `RequiredValueError` class present with `this.exitCode = 2` set in constructor.
- `expectValue(args, i, flag)` returns `{ value: next, nextIndex: i + 1 }` on success; throws `RequiredValueError` when `next === undefined` or `next.startsWith('--')`.
- **PASS**

### Exit-code unification (cmd-compile.mjs)
- Missing `--source`/`--run` → `process.exit(2)` (line 67). Previously `exit(1)`.
- All 5 `expectValue()` calls inside `try/catch(RequiredValueError)` → `process.exit(err.exitCode)` (= 2).
- Downstream IO failures (raw dir not found, llm-output not found, compile error) → `process.exit(1)` preserved.
- **PASS**

### Exit-code unification (cmd-collect.mjs)
- Missing `--source`/`--run` → `process.exit(2)` (line 53). Both flags use `expectValue()`.
- `catch(err)` in `await collect(...)` → `process.exit(1)` (runtime error, unchanged).
- **PASS**

### Exit-code unification (cmd-fuse.mjs)
- Local `parseArgs()` helper inlined to canonical `for (let i = 0; i < args.length; i++)` with `expectValue()`.
- Missing `--source`/`--run` → `process.exit(2)` (line 44).
- `--fuse-output` missing manifest → `process.exit(1)` (line 57) — IO failure, correctly kept at 1.
- **PASS** (canary holds: manifest-missing stays exit 1)

### Asymmetric breakdown in cmd-list.mjs (Q8/A asymmetry)
- `if (!typeFilter && !tagFilter && !statusFilter)` branch (lines 72-76): computes `domainCount`, `opCount`, `xfCount`, logs `X articles (D domain, O operational, Z cross_functional)`. PASS.
- Filtered path (lines 77-79): `entries.length articles` + `(type: X)` shape for `--type`, `(tag: Y)` shape for `--tag`. No XF breakdown injected into filtered calls. PASS.
- `--type` help text reads: `--type domain|operational|cross_functional`. PASS.
- **PASS**

### cmd-reindex summary
- Lines 25-30: derives `domainCount`, `opCount`, `xfCount`; summary line: `Indexed N articles (D domain, O operational, Z cross_functional).`
- Header comment (line 3): `knowledge/{domain,operational,cross_functional}/`.
- **PASS**

### cmd-retrieve --help (ADR-0002 + personal-view lines)
- Lines 21-23 of `--min-overlap` help block:
  ```
  Tokens are atomic (split on non-alphanumeric per ADR-0002),
  so "personal-view" counts as 2 tokens (personal, view), not 1.
  ```
- Both strings present (`ADR-0002`, `personal-view`).
- **PASS**

### ADR-0005 document
- File `docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md` committed as-is, 14 lines.
- Contains the canonical rule, "Why not parseArgs" rationale, and Consequences.
- **PASS**

---

## 4. Test Suite

```
 Test Files  35 passed (35)
      Tests  237 passed (237)
   Start at  13:56:18
   Duration  17.69s (transform 431ms, setup 0ms, collect 1.81s, tests 24.35s, environment 3ms, prepare 1.91s)
```

0 failures. 237 tests across 35 files.

---

## 5. Deviations Noted

All three favorable deviations documented in the plan were confirmed not to cause problems:

1. **T11 (cmd-retrieve --help ADR-0002 assertion passed early):** The `--keywords` line already mentioned ADR-0002 before commit 4's help-text edit. The new `--min-overlap` lines add `ADR-0002` and `personal-view` in the correct location (lines 21-23). Test is green in the final suite.

2. **T17/T25 (cmd-reindex header-comment regex passed early in commit 3):** The `cross_functional` literal appeared in a code line added by commit 3's summary logic before the header comment was explicitly updated in commit 4. No behavior drift — the comment at line 3 now correctly names all three subdirs.

3. **Commit-2 run-sh.test.mjs expansion (documented):** The implementer updated the pre-existing `run-sh.test.mjs` to change hardcoded `exit 1` expectations for collect/compile argparse failures to `exit 2`. This is the only file outside the original plan list, fully documented in commit 2's message paragraph, and confirmed in-scope per the drift-check instructions.

No new undocumented deviations found.

---

## 6. Recommendation

**Proceed to ship.** The 4-commit stack is faithful to the plan: all 8 new files exist, all 7 modified files carry exactly the changes described, the ADR is committed as-is, the test suite is fully green at 237/237, and no out-of-scope edits were made. The branch is ready for PR #211.
