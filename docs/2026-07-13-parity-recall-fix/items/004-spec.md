# Item 004 — Deterministic oracle credit

Run: `parity-recall-fix` · Source plan: `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md` (Item 4)
Depends on: Items 001–003 (MERGED on `autodev/parity-recall-fix-feature`). Item 001 gives the spine its per-axis
dimension ids (G3: `metric-data-type-rows` / `metric-data-type-columns`); Item 003 makes the drafter EMIT `Iterates:`
lines exhaustively. This item makes the **golden-oracle scorer** credit those declarations deterministically instead of
relying on the LLM judge's fragile tree analysis. All G1–G6 / D1–D6 / Q1–Q4 source-plan decisions are FIXED (operator,
2026-07-13); this spec pins item-level "done" criteria within them. Parallelizable with Item 003 in principle; run
sequentially per the run's sequencing note.

Every touched file is under `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/`:
`lib/goldenOracle.mjs` (the scorer — all new logic), `perPhase/graderPrompts/goldenOracle.md` (one additive `## Inputs`
data line only), `test/goldenOracle.*.test.mjs` (TDD). Pure functions; no I/O in the matcher.

## Goal

Fix Loss 3 — "scoring cannot see declarations; the judge's tree-analysis is fragile" — **without rubric-prompt
tuning** (the 2026-07-12 Rule-2 text tuning was a measured negative result). Today `scoreGoldenOracle` hands the LLM
judge the raw plan text and all 96 golden leaves and asks it to (a) credit `Iterates:` declarations by reading Rule 3
and (b) detect sibling-repeated matrix branches (multi-form) by reading Rule 2. Both are done by an LLM at temperature 0
and both are the calibration failure modes that rubric edits provably do not fix.

Move the mechanical parts into deterministic, pure, tested code:

1. **`Iterates:`-expansion pre-pass** (D4): parse the plan's `Iterates:` declaration lines and, by exact normalized
   match (lowercase, trim, collapse whitespace/hyphens — **no fuzzy**), credit each golden terminal leaf whose value is
   a declared member of the matching dimension, honoring binding ancestors. Credited leaves carry
   `credited_by: "declaration-expansion"` and, as evidence, the verbatim declaration line. Near-misses (wrong dimension,
   wrong binding-ancestor axis, non-axis id on a matrix dimension) are **not** credited here — they fall through to the
   judge.
2. **D6 header-evidence pre-pass**: deterministically credit the golden's two non-behavioral URL leaves
   (`UX design > <figma url>`, `SE design > <design-doc url>`) from the plan header's `UX / Figma` and `Design Document`
   rows when present; otherwise they fall through to the judge.
3. **Precomputed binding branches as manifest data**: compute the golden's sibling-repeated sub-branch names in code and
   inject them into the recall manifest as a data input (fixes the multi-form detection root cause — a **data fix, not a
   prompt reword**). The judge now receives the answer to Rule 2's name-based binding-constraint test instead of having
   to infer it.
4. **The judge gets the residual only**, and **recall is reported split** (`deterministic` / `judge` / `combined`) with
   a **score-bundle version bump** so the new bundle is never silently compared against the 2026-07-12 single-number
   bundle.

Measurable outcome: the ~20 metric-data-type leaves and the two design-URL leaves that a correctly-authored Item-003
plan declares are credited by construction (trusted, no judge needed); the judge scores only what genuinely needs
reading; and multi-form-class matrix cells are judged with the binding set handed to it as data. A plan with nothing to
credit reproduces today's judge-only number exactly, modulo the bundle shape.

## Design — the matcher (resolved residuals)

### Golden leaf ↔ plan declaration correspondence

A golden terminal leaf is the path-qualified string `parseXmindLeaves` already emits, e.g.
`Sort Rows > metric data type > Integer` or `Sort Columns [F] > Sort by metric > metric data type > Integer`
(verified against the real `goldens/BCIN-8337.xmind`: 96 terminal leaves; `metric data type` repeats under `Sort Rows`
and `Sort Columns [F] > Sort by metric`). Split on the literal ` > ` separator: `value` = last segment,
`dimSeg` = immediate-parent segment, `ancestors` = every segment before `dimSeg`.

A plan declaration is a `- Iterates: <dimension-id> = <value>; <value>; …` line (ADR 0018 byte-pinned grammar). The
`<dimension-id>` is decomposed into `{ base, axis }`: if it ends in a recognized axis suffix (`-rows` or `-columns` —
the two axes the capability-matrix article's `axes:` field emits, Item 001 G3) that suffix is the `axis` token and
`base` is the remainder; otherwise `axis = null`, `base = id`.

`normalize(s)` = `s.toLowerCase()`, then collapse every run of `[\s-]+` to a single space, then `trim()` (D4). Applied
uniformly to values, dimension segments, and dimension-id bases. Converter decoration (`[S]`/`[F]`) is left in place —
it never appears on a leaf `value` that a declaration would match, and on ancestors it does not block the axis-token
test.

### Credit rule (deterministic, exact — the near-miss refusals fall out of it)

Leaf `L` is credited by declaration `D` iff **all three** hold:

1. **value** — `some(normalize(v) === normalize(L.value) for v in D.values)`.
2. **dimension** — `normalize(D.base) === normalize(L.dimSeg)`.
3. **binding ancestor** — if `normalize(L.dimSeg)` is in the precomputed binding-branch set, then `D.axis` must be
   non-null AND some `L.ancestor` must contain `D.axis` as a normalized token; if `L.dimSeg` is **not** binding, no axis
   constraint applies (a single-branch dimension credits its declared value wherever exercised — Rule 2's own
   "credit equivalent behavior" clause, made mechanical).

Consequences, each a required test:
- Wrong dimension (`grid-metric-position-rows = Integer` vs `… metric data type > Integer`) → clause 2 fails → judge.
- Wrong binding ancestor (`metric-data-type-rows = Integer` vs `Sort Columns [F] > … > Integer`) → clause 3's axis-token
  test fails (`rows` absent from the columns leaf's ancestors) → judge.
- Non-axis id on a matrix dimension (`metric-data-type = Integer`) → clause 3 fails (`axis === null` on a binding
  dimension) → judge. This rewards correct per-axis authoring (G3) and never guesses which axis cell to credit.
- Correct per-axis declaration credits exactly its own cell; declaring both axes credits both `Integer` leaves.

### Binding-branch precompute (fixes multi-form detection)

`computeRepeatedBranches(goldenLeaves)` (pure): for every path segment across all leaves, key by `normalize(segment)`
and collect the set of distinct normalized **parent** segments it appears under (a top-level segment's parent is a
sentinel root). A segment name is **binding** iff that parent set has size ≥ 2 — it is the same sub-branch repeated
under two or more sibling ancestors (Rule 2, name-based, depth-agnostic). Verified against the real golden: this yields
`metric data type` (parents `sort rows` / `sort by metric`) and `multi-form` (parents `attribute` / `sort by attr`),
i.e. exactly the matrix branches the judge failed to detect.

The result is injected into the recall manifest's filled prompt as a new data input. The rubric file gains **one**
additive line in its `## Inputs` section — `REPEATED_BRANCHES: {{repeated_branches}} — precomputed sibling-repeated
sub-branch names (the Rule 2 binding constraints), supplied as data so you need not infer them` — and `fillRubric`
replaces `{{repeated_branches}}` with the JSON list (default `[]`). Rules 1, 2, and 3 stay **byte-identical**;
`rubric_version` stays `v3`; the ADR-0018 `canonicalGrammarLine()` drift guard, `goldenOracle.rubricV3.test.mjs`, and
the byte-identical phase-description snapshot all stay green. This is a documented data input, not a crediting-rule
edit — the argument for keeping `v3` is that the binding set is a pure function of the already-pinned golden, so
supplying it precomputed is a reliability improvement, not a change to what "covered" means.

### D6 — header-evidence crediting

`extractPlanHeaderFields(planMarkdown)` (pure) parses the leading `| Field | Value |` markdown table into a
field→value map (fields normalized). The two non-behavioral golden leaves are credited when:
- **UX design** — the golden leaf whose top-level segment normalizes to `ux design` and whose value is an `http(s)://`
  URL is credited iff a header field normalizing to `ux figma` (the `UX / Figma` row) is present, its value contains an
  `http(s)` URL, and that URL's **host equals the golden leaf URL's host** (both `www.figma.com`; the figma `node-id`
  and `t` token differ between plan and golden, so host equality — not full-URL equality — is the exact match).
- **SE design** — the golden leaf under top-level `se design` with a URL value is credited iff a `Design Document`
  header field is present with an `http(s)` URL whose host equals the leaf URL's host (both the atlassian wiki host).

`credited_by` is `"header-ux-evidence"` / `"header-design-doc-evidence"`; evidence is the verbatim header row. When the
corresponding row is absent or its host does not match, the leaf stays in the residual and the judge scores it (D6
"else judge"). The golden is only read, never edited.

### Residual routing, split reporting, and the score bundle

`scoreGoldenOracle` computes both pre-passes up front (both pure, needing only `planMarkdown` + `goldenLeaves`), unions
their credited leaves, and builds the residual: `residual = goldenLeaves \ credited`. `buildRecallManifest` receives the
**residual** as its `goldenLeaves` (so `{{golden_leaves}}` carries residual only) plus `repeatedBranches`. The final
`perLeaf` is the union of the deterministic credit records (`{ leaf, verdict: "covered", evidence, credited_by }`) and
the judge's residual verdicts. Recall is counted over the **full** golden-leaf count.

Split-recall shape on the bundle:

```
bundle_version: 2,
recall: {
  total_golden_leaves,          // 96 for BCIN-8337
  deterministic_covered,        // |credited|
  judge_covered,                // judge 'covered' over residual (null until judge runs)
  residual_count,               // total - deterministic_covered
  deterministic,                // deterministic_covered / total   — TRUSTED by construction
  judge,                        // judge_covered / total           — carries `untrusted`
  combined,                     // (deterministic_covered + judge_covered) / total
},
deterministicCredits: [{ leaf, credited_by, evidence }],   // audit trail
perLeaf, duplicateRate, leafCountMismatch, calibration, untrusted,
rubric_version, judge_model_id
```

- `recall.deterministic` is populated even in the **pending** bundle (stub mode / judge-not-yet-run), because the
  pre-passes are pure; `recall.judge` and `recall.combined` are `null` until the judge result arrives.
- `untrusted` (from the unchanged calibration replay) qualifies `recall.judge` and `recall.combined` only — the
  deterministic portion is trusted by construction.
- `leafCountMismatch` compares the judge's returned verdict count against the **residual** count (not the full golden).
- `bundle_version: 2` is the comparability key: a bundle's recall numbers are comparable only within the same
  `(bundle_version, rubric_version, judge_model_id)` triple. The 2026-07-12 bundle has no `bundle_version` (implicitly
  1) and a scalar `recall`, so it can never be silently diffed against a v2 split bundle.

The calibration replay path is **unchanged**: it still sends each pinned snapshot its full labeled-leaf set (no residual
filtering — its job is to measure judge agreement, and filtering would change what the trust gate measures);
`fillRubric`'s new `repeatedBranches` parameter defaults to `[]` for replay calls. `run-eval.mjs` serializes the whole
bundle to `eval/golden_oracle_<featureId>.json` and does no numeric `.recall` read, so the object-shaped `recall` needs
no harness change.

## Acceptance criteria

1. **Deterministic expansion credits a fixture leaf from an `Iterates:` line.** A unit test with a golden leaf
   `Sort Rows > metric data type > Integer` and a plan carrying `- Iterates: metric-data-type-rows = Integer; Long`
   credits that leaf with `verdict: "covered"`, `credited_by: "declaration-expansion"`, and evidence equal to the
   verbatim declaration line — with no judge involved.
2. **Refuses a wrong-dimension near-miss.** The same leaf is NOT deterministically credited by
   `- Iterates: grid-metric-position-rows = Integer` (dimension segment mismatch); it stays in the residual.
3. **Refuses a wrong-binding-ancestor near-miss.** `Sort Columns [F] > Sort by metric > metric data type > Integer` is
   NOT credited by `- Iterates: metric-data-type-rows = Integer` (axis `rows` absent from the columns leaf's ancestors);
   a non-axis id `metric-data-type = Integer` credits neither axis's `Integer` leaf. Both stay in the residual.
4. **Binding-branch precompute is correct and carried in the manifest.** `computeRepeatedBranches` over the real golden
   returns a set including `metric data type` and `multi-form` (name-normalized) and excludes non-repeated names; the
   written recall manifest's task prompt contains the `REPEATED_BRANCHES` data list, and `{{repeated_branches}}` never
   survives unreplaced.
5. **D6 header credit.** With the plan header carrying `UX / Figma` and `Design Document` rows, the two design-URL
   golden leaves are credited (`credited_by: "header-ux-evidence"` / `"header-design-doc-evidence"`, evidence = header
   row); with the rows absent, both stay in the residual for the judge.
6. **Judge gets residual only.** `buildRecallManifest` is called with `goldenLeaves` = golden minus all credited leaves;
   the filled `{{golden_leaves}}` excludes every deterministically credited leaf; the final `perLeaf` is the union and
   recall is computed over the full golden count.
7. **Split reporting + version bump.** The bundle carries `bundle_version: 2`, `recall.{deterministic,judge,combined,
   total_golden_leaves,deterministic_covered,judge_covered,residual_count}`, and `deterministicCredits[]`; the pending
   bundle populates `recall.deterministic` while leaving `recall.judge`/`recall.combined` null.
8. **Backward compatibility.** A plan with zero parseable `Iterates:` lines and no creditable header rows produces
   `deterministicCredits: []`, a residual equal to the full golden set, a `{{golden_leaves}}` byte-identical to the
   pre-item-004 manifest, `recall.deterministic === 0`, and `recall.combined === recall.judge ===` the pre-item-004
   scalar recall for the same judge verdicts. The only differences from the 2026-07-12 bundle are the object-shaped
   `recall`, `bundle_version: 2`, and the (empty-for-this-plan) `REPEATED_BRANCHES` data line.
9. **Drift guards stay green.** `goldenOracle.rubricV3.test.mjs` (`rubric_version === "v3"`, heading `— v3`, Rules 1/2/3
   verbatim), the `canonicalGrammarLine()` Iterates-grammar pin, and the byte-identical phase-description snapshot all
   pass unchanged; the only rubric diff is the additive `## Inputs` `REPEATED_BRANCHES` line.
10. **`npm test` is green from the repo root.** The full suite passes when run as `npm test` from
    `/Users/xuyin/Documents/Repository/qa-skills` (golden-oracle tests resolve `goldens/` and the rubric via
    `import.meta.url` and break when run from a subdirectory).

## Non-goals

- **No rubric-prompt tuning.** Rules 1/2/3 of `goldenOracle.md` are byte-identical after this item. The only rubric edit
  is the additive `## Inputs` `REPEATED_BRANCHES` data line; `rubric_version` stays `v3`.
- **No `goldenOracle.md` Rule-3 edit.** The byte-pinned `Iterates:` grammar (ADR 0018) is untouched; the
  `canonicalGrammarLine()` drift guard must stay green.
- **No golden / calibration edits.** `goldens/BCIN-8337.xmind`, `BCIN-8337.calibration.json`, `BCIN-8337.plan-snapshot.md`,
  `rubric-rule3.calibration.json`, and the rule-3 snapshot are read-only fixtures — read by the scorer (its job), never
  edited, and never a source of authored plan content.
- **No change to the calibration replay's trust semantics.** The replay still judges full labeled-leaf sets over pinned
  snapshots; no residual filtering; `untrusted` still comes from it. Feeding the replay its own `repeated_branches` is
  deferred to Item 005's G6 adjustment round if the acceptance run needs it.
- **No fuzzy / similarity matching.** Exact normalized match only (D4). Anything a normalized comparison does not resolve
  goes to the judge.
- **No executor-side `Iterates:` expansion**, no phase-4/5/6 or `parseQaPlan.mjs` changes, no `computePriorityBudget` or
  pipeline work — that is Items 001–003. This item is confined to the benchmark scorer.
- **No rubric `v4` bump.** Considered and rejected: it would break `goldenOracle.rubricV3.test.mjs` and the ADR-0017/0018
  `v3` references for no benefit, since the crediting rules do not change. The comparability signal lives on the score
  bundle (`bundle_version`), which is exactly what the source plan's Item-4 step 3 asks for.

## Constraints

- **Pure functions, functional style.** Every matcher (`normalize`, id decomposition, leaf-part split,
  `computeRepeatedBranches`, `creditByDeclaration`, `creditByHeader`, split-recall assembly) is pure and deterministic —
  no I/O, no mutation, `const`-by-default, spread/`map`/`filter`/`reduce` over `push`/mutation, small (< 20 lines, one
  job each), composed by `scoreGoldenOracle`. I/O (reading the golden, writing the manifest) stays at the existing
  edges.
- **TDD, tests in `test/`.** Red-green-refactor. Unit tests target the pure matchers directly (real golden fixtures, no
  mocks); the manifest-injection and split-bundle assertions extend the existing `goldenOracle.recall.test.mjs` /
  wiring tests. No mocking of the module under test; the golden is read from the committed fixture.
- **Tests run from the repo root.** `npm test` from `/Users/xuyin/Documents/Repository/qa-skills`. The golden-oracle
  suite resolves `RUBRIC_PATH` / `GOLDENS_DIR` via `import.meta.url`, so relative-cwd runs from a subdirectory break —
  never document or rely on a subdir invocation.
- **NUL guard before commit.** `tr -cd '\000' < <file> | wc -c` must be `0` for every authored/edited file
  (`goldenOracle.mjs`, `goldenOracle.md`, the test files, this spec) before committing.
- **Commit by explicit path only; do not push.** Stage only this item's files; never touch the working tree's
  uncommitted operator edits to `drafts/inbox.md` or the workflow HTML.
- **Additive schema, no consumer break.** `recall` changes from scalar to object; the only in-repo consumer
  (`run-eval.mjs`) serializes the whole bundle and reads no numeric `.recall`, and `bundle_version: 2` marks the shift.
  `deterministicCredits`, `bundle_version`, and `recall.*` are additive fields.

## Open questions — resolved during brainstorming

- **Plan-id ↔ golden-branch matching** — RESOLVED: structural decomposition, not string equality. Golden path splits to
  `ancestors > dimSeg > value`; plan id decomposes to `{ base, axis }` by stripping a recognized axis suffix; credit
  requires normalized `value≡terminal` AND `base≡dimSeg` AND (for binding dims) axis-token-in-ancestor. All comparisons
  are D4-exact-normalized.
- **How the golden encodes the axis** — RESOLVED: as the top-level binding ancestor (`Sort Rows` vs `Sort Columns [F]`);
  the per-axis id suffix (`-rows`/`-columns`) matches the ancestor by normalized token membership. Confirmed against the
  real 96-leaf golden.
- **Binding-ancestor semantics** — RESOLVED: a sub-branch name is binding iff it occurs under ≥ 2 distinct normalized
  parents (`computeRepeatedBranches`); binding dims enforce the axis constraint, non-binding dims credit their value on
  any path (mechanized Rule 2).
- **D6 mechanics** — RESOLVED: header `UX / Figma` → `UX design` URL leaf, `Design Document` → `SE design` URL leaf;
  match = correct-kind row present with an `http(s)` URL whose host equals the golden leaf URL host; absent/mismatched →
  judge.
- **"Judge gets residual only"** — RESOLVED: filter all deterministically-credited leaves out of the `goldenLeaves`
  handed to `buildRecallManifest`; union the credit records back into the final `perLeaf`; count recall over the full
  golden.
- **Split-reporting schema + bundle version** — RESOLVED: `recall` becomes `{deterministic, judge, combined, …counts}`,
  `deterministic` trusted and computable pre-judge; add `deterministicCredits[]` and `bundle_version: 2`; comparability
  keyed on `(bundle_version, rubric_version, judge_model_id)`; the 2026-07-12 scalar bundle is implicitly v1 and never
  auto-compared.
- **Backward compatibility** — RESOLVED: a zero-credit plan reproduces the pre-004 judge-only recall as
  `recall.combined`, sends a byte-identical full-golden manifest, and differs only in bundle shape / `bundle_version` /
  the empty `REPEATED_BRANCHES` data line.
- **Rubric-version bump vs bundle-version bump** — RESOLVED: keep `rubric_version = v3` (crediting rules byte-identical,
  binding set is a pure function of the pinned golden); bump the score bundle only. Rejected `v4` to avoid breaking the
  `v3` drift guards for no semantic gain.
