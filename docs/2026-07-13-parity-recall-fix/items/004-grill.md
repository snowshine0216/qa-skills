Verdict: PASS

Subagent: opus
Questions resolved: 10 (RD-Q1…RD-Q10)
Spec refined: docs/2026-07-13-parity-recall-fix/items/004-spec.md — 2 imprecise "byte-identical phase-description
snapshot" drift-guard claims struck (Design §binding-branch + criterion 9) + `## Resolved decisions` appended
(RD-Q1…RD-Q10). No unresolvable contradiction with any load-bearing ADR (0017/0018) or feature-branch code; FAIL was
not warranted. Every gap is resolvable additively; the deterministic-credit lane HONORS (does not contradict) the FIXED
G1–G6/D1–D6/Q1–Q4 decisions and the ADR-0017 replay-unchanged invariant.

# Byte-pin adjudication (explicitly requested)

RESULT: the spec's approach is COMPATIBLE. The additive `## Inputs` `REPEATED_BRANCHES` data line does not break the
ADR-0018 byte-pin discipline, because NO test byte-pins the goldenOracle.md body. Verified against live code:
- `goldenOracle.rubricV3.test.mjs` — `toContain`/`toMatch` on the version literal, the `— v3` heading, and specific
  Rule 1/2/3 substrings. Additive line adds none of those and deletes no pinned phrase → green.
- `canonicalGrammarLine()` (`phase4Contract.matrix.test.mjs:29`) — extracts ONLY the single line containing
  `- Iterates: <dimension-id>` and `toContain`-asserts it against the six drafter sites. The REPEATED_BRANCHES line does
  not contain that substring → no collision, grammar line untouched → green.
- `extractRubricVersion` — matches the FIRST `"rubric_version": "…"`; the additive line adds no second version literal.
- The "byte-identical phase-description snapshot" that criterion 9 cited is NOT a rubric guard: it pins `phase4a.mjs`'s
  prompt and never reads goldenOracle.md. Struck + corrected (RD-Q1).
COROLLARY the impl must honor: every guard is lenient (substring / single-line), so Rules 1/2/3 + the Output block
staying byte-identical is an authoring discipline verified by the criterion-9 git-diff review + NUL-guard, NOT
mechanically caught by a test (a guard flags a DELETED pinned phrase, not an accidental reword). If the plan later wants
mechanical enforcement, a whole-Rules byte pin is a candidate — not mandated here (out of scope; diff review is the gate).

# Calibration-replay / trend-comparability adjudication (explicitly requested)

Does `bundle_version: 2` / split-recall break the pinned 83.3% replay test or trend-comparability? NO test breaks — no
test pins 83.3% or any live agreement number (it lives only in PROGRESS.md/QUIZ.md prose; the calibration + wiring tests
assert trust MATH on synthetic verdicts: agreement 0, 1, 15/19). `bundle_version`/split-recall touch only the recall
bundle, never the replay path (ADR-0017 replay stays byte-unchanged). TREND: the replay prompt now carries a
`REPEATED_BRANCHES: []` line (rubric permanently gains the `## Inputs` line; replay `fillRubric` defaults `[]`) under
unchanged `rubric_version: v3` — a latent comparability leak IF the empty line perturbs the judge. Adjudicated a semantic
no-op (empty list = "no binding constraints supplied"; the replay judge still infers binding from the golden), with the
pre-004 v3 83.3% treated as a pre-004 trend point folded under the bundle_version discipline (RD-Q3). Materially feeding
the replay its own repeated_branches — which WOULD change the prompt and need its own version signal — stays deferred to
Item 005 (Non-goal, unchanged).

# ADR bar (three-of-three, applied honestly)

MET → wrote `docs/adr/0022-deterministic-oracle-credit-trusted-by-construction-and-bundle-version-comparability.md`.
(1) Hard to reverse — persisted scoring-semantics + bundle schema/version; changing it later re-versions the bundle and
invalidates trend history ("Medium" per the source plan). (2) Surprising — the trust asymmetry (`untrusted: true` beside
a trusted non-zero `deterministic`), the comparability key moving to `bundle_version` while `rubric_version` stays `v3`,
and the gate STILL being untrusted because the replay is deliberately not fed the precomputed branches. (3) Real
trade-off — deterministic pre-pass vs "rely on judge rule 3 alone (proven fragile 83.3%)"; `bundle_version` bump vs
`v4` rubric bump (rejected). All three hold.

# Load-bearing claims verified against live code

- Golden parse (`loadGoldenLeaves('BCIN-8337')`): 96 terminal leaves; 20 `metric data type` split 10 under `Sort Rows`
  / 10 under `Sort Columns [F] > Sort by metric`; 2 URL leaves (`UX design` → host www.figma.com, `SE design` → atlassian
  wiki host); `multi-form` present as a value under `attribute` and a segment under `sort by attr` — exactly as the spec
  claims. `computeRepeatedBranches` would therefore yield `{metric data type, multi-form}` (RD-Q8).
- Axis suffix / id shape: `capability-matrix-advanced-sort.md:24` `axes: rows|columns`; Item-003 shipped
  `compressEngine`/`scenarioBlockEngine` fixtures emit `- Iterates: metric-data-type-rows = …` — the per-axis id the
  matcher's suffix-strip expects (RD-Q9).
- `run-eval.mjs:233-237` serializes the whole `score` bundle via `JSON.stringify(score,…)` and reads no numeric
  `.recall` — the object-shaped `recall` needs no harness change (confirms Constraints "additive schema, no consumer
  break").
- `goldenOracle.wiring.test.mjs` asserts `out.recall` as a scalar in 4 places — REQUIRED migration to `recall.combined`
  / `recall.judge` + `recall.deterministic` (RD-Q4); pending `recall` becomes a partial OBJECT, not `null` (RD-Q5).

# Docs synced

- CONTEXT.md — 5 new glossary terms in the golden-oracle cluster: "Deterministic oracle credit", "Declaration-expansion
  credit", "Header-evidence credit", "Binding-branch precompute", "Split recall (`bundle_version: 2`)". Extended, no dups.
- ADR 0022 — as above.
- Spec RD-Q1…RD-Q10 appended; 2 strikes.
