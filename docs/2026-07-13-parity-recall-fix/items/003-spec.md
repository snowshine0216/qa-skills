# Item 003 — Pipeline inversion: exhaustive 4a → new 4c compress → budget as diagnostic

Run: `parity-recall-fix` · Source plan: `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md` (Item 3)
Depends on: Item 001 + Item 002 (both MERGED into `autodev/parity-recall-fix-feature`). Item 001 gives the spine its
per-axis dimension ids (G3: `metric-data-type-rows` / `metric-data-type-columns`) and the richer matrix dimensions;
Item 002 gives `validateSpineShape` teeth (v2 `spine_contract_version`, `taxonomy_dispositions[]`,
`source_accounting[]`) so the exhaustive draft has a complete spine to enumerate against. All G1–G6 / D1–D6 / Q1–Q4
source-plan decisions are FIXED (operator, 2026-07-13); this spec pins item-level "done" criteria within them.

This is the **highest-reversal-cost** item in the run (the source plan marks the pipeline-shape row "Reversal cost:
High — scrutinize hardest"): it re-inverts the #316 dedup-at-drafting architecture. Every change is therefore
**gated behind `FQPO_EXHAUSTIVE_DRAFT=1`**, and the flag-off path is a byte-for-byte no-op — the inversion can be
reverted by flipping one env var until Item 005 flips the default.

## Goal

Stop losing recall to drafter restraint. Today phase-4a is asked to "state a behavior ONCE" under a priority-budget
directive, so multi-value spine dimensions collapse into single prose scenarios (Loss 2: 54 `Applies to:` lines, zero
`Iterates:` lines, ~28 golden leaves lost) and the budget functions only as a drafting suppressor + a lens-audit
kill-switch (2026-07-13 findings: it never bound numerically on the one run that had it, yet under-produced the
un-budgeted baseline at every phase). Invert the pipeline so coverage is a mechanical consequence of the spine, not a
function of how conservatively a subagent drafts:

1. **4a becomes exhaustive** (G1/G3): one candidate scenario per ledger row **per spine value, per repeated axis** —
   value-only, no value×surface cross-product, each candidate carrying its `Applies to:` line from the start. The
   priority-budget directive and the "state behavior ONCE" / roll-up / bare-sampling bans are REMOVED from the 4a
   prompt (they move to 4c's output contract). Sharded by coverage-ledger section into parallel drafting agents (D1),
   assembled mechanically.
2. **A new 4c compress phase runs between 4a and 4b** (G2/D1/D2): a mechanical grouping pre-pass
   (`findDuplicateCandidates` → connected-component groups) proposes same-behavior candidate groups; a new
   `qa-compress` agent (modeled on `qa-refine-diff`, JSON-validated dispositions, **one group per call**) merges a
   group into ONE scenario carrying `Applies to:` / `Iterates:` lines **only under the steps-identical rule** (G2 —
   steps + expected results identical modulo the iterated value; divergent expected results stay separate); the
   orchestrator applies the group dispositions mechanically via the **merge/apply engine extracted from `refine.mjs`**,
   emits one audit-sidecar row per merged candidate, and re-proves the result with existing validators. Nothing is ever
   dropped — only merged (audited) or moved out-of-scope (audited).
3. **The budget is defanged** (D3): `computePriorityBudget` no longer feeds any prompt; it is recomputed AFTER 4c and
   recorded as post-compress diagnostic telemetry `{candidate_count, compressed_count, band}` in `task.json` + run
   telemetry (this IS the §8.1 calibration-data collection, run over real usage). The phase-6 tolerance rail applies to
   the **compressed** count only. Lens-amplifier demotion is removed from the exhaustive pipeline — the 9-lens audit is
   always blocking (D3; the budget kill-switch protected against an unbounded-growth risk the bounded 9-lens set never
   had).
4. **A 5a defensive cap** on the inline duplicate-pair block ~~(`promptBuilders.mjs`)~~ (the pure cap lives with
   `formatDuplicateCandidatesBlock` in `phaseDescriptions/phase5a.mjs`; the sidecar WRITE is the I/O edge in
   `promptBuilders.mjs` — see RD-Q2): pairs beyond a cap go to a sidecar file referenced by path, so the O(n²)
   pre-pass block cannot explode a review prompt.
5. **A new ADR** (0021) documents the inversion and supersedes the affected §3 clauses of the structural-coverage spec
   (the spec itself stays as history), per plan step 5 and the CLAUDE.md plan gate.

The measurable outcome: with the flag on, phase-4a drafts every spine value (candidate count ≥ ledger-row-value count),
4c compresses back to within the phase-6 band with per-value proof intact, no candidate disappears unaudited, and the
final plan stays ≤ 60,667 B — while the flag-off path stays byte-identical to pre-003 main.

## Acceptance criteria

Each is independently verifiable (vitest from repo root, a snapshot/`grep`/`diff`/`tr` gate, or a live BCIN-8337 run).
"Threshold" and "band" reference the constants pinned in Constraints.

**Flag semantics + legacy byte-equivalence (F-lane) — the load-bearing safety gate**

1. **`FQPO_EXHAUSTIVE_DRAFT` resolves to a boolean at the I/O edge** (a pure `resolveExhaustiveDraft(env)` helper,
   TDD): `'1'` → true; unset / empty / any other value → false. The boolean is threaded into the phase builders and the
   phase driver as DATA (never read from `process.env` inside a pure builder), mirroring how the budget/task fields are
   threaded today. (vitest)
2. **Flag-OFF is a byte-for-byte no-op.** With the flag unset: (a) `buildPhase4aDescription` / `buildPhase4bDescription`
   render byte-identically to pre-003 (the existing `phaseDescriptions.byteIdentical.test.mjs` stays green and is
   extended with a flag-off assertion); (b) the phase sequence is `4a → 4b → 4.5 → 5a → 5b → 6` with NO 4c; (c) the
   priority-budget directive still renders in 4a/4b; (d) the lens-audit demotion still keys off
   `isDraftOverPriorityBudget`. Proven by a snapshot/golden test of the flag-off prompts + a driver-sequence test.
   (vitest + integration)
3. **Flag-ON suppresses the budget directive in 4a/4b.** With the flag set, the built 4a AND 4b prompts contain no
   `PRIORITY BUDGET:` string and no "state a behavior ONCE" / roll-up-ban / bare-sampling-ban mandate (those move to
   4c's output contract). Proven by a snapshot test of the flag-on prompt asserting the absence of those substrings.
   The byte-pinned `Iterates:` / `Applies to:` grammar lines (ADR 0018) are rendered UNCHANGED in the exhaustive
   builder (shared grammar constant; the ADR-0018 byte-pin test extends to the new site). (snapshot + vitest)

**Exhaustive 4a + sharding (E-lane)**

4. **Exhaustive value-only per-axis drafting.** The flag-on 4a contract mandates: one candidate scenario per ledger row
   per spine dimension value, per repeated axis id (G3) — each candidate carrying an `Applies to:` line selected
   verbatim from `platform_matrix`, and an `Iterates:` line naming exactly one per-axis dimension id and one value
   (verbatim from `coverage_spine.json` `dimensions[]`); NO value×surface cross-product. Live assertion: the assembled
   exhaustive 4a candidate count (`countScenarioTags`) ≥ the ledger-row-value count (rows × declared spine values).
   (vitest on the contract text + live jq/count on BCIN-8337)
5. **4a is sharded by coverage-ledger section into parallel agents** (D1), reusing the phase-1 multi-agent /
   single-phase-attempt pattern: a pure `planPhase4aShards(ledgerContent)` returns a deterministic, ordered shard list
   (one shard per ledger top-level section); the orchestrator dispatches one drafting agent per shard, each writing its
   own non-empty `output_file` (`drafts/qa_plan_phase4a_shard_<slug>_r<round>.md`); `phase4a_attempts` counts one
   phase-level attempt regardless of shard count (byte-identical accounting to `spawnPhase1Agents`). (vitest +
   integration)
6. **Shard fragments assemble mechanically into one candidate draft.** Each shard authors a subcategory→scenario→step
   FRAGMENT only (no H1/metadata, no `## Pre-Requisites`, no `## Common Setup`, no `## Journey Synthesis Table`); a pure
   `assemblePhase4aCandidateDraft(fragments, header)` concatenates them under a single H1 + metadata table + a
   union-merged `## Pre-Requisites` + a union-merged `## Common Setup`, producing `drafts/qa_plan_phase4a_r<round>.md`.
   An exact-content CS-N / fixture-name collision de-dups silently; a same-name / different-content collision fails loud
   (`HALT_PHASE4A_SHARD_COLLISION`) rather than silently overwriting. The exhaustive 4a post-validation SKIPS
   `validateJourneySynthesisTablePresent` (the JST is authored post-compress in 4b, since pre-compress titles are
   transient); all other phase-4a validators (`validatePhase4aSubcategoryDraft`, `validateExecutableSteps`,
   `validateInternalStateInvariants`) run on the assembled draft unchanged. (vitest)

**4c compress phase (C-lane) — the new phase**

7. **Merge/apply engine extracted from `refine.mjs`.** The scenario-block location + edit primitives
   (`findScenarioBlock`, `scenarioBlockBounds`, `matchingScenarioLines`, `removeScenarioBlock`, `computeBaseIndent`,
   the anchored `PRIORITY_TAG_RE` / `stripPriorityTag` / `isScenarioLine`) move to a shared pure module
   (`scenarioBlockEngine.mjs`); `refine.mjs` imports them and its existing tests stay green (pure refactor, no behaviour
   change — the refine snapshot/apply tests are the regression guard). (vitest — refine suite unchanged)
8. **`qa-compress` agent contract.** New `.github/agents/qa-compress.agent.md` + byte-identical `.claude/agents/`
   mirror: `model: sonnet`, `tools: [Read, Write]`; input is ONE candidate group (verbatim scenario blocks) + the spine
   dimension context + the G2 steps-identical rule; output is ONE JSON disposition written to the `output_file` named in
   the task prompt; the prompt states **"Do NOT spawn or dispatch any subagents."** The group-disposition schema is
   `{ group_id, disposition: "merge"|"keep-separate", survivor_title, merged_titles[], iterated_dimension,
   iterated_values[], new_applies_to?[], reason }`, JSON-schema-validated by a pure
   `validateCompressDispositionShape` before any apply. `merge` is legal ONLY under the steps-identical rule; on
   divergent expected results the agent emits `keep-separate`. Mirror byte-identity asserted. (vitest + diff)
9. **One group per call, non-empty `output_file`, parallel.** The orchestrator groups the exhaustive scenarios
   mechanically (`groupDuplicateCandidates(findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD))` → connected
   components), dispatches one `qa-compress` agent per group with a distinct non-empty output_file
   (`compress_group_<gid>_r<round>.json`), and `resolvePhaseSpawnOutputFiles('phase4c', …)` returns that per-group list
   so the cached-output-resume / max-attempts guard works exactly as phase-1's does. A group with a single member is
   inert (no dispatch). (vitest + integration)
10. **Mechanical assembly + audit sidecar.** A pure `applyCompressGroups(candidateDraft, groupDispositions)` applies
    every `merge`: it keeps the survivor's block and rewrites/adds its `Iterates:` line to
    `<iterated_dimension> = v1; v2; …` (union of the group's values, verbatim), removes each merged candidate's block,
    and emits one audit row `{ removed_title, disposition: "merged-into", target_title: survivor, reason }` per merged
    candidate into `context/coverage_preservation_audit_phase4c_r<round>.json` (phase-qualified name, existing schema).
    The 4c compressed draft is written to `drafts/qa_plan_phase4c_r<round>.md`. (vitest)
11. **4c post-conditions fail on unaudited disappearance.** `validateDraftCoveragePreservation(candidateDraft,
    compressedDraft, { auditSidecar })` runs at 4c post-validation and FAILS when a 4a candidate scenario disappears
    from the 4c output without a sidecar row (the "candidate set" is the assembled `qa_plan_phase4a_r<round>.md`; the
    audit spans the 4a→4c boundary). Also enforced: `validateAuditSidecar` (schema), `parseLintBaseline` (4-space
    grammar), `validateJourneySynthesisTablePreservation` when a JST is present, and `findDuplicateCandidates` on the
    compressed draft ≤ threshold (reported). (vitest — the plan's headline Item-3 assertion)
12. **Per-value proof preserved post-compress.** `validateSpineCoverage(spine, compressedScenarios, mapping)` passes on
    the 4c output: every spine dimension value is still proven per-value (an `Iterates:` entry naming the value, or an
    enumerated substring), so a compress that merged N per-value candidates into one `Iterates:`-carrying scenario loses
    no coverage. A vitest fixture proves a value silently dropped from a survivor's `Iterates:` line fails this check.
    (vitest — second headline Item-3 assertion)

**Budget defanged + lens demotion removed (B-lane)**

13. **Budget is a post-compress diagnostic, not a drafting input.** In the exhaustive path,
    `computePriorityBudget` feeds NO prompt; the orchestrator recomputes it after 4c and writes
    `task.priority_budget_diagnostic = { candidate_count, compressed_count, band, budget, formula, computed_at }` to
    `task.json` and to run telemetry, where `candidate_count = countScenarioTags(phase4aCandidateDraft)`,
    `compressed_count = countScenarioTags(phase4cDraft)`, and `band = classifyBudgetBand(compressed_count, budget)`.
    (vitest on the pure telemetry builder + integration asserting the row on `task.json`)
14. **Phase-6 band applies to the compressed count.** `validateBudgetBandForPhase6` is unchanged and its input at
    phase-6 is a post-compress-descended draft; the live assertion is that the post-4c scenario count is within the
    phase-6 band (`pass`/`warn`, not `fail`) on BCIN-8337. (integration + live)
15. **Lens demotion removed in the exhaustive path.** With the flag on, the phase-5a coverage-completeness lens audit is
    ALWAYS blocking: the orchestrator does not compute or pass `overBudget` (the `BF-LENS-<id>` pairing requirement is
    never demoted to advisory). The flag-off path retains the legacy `isDraftOverPriorityBudget`-keyed demotion for
    byte-equivalence (criterion 2d). A snapshot/behaviour test proves that with the flag on, an unpaired failing lens
    row is a blocking failure regardless of scenario count vs budget. (vitest)

**5a defensive cap (D-lane)**

16. **Inline duplicate-pair cap.** `formatDuplicateCandidatesBlock` caps the inline list at `DUPLICATE_PAIR_INLINE_CAP`
    pairs (preserving current ordering, applied only when the count exceeds the cap — so ≤ cap is byte-identical); the
    overflow pairs are written to a sidecar `context/duplicate_candidates_<featureId>_r<round>.md` and the block
    references that path ("… and N more pairs in <path>"). The slice is pure (returns `{ block, overflowPairs }`); the
    sidecar write happens at the I/O edge. This cap is unconditional (not flag-gated) and is a strict no-op below the
    cap. (vitest)

**Repo hygiene, ADR, live acceptance (H-lane)**

17. New enforcement stays pure/functional: shard planning, fragment assembly, group formation, compress apply, and the
    telemetry builder are pure functions with I/O isolated at the orchestrator edge; immutable spread updates only;
    files < 200 lines / functions < 20 lines where practical. `npm test` is green from the **repo root**; new tests live
    in `skills/qa-plan-orchestrator/scripts/test/`; implementation follows TDD (red→green→refactor). NUL-byte guard
    passes on every authored file (`tr -cd '\000' < file | wc -c` == 0), including the two agent `.md` files.
18. **ADR 0021** records the generate-all-then-compress inversion, the flag-gated coexistence, the 4c phase +
    `qa-compress` agent + extracted engine + audit sidecar, the budget-as-diagnostic decision, and the lens-demotion
    removal; it supersedes the affected §3 (budget-as-drafting-directive) clauses of the structural-coverage spec
    (`docs/2026-07-11-qa-plan-structural-coverage/…`), which stays as history. A CONTEXT.md glossary entry is added for
    "Exhaustive draft", "Compress phase (4c)", "Compress disposition", "Priority-budget diagnostic". SKILL.md's phase
    table gains a 4c row (flag-gated, between 4a and 4b).
19. **Live BCIN-8337 acceptance** (drives Item 005, recorded there): with the flag on, 4a candidate count ≥
    ledger-row-value count; post-4c duplicate candidates below threshold; post-4c scenario count within the phase-6
    band; final plan ≤ 60,667 B; and the `task.priority_budget_diagnostic` row is present. (live — the numbers are
    certified in Item 005's acceptance-run doc, not here)

## Non-goals

Deferred to sibling items or explicitly out of scope in the source plan:

- **No `Iterates:` grammar edit** (ADR 0018, byte-pinned). The exhaustive 4a builder renders the SAME
  `- Iterates: <dimension-id> = <value>; <value>; …` and `- Applies to: …` grammar as
  `phase4a.mjs`/`phase4a-contract.md`/`phase4b.mjs` vs `graderPrompts/goldenOracle.md`; only the surrounding budget
  directive and "state ONCE"/roll-up/bare-sampling mandates move. Values never contain `;` (Item 001 sanitizes; `|`-form
  in the article).
- **No golden edits.** The golden xmind, `qa_plan_final.md` hand-edit, plan-snapshots, and calibration JSONs are never
  regenerated or edited. This item authors no benchmark fixture; the live acceptance run (Item 005) verifies against the
  golden, never authors from it.
- **No formula retune.** `computePriorityBudget`'s formula (`ledgerRows + spineDimensionValues (placeholder, §8.1)`)
  stays byte-identical — it becomes diagnostic-only; the §8.1 calibration that would retune it needs the multi-run
  telemetry THIS item starts collecting, and is out of scope (source plan "Out of scope").
- **Item 004 boundary** (deterministic oracle credit): `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`, the `Iterates:`
  expansion pre-pass, and the score-bundle version bump are untouched here. 003 changes what the PLAN contains; 004
  changes how the ORACLE credits it.
- **Item 005 boundary** (acceptance re-run): the BCIN-8337 regeneration, re-scoring, ACCEPTANCE-RUN / spec §6 updates,
  and the first real §8.1 telemetry row are recorded in Item 005. This item only makes them producible.
- **No spine-schema or `validateSpineShape` change.** Item 003 CONSUMES the v2 spine (Item 002) and the per-axis
  dimensions (Item 001); it never edits the spine schema, `taxonomy_dispositions[]`, `source_accounting[]`, or the
  phase-2.5 resolver contract.
- **No executor-side `Iterates:` expansion** in `qa-browser-test` (ADR 0018 non-goal). Plan-level coverage only.
- **No unconditional removal of the legacy budget/demotion code.** The flag-off branch (budget directive + legacy lens
  demotion) is RETAINED until Item 005 flips `FQPO_EXHAUSTIVE_DRAFT` to default-on after one clean acceptance run (Q4);
  removing the now-dead legacy branch is a named follow-up, not this item.

## Constraints

**Domain (carry verbatim into implementation):**

- **Flag-off byte-equivalence is the safety contract.** This is the highest-reversal-cost row in the run; the whole
  inversion must be revertible by unsetting one env var. Flag-off MUST produce byte-identical 4a/4b prompts, the
  byte-identical `4a→4b→4.5→5a→5b→6` sequence (no 4c), the rendered budget directive, and the legacy lens demotion.
  Implement flag-on 4a as a SEPARATE description builder (leaving `phase4a.mjs` byte-untouched so its snapshot test stays
  green), not as inline conditionals inside the legacy builder.
- **Nothing may be dropped — only merged (audited) or out-of-scope (audited).** Every exhaustive 4a candidate ends the
  4c phase either present, merged (one audit row, `merged-into`), or out-of-scope (audited). `validateDraftCoveragePreservation`
  over the 4a→4c boundary is the enforcement; the audit sidecar is additive-only (ADR 0018 / `qaPlanValidators.mjs`) —
  do not weaken it.
- **Steps-identical is the only merge licence (G2).** A group merges ONLY when steps + expected results are identical
  modulo the iterated value (pure substitution). Divergent expected results stay separate scenarios. The `qa-compress`
  agent is the judge; phase-5a's enumerate-vs-iterate challenge remains the human backstop (ADR 0018).
- **Compress preserves per-value proof.** The survivor's rewritten `Iterates:` line must name every value the merged
  candidates covered — `validateSpineCoverage`'s per-value proof (ADR 0018) is the post-condition; a merge that drops a
  value is a validation failure, not a silent loss.
- **4c merges within a subcategory only.** Same-behavior per-value candidates live under one subcategory by construction
  of exhaustive drafting; cross-subcategory/cross-surface consolidation stays the solved #316 machinery (4b grouping +
  5a dedup + phase-6 platform_matrix proof). `validateDraftCoveragePreservation` at 4c uses `allowTopLayerChange: false`.

**Spawn-bridge / agent rules (bind every new agent):**

- Always `SPAWN_BRIDGE=orchestrator` (native subagent spawning via orchestrate.sh); never `api`/`copilot`/`stub` for
  production. `SUBAGENT_RUNTIME` (`.env`) selects copilot (`.github/agents/*.agent.md`) vs claude (Agent-tool prompt
  dispatch).
- **Every `qa-compress` and shard agent manifest MUST name a non-empty `output_file`** — an empty output_file makes the
  orchestrator re-emit the spawn forever. Per-group / per-shard output files are distinct and enumerated by
  `resolvePhaseSpawnOutputFiles`.
- **Task prompts MUST forbid sub-spawning** ("Do NOT spawn or dispatch any subagents") — subagent chains stall 3–4 deep
  (HANDOFF gotcha).
- Attempts cap `FQPO_PHASE_MAX_ATTEMPTS=5` (default; per phase). Sharded 4a and per-group 4c count ONE phase-level
  attempt regardless of agent count (phase-1 accounting pattern).
- The new `qa-compress` agent is mirrored: `.github/agents/qa-compress.agent.md` and `.claude/agents/qa-compress.agent.md`
  stay byte-identical.

**Repo conventions:**

- TDD mandatory (red→green→refactor); tests in dedicated `test(s)/` folders mirroring source paths.
- Tests run from the **repo root** (`npm test`) — golden-oracle and cross-module tests break from a subdir.
- Functional style: pure shard-planner / assembler / group-former / compress-apply / telemetry-builder with immutable
  data; I/O isolated at the orchestrator edge; keep files < 200 lines, functions < 20 lines.
- **Additive-only validators.** Do not weaken or reorder existing validators; new 4c checks reuse
  `validateDraftCoveragePreservation` / `validateAuditSidecar` / `validateSpineCoverage` / `parseLintBaseline`
  as-is. The refine-engine extraction is a pure move (refine's own tests are the regression guard).
- NUL-byte guard on any authored file (`tr -cd '\000' < file | wc -c` == 0).
- **New ADR required** (0021) per plan step 5 + the CLAUDE.md plan gate (this change touches > 2 files, SKILL.md, and
  pipeline architecture).
- **Git safety:** the working tree carries unrelated uncommitted operator edits (`drafts/inbox.md`,
  `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`) — never commit or revert them; stage files by
  explicit path only (never `git add -A/-u/.`).

**Pinned constants (name them in code; values are the resolved defaults):**

- `COMPRESS_GROUP_THRESHOLD = 0.8` — token-overlap threshold for the mechanical grouping pre-pass. Higher than the 5a
  duplicate-gate `0.6` because compress candidates are near-identical (differ only by the iterated value); grouping is
  advisory, the `qa-compress` agent is authoritative on the steps-identical rule.
- `DUPLICATE_PAIR_INLINE_CAP = 50` — max inline duplicate pairs in the 5a prompt block; overflow spills to a sidecar.
- Phase-6 over-budget rail stays `1.25×` (`OVER_BUDGET_RAIL`, unchanged); it now bounds the compressed count.

## Open questions resolved during brainstorming

Resolved by me (no user in the loop), each consistent with the FIXED source-plan decisions (G1–G6/D1–D6/Q1–Q4) and
grounded in the live code merged into the feature branch (`phase4a.mjs`, `phase4b.mjs`, `runPhase.mjs`,
`promptBuilders.mjs`, `refine.mjs`, `duplicateGate.mjs`, `coveragePreservationAudit.mjs`, `priorityBudget.mjs`,
`spineCoverageValidator.mjs`, `qaPlanValidators.mjs`).

- **OQ-1 — Exact flag semantics (coexistence).** *Resolved:* one boolean resolved at the I/O edge, threaded as data.
  Flag-ON = separate exhaustive 4a builder + 4c inserted + budget suppressed + demotion off + telemetry written;
  flag-OFF = legacy builders + no 4c + budget directive + legacy demotion, byte-identical. Two builders (not inline
  conditionals) so the legacy snapshot test proves byte-identity for free. *Rationale:* highest-reversal-cost row →
  the revert must be a one-var no-op, and byte-equivalence is a stated, testable acceptance criterion.

- **OQ-2 — Is "budget directive absent from prompt builders" unconditional or flag-on?** *Resolved:* flag-ON only. The
  legacy builder retains `buildPriorityBudgetDirective` (byte-equivalence, criterion 2c); the acceptance snapshot
  asserts absence in the flag-ON rendered prompt. *Rationale:* deleting it unconditionally breaks flag-off
  byte-identity; the source-plan verification bullet is about the built prompt, not the source file.

- **OQ-3 — Is D3 (lens demotion removal) unconditional or flag-gated?** *Resolved:* flag-gated. Exhaustive path: lens
  audit always blocking (no `overBudget` computed/passed). Legacy path: existing `isDraftOverPriorityBudget`-keyed
  demotion retained for byte-equivalence. *Rationale:* D3's intent ("always blocking in the new pipeline; the kill-switch
  guarded an unbounded-growth risk the bounded 9-lens set never had") is fully served in the exhaustive path, while the
  explicit flag-off byte-identity mandate forbids changing legacy validator behaviour. The now-dead legacy demotion +
  `isDraftOverPriorityBudget` are removed in a follow-up once Q4 flips the default (recorded in the ADR).

- **OQ-4 — Shard boundary + shard-merge mechanics.** *Resolved:* shard = coverage-ledger top-level section (deterministic,
  ordered `planPhase4aShards`); shards author subcategory FRAGMENTS only (no draft-singletons); a pure
  `assemblePhase4aCandidateDraft` concatenates under one H1 + union-merged Pre-Requisites + union-merged Common Setup;
  exact-content collisions de-dup, name/content collisions fail loud. JST is deferred to post-compress (4b), so 4a
  post-validation skips the JST-present check in exhaustive mode. *Rationale:* reuses the phase-1 parallel pattern (D1);
  fragments avoid the impossible "each shard authors the whole-draft JST/header" problem; pre-compress titles are
  transient, so a 4a JST would be immediately stale.

- **OQ-5 — 4c disposition schema + reuse of the refine apply engine.** *Resolved:* a purpose-built group-disposition
  schema (`merge`/`keep-separate` with `survivor_title`, `merged_titles[]`, `iterated_dimension`, `iterated_values[]`,
  `new_applies_to?`) applied by an extracted, shared `scenarioBlockEngine.mjs` (moved out of `refine.mjs`) plus a new
  pure `applyCompressGroups` that rewrites the survivor's `Iterates:` line and removes merged blocks. Audit rows use the
  EXISTING `coveragePreservationAudit` schema (`merged-into`, target = survivor). *Rationale:* refine's
  add|merge-into|supersede|no-change schema cannot express "edit the survivor's Iterates line"; a bespoke group schema is
  cleaner, but the block-location/edit primitives and the audit-sidecar shape are genuinely shared and are extracted, not
  reimplemented (plan step 2 "extract reusable merge engine").

- **OQ-6 — Candidate-set persistence for the 4a→4c preservation audit.** *Resolved:* the assembled exhaustive 4a draft
  `drafts/qa_plan_phase4a_r<round>.md` IS the candidate set — no new artifact. `validateDraftCoveragePreservation`
  compares it (before) against the 4c compressed draft (after) with the phase-4c audit sidecar. *Rationale:* the
  validator already keys on scenario entries between two markdowns; the assembled draft is already on disk; a
  merged candidate disappears from "after" and must appear in the sidecar or the check fails — exactly the required
  4c teeth.

- **OQ-7 — `qa-compress` agent contract + manifest output_file + no sub-spawn.** *Resolved:* `.github/agents/qa-compress.agent.md`
  (+ byte-identical `.claude` mirror), model sonnet, tools Read/Write, one group per call, JSON-only output to a
  non-empty per-group `output_file`, prompt forbids sub-spawning. *Rationale:* mirrors `qa-refine-diff` exactly; the
  non-empty-output_file + no-sub-spawn rules are the two spawn-bridge invariants (orchestrator re-emit / chain stall).

- **OQ-8 — 5a pair-list cap value + sidecar format.** *Resolved:* `DUPLICATE_PAIR_INLINE_CAP = 50`; cap preserves current
  ordering and applies only above the cap (so ≤ 50 is byte-identical); overflow spills to
  `context/duplicate_candidates_<featureId>_r<round>.md` (same `- "A" ~ "B" (overlap 0.NN)` line format), referenced by
  path in the block. *Rationale:* 4c-before-review already keeps 5a at today's scale (Assumption 4), so the cap is
  defensive; byte-identity below the cap keeps it unconditional and flag-independent.

- **OQ-9 — New ADR scope + numbering.** *Resolved:* ADR 0021 (next after the run's 0019/0020), scoped to the inversion +
  flag coexistence + 4c/agent/engine/sidecar + budget-diagnostic + lens-demotion removal, superseding the
  structural-coverage spec's §3 budget-as-drafting clauses (spec kept as history). *Rationale:* plan step 5 mandates it;
  the CLAUDE.md plan gate requires an ADR for architecture-touching change.

- **OQ-10 — Telemetry row shape + phase-6 band target.** *Resolved:*
  `task.priority_budget_diagnostic = { candidate_count, compressed_count, band, budget, formula, computed_at }`
  written at 4c post-validation; `candidate_count`/`compressed_count` via `countScenarioTags`;
  `band = classifyBudgetBand(compressed_count, budget)`. Phase-6's existing `validateBudgetBandForPhase6` is UNCHANGED —
  its input is already the post-compress-descended draft, so the rail "applies to the compressed count" with no validator
  edit. *Rationale:* the plan wants the budget to become collected calibration data (§8.1), not a new gate; reusing the
  existing phase-6 rail on the post-compress draft satisfies "rail applies to compressed count only" for free.

- **OQ-11 — Interaction with Item 002 (v2 spine) + Item 001 (per-axis dims).** *Resolved:* 003 is a pure CONSUMER. It
  reads the richer per-axis `dimensions[]` (Item 001) to drive one exhaustive candidate per value per axis, and reads the
  v2-stamped spine (Item 002) unchanged (v2 is a superset; downstream reads are byte-unaffected per Item 002's
  constraint). It never touches `validateSpineShape`, `taxonomy_dispositions[]`, or `source_accounting[]`. The load-bearing
  coupling is one-directional: exhaustive 4a enumerates every per-axis value, and 4c must preserve every value's
  per-value proof (`validateSpineCoverage`) through the merge. *Rationale:* keeps 003's surface to the drafting/compress
  pipeline; the spine contract is Item 001/002's, consumed as-is.

- **OQ-12 — Mechanical grouping granularity + threshold.** *Resolved:* `groupDuplicateCandidates` builds connected
  components over `findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD=0.8)`; groups are advisory hints and the
  `qa-compress` agent is authoritative on whether a group truly satisfies steps-identical (G2). Single-member groups are
  inert. *Rationale:* mirrors the established "duplicate gate = mechanical hints, agent/reviewer decides" contract; a
  higher threshold than 0.6 reflects that compress candidates differ only by the iterated value.

## Resolved decisions

Added by the grill-with-docs hardening pass (2026-07-13, no user in loop → recommended answers auto-accepted). Each is
grounded in the live feature-branch code and consistent with the FIXED source-plan decisions (G1–G6/D1–D6/Q1–Q4). The
existing spec text stands except where struck above; these RDs fill gaps the criteria left implicit and are the
authoritative reading for the impl plan.

- **RD-Q1 — Journey Synthesis Table presence is RELOCATED to 4b, not dropped (amends criterion 6).** *Catch:* criterion
  6 has exhaustive 4a SKIP `validateJourneySynthesisTablePresent` and says the JST "is authored post-compress in 4b,"
  but (a) `phase4b.mjs` today only PRESERVES a JST (copies it verbatim when the input already carries one — line 69), it
  never AUTHORS one from scratch, and (b) phase-4b post-validation carries only `validateJourneySynthesisTablePreservation`
  (`runPhase.mjs:1304`), never a presence check. That preservation validator returns `ok` when BOTH sides lack a JST
  (`qaPlanValidators.mjs:2237` — `if (!beforeSection && !afterSection) return { ok: true }`). So the exhaustive path as
  literally specified would ship a plan with NO Journey Synthesis Table and every validator passes — a silent regression
  vs the legacy path, where 4a asserts presence (`runPhase.mjs:1268`). *Resolved:* the flag-on exhaustive 4b builder MUST
  (1) instruct authoring the `## Journey Synthesis Table` from the compressed draft (post-compress titles are now final,
  no longer transient), AND (2) phase-4b post-validation MUST add `validateJourneySynthesisTablePresent` **flag-on only**
  (legacy 4b stays byte-identical per criterion 2b). Deferral MOVES the presence check from 4a to 4b; "nothing may be
  dropped" (Constraints) forbids dropping it. *Doc:* CONTEXT.md "Exhaustive-mode phase sequence".

- **RD-Q2 — the 5a cap logic lives in `phaseDescriptions/phase5a.mjs`; only its sidecar WRITE lives in
  `promptBuilders.mjs` (corrects Goal §4 file attribution, struck above).** *Catch:* `formatDuplicateCandidatesBlock`
  and `DUPLICATE_GATE_THRESHOLD` are DEFINED and exported in `phaseDescriptions/phase5a.mjs:20-27`; `promptBuilders.mjs`
  only IMPORTS them and CALLS the block at line 765. *Resolved:* the pure cap+slice (returning `{ block, overflowPairs }`,
  criterion 16) belongs with the function in `phase5a.mjs`; the overflow-sidecar file write (the I/O edge) belongs in
  `promptBuilders.mjs` at the call site. Both files are touched; the pure/impure split follows the existing module
  boundary. *Doc:* criterion 16 (clarified — no behaviour change).

- **RD-Q3 — per-shard (4a) and per-group (4c) `output_file` ids are PERSISTED into `task` before
  `resolvePhaseSpawnOutputFiles` runs (makes criteria 5/9 mechanically true).** *Catch:* `resolvePhaseSpawnOutputFiles`
  is a PURE function of `(phaseId, featureId, runDir, task)` — phase-1's list is derived from
  `task.requested_source_families` (`promptBuilders.mjs:602-607`), never from run artifacts. The 4a shard slugs (from
  `planPhase4aShards(ledgerContent)`) and the 4c group ids (from `groupDuplicateCandidates(findDuplicateCandidates(…))`)
  both derive from artifacts the resolver does not read. *Resolved:* the orchestrator computes shards (post-phase-3, from
  the ledger) and groups (post-4a, from the assembled candidate draft) and writes their ids into `task` (e.g.
  `task.phase4a_shards[]`, `task.compress_groups[]`), mirroring `requested_source_families`, so
  `resolvePhaseSpawnOutputFiles` stays a pure function of `task` and the cached-output-resume / max-attempts guard works
  exactly as phase-1's. *Doc:* criteria 5/9 (clarified — the enumeration source is stated).

- **RD-Q4 — the exhaustive 4a builder is a NEW rendering site of the ADR-0018 byte-pinned grammar; it IMPORTS the shared
  constant so the byte-pin test extends with no new literal (reinforces criterion 3 + Non-goals).** *Catch:* the grammar
  is pinned byte-identical across five sites via `phase4Contract.matrix.test.mjs`'s `canonicalGrammarLine()`
  (CONTEXT.md "`Iterates:` declaration"). *Resolved:* the exhaustive builder renders `Iterates:`/`Applies to:` from the
  SAME shared constant (never a retyped literal), becoming a sixth rendering site that the byte-pin test's `toContain`
  assertion must cover; a drift between exhaustive-drafter output and judge credit silently breaks the recall-credit loop
  (ADR 0018 "zero drift tolerance"). *Doc:* CONTEXT.md "Exhaustive draft" + "`Iterates:` declaration".

- **RD-Q5 — D3+Q4 adjudication: flag-gating the lens-demotion removal HONORS D3, it does not contradict it (the
  explicitly-requested adjudication).** *Question:* the spec (OQ-3) flag-gates D3 — demotion removed on the exhaustive
  path, legacy path unchanged for byte-equivalence — while the source plan's D3 says "removed entirely." Does flag-gating
  honor D3+Q4 together or contradict D3? *Resolved: HONORS.* D3 and Q4 are BOTH FIXED and must be read jointly. Q4
  mandates a flag-first rollout, and criteria 2/OQ-1/OQ-2 make flag-off byte-equivalence a load-bearing, testable
  acceptance gate — criterion 2d specifically requires the legacy demotion to keep keying off `isDraftOverPriorityBudget`
  while the flag is off. The ONLY implementation consistent with BOTH is: remove the demotion on the exhaustive path NOW
  (the sole path that runs once the default flips — D3's "always blocking in the new pipeline" is fully realized there,
  `overBudget` never computed/passed, `qaPlanValidators.mjs:2644`), and keep the legacy branch byte-identical until Item
  005 flips `FQPO_EXHAUSTIVE_DRAFT` to default-on after one clean acceptance run. Reading D3 as "delete the legacy code
  unconditionally NOW" would DIRECTLY contradict Q4 (flag-first) and criterion 2. So "removed entirely" is the END STATE
  that lands at the default flip, not an instruction to break byte-equivalence in this item. **The one obligation this
  adjudication rests on:** ADR 0021 MUST name the dead legacy-demotion (+`isDraftOverPriorityBudget`) removal as a bound
  follow-up gated on the Item-005 default flip — otherwise D3's "removed entirely" is silently abandoned and the codebase
  permanently retains a dead, contradictory demotion path. Non-goal §207-208 and OQ-3 already record this; ADR 0021 (impl
  deliverable, plan step 5) must carry it forward. *Doc:* recorded here + belongs in ADR 0021, not a separate ADR.
