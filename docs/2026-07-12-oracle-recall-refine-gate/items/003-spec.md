# Item 003 — `Iterates:` dimension-declaration grammar chain

- **Run:** `oracle-recall-refine-gate` (`docs/2026-07-12-oracle-recall-refine-gate/`)
- **Source:** MASTER-SPEC.md §"003 — `Iterates:` dimension-declaration grammar chain"; origin design
  `docs/superpowers/specs/2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md`
  §1 P1b, §4 (grammar + drafting mandate + parser + validator), §6 (spine `;` lint at phase 2.5),
  §7 (testing), §10 (decisions "Grammar", "Path rule", "Enumerate-vs-iterate guard").
- **Settled upstream (do NOT reopen):** origin §10 decisions are operator-approved intent — the
  hybrid recall lane (declaration grammar + rubric credit), the exact grammar shape, and the
  drafter-judgment + phase-5a-reviewer enumerate-vs-iterate guard. This spec pins item-level
  "done" against the real code; it does not relitigate the design.
- **Judge half already merged (item 002).** Rubric v3 rule 3
  (`benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`) already embeds both declaration
  grammars verbatim and credits declared members whose steps iterate. This item delivers the
  drafter / parser / validator halves that rule 3 credits — it does NOT touch the rubric or oracle.

## Goal

Close the loop that makes per-value coverage a scenario **genuinely instructs** declarable,
enforceable, and (already) creditable end-to-end, for the content dimensions the spine surfaces
(`coverage_spine.json.dimensions[]`, ADR 0013). Today the only declaration grammar is
`- Applies to: <token>/<mode>; …` (surface×mode); content dimensions have **no** declaration
grammar, so phase 4a drafts them as invisible representative samples, the Scenario Mapping Table
resolves N value-rows to one scenario that never instructs per-value execution, and recall
collapses (live: 8/96). This item adds a sibling declaration grammar
`- Iterates: <dimension-id> = <value>; <value>; …` — one dimension per line, repeatable,
semicolon-separated, every `<dimension-id>` and `<value>` selected VERBATIM from this run's
spine `dimensions[]` — and wires it through: (a) the qa-browser-test **parser** recognizes it
leniently and exposes it as structured data; (b) the phase-4a **drafting mandate** forces every
spine dimension into exactly one of enumerate / iterate / disposition, making bare sampling a
contract violation; (c) the phase-6 **validator** proves each value row per-value and hard-fails
off-menu dimension-ids/values; (d) the phase-2.5 **spine lint** rejects a dimension value
containing `;` (unrepresentable in the grammar) before drafting consumes it; (e) the phase-5a
**reviewer guard** challenges a lazily-collapsed `Iterates:` on a dimension with per-value
behavioral differences. The grammar is byte-for-byte the one rubric v3 rule 3 embeds.

## Background — the exact code today (why these ACs)

- **Parser** `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`: `APPLIES_TO_RE =
  /^Applies to:\s*/` at **:53**. The scenario-title branch (**:125–163**) treats a single leading
  level-3 leaf matching `APPLIES_TO_RE` as the surface×mode matrix (`parseMatrixLine`, **:57–67**),
  advances `stepStart` past it, then `parseSteps` from `stepStart`. Each scenario object carries
  `matrix: [{surface, mode}]` (**:154–163**); there is no `iterates` field. Lenient per ADR 0012:
  a non-`Applies to:` first leaf is just a step.
- **Validator** `skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs`:
  `validateVocabulary(scenarios, platformMatrix)` (**:6**) checks each `scen.matrix` `(surface,
  mode)` tuple against the `platform_matrix` menu (off-menu token / illegal mode → failure). There
  is no Iterates vocabulary check. `validateSpineCoverage(spine, scenarios, ledgerMappingTable)`
  (**:47**) builds `rowIds` from `spine.dimensions[].values[]` as `${d.id}:${v}` plus interaction
  ids (**:53–56**), then treats a row as covered when **`mapping[id]` is merely present** (**:58**),
  or disposed (**:59**), or its id appears in the Applies-to blob (**:60**). A bare mapping entry —
  no live scenario, no per-value proof — currently passes; this is exactly the invisible-sampling
  hole P1b describes.
- **Same-parser chain (why the validator can consume `iterates`):** `runPhase.mjs` imports
  qa-browser-test's `parseQaPlan` (**:98**) and at **:1547** parses the phase-6 draft into
  `parsedScenarios`, feeding them to `validateSpineCoverage` / `validateVocabulary` via
  `buildSpineValidationChecks` (**:1521–1526**, called at **:1589**). So the parser field the
  drafter authors is the same object the validator proves — one grammar, one parser.
- **Mapping table** `buildLedgerMappingTable` (`runPhase.mjs:1178`) → `{ spine-row-id: scenario
  title }`. `toLedgerCandidate` (**:1159**) pins `knowledge_pack_row_id` to EXACTLY the spine row
  id `${d.id}:${v}`; the value is the scenario title (placeholder = the id itself until the
  phase-3 agent replaces it). This is the "Scenario Mapping Table resolves the row to a live
  scenario title" the origin per-value proof references.
- **Spine lint host** `validateSpineShape` (`runPhase2_5.mjs:97`) is the structural gate on the
  resolver's `coverage_spine.json`; a non-empty `errors[]` throws `PHASE_2_5_INVALID_SPINE`
  (**:42–44**) before phase 3/4 consume the spine. It is exported and reused by `refine.mjs`
  (**:17, :512**), so a lint added here also guards the refine re-resolution leg. It does **not**
  currently inspect dimension `values[]` content.
- **Phase-4a drafting** `phaseDescriptions/phase4a.mjs` has a `## Surface×mode matrix (mandatory)`
  block (**:139–143**) with the Applies-to grammar + ROLL-UP BAN; there is no dimension-iteration
  block. `references/phase4a-contract.md` has a `## Surface×mode Matrix and Roll-Up Ban` section
  and a `## Forbidden Structure` list; no dimension-iteration entry.
- **Phase-4b preservation** `phaseDescriptions/phase4b.mjs` `## Surface×mode matrix (mandatory)`
  (**:26–28**) instructs preserving every scenario's `- Applies to:` line VERBATIM while grouping;
  no Iterates clause.
- **Phase-5a rubric** `references/review-rubric-phase5a.md` has audit sections + a Coverage
  Completeness Lens Audit; no enumerate-vs-iterate check line.
- **Phase-6 rubric** `references/review-rubric-phase6.md` `## Off-Menu Vocabulary — Case A vs
  Case B` documents the vocabulary hard-fail semantics the validator feeds; it names only
  `Applies to:` `(token, mode)` pairs today.
- **Grammar authority (already merged):** `goldenOracle.md` rule 3 embeds, verbatim,
  `- Iterates: <dimension-id> = <value>; <value>; …`. The parser/validator/drafting grammar in
  this item MUST match that string byte-for-byte.

## Acceptance criteria (each independently verifiable)

### Parser (`skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`)

1. **Recognizer added, symmetric with Applies-to.** A module constant `ITERATES_RE =
   /^Iterates:\s*/` exists alongside `APPLIES_TO_RE`. On a scenario, after the optional leading
   `Applies to:` leaf is consumed, the parser consumes a **contiguous run of leading level-3
   leaves** each matching `ITERATES_RE` (before the atomic action chain), in addition to — not
   instead of — the existing Applies-to handling. A scenario may carry an `Iterates:` line with or
   without a preceding `Applies to:` line. (Test: a scenario whose first leaf is `Iterates:` and
   one whose first leaf is `Applies to:` then `Iterates:` both parse their declaration lines out of
   the step list.)
2. **Emits `iterates: [{dimension, values[]}]`.** Every scenario object gains an `iterates` array
   (empty `[]` when none), symmetric with `matrix`. Each recognized line parses to
   `{ dimension: <trimmed left of first `=`>, values: [<`;`-split, trimmed, non-empty>] }`. The
   split is on the **first** `=` (dimension ids never contain `=`) and on `;` for values; inner
   characters (parentheses, spaces, `/`) are preserved verbatim. (Test: `- Iterates:
   column-axis-sortable-object-type = Metric (new capability); Attribute; Consolidation` →
   `{ dimension: 'column-axis-sortable-object-type', values: ['Metric (new capability)',
   'Attribute', 'Consolidation'] }`.)
3. **Malformed falls through as a plain step (lenient, ADR 0012).** A leaf matching `ITERATES_RE`
   whose body has no `=`, an empty dimension, or zero non-empty values is NOT emitted into
   `iterates`; parsing stops consuming declaration lines at that leaf and it is handed to
   `parseSteps` as an ordinary step action. (Test: `- Iterates: no-equals-sign-here` yields
   `iterates: []` and appears as a step, not a declaration.)
4. **Parser case matrix — all six shapes covered by unit tests:**
   - **absent** — scenario with neither declaration line → `iterates: []`, all leaves are steps;
   - **single** — one `Iterates:` line, N values → one entry;
   - **multiple** — two+ `Iterates:` lines on one scenario (repeatable) → one entry per line, order
     preserved;
   - **subset** — a line declaring 3 of a dimension's 4 spine values parses all 3 (subset is legal
     at parse time; totality is the validator's job);
   - **malformed** — per AC 3;
   - **parens+spaces** — a value like `Metric (new capability)` and a dimension id with internal
     hyphens survive verbatim (per AC 2).
5. **Header comment + non-goal note.** The parser's file-header comment block documents the
   `iterates` field alongside `matrix`, and carries a one-line note that **executor-side per-value
   expansion** (expanding one `Iterates:` scenario into per-value executions) is a documented
   consumer responsibility, NOT implemented in the parser (see Non-goals).

### Drafting mandate (`phaseDescriptions/phase4a.mjs` + `references/phase4a-contract.md`)

6. **`## Dimension iteration` block, sibling to Surface×mode.** `buildPhase4aDescription` gains a
   dimension-iteration block adjacent to the Surface×mode matrix block. It states the grammar
   VERBATIM: `- Iterates: <dimension-id> = <value>; <value>; …` — one dimension per line,
   repeatable, every `<dimension-id>` and `<value>` selected VERBATIM from this run's
   `coverage_spine.json` `dimensions[]` (`{id, values[]}`), never invented — mirroring the
   Applies-to vocabulary-authority rule. When `coverage_spine.json` does not yet exist for the run,
   the drafter omits `Iterates:` lines rather than fabricating dimension-shaped tokens (parity with
   the Applies-to fallback).
7. **Enumerate | iterate | disposition — exactly one per spine dimension.** The block mandates that
   for every spine dimension the draft does exactly one of: **enumerate** (per-value scenarios when
   behavior materially differs), **iterate** (one scenario carrying an `Iterates:` line whose steps
   instruct executing each declared value — e.g. a "for each declared value" step), or
   **disposition** (a justified `unconfirmed` / `out-of-scope` / `deferred: below-budget` ledger
   row). (Grep the block text for all three dispositions and the "for each declared value" step
   requirement.)
8. **Bare sampling is a contract violation; prose roll-up is banned.** The block states that bare
   representative sampling — steps exercising one value while the mapping table claims the row —
   is a contract violation, and extends the roll-up ban: an `Iterates:` line IS the iteration
   mechanism, so prose like "repeat for all data types" / "for every object type" **without** an
   `Iterates:` declaration line is banned (parallel to the Applies-to prose-roll-up ban). The
   `references/phase4a-contract.md` `## Forbidden Structure` list gains a matching entry, and a
   `## Dimension Iteration` section documents the grammar + the enumerate/iterate/disposition
   choice.
9. **Grammar byte-matches rubric v3 rule 3.** The `Iterates:` grammar string authored into
   `phase4a.mjs`, `phase4a-contract.md`, and the validator failure/help text is byte-for-byte the
   string embedded in `goldenOracle.md` rule 3: `- Iterates: <dimension-id> = <value>; <value>;
   …`. (Test/grep: the literal `- Iterates: <dimension-id> = <value>` substring appears in the
   rubric AND in the drafting mandate.)

### Phase-4b preservation (`phaseDescriptions/phase4b.mjs`)

10. **Iterates lines preserved verbatim while grouping.** The phase-4b Surface×mode preservation
    block is extended (or gains a sibling clause) instructing that every scenario's `- Iterates:`
    declaration line(s) are preserved VERBATIM during canonical-layer grouping — never rewritten,
    dropped, merged into prose, or folded into another scenario — exactly as the `- Applies to:`
    line already is. (Grep phase4b.mjs for an `Iterates:` preservation clause.)

### Validator (`skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs`)

11. **`validateSpineCoverage` per-value proof for dimension-value rows.** A dimension-value row
    `${d.id}:${v}` is covered **iff** one of: (a) it has a justified disposition; (b) its id is
    named verbatim in the Applies-to blob (unchanged platform-row shortcut); or (c) the Scenario
    Mapping Table resolves it to a title that matches a **live scenario exactly** (`scenario.title
    === mapping[id]`) AND that scenario **proves the value** — either *enumerated* (the value `v`
    appears as a substring in the scenario's title or any step action/expected) or *iterated* (the
    scenario has an `iterates` entry with `dimension === d.id` whose `values` include `v` exactly).
    Otherwise the row fails. (Tests: an iterated row → accepted; a disposition row → accepted; a
    mapped-but-undeclared row — `mapping[id]` present but no live scenario proves `v` — → rejected
    with a distinct message, e.g. `mapped to scenario "<title>" but that scenario neither names nor
    iterates value <v>`.)
12. **Interaction-row behavior unchanged.** Interaction rows (`spine.interactions[].id`, which have
    no per-value semantics) keep the existing "`mapping[id]` present ⇒ covered" rule; the per-value
    proof applies only to dimension-value rows. (Test: an interaction row mapped by id still passes
    without an `iterates`/enumeration proof.)
13. **`validateVocabulary` off-menu Iterates hard-fail (symmetric).** `validateVocabulary` is
    extended to also receive the spine dimensions menu (`spine.dimensions`, e.g. via a third
    parameter, with the `runPhase.mjs:1524` call site updated to pass it). For each scenario
    `iterates` entry, a `dimension` not present as a `spine.dimensions[].id`, OR any `value` not
    verbatim in that dimension's `values[]`, is a **hard failure** in the same `failures[]` list
    and with the same severity as an off-menu surface/mode tuple. (Tests: off-menu dimension id →
    fail; on-menu dimension but off-menu value → fail; fully on-menu → ok.)

### Spine resolver-output lint (`runPhase2_5.mjs` `validateSpineShape`)

14. **`;`-in-dimension-value rejected at phase 2.5.** `validateSpineShape` gains a check that pushes
    an error for any `spine.dimensions[].values[]` entry containing a `;` character (unrepresentable
    in the semicolon-separated `Iterates:` grammar). The error names the dimension id and the
    offending value. Because a non-empty `errors[]` throws `PHASE_2_5_INVALID_SPINE` (runPhase2_5.mjs
    :42–44) **before** phase 3/4 consume the spine, a `;`-bearing value fails the run visibly at
    phase 2.5, not silently downstream. The check reuses the existing exported function, so
    `refine.mjs`'s re-resolution leg (`:512`) inherits it. (Tests: a spine with a `;` value → `ok:
    false` with a dimension-named error; a clean spine → unchanged `ok: true`.)

### Phase-5a enumerate-vs-iterate guard (`references/review-rubric-phase5a.md`)

15. **One reviewer check line.** The phase-5a rubric gains exactly one enumerate-vs-iterate guard
    check line: *challenge any `Iterates:` declaration on a dimension whose spine `rationale` /
    design evidence shows per-value behavioral differences; the reviewer demands enumeration or a
    written justification.* It is human-judgment guidance (the reviewer is the layer that reads the
    evidence), not a mechanical validator gate. (Grep the rubric for the guard line naming
    `Iterates:` and "per-value behavioral differences".)

### Docs (owned by this item's grill + doc-sync)

16. **ADR + reference/glossary sync.** A new ADR (next number **0018**), "declared dimension
    iteration is credited coverage (grammar + validator + rubric)", is added under `docs/adr/`;
    `references/phase4a-contract.md` (per AC 8) and `references/review-rubric-phase6.md`
    (Off-Menu Vocabulary section names the `Iterates:` dimension-id/value hard-fail alongside the
    `(token, mode)` case) are updated; and a CONTEXT.md glossary entry for the `Iterates:` grammar /
    declared-dimension-iteration term is added. (These are grill/doc-sync deliverables per
    MASTER-SPEC §"Docs + ADRs"; listed here so the item's done-definition includes them.)

### Tests (origin §7)

17. **Unit coverage present and green.** `parseQaPlan` `Iterates:` cases (absent / single /
    multiple / subset / malformed / parens+spaces) per AC 4; `validateSpineCoverage` per-value proof
    (iterated accepted / mapped-but-undeclared rejected / disposition accepted) per AC 11–12;
    `validateVocabulary` off-menu dimension-id + off-menu value hard fail per AC 13; `validateSpineShape`
    `;`-value rejection per AC 14. Pure, no mocks. Plus the origin fixture: a synthetic plan with a
    bare-sampled dimension fails phase 6, and a phase-4a-shaped plan that resolves every spine
    dimension to enumerate/iterate/disposition passes.

## Non-goals

- **No executor-side per-value expansion.** qa-browser-test's `runExecution` / test-planner are NOT
  changed to expand one `Iterates:` scenario into per-value executions. The parser exposes the
  structured `iterates` field and the behavior is documented for consumers (AC 5), but execution-side
  iteration is a downstream doc note only — origin §2 explicitly scopes this out ("changing
  qa-browser-test executor behavior beyond parsing … is a doc note").
- **No rubric / oracle changes.** Rubric v3 rule 3 and the golden-oracle crediting/replay were
  delivered by item 002 and are already merged. This item does not edit `goldenOracle.md`,
  `goldenOracle.mjs`, or any `goldens/` fixture; it only ensures its grammar matches rule 3 byte-for-byte.
- **No spine evidence-source extension.** Golden leaves whose dimension the spine never surfaced
  (e.g. the metric-data-type matrix, ~20 BCIN-8337 leaves) remain a spine-evidence gap owned by the
  parent design's §8.1 feedback loop. This item enforces crediting for dimensions the spine **does**
  surface; it does not gather more spine evidence.
- **No new content dimensions / no BCIN-8337 fixtures baked into code.** The mechanism is keyed to
  the spine schema, never to any specific dimension id or value.

## Constraints (GENERIC — keyed to the spine dimensions schema)

- **Vocabulary authority mirrors Applies-to.** Every `<dimension-id>` and `<value>` is selected
  VERBATIM from this run's `coverage_spine.json` `dimensions[]` — the drafter SELECTS from the
  per-run menu, never invents. Off-menu is a hard fail, exactly as off-menu surface/mode tuples are.
  There is zero `BCIN-8337` string, zero specific dimension id, and zero specific value in any code
  path — the parser is schema-shaped, the validators read `spine.dimensions`, the lint iterates
  `values[]`. BCIN-8337 is the calibration/acceptance fixture only.
- **Parser lenient / validator strict (ADR 0012).** The parser never rejects: a malformed or
  off-menu `Iterates:` line degrades to a plain step. All enforcement — off-menu vocabulary,
  per-value proof, `;`-in-value — lives in the phase-6 validator and the phase-2.5 lint, which are
  strict and deterministic (substring / exact-membership, never similarity).
- **One grammar, one parser, one string.** The `Iterates:` grammar string is byte-identical across
  rubric v3 rule 3 (already merged), the phase-4a mandate, the phase-4a/6 contracts, and the
  validator help text. The scenario object the drafter authors is the same `parseQaPlan` object the
  phase-6 validator proves (`runPhase.mjs:98,1547`) — no second parser, no drift.
- **Additive schema.** `iterates` is a new, always-present (possibly empty) field on the scenario
  object; adding it does not change `matrix`, steps, `rawText`, or any existing consumer. The
  validator tightening (mapped ⇒ mapped-AND-proven) is a deliberate enforcement change and will turn
  previously-green bare-sampling fixtures red — that is the P1b fix, and affected fixtures gain an
  enumerating/iterating scenario or a justified disposition.

## Open questions resolved during brainstorming (with rationale)

- **Does the parser require `Applies to:` before `Iterates:`, or accept `Iterates:` alone?** →
  **Accept `Iterates:` in any leading declaration position, with or without a preceding
  `Applies to:`.** Rationale: a content dimension can be iterated on a scenario that declares no
  surface matrix; requiring Applies-to first would make lone-Iterates scenarios silently lose their
  declaration. The recognizer consumes the optional single Applies-to leaf (unchanged) then a
  contiguous run of `Iterates:` leaves; the first non-declaration leaf starts the steps. This is a
  strict superset of today's behavior (AC 1).
- **Where does the off-menu Iterates check live — `validateVocabulary` or `validateSpineCoverage`?**
  → **`validateVocabulary`.** Rationale: origin §4 says it "extends symmetrically … same as
  off-menu surface/mode tuples," and `validateVocabulary` is already the tuple-membership authority.
  It needs the dimensions menu, so its signature gains a third parameter fed from `spine.dimensions`
  at the `runPhase.mjs:1524` call site (AC 13). Keeping coverage-proof (spineCoverage) and
  vocabulary-membership (vocabulary) separated preserves the existing division of labor.
- **What counts as "the scenario names the value" (enumerated proof)?** → **A verbatim substring
  match of the spine value `v` in the scenario title or any step's action/expected text.** Rationale:
  values are verbatim from the spine (vocabulary authority), so a deterministic substring test — no
  similarity, per ADR 0012 — is the right strict rule; it matches how the judge quotes enumerated
  evidence. Iterated proof is the exact-membership `iterates` check.
- **Does a mapped-but-undeclared row get a second chance at a disposition?** → **Yes.** Rationale:
  origin says the row "needs a justified disposition" when the mapping doesn't prove it, so the
  validator order is: disposed OR applies-to-named OR (mapped-AND-proven) ⇒ covered, else fail. A
  disposition still rescues a row the mapping fails to prove (AC 11).
- **Where does the `;`-in-value lint go — a new validator or `validateSpineShape`?** →
  **`validateSpineShape` (runPhase2_5.mjs).** Rationale: it is the existing structural gate on
  resolver output, already throwing `PHASE_2_5_INVALID_SPINE` before drafting consumes the spine
  (origin §6: "resolver-output lint failure at phase 2.5, visible, before any drafting consumes
  it"), and it is already exported + reused by refine, so one edit covers both the pipeline and the
  refine re-resolution leg (AC 14).
- **Which ADR number?** → **0018.** Rationale: item 001 created ADR 0016 (refine UX gate), item 002
  created ADR 0017 (calibration pinning); 0018 is the next free number for "declared dimension
  iteration is credited coverage" (AC 16).
- **Do phase-4b or the executor need any `iterates` logic beyond preservation?** → **No — phase-4b
  preserves verbatim (AC 10); the executor is untouched (Non-goals).** Rationale: phase-4b only
  regroups into canonical layers, so it must not mutate declaration lines; executor per-value
  expansion is the documented downstream non-goal.

## No unresolved open questions

Every decision this item touches is settled by MASTER-SPEC + origin §4/§6/§7/§10 + the real code.
The parser recognizer, the validator proof shape, the lint host, the mandate wording, the guard
line, and the ADR number are all pinned above; the exact test fixture values and prose wording are
authoring details whose *shapes* are fully specified by AC 4, 11, 13, 14, and 17. Nothing was left
unresolved.

## Resolved decisions

Grill (subagent: opus, 2026-07-12) — hardened this spec against the domain model and the real code
at HEAD before the plan phase. Verdict: **PASS**. No line required correction: every code
cross-reference in "Background — the exact code today" was verified against HEAD and is accurate
(`parseQaPlan.mjs` `APPLIES_TO_RE` :53, matrix branch :57–67 / :125–163; `spineCoverageValidator.mjs`
`validateVocabulary` :6, `validateSpineCoverage` :47, rowIds :53–56, cover checks :58–60;
`runPhase.mjs` parseQaPlan import :98, phase-6 parse :1547, `buildSpineValidationChecks` :1521–1526
called :1589, `validateVocabulary` call site :1524, `buildLedgerMappingTable` :1178, `toLedgerCandidate`
:1159 pinning `knowledge_pack_row_id = row.id` :1162; `runPhase2_5.mjs` `validateSpineShape` :97, throw
:43–44; `refine.mjs` import :17, reuse :512; `phase4a.mjs` Surface×mode block :139–143; `phase4b.mjs`
preserve block :26–28). No strike-throughs — nothing in the spec was wrong.

- **Q1 — Does the spec's `Iterates:` grammar match rubric v3 rule 3 byte-for-byte?** →
  **YES, byte-identical.** Verified by hexdump: all three occurrences in this spec and the merged
  `goldenOracle.md` rule 3 (line 51) render the identical byte sequence
  `2d 20 49 74 65 72 61 74 65 73 3a 20 3c 64 69 6d 65 6e 73 69 6f 6e 2d 69 64 3e 20 3d 20 3c 76 61 6c 75 65 3e 3b 20 3c 76 61 6c 75 65 3e 3b 20 e2 80 a6`
  = `- Iterates: <dimension-id> = <value>; <value>; ` + U+2026 (`e2 80 a6`). The origin design §4 (line
  166) matches too. This is the load-bearing check: a mismatch would silently break the recall-credit
  loop. It passes. The One-grammar-one-string constraint (spec §Constraints) is the standing invariant;
  ADR 0018's Consequences pin a grep test to keep the five sites from drifting.
- **Q2 — Does anything contradict origin §10's SETTLED decisions (grammar shape, path rule,
  enumerate-vs-iterate guard)?** → **No contradiction.** Grammar shape: byte-match confirmed (Q1). Path
  rule: rubric rule 2, owned by item 002 — this item does not touch it. Enumerate-vs-iterate guard: AC 15
  is exactly the §10 "drafter judgment + one phase-5a reviewer rubric check line," human-judgment not a
  mechanical gate. All three §10 rows are honored, not reopened.
- **Q3 — Validator tightening: does AC 11 correctly close the placeholder-passes hole?** → **Yes.**
  `buildLedgerMappingTable` seeds `mapping[id]` = the spine row id itself as a placeholder title until the
  phase-3 agent replaces it (`runPhase.mjs:1159–1183`). The pre-item check `if (mapping[id]) continue`
  (`spineCoverageValidator.mjs:58`) counts that placeholder as covered — the invisible-sampling hole. AC 11
  clause (c)'s `scenario.title === mapping[id]` requires a **real** scenario whose title matches, so a
  placeholder (id-as-title, no such scenario) no longer passes, and the mapped scenario must additionally
  enumerate or iterate the value. Correct closure. Clauses (a) disposition and (b) Applies-to blob are
  preserved unchanged (matching current lines :59–60), so the validator order is disposed OR
  applies-to-named OR mapped-AND-proven ⇒ covered — a superset-safe tightening, not a rewrite.
- **Q4 — `validateVocabulary` third-parameter signature and call site.** → **Confirmed.** Current
  signature `validateVocabulary(scenarios, platformMatrix)` (`spineCoverageValidator.mjs:6`); the sole
  production call passes `spine.platform_matrix` at `runPhase.mjs:1524`. AC 13's third parameter is fed
  `spine.dimensions` at that exact call site. No other call site to update.
- **Q5 — Enumerated-proof substring: is the false-positive risk acceptable?** → **Yes, accepted
  trade-off.** A verbatim substring match of value `v` in a scenario title/step could in principle credit an
  incidental mention. Accepted because (i) values are verbatim-from-spine vocabulary, not arbitrary English,
  so incidental collisions are rare; (ii) a deterministic substring test is the anti-fuzzy rule ADR 0012
  mandates and mirrors how the judge quotes enumerated evidence; and (iii) the [[Enumerate-vs-iterate
  guard]] (AC 15) backstops the opposite, higher-value failure — lazy iteration on a per-value-differing
  dimension. Looser-but-deterministic beats similarity here.
- **Q6 — Lint host for `;`-in-value.** → **`validateSpineShape` (`runPhase2_5.mjs:97`), confirmed.** It is
  the existing structural gate that throws `PHASE_2_5_INVALID_SPINE` (:43–44) before phase 3/4 consume the
  spine, and it is already exported and reused by `refine.mjs` (:17, :512), so one edit covers both the
  pipeline and the refine re-resolution leg (AC 14). No new validator needed.
- **Q7 — CONTEXT.md "Coverage spine" glossary said "resolves to a live scenario title exactly" while the
  code did mapping-presence-only — which is right?** → **The glossary was aspirational (ahead of the code);
  item 003 reconciles them.** The parent structural-coverage design described the strict intent, but the
  shipped `validateSpineCoverage` only checked `mapping[id]` presence. Item 003's AC 11 makes the code
  enforce "live scenario exactly" AND adds per-value proof. Resolution: the "Coverage spine" entry is
  updated to name [[Per-value coverage proof]]; this is a doc-vs-code gap this item closes, not a spec
  error.
- **Q8 — Does the new ADR clear the three-of-three bar?** → **Yes; ADR 0018 written.** (1) Hard to reverse
  — plans author `Iterates:` lines, the validator tightening turns previously-green fixtures red, and the
  benchmark baselines assume the declared+proven granularity, so reversal invalidates score history and
  rewrites plans. (2) Surprising without context — a future reader finds one grammar string forced
  byte-identical across five files, a "declaration IS coverage but only if steps iterate" refusal-half, and
  a validator that credits an iterated-but-not-enumerated value. (3) Real trade-off — enumerate-vs-iterate,
  and the hybrid recall lane (rejected full enumeration + rejected pure rubric-credit). Title: "Declared
  dimension iteration is credited coverage (`Iterates:` grammar + phase-6 validator + rubric-v3 rule 3)."

### Docs synced by this grill

- **ADR** `docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md` (new) — grammar +
  parser-lenient/validator-strict tightening + enumerate-vs-iterate trade-off; builds on ADR 0012/0013/0017.
- **CONTEXT.md** — added `### Dimension iteration (Iterates grammar)` with five terms
  (`Iterates:` declaration, Dimension iteration mandate, Per-value coverage proof, Enumerate-vs-iterate
  guard, Spine `;`-in-value lint); extended the "Coverage spine" validator sentence to name the per-value
  proof; cross-linked to ADR 0012/0013/0018 and the rubric-v3 [[Declaration-credit rule]].
- `references/phase4a-contract.md` (AC 8) and `references/review-rubric-phase6.md` (AC 16, Off-Menu
  Vocabulary names the `Iterates:` dimension-id/value hard-fail) remain **implementation deliverables** of
  this item's ACs — the plan/implement phase authors them; this grill records the ADR + glossary only.
