# Deterministic oracle credit is trusted-by-construction; recall is reported split, keyed on a bundle version

The golden-oracle scorer (`skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`) now credits a
generated plan's exact-match coverage of golden leaves in **pure, tested code before the LLM judge runs** — a
[[Declaration-expansion credit]] pre-pass over `Iterates:` lines and a [[Header-evidence credit]] pre-pass over the plan
header's UX/design-doc URL rows (D4/D6). The judge is handed only the residual, and recall is reported **split** —
`recall.{deterministic, judge, combined}` — with `deterministic` trusted **by construction** and only `judge`/`combined`
carrying the `untrusted` flag. Comparability of the recall numbers is keyed on a new `bundle_version: 2`, not on
`rubric_version`. Decided 2026-07-13 (parity-recall-fix Item 4; source plan §"How the oracle credits declarations",
"Medium" reversal cost).

## Status

accepted — extends ADR 0017 (calibration pinning / trust gate) and ADR 0018 (`Iterates:` declaration grammar).

## Why (the trade-off)

Loss 3 of the BCIN-8337 acceptance run was "scoring cannot see declarations; the judge's tree-analysis is fragile":
the judge credits `Iterates:` declarations by reading rubric rule 3 and detects sibling-repeated matrix branches by
reading rule 2, both at temperature 0, and both are the exact calibration failure modes that the 2026-07-12 Rule-2
prompt tuning **provably did not fix** (measured negative result — the judge classifies `multi-form` as single-branch
and never reaches the binding gate). The alternative — keep relying on judge rule 3 alone — was rejected because it is
the thing already proven fragile (83.3% pinned replay). Moving the *mechanical* parts (exact-normalized value/dimension
match, binding-branch detection, URL-host match) into pure code makes matrix-leaf credit reliable by construction; the
judge scores only what genuinely needs reading.

## Consequences a future reader needs

- **The trust asymmetry is deliberate and surprising.** A future bundle can show `untrusted: true` while `deterministic`
  is a non-zero *trusted* number. That is correct: `untrusted` comes from the unchanged [[Calibration replay]] and
  qualifies only the `judge`/`combined` legs; the deterministic leg is trusted because it is a pure function of the
  already-pinned golden and the plan's own declaration lines — no judge opinion enters it.
- **The comparability key moved to the bundle, not the rubric.** `rubric_version` stays `v3` (the crediting *rules* are
  byte-identical; the only rubric edit is one additive `## Inputs` `REPEATED_BRANCHES` data line, and the binding set it
  carries is a pure function of the pinned golden). A `v4` bump was rejected — it would break the `v3` drift guards for
  no semantic gain. So the recall-shape comparability signal lives on `bundle_version`: numbers compare only within the
  same `(bundle_version, rubric_version, judge_model_id)` triple, and the 2026-07-12 scalar-`recall` bundle (implicitly
  v1) is never silently diffed against a v2 split bundle. This is why the version key is on the bundle and not, as ADR
  0017 alone would suggest, on `rubric_version`.
- **The trust gate is NOT fixed by this change.** The calibration replay is deliberately left un-fed the precomputed
  binding branches (deferred to Item 005), so the `multi-form` misdetection that drives the 83.3% still lives in the
  replay even though the recall path now handles that leaf deterministically. A reader will ask "why is the gate still
  untrusted when we fixed the mechanism?" — because the fix lands on the recall lane, not the replay lane, on purpose:
  the replay's job is to measure judge quality on a frozen snapshot, and changing its prompt materially would rebase the
  trust measurement (and would then need its own version signal). The empty `REPEATED_BRANCHES: []` the replay prompt
  now carries is a semantic no-op that does not rebase it.
- **Score history is not comparable across the v1→v2 bundle boundary** — the same discipline ADR 0017 records for the
  rubric v2→v3 boundary, now on the bundle shape.

Full design: source plan `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md` (Item 4,
Decisions table, D4/D6); item spec `docs/2026-07-13-parity-recall-fix/items/004-spec.md`;
glossary: `CONTEXT.md` — "Deterministic oracle credit", "Declaration-expansion credit", "Header-evidence credit",
"Binding-branch precompute", "Split recall".

## Amendment (2026-07-13, ship review finding 7 — accepted by design): the `Iterates:` line is an execution contract, and crediting it without inspecting steps is the point

The ship review's adversarial pass observed that the declaration-expansion pre-pass credits an `Iterates:` line
without inspecting the surrounding scenario's steps — a plan could "game" recall by declaring values its steps never
exercise. This is **accepted by design**, not an oversight. Under ADR 0018's byte-pinned grammar semantics an
`Iterates: <dimension-id> = <value>; …` line **is a per-value execution contract**: it is executor-facing, and phase-6
execution expands it into one proof obligation per declared value, so crediting the declaration is crediting exactly
what the grammar means. The judge-only path this pre-pass replaces had the **identical trust model** for prose
scenarios — a scenario titled "sort each metric data type" was credited on its self-report, with no step inspection
either — so the deterministic lane does not weaken the trust model, it makes the same model mechanical and auditable
(every credit carries the verbatim declaration line as evidence). The contract is kept honest on the **authoring**
side, not the scoring side: phase-4c merges may emit an `Iterates:` line ONLY under the steps-identical rule (G2) with
a per-candidate audit trail, and the phase-5a review challenges declarations against their scenarios. (Phase-6's
`scenarioProvesValue` accepts the `Iterates:` entry itself as per-value proof — it enforces that every spine value is
DECLARED somewhere, not that steps execute it; the execution guarantee rests on G2 + 5a alone, stated here so the
bound is not overcounted.) Operator decision D (the deterministic pre-pass) is FIXED. Scoring an arbitrary
third-party plan remains subject to the same honesty assumption as all self-reported scenario prose — the golden
oracle measures coverage claims, and execution-time verification is phase-6's job, in-benchmark and out.
