Verdict: PASS-WITH-NITS

Source: /code-review on PR #329 (independent second pass; the `code-review` skill resolved to its generic review template rather than a multi-agent orchestrator, so the template's dimensions — security, performance, correctness, maintainability — were executed directly)
PR comment URL: https://github.com/xuyin_mstr/qa-skills/pull/329#issuecomment-4959736619

## Findings

Bugs / correctness: none found.

CLAUDE.md violations: none found — all new functions in `goldenOracle.mjs` (`normalize`, `splitLeaf`, `decomposeDimensionId`, `parseIteratesDeclarations`, `accountIteratesLines`, `computeRepeatedBranches`, `declarationCredits`, `creditByDeclaration`, `normalizeField`, `extractPlanHeaderFields`, `urlHostInValue`, `creditByHeader`, `unionCredits`, `filterResidual`, `intersectJudgeVerdicts`, `assembleSplitRecall`, `pendingRecall`) are pure (no `let`, no `.push`/`.splice`/`.pop`, no argument mutation, no classes); `console.warn`/`console.error` side effects are correctly confined to the `scoreGoldenOracle` I/O boundary, not inside the pure matchers. Grepped the new matcher region (lines ~66-375) for `readFile|fetch|require\(|http\.|net\.|fs\.|child_process|eval\(|exec\(` — zero matches, confirming genuine purity.

Nit (non-blocking, maintainability, new observation from this pass): `goldenOracle.mjs` is now 707 lines, well past CLAUDE.md's "< 200 lines ideal" module-size guideline. This is a deliberate, plan-documented trade-off — item 004's own plan states "All work is confined to the benchmark scorer ... goldenOracle.mjs" — not an oversight in this PR. The new deterministic-credit matchers have no dependency on the file's I/O-edge functions other than being called by them, so they would extract cleanly into a sibling module (e.g. `goldenOracleCredit.mjs`) in a future cleanup pass; not required for this PR.

## Independent verification performed (not trusting the PR's embedded review docs)

- Pulled the full diff via `gh pr diff 329` (14 changed files) and read it in full.
- Hand-traced the multiset credit/residual/intersection pipeline (`unionCredits` → `filterResidual` → `intersectJudgeVerdicts` → `assembleSplitRecall`) and confirmed the disjointness/no-double-count invariant holds by construction (Map-based per-occurrence counts, not naive Set/string dedup) — fix-round-1 findings 1-3 are correctly implemented, not just asserted by tests.
- Verified the depth-agnostic binding fix (finding 2) against the real BCIN-8337 golden leaves 4-6/39-41 case cited in the tests: `computeRepeatedBranches` keys by full normalized ancestor chain, not immediate parent.
- Confirmed the rubric template has exactly one occurrence of each of the 4 `{{...}}` placeholders, so the new `fillRubric` leftover-placeholder throw (finding 5) cannot fire spuriously; the "plan containing literal `{{token}}` text" edge case is a pre-existing, already-documented P2 nit in `004-review.md`.
- Checked for other consumers of `scoreGoldenOracle`'s output that might assume the old scalar `.recall` shape: only one real consumer (`skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs`, which serializes the whole bundle, no `.recall` access). The identically-named `lib/eval-harness/run-eval.mjs` is unrelated (zero references to `recall`/`goldenOracle`). Scalar-to-object recall shape change is safe.
- NUL-guarded all 14 touched/added files (`tr -cd '\000' | wc -c`) — all 0.
- Independently re-ran the 7 files named in the plan's Task 9 Step 2, fresh, from the worktree root: `Test Files 7 passed (7)`, `Tests 104 passed (104)`, 0 failed.

Zero open blockers. Zero open latent bugs found in this independent pass.
