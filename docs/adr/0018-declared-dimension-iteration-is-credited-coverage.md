# Declared dimension iteration is credited coverage (`Iterates:` grammar + phase-6 validator + rubric-v3 rule 3)

A `qa-plan-orchestrator` scenario MAY declare, as a leading level-3 leaf sibling to the
`Applies to:` line, which [[Coverage spine]] content-dimension values its steps genuinely
iterate: `- Iterates: <dimension-id> = <value>; <value>; …` — one dimension per line, repeatable,
`<dimension-id>` and every `<value>` selected VERBATIM from this run's `coverage_spine.json`
`dimensions[]`. This closes the recall-credit loop end-to-end: the drafter **declares** (phase-4a
mandate), the parser **exposes** (`skills/qa-browser-test/scripts/lib/parseQaPlan.mjs` emits
`iterates: [{dimension, values[]}]`, lenient per ADR 0012), the phase-6 validator **proves**
(`spineCoverageValidator.mjs` per-value proof + off-menu hard-fail), and the golden-oracle judge
**credits** (rubric v3 rule 3 in `benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`,
delivered by item 002 and already merged). The grammar string itself is byte-identical across the
three sites that render it verbatim, pinned against `goldenOracle.md` as the source of truth (see
Consequences below) — the validator proves the declaration's semantics, it does not render the
grammar string.
Closes P1b of `docs/superpowers/specs/2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md`
(§1 P1b, §4, §10 "Recall lane" / "Grammar" / "Enumerate-vs-iterate guard").

## Why a declaration grammar (not per-value enumeration, not pure rubric-credit)

The recall lane is deliberately **hybrid**. Two obvious alternatives were rejected:

- **Full per-value enumeration** — author one scenario per dimension value. Rejected: a
  BCIN-8337-class feature has 30–50 dimension-value rows (ADR 0013), and one scenario each blows
  the priority budget and the golden-oracle size criterion (≤ 60,667 B baseline). The dedup design
  exists precisely to state a behavior once, not N times.
- **Pure rubric-credit** — teach only the judge to credit sampled coverage, with no drafter
  grammar. Rejected: the only existing declaration grammar is `Applies to:` (surface×mode,
  platform legs only — ADR 0012/0015); content dimensions had **no** declaration grammar at all, so
  there was nothing for the judge to credit and nothing for the validator to enforce. Phase-4a
  drafted content dimensions as invisible representative samples; the Scenario Mapping Table
  resolved N value-rows to one scenario that never instructed per-value execution; and the judge,
  blind to any declaration, credited at most the one leaf it could quote. Live consequence:
  recall 8/96.

A sibling `Iterates:` grammar gives one scenario a way to declare "my steps iterate these N
values" — bounded like the `Applies to:` roll-up, creditable by the judge, and provable by the
validator. Where `Applies to:` carries platform legs, `Iterates:` carries content dimensions; the
two together make every spine row declarable.

## Why parser-lenient / validator-strict (extends ADR 0012)

The parser stays lenient: a malformed `Iterates:` leaf (no `=`, empty dimension, zero non-empty
values) degrades to a plain step, never a parse error — so `qa-browser-test` never rejects a plan
authored outside QPO and stays decoupled from QPO run artifacts. All enforcement lives at the two
strict, deterministic points that own the vocabulary:

- **Phase-6 `validateVocabulary`** hard-fails an off-menu `dimension-id` or any off-menu `value`
  (not verbatim in `spine.dimensions`), in the same `failures[]` and at the same severity as an
  off-menu surface/mode tuple. It gains `spine.dimensions` as a third argument.
- **Phase-6 `validateSpineCoverage`** proves a dimension-value row by [[Per-value coverage proof]]
  (below), never by similarity — substring for enumerated evidence, exact membership for iterated.

## Why the validator tightens mapped ⇒ mapped-AND-proven (extends ADR 0013)

ADR 0013's per-value expansion produced one ledger row per dimension value, but the pre-item-003
`validateSpineCoverage` treated a row as covered the moment `mapping[id]` was merely present
(`spineCoverageValidator.mjs:58`) — a bare mapping entry with no live scenario and no per-value
execution passed silently. That is exactly the invisible-sampling hole. The tightening: a
dimension-value row is covered iff a justified disposition, OR its id in the Applies-to blob
(unchanged platform-row shortcut), OR the Scenario Mapping Table resolves it to a title matching a
**live scenario exactly** *and* that scenario **enumerates** the value (verbatim substring in title
or a step) or **iterates** it (an `iterates` entry with matching `dimension` whose `values` include
it exactly). Interaction rows (`spine.interactions[].id`, no per-value semantics) keep the
mapping-presence rule.

This is a deliberate breaking enforcement change: previously-green bare-sampling fixtures turn red
and must gain an enumerating/iterating scenario or a justified disposition. That is the P1b fix.

## The trade-off this records — enumerate vs iterate

For each spine dimension the drafter must choose exactly one of enumerate / iterate / disposition
(the [[Dimension iteration mandate]]). Iterate is always cheaper (one scenario, one line) and the
oracle credits declared members — so a dimension with genuine **per-value behavioral differences**
that is lazily collapsed onto a single `Iterates:` line is invisible to the recall metric while
looking covered. There is no mechanical way to tell "behavior is uniform across values" (iterate is
correct) from "behavior differs per value" (enumerate is required) without reading the design
evidence. The backstop is therefore human judgment at the existing gate: the [[Enumerate-vs-iterate
guard]] — one phase-5a reviewer rubric line that challenges an `Iterates:` declaration on a
dimension whose spine `rationale`/design evidence shows per-value differences, demanding enumeration
or a written justification. Not a validator gate — the reviewer is the layer that reads the
evidence.

## Consequences

- **One grammar string, three rendering sites, zero drift tolerance.** The literal
  `- Iterates: <dimension-id> = <value>; <value>; …` (trailing `…` is U+2026) is byte-identical
  across the phase-4a drafting mandate (`phase4a.mjs`), the phase-4a/6 reference contract
  (`phase4a-contract.md`), and the phase-4b preservation clause (`phase4b.mjs`) — each pinned by
  `phase4Contract.matrix.test.mjs`'s `canonicalGrammarLine()` helper, which extracts the line from
  rubric v3 rule 3 in `goldenOracle.md` (the merged source of truth, item 002/ADR 0017) at runtime
  and asserts `toContain` against the other three, rather than checking a retyped literal. A drift
  between what the drafter/parser produces and what the judge credits would silently break the
  recall-credit loop. The phase-6 validator (`spineCoverageValidator.mjs`) is NOT one of these
  sites and carries no byte-identity guarantee: its off-menu failure messages (`off-menu Iterates
  dimension: ...`, `off-menu Iterates value: ...`) are terse fragments that never embed the literal
  grammar string, so there is nothing there for a byte-identity test to pin. `review-rubric-phase6.md`
  similarly names the Iterates hard-fail in prose without rendering the grammar verbatim.
- **`;` is unrepresentable in a value.** The semicolon separates values, so a spine dimension value
  containing `;` cannot be declared. The [[Spine `;`-in-value lint]] rejects it at phase 2.5
  (`validateSpineShape`, reused by refine) — visible before any drafting consumes the spine, never a
  silent downstream corruption.
- **`iterates` is additive.** It is a new, always-present (possibly empty) scenario field; it does
  not change `matrix`, steps, `rawText`, or any existing consumer.
- **Executor-side per-value expansion is out of scope.** The parser exposes the structured field;
  expanding one `Iterates:` scenario into per-value executions in `qa-browser-test` is a documented
  consumer responsibility, not implemented here (origin §2 non-goal).
- **No rubric / oracle changes here.** Rubric v3 rule 3 and the golden-oracle crediting/replay were
  delivered by item 002 (ADR 0017) and are already merged; this item only guarantees its grammar
  matches rule 3 byte-for-byte.
- **No BCIN-8337 hard-coding.** The mechanism is keyed to the spine `dimensions[]` schema — zero
  specific dimension id or value in any code path. BCIN-8337 is the calibration/acceptance fixture
  only.
- **Benchmark baselines assume this shape.** Golden-oracle recall is now scored against declared +
  proven per-value granularity; changing the grammar or the proof rule later invalidates score
  history.

Full design: `docs/superpowers/specs/2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md` §1 P1b, §4, §7, §8, §10;
item spec: `docs/2026-07-12-oracle-recall-refine-gate/items/003-spec.md`;
builds on: ADR 0012 (parser-lenient / validator-strict), ADR 0013 (coverage-spine per-value expansion), ADR 0017 (rubric v3 + calibration pinning);
glossary: `CONTEXT.md` — "`Iterates:` declaration", "Dimension iteration mandate", "Per-value coverage proof", "Enumerate-vs-iterate guard", "Spine `;`-in-value lint".
