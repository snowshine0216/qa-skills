# Item 004 Quiz — Deterministic oracle credit + split recall

**Merge:** PR #329 → squash `05016fec` (v0.15.33.3) into `autodev/parity-recall-fix-feature`.

## Change report

`skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs` gained two deterministic pure-function
credit pre-passes that run before the LLM judge ever sees the plan. The first is the `Iterates:`-expansion pre-pass
(D4): it parses `- Iterates: <dimension-id> = <value>; <value>; …` lines (ADR 0018 byte-pinned grammar), decomposes
both the golden leaf path (`ancestors > dimSeg > value`) and the declared dimension id (`{ base, axis }` by stripping
a recognized `-rows`/`-columns` suffix), and credits a leaf only on exact `normalize()`-matched value + dimension +
(for binding dimensions) axis-token-in-ancestor — refusing wrong-dimension, wrong-binding-ancestor, and non-axis-id
near-misses to the judge instead of guessing. The second is the D6 header-evidence pre-pass, crediting the two
non-behavioral URL leaves (`UX design`, `SE design`) from the plan's header table by URL-host match. A new pure
`computeRepeatedBranches(goldenLeaves)` precomputes sibling-repeated sub-branch names (the Rule-2 binding
constraint, e.g. `metric data type`, `multi-form`) and injects them into the recall manifest as a
`REPEATED_BRANCHES` data line in `perPhase/graderPrompts/goldenOracle.md`'s `## Inputs` section (one additive line;
Rules 1/2/3 stay byte-identical, `rubric_version` stays `v3`). `scoreGoldenOracle` now unions the two pre-passes'
credits, builds `residual = goldenLeaves \ credited`, and sends only the residual to the judge. The score bundle
bumps to `bundle_version: 2` and reports recall split as `{ total_golden_leaves, deterministic_covered,
judge_covered, residual_count, deterministic, judge, combined }` plus an audit-trail `deterministicCredits[]`, so a
v2 split bundle is never silently diffed against the pre-existing scalar-`recall` v1 bundle. All new matchers are
pure/deterministic (TDD, `test/goldenOracle.*.test.mjs`); a fix round (PR #329's second half) hardened multiset
credit/residual accounting, made binding-branch computation depth-agnostic over full ancestor chains, intersected
judge verdicts against the residual (dropping and logging stray echoes), and added Iterates-line parse accounting
(`iteratesAccounting`) — see `docs/2026-07-13-parity-recall-fix/items/004-notes.md`. The one-line goal: credit
leaves deterministically so fewer fall to the fragile judge — this fixes Loss 3 (`docs/2026-07-13-parity-recall-fix/items/004-spec.md`
Goal section) **without any rubric-prompt tuning**, since the 2026-07-12 Rule-2 text-tuning attempt was a measured
negative result.

## Intuition

The judge is asked, at temperature 0, to do two jobs that are actually mechanical: recognize that a plan's
`Iterates:` declaration line exhaustively covers a golden leaf (pure string/grammar matching), and detect which
matrix branches are sibling-repeated so it applies the axis-binding constraint correctly (a pure graph property of
the golden itself, independent of the plan under test). Both are things code can compute exactly, so tuning English
prose to make an LLM do them more reliably was fighting the wrong layer — hence the "no rubric tuning" non-goal and
the ADR-0022 framing that the 2026-07-12 rubric-text pass was a measured negative result. Deterministic credit is
"inherently trusted" (ADR 0022) because the crediting rule can only ever *refuse* to credit on ambiguity (wrong
dimension, wrong axis, non-axis id all fall through to the judge — spec "Credit rule" clauses 1–3, and RD-Q8 confirms
even a spuriously-flagged binding name can only push a leaf to the judge, never mint a false credit); there is no
code path by which the deterministic lane over-credits. Splitting recall into `deterministic` / `judge` / `combined`
makes the number honest because `deterministic` is trustworthy by construction the moment the plan is parsed — even
before the judge runs (`recall.deterministic` is populated in the pending bundle, RD-Q5) — while `judge` still
carries the judge's known fragility and gets tagged by the existing `untrusted` calibration gate. `combined` is the
actionable score, but callers can now see how much of it rests on code versus a fallible model. This composes with
the calibration `untrusted` gate cleanly: `untrusted` qualifies `recall.judge`/`recall.combined` only — it says
nothing about `recall.deterministic`, which is why the trust asymmetry (an `untrusted: true` flag sitting beside a
trusted non-zero `deterministic` number) is exactly the kind of "surprising" result the ADR-0022 bar cites. The
`bundle_version: 2` bump is the seatbelt that keeps this honest number from being silently trend-compared against
the old scalar-`recall` v1 bundles it isn't comparable to.

## Comprehension questions

1. Why does the credit rule refuse to credit `- Iterates: metric-data-type = Integer` (no axis suffix) against a
   *binding* leaf like `Sort Rows > metric data type > Integer`, instead of guessing which axis it means?
2. Why NOT bump `rubric_version` to `v4` when the rubric file gains the new `REPEATED_BRANCHES` `## Inputs` line?
3. What is the disjointness invariant between `credited` and `residual`, and how does `combined` avoid double-counting
   a leaf that both lanes might otherwise touch?
4. `computeRepeatedBranches` ranges over *every* path segment, including terminal values, not just dimension
   segments. Why is it safe that a terminal value (e.g. `multi-form` as a value under `attribute`) can get flagged
   "binding" the same way a dimension segment can?
5. Why must `{{repeated_branches}}` be replaced in *both* the recall manifest and the calibration-replay manifest,
   and why is `[]` a safe default for the replay call specifically?
6. What is the ADR-0018 byte-pinned grammar constraint on `Iterates:` lines, and why does D4's "exact normalized
   match, no fuzzy" design choice matter given that constraint?
7. Why does `leafCountMismatch` get re-based to compare against `residual_count` instead of the full 96-leaf golden
   count after this item?

## Answer key

1. The credit rule's clause 3 (binding ancestor) requires `D.axis` to be non-null AND an ancestor to contain that
   axis token when the leaf's `dimSeg` is in the precomputed binding set (`docs/.../004-spec.md` "Credit rule").
   Guessing would risk crediting the wrong axis cell — a false credit, which the deterministic lane must never do.
   Refusing and falling through to the judge is the D4-safe direction (RD-Q8); it "rewards correct per-axis
   authoring (G3) and never guesses which axis cell to credit" (spec, Consequences bullet 3).

2. Because the crediting *rules* (Rules 1/2/3 of `goldenOracle.md`) don't change — only an additive data line is
   added — and `v4` would gratuitously break `goldenOracle.rubricV3.test.mjs` and the ADR-0017/0018 `v3` references
   for zero semantic benefit. The binding set is a pure function of the already-pinned golden, so supplying it
   precomputed is a reliability improvement, not a change to what "covered" means. The comparability signal instead
   lives on `bundle_version` (spec Non-goals, "No rubric `v4` bump").

3. `residual = goldenLeaves \ credited` is a set difference on the exact path-qualified leaf string (multiset-aware
   after fix round 1's finding 1), so every leaf is scored by exactly one lane — `credited ∩ residual = ∅` (RD-Q7).
   `combined` is computed as `recallOverGoldenLeaves` over the *union* `perLeaf` (deterministic credits + judge's
   residual-only verdicts), and `intersectJudgeVerdicts` (fix round 1 finding 3) additionally drops any judge
   verdict that isn't actually in the residual multiset, recording the drop in `droppedJudgeVerdicts` — so a stray
   judge echo of an already-credited leaf can never double-count into `combined`.

4. Because the binding gate only matters at the point where it's consulted — clause 3 checks
   `normalize(L.dimSeg) ∈ bindingSet` for the leaf actually being credited. A name being spuriously flagged binding
   (because it happens to be a terminal value somewhere else) can only ever make the matcher *demand* an axis token
   it might not find, pushing that leaf to the judge — it can never manufacture a credit that shouldn't exist. This
   is the RD-Q8 resolution, verified against the real golden where `multi-form` is both a value under
   `attribute` and a segment under `Sort Columns [F] > Sort by attr`, giving parent set `{attribute, sort by attr}`
   (size ≥ 2 → binding), exactly the intended flag.

5. Both `fillRubric` call sites — the recall manifest (`goldenOracle.mjs`, real computed branches) and the
   calibration-replay manifest (`goldenOracle.mjs`, replay path) — feed the same rubric template, and the template
   now permanently contains `{{repeated_branches}}`. If a caller doesn't replace it, the token would survive
   unfilled into the judge's prompt (criterion 4 / RD-Q2; fix round 1 finding 5 makes a surviving `{{token}}` throw
   `GOLDEN_ORACLE_UNFILLED_PLACEHOLDER`). `[]` is safe for replay specifically because the calibration replay's job
   is to measure judge agreement on pinned snapshots, not to receive the *plan-under-test's* residual — feeding it
   real computed branches would materially change its prompt and require its own version/trend signal, which
   RD-Q3/Non-goals explicitly defer to Item 005. An empty list is a semantic no-op ("no binding constraints
   supplied"); the replay judge still infers binding from the golden exactly as it did before, so `rubric_version:
   v3` trend-comparability (the pre-004 83.3% figure) is preserved.

6. ADR 0018 pins the exact `- Iterates: <dimension-id> = <value>; <value>; …` line grammar (verified by
   `canonicalGrammarLine()` in `phase4Contract.matrix.test.mjs`), so the drafter (Item 003) always emits declarations
   in one predictable shape. D4's "exact normalized match, no fuzzy" (lowercase, collapse `[\s-]+`, trim — applied to
   values, dimension segments, and dimension-id bases) matters because it's the deterministic lane's entire safety
   net: since the grammar is byte-pinned and unambiguous, an exact-normalized comparison is sufficient to be
   airtight, and adding fuzzy/similarity matching would reintroduce the guessing risk the whole item exists to
   eliminate (spec Non-goals, "No fuzzy / similarity matching").

7. Post-004 the judge only receives and returns verdicts over the residual (goldenLeaves minus everything
   deterministically credited), so a naive compare against the full 96-leaf golden count would flag a mismatch on
   every plan that has any credited leaves at all. RD-Q6 resolves this by naming two distinct sets —
   `judgeVerdicts` (residual-scored, drives `leafCountMismatch = judgeVerdicts.length !== residual_count` and
   `judge_covered`) versus `perLeaf` (the full union, length 96 when the judge is complete, used for `combined`) —
   so the mismatch check is re-based to the residual it's actually measuring against.
