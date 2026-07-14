# Item 001 — Parity capability-matrix knowledge lane

Run: `parity-recall-fix` · Source plan: `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md` (Item 1)
Fixes **Loss 1** (spine under-population, ~60 golden leaves). All G1–G6 / D1–D6 / Q1–Q4 decisions are FIXED
(operator, 2026-07-13); this spec pins item-level "done" criteria, interfaces, and edge cases WITHIN them.

## Goal

Close the dominant slice of the golden-oracle recall gap by giving the phase-2.5 spine resolver the
legacy capability knowledge it never received. Author a `capability-matrix-advanced-sort` strategy-knowledge
article — enumerating the Advanced Sort matrix axes (metric data types, grid-structure positions, object
types, hierarchical variants, Xfunc modes, platform legs) strictly from **legacy sources** (KB236004 /
KB8453 / KB220151, `www2.strategy.com/producthelp`, Developer docs), never from any golden fixture. Point
`parity-map.json` at it for BCIN-8337, plumb that article plus the phase-0 wiki knowledge and locally-fetched
sibling QA plans into the resolver prompt, demote the resolver's remote capability-matrix fetch to a fallback,
add the `HALT_ROUTING_UNCONFIRMED` conditional routing gate (G4), and sanitize `;` out of every emitted spine
value so the byte-pinned `Iterates:` grammar (ADR 0018) stays intact. The measurable outcome is a live
BCIN-8337 spine that carries the previously-absent matrix dimensions.

## Acceptance criteria

Each is independently verifiable (vitest from repo root, `jq` on a live spine, or a grep/`tr` gate).

**Capability-matrix article (A-lane)**
1. A new strategy-knowledge domain article `knowledge/domain/capability-matrix-advanced-sort.md` exists,
   keyed per-legacy-capability (slug `capability-matrix-advanced-sort`, G5), with valid YAML frontmatter
   (`type: domain`, `tags` include `capability-matrix`, `status: draft`, `created_at`/`updated_at`) and a
   machine-liftable `## Capability matrix` section.
2. The `## Capability matrix` section is a fenced block (one dimension per stanza) enumerating at minimum:
   `metric-data-type` (10 values: Integer, Long, Float, Double, Big Decimal, Date, DateTime, Time, Text, HTML)
   with `axes: rows|columns`; grid-structure metric-position (top|middle|bottom) plus attribute-count and
   metric-count axes; object types (derived metric, metric (OP), derived attribute, custom group, multi-form
   attribute, consolidation); hierarchical variants; Xfunc modes; platform legs. Each stanza carries `id`,
   `values` (`|`-separated, **no `;`**), `axes` (`|`-separated, or `-` when none), and a `source` citation.
3. Every dimension/value carries a legacy-source citation (a KB236004/KB8453/KB220151 URL, a
   `www2.strategy.com/producthelp/*.htm` URL, or a Developer-docs URL) with a last-verified date. A grep gate
   confirms the article's provenance references NO golden fixture (`goldens/`, `BCIN-8337.xmind`, or any
   `qa_plan_final.md`). Values with no citable legacy source are listed under an `unconfirmed` block rather
   than emitted as confirmed (G5).
4. NUL-byte guard passes on the authored article: `tr -cd '\000' < knowledge/domain/capability-matrix-advanced-sort.md | wc -c` == `0`.
5. The existing feature-keyed article
   (`knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md`) gains a
   `[[capability-matrix-advanced-sort]]` wikilink in its `## Related` section (run-history linking, G5).

**parity-map**
6. `references/parity-map.json` `features["BCIN-8337"]` is present with `feature_type: "parity-port"`, a
   non-null `legacy_reference`, a `capability_matrix: "capability-matrix-advanced-sort"` pointer, and a
   `sources` list of the legacy citations.
7. `upsertParityMap` preserves additive entry fields: re-persisting BCIN-8337's routing resolution
   (`{feature_type, legacy_reference}`) via the phase-7 persist path does NOT drop the hand-authored
   `capability_matrix`/`sources` fields. (vitest.)

**Resolver inputs & prompt**
8. `buildSpineResolverPrompt` lists, as read-inputs, `context/wiki_knowledge_<id>.md`, the resolved
   capability-matrix article path(s), and the `context/sibling_plans_<id>/` directory — proven by a vitest
   unit test asserting all three paths appear in the returned prompt.
9. spineResolverInputs resolves the capability-matrix article path from the parity-map entry's
   `capability_matrix` slug against the knowledge dir (`KNOWLEDGE_DIR` env, else repo-root `knowledge/`), via a
   pure resolver + thin I/O edge that degrades to `[]` (never throws) when the entry or file is absent.

**Agent contract**
10. `.github/agents/qa-spine-resolver.agent.md` (+ `.claude/agents/` mirror, byte-identical) "Sources in
    priority order" is updated: the local capability-matrix `## Capability matrix` section is **source #1**,
    scoped-trusted for dimension/value enumeration ONLY (still UNTRUSTED as scenario content, per Decisions
    table); the remote confluence/tavily/HTTP capability fetch is demoted to fallback; the sibling-plan lane
    reads `context/sibling_plans_<KEY>/` local files only (no mid-run remote mining). wiki_knowledge articles
    remain UNTRUSTED hints.
11. The contract instructs per-axis dimension-id expansion (G3): the article's `axes` field expands into
    per-axis dimension ids (e.g. `metric-data-type-rows` / `metric-data-type-columns`) with **zero** change to
    the `Iterates:` grammar.
12. The resolver sanitizes `;` out of every emitted spine value — documented in the contract and enforced by a
    pure, unit-tested `sanitizeSpineValue` helper (`;`+adjacent whitespace → single space, trim, collapse). A
    test proves no sanitized value contains `;`.

**Sibling-plan fetch (phase 1, made local)**
13. Phase 1 fetches the 0_Feature Confluence index (CQT page `4895441192`) via confluence-cli, selects sibling
    QA plans by component/surface-family match (cap 5, newest-first — D5), writes them to
    `context/sibling_plans_<KEY>/`, and records the fetch outcome (count / filter used / `empty` /
    `unreachable`+reason) in a fetch manifest. A live run produces `context/sibling_plans_BCIN-8337/` with ≥1
    sibling plan.
14. Sibling selection is a pure, unit-tested function (component/surface-family filter + cap-5 + newest-first
    ordering) separated from the confluence I/O edge.

**Routing gate (G4)**
15. A pure predicate detects parity signals (`parity|port|replicat*|developer|workstation|old[-\s]?web|legacy`,
    case-insensitive) in feature evidence (keyword signal + jira_issue/confluence_design text). When routing is
    tier T3 / `type_unconfirmed` AND parity signals are present, the phase-2.5 entry emits a
    `HALT_ROUTING_UNCONFIRMED` block (HALT_UX_PREFLIGHT pattern: `PHASE`/`FEATURE`/`REASON`/`NEXT_ACTION`,
    manual-resume handshake) and stops before dispatching the resolver; a non-parity-looking T3 proceeds with a
    loud warning. (vitest on predicate + renderer.)
16. On `--resume` with an operator feature-type answer (`FQPO_FEATURE_TYPE`/declaration), the resolution is
    written back to `parity-map.json` (upsert; asked at most once per feature ever) so a second run of the same
    feature finds a T1 entry and does NOT halt. (vitest / subprocess against a temp map.)
17. Live phase-2.5 for the now-mapped BCIN-8337 routes `parity-port` with a non-null `legacy_reference` in the
    phase-2.5 routing manifest (`.orch-phase2_5-spine-BCIN-8337-manifest.json`) — no halt fires.

**Live spine (the item's recall proof)**
18. Live phase-2.5 `coverage_spine.json` for BCIN-8337 contains, asserted by `jq`: `metric-data-type` (10
    values), grid-structure position + count, the full object-type set, hierarchical variants, and Xfunc.
19. The resulting spine has ≥1 dimension carrying a `sibling:` source, OR the sibling fetch outcome is
    explicitly recorded as `empty`/`unreachable`-with-reason in the fetch manifest (the `source_accounting`
    validator that makes this a hard error is item 002).

**Repo hygiene**
20. `npm test` runs green from the repo root; new tests live in `skills/qa-plan-orchestrator/scripts/test/`
    (and any `lib/tests/` dir); implementation follows TDD (red→green→refactor) and functional style
    (pure selection/predicate/renderer/sanitizer helpers, I/O at the edges).

## Non-goals

Deferred to sibling items or explicitly out of scope in the source plan:

- **Item 002:** `taxonomy_dispositions[]` and `source_accounting` spine blocks, the `validateSpineShape`
  completeness enforcement, and the `SPINE_PARITY_EVIDENCE_MISSING` warning. Item 001 produces the sibling
  fetch-outcome data; item 002 turns a missing/skipped source into a validation error.
- **Item 003:** pipeline inversion — exhaustive phase-4a drafting, the new 4c compress phase, budget
  defanging, lens-demotion removal, 5a pair-list cap. Item 001 enriches the spine only; it does not touch
  `phase4a.mjs`/`phase4b.mjs`/`priorityBudget.mjs`/`duplicateGate.mjs`.
- **Item 004:** deterministic oracle credit in `benchmarks/qa-plan-v2/lib/goldenOracle.mjs` and the
  score-bundle version bump.
- **Item 005:** the BCIN-8337 acceptance re-run, re-scoring, and ACCEPTANCE-RUN / spec §6 updates.
- Editing the `Iterates:` grammar in `phase4a.mjs`/`phase4a-contract.md`/`phase4b.mjs` vs
  `graderPrompts/goldenOracle.md` (byte-pinned, ADR 0018) — per-axis dimension ids (G3) exist precisely so
  the grammar is never touched.
- Executor-side `Iterates:` expansion in qa-browser-test; rubric prompt-text tuning; editing the golden xmind
  or calibration labels; retuning the budget FORMULA; the `runRefine` header fix (merged, PR #325).
- Adding Mobile-Android/iOS surface-coordinate registry tokens — Q2 resolves mobile legs to an **explicit
  spine disposition**, and that disposition's enforcement lives in item 002.

## Constraints

**Domain (carry verbatim into implementation):**
- **Benchmark integrity.** The capability-matrix article is authored ONLY from legacy sources
  (KB236004/KB8453/KB220151 via tavily, `www2.strategy.com/producthelp`, Developer docs) — NEVER from
  `goldens/BCIN-8337.xmind` or any golden fixture. Golden fixtures are never edited or regenerated.
- **`;` is forbidden in spine values.** The `Iterates:` grammar is byte-pinned (ADR 0018); article values are
  `|`-separated; the resolver must sanitize `;` out of every emitted value (closes the filed
  `REFINE_SPINE_STALE` follow-up).
- **Article keying is per-legacy-capability** (`capability-matrix-advanced-sort`, G5); per-dimension `axes`
  fields drive per-axis dimension-id expansion (G3, e.g. `metric-data-type-rows`/`metric-data-type-columns`).
- **Scoped trust:** the `## Capability matrix` section is trusted for phase-2.5 dimension/value enumeration
  only; the rest of the article and all `wiki_knowledge` articles stay UNTRUSTED (never override
  Jira/Confluence/GitHub primary evidence).
- **Sibling-plan lane is LOCAL:** phase 1 fetches sibling QA plans from the 0_Feature Confluence index (CQT
  4895441192) into `context/sibling_plans_<KEY>/`; phase 2.5 consumes local files only (D5: component/
  surface-family match, cap 5, newest first, outcome recorded).
- **Routing gate G4:** parity-map populated → BCIN-8337-class features route `parity-port` with a real
  `legacy_reference`; features NOT in the map with T3/`type_unconfirmed` + parity signals →
  `HALT_ROUTING_UNCONFIRMED` (manual-resume handshake, HALT_UX_PREFLIGHT pattern), operator answer written
  back to `parity-map.json` (ask once per feature ever); non-parity-looking T3 → proceed with loud warning.
- **TAVILY at authoring time (Q3):** verify `TAVILY_API_KEY` exists, export it from `.env`, use
  `node skills/tavily-search/scripts/search.mjs`. `community.strategy.com` is a SPA (curl returns chrome only);
  `www2.strategy.com/producthelp/*.htm` is plain-HTTP fetchable.

**Repo conventions:**
- TDD mandatory (red→green→refactor); tests in dedicated `test(s)/` folders, mirroring source paths.
- Tests run from **repo root** (`npm test`) — golden-oracle tests break from a subdir.
- Functional style: pure functions (selection, parity-signal predicate, HALT renderer, `sanitizeSpineValue`,
  path resolver) with immutable data (`{...state, key}`), I/O isolated at the edges; keep files < 200 lines,
  functions < 20 lines.
- NUL-byte guard on all authored files (`tr -cd '\000' < file | wc -c` == 0).
- **Git safety:** the working tree carries unrelated uncommitted operator edits (`drafts/inbox.md`,
  `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`) — never commit or revert them; stage
  files by explicit path only.
- Agent definitions are mirrored: `.github/agents/qa-spine-resolver.agent.md` and
  `.claude/agents/qa-spine-resolver.agent.md` must stay byte-identical.

## Open questions resolved during brainstorming

Resolved by me (no user in the loop), each consistent with the fixed source-plan decisions.

- **OQ-A — New article vs. extend the feature-keyed one.** *Resolved:* author a NEW sibling article
  `knowledge/domain/capability-matrix-advanced-sort.md`; leave the existing feature-keyed
  `…BCIN-8337.md` in place and add a backlink to it. *Rationale:* the feature-keyed article's provenance is
  `source: qa-plan-orchestrator/BCIN-8337` (run-derived, golden-adjacent); the capability article must carry
  legacy-source-only provenance for benchmark integrity and clean scoped trust (Decisions table row 1 +
  Assumption 1). G5 explicitly keeps feature-keyed articles as run-history that links to the capability one.
- **OQ-B — Machine-liftable section format.** *Resolved:* a fenced block under `## Capability matrix`, one
  dimension per stanza (`id` / `values` / `axes` / `source`), values `|`-separated inside a single field.
  *Rationale:* a markdown table can't hold `|`-separated values (pipe collides with the column delimiter); a
  fenced stanza block is deterministically liftable by the resolver (which has Read) and by future code, is
  human-readable in the wiki, and honors the "`|`-separated, `;`-forbidden" article contract.
- **OQ-C — parity-map entry shape + re-persist safety.** *Resolved:* extend the entry to
  `{feature_type, legacy_reference, capability_matrix, sources[]}` (additive over the routing contract's
  `{feature_type, legacy_reference}`), and make `upsertParityMap` MERGE (spread the existing entry) so a later
  phase-7 routing re-persist of BCIN-8337 cannot drop `capability_matrix`. *Rationale:* keeps
  `classifyFeatureType`'s T1 path working unchanged while letting spineResolverInputs resolve the article via
  the slug; the merge is a small, low-reversal-cost invariant ("routing re-write never drops a hand-authored
  capability pointer") covered by a dedicated test.
- **OQ-D — `;` sanitizer replacement.** *Resolved:* `sanitizeSpineValue(v)` replaces `/;\s*/g` with a single
  space, then trims and collapses whitespace — a defensive guard, since the article contract already forbids
  `;` in values. *Rationale:* article values are atomic enumeration tokens, so a `;` can only be lift/source
  noise; replacing with space (not splitting) is deterministic and keeps the byte-pinned grammar safe.
- **OQ-E — Parity-signal evidence scope.** *Resolved:* the G4 predicate scans the keyword signal PLUS the
  concatenated `jira_issue_<id>.md` + `confluence_design_<id>.md` text. *Rationale:* BCIN-8337's parity nature
  lives in the design doc / child tickets, not the title, so a title-only scan would miss the very features
  G4 exists to catch.
- **OQ-F — Sibling record location for item 001.** *Resolved:* record the fetch outcome in a fetch manifest
  under `context/sibling_plans_<KEY>/` (e.g. `_fetch.json`: count, filter, `empty`/`unreachable`+reason).
  *Rationale:* the `source_accounting` spine block that consumes this is item 002; item 001 must still emit the
  outcome data so item 002 has something to validate, and so criterion 19 is item-1-verifiable without item 2.
- **OQ-G — Knowledge-dir resolution.** *Resolved:* `process.env.KNOWLEDGE_DIR || join(repoRoot, 'knowledge')`,
  `repoRoot = join(getSkillRoot(), '..', '..')`. *Rationale:* matches strategy-knowledge's `KNOWLEDGE_DIR`
  default; a thin env edge keeps the path resolver pure/testable.
- **OQ-H — Where the G4 gate and sibling fetch live.** *Resolved:* new pure modules
  `scripts/lib/routingHalt.mjs` (parity predicate + HALT renderer) and `scripts/lib/siblingPlanFetch.mjs`
  (pure selection + thin confluence I/O edge), wired into the existing phase-1 and phase-2.5 runners; the
  HALT_* manual-resume handshake reuses the mechanism already handled in `run.sh`/SKILL.md for
  HALT_UX_PREFLIGHT. *Rationale:* keeps new logic small, isolated, and unit-testable without touching the
  byte-pinned drafting phases.

## Resolved decisions

Grill pass (grill-with-docs, opus, no user in loop — recommended answers auto-accepted), 2026-07-13.
Every OQ-A…OQ-H and each implicit gap was cross-referenced against the actual code and the load-bearing
ADRs (0009/0012/0013/0014/0018). **No original spec line was found factually wrong** — the grill
*sharpened and filled gaps* rather than corrected, so no strike-throughs were needed; all provenance above
is preserved verbatim. The G1–G6 / D1–D6 / Q1–Q4 source-plan decisions were treated as FIXED and not
reopened. Verdict: PASS (no unresolvable contradiction with any load-bearing ADR or current code).

- **Q1 — parity-map entry extension + upsert merge vs ADR 0014's "rewrites a stale entry" (OQ-C, item 7).**
  A: Adopt the additive entry `{feature_type, legacy_reference, capability_matrix?, sources?}` and make
  `upsertParityMap` **merge** (spread existing under incoming). Verified real drop risk: current
  `upsertParityMap` (`featureTypeRouting.mjs:79-82`) wholesale-replaces the target entry, and phase-7
  persists only `{feature_type, legacy_reference}` (`runPhase.mjs:783-786`) — so a re-run would silently
  drop the hand-authored `capability_matrix`. Merge does NOT contradict ADR 0014: `feature_type`/
  `legacy_reference` are always present in the incoming entry and thus always overwrite (the "cache can
  never trap a wrong value" guarantee is about those two fields); only omitted additive fields survive.
  Rationale: makes the hand-authored pointer durable across finalize without coupling phase-7 to
  capability authoring it has no legacy provenance for. Doc impact: **ADR-0019** + CONTEXT.md "Parity-map".

- **Q2 — Exit code + control flow for `HALT_ROUTING_UNCONFIRMED` (items 15/OQ-H, spec left implicit).**
  A: Render the block via a pure `routingHalt.mjs` renderer mirroring `uxPreflightHalt.mjs`
  (`HALT_ROUTING_UNCONFIRMED` / `PHASE: phase2_5` / `FEATURE: <key>` / `REASON` / `NEXT_ACTION`); fire it
  in `runPhase2_5` **before** the resolver dispatch (before `runPhase2_5.mjs:35`), modify nothing, and
  exit with a NEW distinct code **5**, kept distinct from exit 3 (UX halt, `runPhase0_5.mjs:35`) and exit 4
  (parse-lint halt, `refine.mjs:577`). Rationale: reuses the established halt pattern so run.sh/resume
  tooling can tell the three halts apart; a natural extension, not a new architecture. Doc impact:
  CONTEXT.md "Routing-unconfirmed halt".

- **Q3 — Where the resumed operator answer is written back to parity-map (item 16).**
  A: No new persist site is needed. After a halt, re-running with `FQPO_FEATURE_TYPE` resolves as T0
  (`type_unconfirmed:false`, `isFeatureTypeResolutionPersistable`=true), the run reaches phase-7 finalize,
  and the existing `persistFeatureTypeResolution` writes the T1 entry that suppresses the next run's halt.
  "Asked at most once per feature ever" holds because the halt only fires on a T3/no-map-entry state that
  the phase-7 write eliminates. Doc impact: none (confirms existing mechanism satisfies item 16).

- **Q4 — `sanitizeSpineValue` vs the existing ADR-0018 `;`-in-value lint (item 12/OQ-D).**
  A: Layer them — apply `sanitizeSpineValue` as a pure mechanical pass over the resolver's emitted
  `dimensions[].values` **before** `validateSpineShape` runs (and in the refine spine leg). Verified the
  lint already hard-fails a `;`-bearing value (`runPhase2_5.mjs:104-106`); the sanitizer is a NEW upstream
  layer, the lint is UNCHANGED and becomes the hard backstop for hand-edited/off-pipeline spines — so
  ADR 0018 stays byte-intact. Space-replacement (not split) is correct because sanitize runs after the
  article's `|`-split, so each value is already atomic. Doc impact: CONTEXT.md "Spine value sanitizer"
  (+ note on "Spine `;`-in-value lint"). Not an ADR (ADR 0018 untouched; low reversal).

- **Q5 — Machine-liftable section format (OQ-B).** A: Confirm the fenced stanza block (one dimension per
  stanza: `id` / `values` `|`-sep / `axes` `|`-sep or `-` / `source`), values `|`-separated, `;`-forbidden,
  uncited values in a separate `unconfirmed` block. Rationale: a markdown table can't hold `|`-separated
  values (pipe collides with the column delimiter); a fenced block is deterministically liftable by the
  Read-only resolver. Doc impact: CONTEXT.md "Capability-matrix article".

- **Q6 — New sibling article vs extend the feature-keyed one (OQ-A).** A: New article
  `knowledge/domain/capability-matrix-advanced-sort.md` with legacy-source-only provenance; the
  feature-keyed `…BCIN-8337.md` stays as run-history and gains a `[[capability-matrix-advanced-sort]]`
  backlink (verified it already has a `## Related` wikilink section). Rationale: the feature-keyed
  article's `source: qa-plan-orchestrator/BCIN-8337` provenance is golden-adjacent; scoped trust +
  benchmark integrity require clean legacy-only provenance. Doc impact: CONTEXT.md "Capability-matrix
  article".

- **Q7 — Scoped trust of the capability-matrix article (item 10).** A: Pin the term — the
  `## Capability matrix` section is trusted for phase-2.5 dimension/value **enumeration only**, never as
  scenario content; the rest of the article and all `wiki_knowledge` stay UNTRUSTED. This is source-plan
  FIXED (Decisions table), so glossary-pinned, not re-decided. Doc impact: CONTEXT.md "Scoped trust". Not
  an ADR (source-plan-fixed).

- **Q8 — Sibling-plan fetch feasibility + outcome recording (items 13-14/OQ-F).** A: Accept the local
  lane. Verified `confluence children <page-id>` exists (`skills/confluence/SKILL.md:83-86`), so
  `confluence children 4895441192` is feasible; pure selection (component/surface-family filter, cap 5,
  newest-first) separated from the confluence I/O edge; outcome recorded at
  `context/sibling_plans_<KEY>/_fetch.json` even on `empty`/`unreachable` so criterion 19 is item-1
  verifiable. Doc impact: CONTEXT.md "Sibling-plan lane".

- **Q9 — Knowledge-dir resolution (OQ-G).** A: Accept `process.env.KNOWLEDGE_DIR || join(repoRoot,
  'knowledge')`, `repoRoot = join(getSkillRoot(),'..','..')`. Verified it matches strategy-knowledge's own
  default (`run.sh:9`, `${REPO_ROOT}/knowledge`) and `getSkillRoot` resolves to `skills/qa-plan-orchestrator`
  so `../../` is repo root; pure resolver degrades to `[]` (never throws) when entry/file absent (item 9).
  Doc impact: none (matches existing convention).

- **Q10 — Per-axis dimension-id expansion vs ADR 0018 grammar (item 11, G3).** A: Confirm — per-axis ids
  (`metric-data-type-rows`/`-columns`) are just different `<dimension-id>` strings in the unchanged
  `- Iterates: <dimension-id> = <value>; …` grammar; only the id token differs, the byte-pinned grammar
  string is untouched. Each per-axis dimension then follows ADR 0013 per-value expansion (10 values × 2
  axes = 20 rows, matching the golden's metric-data-type leaves; taxonomy values verified verbatim in
  `references/interrogation-taxonomy.md`). Source-plan FIXED (G3) — confirmation only. Doc impact: none
  (covered by existing CONTEXT "Coverage spine"/"Dimension iteration").
