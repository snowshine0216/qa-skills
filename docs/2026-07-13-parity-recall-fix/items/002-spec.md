# Item 002 — Mechanical spine-completeness contract

Run: `parity-recall-fix` · Source plan: `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md` (Item 2)
Depends on: Item 001 (MERGED into `autodev/parity-recall-fix-feature`) — the capability-matrix lane, the sibling
`_fetch.json` manifest, the G3 per-axis expansion post-pass, and the G4 halt. All G1–G6 / D1–D6 / Q1–Q4
source-plan decisions are FIXED (operator, 2026-07-13); this spec pins item-level "done" criteria within them.

## Goal

Give `validateSpineShape` (`skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`) real teeth so that a
**silently skipped contract source or an unaccounted taxonomy axis becomes a validation error instead of an
invisible recall gap** — the exact BCIN-8337 failure (the sibling miner never ran, no source recorded it, and a
thin spine passed shape-validation silently). Three additions, enforced mechanically:

1. **`taxonomy_dispositions[]`** — every one of the six interrogation-taxonomy axes is accounted for: it is
   MECHANICALLY covered by ≥1 spine dimension, or it carries an explicit resolver-authored disposition with a
   reason. Coverage is computed by the orchestrator (not declared by the agent), honoring item 001's round-4
   lesson that per-axis behaviour proven prompt-hopeable must be made mechanical.
2. **`source_accounting[]`** — one entry per contract source (`capability_matrix`, `sibling_plans`,
   `taxonomy_backstop`), each with an `outcome` (`used | empty | unreachable | not-applicable`) + evidence
   pointer, MECHANICALLY derived by the orchestrator from data it already holds (`_fetch.json`, the resolved
   capability-matrix paths + stanza overlap, the taxonomy reference). `validateSpineShape` requires the block, so
   any path that fails to attach it fails loudly.
3. **Parity evidence gate** — a `parity-port` routing that consumed no capability-matrix evidence prints a loud
   `SPINE_PARITY_EVIDENCE_MISSING` warning and REQUIRES `unconfirmed[]` rows documenting the gap (missing rows →
   hard error). Per the source plan this is a warning-plus-required-rows gate, NOT a halt.

The measurable outcome: `validateSpineShape` rejects a spine that (a) leaves a taxonomy axis both uncovered and
undisposed, (b) omits `source_accounting` or any of its three contract-source entries, or (c) routes parity-port
with no capability evidence and no `unconfirmed[]` admission — while pre-002 spines re-entered via `--refine` are
grandfathered (warning, never a new hard-fail), preserving item 001's refine-safety pattern.

## Acceptance criteria

Each is independently verifiable (vitest from repo root, or a `grep`/`diff`/`tr` gate). "Enum" values below are
kebab-case, consistent with the existing `SPINE_DISPOSITION_KEYS`.

**Taxonomy dispositions (T-lane) — spine block + completeness enforcement**

1. A new exported constant enumerates the taxonomy-disposition enum
   `TAXONOMY_DISPOSITION_VALUES = ['covered', 'not-applicable', 'deferred']`. `validateSpineShape` treats a
   `taxonomy_dispositions[]` row whose `disposition` is outside this enum as an error. (vitest)
2. **Completeness:** for every axis in `coverageSpine.mjs`'s `TAXONOMY_AXES` (`data-type`, `object-type`,
   `structure-permutation`, `render-mode`, `settings-persistence`, `platform-leg`), `validateSpineShape` requires
   the axis to be EITHER mechanically covered (criterion 3) OR named by a `taxonomy_dispositions[]` row with a
   non-`covered` disposition and a non-empty `reason`. An axis that is neither covered nor disposed → `ok:false`
   with an error naming that axis. (vitest — the plan's headline Item-2 assertion.)
3. **Mechanical coverage (authoritative):** an axis counts as covered when ~~≥1 spine dimension shares at least one
   value with~~ the spine's **value pool** — the union of `dimensions[].values` AND the `-`-split segments of
   `platform_matrix[].token` (**refined, RD-Q2**: platform legs live in `platform_matrix`, not `dimensions`, so the
   original dimension-only wording could never cover the `platform-leg` axis, contradicting the Non-goal that it is
   "covered by the Library/Web/Workstation values") — shares at least one value with that axis's
   interrogation-taxonomy values under normalized comparison (lowercase, strip non-alphanumeric). Proven by a fixture where `metric-data-type` (Integer…HTML) covers `data-type` and
   `hierarchical-variant` (…cross-tab, subtotaled…) covers `structure-permutation` with NO disposition row, while
   `render-mode`/`settings-persistence` (no overlapping dimension) require rows. Extra feature-specific
   dimensions (`xfunc-mode`, `grid-*`) never need an axis row. (vitest against the real
   `references/interrogation-taxonomy.md` value set.)
4. **`covered` rows name real dimensions:** a `taxonomy_dispositions[]` row with `disposition: 'covered'` must
   list ≥1 `dimensions[]` id that exists in `spine.dimensions[].id`; a covered row naming a non-existent
   dimension → error. `not-applicable`/`deferred` rows require a non-empty `reason` (a row with an empty/absent
   reason → error), mirroring `spineCoverageValidator.mjs`'s unreasoned-disposition rule. (vitest)
5. **Resolver authors the disposition rows:** `.github/agents/qa-spine-resolver.agent.md` (+ the
   `.claude/agents/` mirror, byte-identical) documents the `taxonomy_dispositions[]` schema and the contract
   "emit one row for every interrogation-taxonomy axis your dimensions do not cover, with disposition
   `not-applicable`|`deferred` and a reason." The contract also states that COVERAGE is computed by the
   orchestrator, so the resolver never has to declare `covered` axes. Mirror byte-identity is asserted. (diff +
   vitest)

**Source accounting (S-lane) — mechanically derived, validator-required**

6. New exported constants `CONTRACT_SOURCES = ['capability_matrix', 'sibling_plans', 'taxonomy_backstop']` and
   `SOURCE_ACCOUNTING_OUTCOMES = ['used', 'empty', 'unreachable', 'not-applicable']`. `validateSpineShape`
   requires `spine.source_accounting` to be an array containing exactly one entry per `CONTRACT_SOURCES` value
   (no missing source, no duplicate), each entry `{ source, outcome, evidence, reason? }` with `outcome` in the
   enum and a non-empty `evidence` pointer; an entry whose `outcome ∈ {empty, unreachable, not-applicable}` also
   requires a non-empty `reason`. A spine missing the block, missing an entry per contract source, or carrying an
   invalid outcome → `ok:false` with a specific error. (vitest — the plan's second headline Item-2 assertion.)
7. **Mechanical derivation (pure helper):** a pure `deriveSourceAccounting(inputs)` builds all three entries from
   data the orchestrator already holds — no agent authoring:
   - `sibling_plans` ← the `context/sibling_plans_<KEY>/_fetch.json` manifest: manifest `outcome`
     (`used|empty|unreachable`) maps 1:1; evidence = the manifest path; a `used` outcome with `count:0` is
     normalized to `empty`; an ABSENT manifest → `not-applicable` + reason "phase-1 sibling fetch produced no
     manifest".
   - `capability_matrix` ← the parity-map entry + resolved article paths + parsed stanzas: article path resolved
     AND ≥1 spine dimension's base id (axis suffix stripped) matches a stanza id → `used` (evidence = article
     path); path resolved but no dimension matches → `empty`; a parity-map `capability_matrix` slug present but no
     file resolved → `unreachable` (evidence = expected path); no slug / non-parity feature → `not-applicable`.
   - `taxonomy_backstop` ← the interrogation-taxonomy reference: readable → `used` (evidence = the reference
     path); unreadable → `unreachable` + reason. It is the universal backstop, so it is never
     `not-applicable`.
   (vitest on the pure helper across every branch.)
8. **Wiring + no silent skip:** the orchestrator, on a FRESH spine authoring ~~(the resolver-dispatch branch)~~
   (**refined, RD-Q5**: keyed on `!wasFinalized`, NOT on the dispatch sub-branch — the dominant `--resume` flow
   reloads the written spine and skips that branch),
   injects the derived `source_accounting[]` into `coverage_spine.json` before `validateSpineShape` runs, so
   every source always has an honest entry and a silently-skipped source is structurally impossible. Proven by a
   subprocess/integration test: a run whose sibling `_fetch.json` records `outcome:"empty"` produces a spine
   whose `source_accounting` `sibling_plans` entry is `empty` (not absent). (integration/subprocess)

**Parity evidence gate (P-lane)**

9. `validateSpineShape(spine, context)` accepts an optional `context` (default `{}`); when
   `context.featureType === 'parity-port'` and `context.capabilityEvidenceConsumed === false` (derived from the
   `capability_matrix` accounting `outcome !== 'used'`), it emits a `SPINE_PARITY_EVIDENCE_MISSING` signal. The
   return shape gains a `warnings[]` array (additive): with ≥1 `unconfirmed[]` row present the signal is a
   WARNING (`ok` stays true, `warnings` carries it); with an empty/absent `unconfirmed[]` it is an ERROR (`ok`
   false, message in `errors`). (vitest on both branches.)
10. The orchestrator prints `validateSpineShape`'s `warnings[]` loudly (`console.warn`) at the phase-2.5
    validation site — a parity-port run with no capability evidence prints a line containing
    `SPINE_PARITY_EVIDENCE_MISSING`. Proven by a subprocess test asserting the token on stderr. (subprocess)

**Backward compatibility (B-lane) — pre-002 spines**

11. A new exported `SPINE_CONTRACT_VERSION = 2` is stamped onto `coverage_spine.json` as
    `spine_contract_version` by the orchestrator's FRESH-authoring branch only ~~(never onto a loaded existing
    spine)~~ (**refined, RD-Q5**: the FRESH-authoring path is defined by `!wasFinalized` — a `--resume` DOES load an
    existing on-disk spine and MUST still stamp it, because that spine is the resolver's just-written fresh output;
    only a `wasFinalized && rerunRequested` re-entry loads a genuinely pre-002 spine and grandfathers it).
    `validateSpineShape` hard-enforces the T-lane, S-lane and P-lane requirements ONLY when
    `spine.spine_contract_version >= 2`. (vitest + integration)
12. **Grandfather:** a spine with no `spine_contract_version` (produced before item 002, e.g. a `--refine`
    re-entry of an old run, or a resume that loads a pre-002 `coverage_spine.json`) does NOT hard-fail on the
    missing `taxonomy_dispositions`/`source_accounting` blocks; instead `validateSpineShape` returns a
    `SPINE_CONTRACT_PRE_002` warning and `ok` stays governed only by the pre-existing checks. This mirrors item
    001's "degrade a halt to a warning on refine re-entry into an already-finalized plan." (vitest)
13. **No refine regression:** `refine.mjs:515` (`if (!validateSpineShape(sanitized).ok) return {stale}`) must not
    start returning `stale` for any spine it previously accepted. Because refine passes no `context` and its
    re-resolved spines carry no v2 stamp, they are grandfathered (criterion 12) → `ok` unchanged. A regression
    test pins that a representative pre-002 spine still validates `ok:true` through the refine call path.
    (vitest)

**Repo hygiene & style (H-lane)**

14. New enforcement is pure and functional: `validateSpineShape` stays a pure function returning
    `{ ok, errors, warnings }` (no I/O, no mutation); `deriveSourceAccounting`, the normalized-coverage
    computation, and the taxonomy-value parse are pure helpers with I/O (reading `interrogation-taxonomy.md` and
    `_fetch.json`) isolated at the orchestrator edge. Files stay < 200 lines / functions < 20 lines where
    practical; immutable spread updates only. (code review + tests)
15. `npm test` runs green from the **repo root**; new tests live in
    `skills/qa-plan-orchestrator/scripts/test/` (extending `validateSpineShape.test.mjs` + new files);
    implementation follows TDD (red→green→refactor). The existing `validateSpineShape` checks (`;`-in-value lint,
    `SPINE_DISPOSITION_KEYS` reason enforcement) remain intact and their tests stay green (additive-only). If the
    agent `.md` is edited, its NUL-byte guard passes (`tr -cd '\000' < file | wc -c` == 0).

## Non-goals

Deferred to sibling items or explicitly out of scope in the source plan:

- **Item 003 (pipeline inversion):** exhaustive phase-4a drafting, the new 4c compress phase, budget defanging,
  lens-demotion removal, the 5a pair-list cap. Item 002 touches only `runPhase2_5.mjs`/`spineResolverInputs.mjs`
  (or a small sibling module), the resolver contract, and tests — never
  `phase4a.mjs`/`phase4b.mjs`/`phase4c`/`priorityBudget.mjs`/`duplicateGate.mjs`. Item 002 landing FIRST is what
  gives Item 003's validators teeth (source-plan sequencing).
- **Item 004 (deterministic oracle credit):** `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`, the `Iterates:`
  expansion pre-pass, the score-bundle version bump. Untouched here.
- **Item 005 (acceptance re-run):** the BCIN-8337 regeneration, re-scoring, and ACCEPTANCE-RUN / spec §6 updates.
- **No `Iterates:` grammar edit** in `phase4a.mjs`/`phase4a-contract.md`/`phase4b.mjs` vs
  `graderPrompts/goldenOracle.md` (byte-pinned, ADR 0018). `taxonomy_dispositions`/`source_accounting` are new
  spine JSON blocks consumed by `validateSpineShape` only — they never appear in a plan's `Iterates:`/`Applies
  to:` lines.
- **No golden edits** — the golden xmind, `qa_plan_final.md`, plan-snapshots, and calibration JSONs are never
  regenerated or edited. This item authors no benchmark fixture.
- **No taxonomy-correctness judging.** The T-lane enforces COMPLETENESS (every axis accounted for), not the
  semantic correctness of a resolver's disposition reason — that remains the phase-5a/phase-6 human/validator
  backstop. A resolver cannot HIDE a gap (mechanical coverage is authoritative), but a wrong reason on a
  genuinely-uncovered axis is not this item's concern.
- **No new surface-coordinate registry tokens.** Q2 resolves Mobile (iOS/Android) legs to an explicit spine
  disposition, handled at the ROW level via the existing `SPINE_DISPOSITION_KEYS` (`deferred`/`out-of-scope` on
  `platform-leg:iOS`), NOT as a taxonomy-AXIS disposition (the `platform-leg` axis itself is covered by the
  Library/Web/Workstation values).
- **No mechanical wiring of `source_accounting`/v2-stamp into `refine.mjs`.** Item 002 wires the FRESH-authoring
  path (`runPhase2_5`) only; refine-refreshed spines stay grandfathered. Adopting the shared finalize helper in
  refine.mjs is a recommended-but-optional follow-up (OQ-6), gated by "no refine regression" (criterion 13).

## Constraints

**Domain (carry verbatim into implementation):**

- **Silent-skip elimination is the whole point.** The block must be REQUIRED by `validateSpineShape` (not merely
  produced by the orchestrator) so that any code path — refine, a future phase, a hand-edit — that drops it
  fails loudly. Mechanical derivation + validator requirement together (belt and suspenders): the orchestrator
  always attaches a correct block; the validator guarantees no path skips it.
- **Mechanical > prompt-hoped (item 001 round-4 lesson).** `source_accounting` and taxonomy COVERAGE are DERIVED
  by the orchestrator from data it already holds — never asked of the sonnet resolver, which was proven (item
  001 criterion 11) to skip a contract instruction (per-axis expansion emitted `axes:null` until it was made a
  mechanical post-pass). Only the taxonomy disposition REASONS (semantic) are resolver-authored, and even those
  cannot mask a real gap because coverage is computed independently.
- **Parity gate is a warning, not a halt (source plan Item 2.2).** `SPINE_PARITY_EVIDENCE_MISSING` never
  `process.exit`s; it prints loudly and, absent `unconfirmed[]` admission, fails `validateSpineShape` (which the
  caller already turns into `PHASE_2_5_INVALID_SPINE`). Distinct from item 001's G4
  `HALT_ROUTING_UNCONFIRMED` (exit 5), which fires BEFORE the resolver dispatch; this gate fires AFTER, at the
  validation site.
- **Refine-safety (item 001 pattern).** A `--refine` re-entry into an already-finalized/pre-002 plan must never
  newly hard-fail; the v2 requirements grandfather to a warning exactly as item 001 degraded the G4 halt to a
  warning on refine re-entry (`runPhase2_5.mjs:60-66`).
- **Vocabulary consistency.** Disposition enums stay kebab-case (`not-applicable`, not `not_applicable`),
  matching `SPINE_DISPOSITION_KEYS = ['unconfirmed','out-of-scope','deferred']`. `taxonomy_dispositions[]`
  operates at AXIS granularity (6 possible rows); `SPINE_DISPOSITION_KEYS` operate at ROW granularity
  (`dimension:value` / interaction) — the two are complementary, not alternatives.

**Repo conventions:**

- TDD mandatory (red→green→refactor); tests in dedicated `test(s)/` folders mirroring source paths.
- Tests run from the **repo root** (`npm test`) — golden-oracle and cross-module tests break from a subdir.
- Functional style: pure validator + pure derivation/coverage/parse helpers with immutable data
  (`{ ...spine, source_accounting }`), I/O isolated at the orchestrator edge; keep files < 200 lines, functions
  < 20 lines.
- **Additive-only validators.** Do not weaken or reorder the existing `validateSpineShape` checks; the new checks
  are gated on `spine_contract_version >= 2` so pre-002 behaviour is byte-preserved. The `{ ok, errors }` return
  gains a `warnings` array — additive; existing `.ok`/`.errors` consumers (`runPhase2_5.mjs:112`,
  `refine.mjs:515`, `validateSpineShape.test.mjs`) are unaffected.
- **Parse-lint / back-compat expectation:** the phase-2.5 → phase-3+ contract is unchanged; a v2 spine is a
  superset of a v1 spine (only additive top-level keys), so every downstream consumer
  (`coverageSpine.mjs`/`spineCoverageValidator.mjs`) reads it unchanged.
- NUL-byte guard on any authored file (`tr -cd '\000' < file | wc -c` == 0).
- **Git safety:** the working tree carries unrelated uncommitted operator edits (`drafts/inbox.md`,
  `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`) — never commit or revert them; stage
  files by explicit path only (never `git add -A/-u/.`).
- Agent definitions are mirrored: `.github/agents/qa-spine-resolver.agent.md` and
  `.claude/agents/qa-spine-resolver.agent.md` must stay byte-identical.
- Doc impact (implementer): a CONTEXT.md entry for "Spine completeness contract" / "Source accounting" / "Spine
  contract version", and — recommended — ADR-0020 recording the v2 spine contract (source-plan Decisions row
  "Spine completeness enforcement" is low reversal cost, so an ADR is optional but tidy).

## Open questions resolved during brainstorming

Resolved by me (no user in the loop), each consistent with the FIXED source-plan decisions (G1–G6/D1–D6/Q1–Q4)
and grounded in the item-001 code that is already merged into the feature branch.

- **OQ-1 — Who authors `source_accounting`: resolver contract vs mechanical derivation?** *Resolved:* MECHANICAL
  in the orchestrator. Every input is already in `runPhase2_5`/`spineResolverInputs`: the sibling `_fetch.json`
  (item 001), the resolved capability-matrix paths + parsed stanzas (`readCapabilityMatrixStanzas`), and the
  taxonomy reference. *Rationale:* the whole plan's philosophy and item 001's round-4 lesson — a source the
  sonnet resolver "should" record is exactly the one it silently skipped on BCIN-8337; deriving it removes the
  prompt-hope. The resolver is told explicitly NOT to author it.
- **OQ-2 — Who authors `taxonomy_dispositions`?** *Resolved:* HYBRID. Coverage is computed MECHANICALLY by the
  orchestrator (normalized value-overlap between spine dimensions and `interrogation-taxonomy.md` axis values);
  only the disposition REASONS for genuinely-uncovered axes are resolver-authored (semantic, un-derivable).
  *Rationale:* keeps the load-bearing "is this axis covered?" decision mechanical (can't be prompt-skipped) while
  leaving the one truly-semantic bit (why an uncovered axis is N/A or deferred) to the agent that read the
  design doc. Rejected alt: fully resolver-declared coverage — repeats the item-001 metric-data-type-`axes:null`
  failure. Rejected alt: hardcode an axis→dimension-id map in skill code — duplicates product knowledge that
  lives in the taxonomy reference and rots as dimensions are renamed.
- **OQ-3 — Taxonomy-disposition enum.** *Resolved:* `covered | not-applicable | deferred`. `covered` rows name
  ≥1 real dimension (optional, since coverage is mechanical); `not-applicable` = the axis has no meaning for this
  feature; `deferred` = applies but intentionally postponed (e.g. Mobile legs, Q2 — recorded at row level, but
  an axis-level `deferred` is available too). *Rationale:* the item-question's suggested enum, kebab-cased for
  consistency; `not-applicable` is more precise than reusing `out-of-scope` for an axis that simply does not
  apply.
- **OQ-4 — `SPINE_PARITY_EVIDENCE_MISSING`: warning or halt?** *Resolved:* WARNING plus a REQUIRED
  `unconfirmed[]` admission, per source-plan Item 2.2 (kept verbatim). It fires at the validation site (after the
  resolver), returns via a new `warnings[]` array, and escalates to an ERROR only when `unconfirmed[]` is empty.
  *Rationale:* the plan explicitly says warning + required rows, not halt; a documented gap (unconfirmed rows) is
  acceptable, an undocumented one is the silent-skip failure this item exists to kill. Distinct from item 001's
  G4 exit-5 halt.
- **OQ-5 — Backward compatibility for pre-002 spines.** *Resolved:* GRANDFATHER with a loud
  `SPINE_CONTRACT_PRE_002` warning, keyed off a new `spine_contract_version` stamp. The orchestrator stamps `2`
  and derives `source_accounting` ONLY on the fresh-authoring branch; a loaded pre-002 spine (no stamp) is never
  upgraded in place and never hard-fails on the new blocks. *Rationale:* mirrors item 001's refine-safety
  (degrade a halt to a warning on refine re-entry into an already-finalized plan); a self-describing version
  field gives the validator teeth on fresh spines while leaving old runs resumable. Rejected alt: hard-fail all
  pre-002 spines — breaks every existing run's `--refine`/resume.
- **OQ-6 — Does `refine.mjs`'s spine leg need the v2 blocks?** *Resolved:* NO for item 002 (minimal surface);
  refine is out of Item 2's named files. Refine's re-resolved spine carries no v2 stamp → grandfathered at
  `refine.mjs:515` → `ok` unchanged, so there is provably NO regression. Wiring the shared finalize helper
  (derive `source_accounting` + stamp v2) into refine is a recommended follow-up. *Rationale:* the BCIN-8337
  recall failure lives on the MAIN phase-1+phase-2.5 path (which item 005's acceptance run exercises), not on
  refine; closing the main path is the deliverable, and criterion 13 pins the no-regression guarantee.
- **OQ-7 — How is "capability evidence consumed" detected (parity gate + `source_accounting.capability_matrix`)?**
  *Resolved:* one mechanical signal drives both — `capability_matrix.outcome === 'used'`, computed by matching
  spine dimension base ids (axis suffix stripped) against parsed article stanza ids. *Rationale:* "path passed to
  the resolver" ≠ "evidence consumed"; stanza-id overlap is a deterministic proxy for actual consumption and
  reuses the stanzas `runPhase2_5` already parses for the G3 expansion, so no new I/O.
- **OQ-8 — `source_accounting` shape: array vs keyed object?** *Resolved:* ARRAY of `{ source, outcome,
  evidence, reason? }`, validator requires the `source` set to equal `CONTRACT_SOURCES` exactly (no missing, no
  dupes). *Rationale:* consistent with the `dimensions[]`/`taxonomy_dispositions[]`/disposition-rows array style
  already in the spine; the "exactly the three sources" check is where the silent-skip teeth live.
- **OQ-9 — Where does the parity gate / new validation hook in?** *Resolved:* at the existing
  `validateSpineShape` call site in `runPhase2_5` (`~line 112`), AFTER `expandPerAxisDimensions` and the
  `source_accounting` injection, BEFORE the merge/write. The caller passes `context = { featureType,
  capabilityEvidenceConsumed, taxonomyAxisValues }`, prints `warnings[]` loudly, and throws
  `PHASE_2_5_INVALID_SPINE` on `!ok` (unchanged). *Rationale:* reuses the one existing enforcement chokepoint;
  keeps `validateSpineShape` pure by injecting all context as data.

## Resolved decisions

Grill pass 2026-07-13 (subagent: opus; autonomous, no user in the loop — recommended answers auto-accepted).
Scope = the spec's own residual/implicit decisions, hardened against the live domain model (CONTEXT.md,
ADRs 0009/0012/0013/0014/0018/0019) and the cited code (`runPhase2_5.mjs`, `refine.mjs:515`,
`siblingPlanFetch.mjs`, `spineResolverInputs.mjs`, `coverageSpine.mjs`). All OQ-1…OQ-9 stand as written;
the entries below sharpen the IMPLICIT edges the plan phase would otherwise guess. Source-plan G/D/Q
resolutions are OPERATOR-FIXED and were not reopened.

**Verified against live code (spec line-number claims all confirmed):** `validateSpineShape` call site
`runPhase2_5.mjs:112`, definition `:172`; `refine.mjs:515` = `if (!validateSpineShape(sanitized).ok) return
{ refreshed:false, status:'stale' }`; sibling `_fetch.json` manifest shape
`{ outcome: used|empty|unreachable, reason, filter, count, ... }` (`siblingPlanFetch.mjs`);
`resolveCapabilityMatrixPaths` resolves the `capability_matrix` slug → `knowledge/domain/<slug>.md`;
`SPINE_DISPOSITION_KEYS = ['unconfirmed','out-of-scope','deferred']`;
`TAXONOMY_AXES = ['data-type','object-type','structure-permutation','render-mode','settings-persistence','platform-leg']`;
agent mirrors byte-identical (5903 B); no existing consumer of `source_accounting`/`taxonomy_dispositions`.

- **RD-Q1 — Where does the new pure logic live? (OQ-9 / H-lane).** *A:* a new pure sibling module
  (`spineCompletenessContract.mjs`) holds `TAXONOMY_DISPOSITION_VALUES`, `CONTRACT_SOURCES`,
  `SOURCE_ACCOUNTING_OUTCOMES`, `SPINE_CONTRACT_VERSION`, `deriveSourceAccounting`, the taxonomy-value parse,
  the normalized-coverage computation, and the v2 completeness/parity checks; `validateSpineShape` STAYS
  exported from `runPhase2_5.mjs` (refine.mjs imports it from there — that import path must not move) and
  delegates the v2 checks to the sibling. *Rationale:* `runPhase2_5.mjs` is already 194 lines; §14's
  <200-line / pure-helper rule + FP module boundaries. *Doc:* spec §Constraints (H-lane).

- **RD-Q2 — How is the `platform-leg` axis mechanically covered? (criterion 3 vs Non-goal §162).** *Catch:*
  criterion 3 literally said "≥1 spine **dimension** shares a value," but platform legs live in
  `platform_matrix[].token` (`{token:"Library-Report",…}`), whose platform SEGMENT ("Library") is what matches
  the `platform-leg` axis values — so the literal rule could never cover that axis, contradicting §162 ("the
  `platform-leg` axis itself is covered by the Library/Web/Workstation values"). *A:* the coverage value pool
  for every axis = normalized union of `dimensions[].values` AND the `-`-split segments of
  `platform_matrix[].token`; ≥1 overlap covers the axis. No platform-specific branch; data-type/etc. stay
  covered by dimension values (criterion-3 fixture unchanged). *Doc:* criterion 3 struck + corrected;
  CONTEXT.md "Taxonomy axis coverage".

- **RD-Q3 — How does the taxonomy-value parser join `TAXONOMY_AXES` kebab ids to the reference file?**
  *Catch:* `references/interrogation-taxonomy.md` is a prose-heading table ("Data types", "Platform legs"),
  no kebab ids, no existing parser; CONTEXT constrains the file to stay "editable without a code change." *A:*
  parse the "## Axes and their MicroStrategy values" table into (heading, values[]) rows; join each
  `TAXONOMY_AXES` id by normalized heading match (lowercase, strip non-alphanumeric, strip a single trailing
  plural `s`); if any of the 6 axes fails to resolve to exactly one row → hard error (fail-loud, caught by the
  criterion-3 vitest). Values stay freely editable; an incompatible heading rename fails loudly instead of
  silently under-covering. *Rejected:* positional join (fragile to reorder), a hardcoded id→heading map in code
  (rots, duplicates the file's knowledge). *Doc:* criterion 3 / §Constraints.

- **RD-Q4 — Exact predicate for "spine dimension base id (axis suffix stripped) matches a stanza id."
  (OQ-7 / criterion 7).** *Catch:* after `expandPerAxisDimensions`, ids are `<stanza.id>-<axis>` (e.g.
  `metric-data-type-rows`); a naive "split on last hyphen" is wrong because base ids themselves contain
  hyphens. *A:* a dimension matches a stanza iff `dim.id === stanza.id` OR `dim.id ∈ { \`${stanza.id}-${axis}\`
  : axis ∈ stanza.axes }` — reconstruct the per-axis id set exactly as `expandPerAxisDimensions` builds
  `perAxisIds`, avoiding false-positive prefix matches. *Doc:* criterion 7.

- **RD-Q5 — When exactly is the v2 stamp applied — what is the "FRESH-authoring branch"? (OQ-5 / criteria
  8, 11).** *Catch:* under `SPAWN_BRIDGE=orchestrator` the normal flow is dispatch → `OrchestratorSpawnSignal`
  → `--resume`, and on resume `runPhase2_5` re-enters from the top and LOADS the resolver's just-written spine
  (`loadExistingSpineOrThrow` at `:90`), so the `if (!spine)` dispatch sub-branch does NOT run that pass —
  keying the stamp on "did dispatch run" misses the dominant path; meanwhile criterion 11's "(never onto a
  loaded existing spine)" wrongly excludes that same resume spine. *A:* key `freshAuthoring` on `!wasFinalized`
  (the phase-2.5 finalize gate not yet crossed): a first run and a `--resume` both stamp v2 + inject
  `source_accounting`; a `wasFinalized && rerunRequested` re-entry into an already-finalized plan does NOT stamp
  — the loaded pre-002 spine is grandfathered. Reuses the exact refine-safety boundary already coded at
  `runPhase2_5.mjs:56-66`; `refine.mjs`'s separate leg never stamps (OQ-6). *Doc:* criteria 8/11 struck +
  corrected; CONTEXT.md "Spine contract version"; **ADR 0020**.

- **RD-Q6 — Which `unconfirmed[]` satisfies the parity gate, and must it be semantically about the gap?
  (criterion 9).** *A:* the EXISTING spine disposition array `spine.unconfirmed` (a `SPINE_DISPOSITION_KEYS`
  member, rows `{id, reason}`) — do NOT invent a new field; ANY non-empty `spine.unconfirmed` downgrades
  `SPINE_PARITY_EVIDENCE_MISSING` from error to warning. Mechanical only — no "is this the right admission"
  semantic check (that is the phase-5a/6 human backstop, §Non-goals "no taxonomy-correctness judging"). *Doc:*
  criterion 9.

- **RD-Q7 — Does the orchestrator synthesize `covered` taxonomy_disposition rows? (criteria 2, 5).** *A:* NO.
  Completeness = (mechanical Taxonomy axis coverage) ∪ (resolver-authored `not-applicable`/`deferred` rows
  with reasons). `covered` is a validation-legal value a resolver MAY emit to self-document (criterion 4 then
  checks its named dimensions are real), but the orchestrator never writes `covered` rows the validator would
  just re-derive — keeps the block minimal and the coverage decision single-sourced (mechanical). *Doc:*
  criteria 2/5.

- **RD-Q8 — Evidence-pointer path form (criteria 6, 7).** *Catch:* `resolveCapabilityMatrixPaths` and the
  runDir-based sibling path are ABSOLUTE, which would leak `/Users/<homedir>` into `coverage_spine.json` — a
  per-run artifact that gets diffed and committed as snapshots. *A:* store `evidence` pointers as
  repo-root-relative POSIX strings (`knowledge/domain/<slug>.md`,
  `output/.../context/sibling_plans_<KEY>/_fetch.json`,
  `skills/qa-plan-orchestrator/references/interrogation-taxonomy.md`); relativize at the I/O edge. Portable,
  non-leaking, stable across machines. *Doc:* criterion 7.

- **RD-Q9 — `used`-with-`count:0` normalization for `sibling_plans` (criterion 7).** *Observation:* the live
  manifest only ever emits `outcome:'used'` when `exported.length >= 1` (`siblingPlanFetch.mjs:259,265`), so
  `used`+`count:0` is mechanically unreachable today; the spec's "normalize to `empty`" is a defensive guard.
  *A:* keep the guard (robust against a future manifest producer or a hand-edited manifest) but note it is
  currently vacuous. *Doc:* criterion 7 (no behaviour change).
