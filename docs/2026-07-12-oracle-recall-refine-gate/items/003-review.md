Verdict: PASS-WITH-NITS

Source: /ship steps 8+9 (re-review after fix) / Reviewer: sonnet

Latent (duplicate-title): resolved. `spineCoverageValidator.mjs:74`'s `byTitle` now groups
scenarios by title into an array (`scens.reduce((map, s) => map.set(s.title, [...(map.get(s.title)
|| []), s]), new Map())`) instead of the old `new Map(scens.map((s) => [s.title, s]))`
last-write-wins single winner. `validateSpineCoverage`'s per-value loop (:85-91) now does
`candidates.some((s) => scenarioProvesValue(s, d.id, v))` — accepts if ANY scenario sharing the
mapped title proves the value, and `candidates.length > 0` (not a single truthy `scen`) gates the
"not proven" vs "not covered" branch. Verified:
- Full suite green: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`
  → 22/22 passed. Full `skills/qa-plan-orchestrator` suite → 197 files / 1579 tests, all green.
- Two new tests added (`spineCoverageValidator.test.mjs:176-194`) cover both same-title orderings:
  proof on the 2nd scenario ("SECOND") and proof on the 1st scenario ("FIRST"). Extracted the
  pre-fix implementation via `git show 858f16ea~1:...spineCoverageValidator.mjs` and ran both new
  test bodies against it directly (node script, not vitest, to avoid touching committed source):
  the SECOND-ordering case passes against pre-fix code too (`ok: true` — last-write-wins happens to
  keep the proving scenario, matching the test's own annotation "would happen to pass"), and the
  FIRST-ordering case genuinely **fails** against pre-fix code (`ok: false`, failure message `spine
  row not proven: object-type:Metric ...`) — confirming the FIRST-ordering test is a real
  regression-catcher, not tautological, and that the fix (not just the test) resolves the bug.
- P1b mapped-but-undeclared rejection preserved: "REJECTS a mapped-but-undeclared value row with a
  distinct message" and "REJECTS a value row whose mapping title matches no live scenario
  (placeholder id-as-title)" both still pass unmodified against the new code — a value with no
  proving scenario (whether the title has candidates that fail to prove, or has zero candidates)
  still fails, with the same distinct messages as before (`not proven` vs `not covered`).
- Disposition rescue unchanged: `disposed.has(id)` short-circuit is untouched and still precedes
  the mapping/candidates logic; "accepts a disposition row when the mapping fails to prove it"
  passes.
- Dimension-id+value keying not loosened: `scenarioProvesValue` (lines 59-63) is untouched by the
  diff — iterated-membership proof still requires `e.dimension === dimensionId &&
  (e.values||[]).includes(value)`.

ADR nit: resolved. ADR-0018's Consequences section now says "One grammar string, three rendering
sites" and names exactly `phase4a.mjs`, `phase4a-contract.md`, `phase4b.mjs` — matching what
`phase4Contract.matrix.test.mjs`'s `canonicalGrammarLine()` helper actually pins via `toContain`
(confirmed by reading the test file: 3 assertions, one per site, none touching
`spineCoverageValidator.mjs` or `review-rubric-phase6.md`). The ADR now explicitly states the
validator is NOT one of these sites and explains why (its off-menu messages are terse fragments
that never embed the literal grammar string — "there is nothing there for a byte-identity test to
pin"). The false "validator help text" claim is gone; the opening paragraph was also reworded
("validator proves the declaration's semantics, it does not render the grammar string"). No
overclaim remains.

Remaining nit: String.includes substring match with no word-boundary guard in `scenarioProvesValue`
(`spineCoverageValidator.mjs:61`) stays as-is — a documented accepted trade-off per item spec Q5
("Enumerated-proof substring: is the false-positive risk acceptable? -> Yes, accepted"). Non-blocking.

New findings: none. Checked specifically for regressions the grouping-map change could introduce:
missing/empty title still routes through `title ? byTitle.get(title) || [] : []` -> `[]` ->
"not covered" (unchanged path, same as pre-fix's `scen = undefined` case); a value mapped to a
title with zero matching live scenarios still yields `candidates.length === 0` -> "not covered"
(not silently accepted) — covered by the pre-existing placeholder-id-as-title test, still green.
No new defect found in the diff.
