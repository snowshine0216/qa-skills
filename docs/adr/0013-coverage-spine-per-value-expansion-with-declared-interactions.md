# Coverage spine expands per dimension value plus declared interactions — never combinatorially

The phase-2.5 coverage spine (`coverage_spine.json`) expands into coverage-ledger rows as
**one row per dimension value** (10 metric data types → 10 rows) **plus one row per
explicitly declared interaction** — the spine schema carries an `interactions` array naming
known couplings (e.g. subtotal×hierarchy, sort×outline-mode) sourced the same way as
dimensions (legacy capability matrix, sibling plans, interrogation taxonomy). Pairwise
coverage and full cross-products are rejected. Spine rows become ledger rows in phase 3; the
phase-6 spine-coverage validator proves each row covered **deterministically**: the ledger's
Scenario Mapping Table resolves it to a live scenario title exactly, or — for
platform-dimension rows — some scenario's `Applies to:` line contains the surface/mode token
verbatim, or the row carries a justified `unconfirmed` / `out-of-scope` /
`deferred: below-budget` disposition.

## Why not pairwise (the textbook answer) or full cross-product

For BCIN-8337's six dimensions, all-pairs still yields 100+ rows and a full cross-product
yields thousands — either drowns the ledger, makes the "every spine row maps to ≥1 scenario"
validator meaningless (most rows would be budget-cut), and turns the priority budget into a
fiction. Decisively: the golden xmind — the human oracle the benchmark scores against — does
not organize as all-pairs. A senior QA branches per dimension and names specific couplings
worth testing; generating a structure the oracle doesn't have means benchmarking one shape
against another. Per-value + declared interactions is bounded (~30–50 rows for a
BCIN-8337-class feature) and matches how the golden actually branches.

## Why declared interactions (not per-value only)

The exact bug class matrices exist for — coupled dimensions (subtotal behavior differing
inside a hierarchy) — has no auditable row under per-value-only expansion; it would ride on
drafting-agent judgment, which is the silent-gap failure mode this design eliminates.
Declaring interactions in the spine makes each named coupling a visible, auditable ledger row
while keeping the undeclared combinatorial space explicitly out of contract.

## Consequences

- **Interaction coverage is only as good as the spine's declarations.** A coupling nobody
  declares gets no row. Feature-specific couplings (e.g. subtotal×hierarchy) are the spine
  resolver's job to declare from evidence — deliberately NOT baked into the interrogation
  taxonomy, whose axes stay product-agnostic. Mitigations: the taxonomy's general axes
  (structure permutations, settings & persistence) prompt the resolver toward the dimensions
  couplings arise from, and the benchmark's spine-dimension recall metric surfaces missed
  golden branches as the calibration signal (spec §8.1).
- **The ledger stays readable and the budget stays meaningful.** Row count grows linearly
  with dimension values, not geometrically with dimension count.
- **Benchmark baselines assume this shape.** Golden-oracle recall is scored against
  per-value/interaction granularity; switching expansion later invalidates score history.
- **Unevidenced rows are still emitted** — as `unconfirmed`, surfacing in the plan's
  Assumptions section as named coverage decisions rather than silently omitted.

Full design: `docs/superpowers/specs/2026-07-10-qa-plan-orchestrator-structural-coverage-design.md` §2, §4;
glossary: `CONTEXT.md` — "Coverage spine", "Interrogation taxonomy", "Budget-cut disposition".
