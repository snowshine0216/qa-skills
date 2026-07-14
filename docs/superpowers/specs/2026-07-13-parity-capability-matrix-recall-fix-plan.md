# Plan: Close the golden-oracle spine-dimension recall gap — capability-matrix knowledge lane + generate-all-then-compress pipeline

Status: DRAFT v2 — awaiting operator approval (plan gate).
Trigger: BCIN-8337 acceptance run (`output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-12.md`)
left one criterion NOT CERTIFIED: spine-dimension recall on previously-missing branches = **8/96 (8.3%), UNTRUSTED**.
Operator direction: (1) fix structurally via knowledge enhancement, NOT rubric-prompt tuning (the
2026-07-12 Rule-2 tuning attempt was a measured negative result, `drafts/inbox.md`); (2) structurally
fix the phase-4a priority budget; (3) invert dedup: generate all candidate scenarios first, dedup at
the end — accurate budgets are not achievable up front.

## Context (required)

### The recall gap: three stacked losses

The 88 missed golden leaves distribute: Sort Rows 36, Sort Columns 33, Hierarchical Sort 8,
Platform 6, Xfunc 3, UX/SE design 2.

**Loss 1 — Spine under-population (~60+ leaves; dominant, knowledge-shaped).**
The run's `coverage_spine.json` has 13 dimensions; the golden's biggest matrix axes are absent:
metric data types (Integer…HTML ×2 axes, ~20 leaves — even though `references/interrogation-taxonomy.md:10-19`
lists exactly these values as backstop); grid-structure positions (metric top/middle/bottom ×
attr 1/2/3 × metric 1/2, ~38 leaves); most object types (multi-form, derived metric/attribute,
custom group, metric-OP); hierarchical variants; Xfunc; mobile legs (registry has no tokens).
Why: `scripts/lib/spineResolverInputs.mjs:90-96` hands `qa-spine-resolver` only the Jira issue,
Confluence design doc, `surface-coordinates.md`, and `interrogation-taxonomy.md`. The legacy
capability matrix — the parity-port primary per `.github/agents/qa-spine-resolver.agent.md:30-44` —
is a remote degraded-optional fetch; `references/parity-map.json` is an empty stub; and the
strategy-knowledge article that already holds this content
(`knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md`)
is retrieved at phase 0 but never passed into phase 2.5. `validateSpineShape`
(`scripts/lib/runPhase2_5.mjs:97-118`) checks shape, never completeness → thin spines pass silently.

**Loss 2 — Enumeration collapse in phase-4a.** The final plan has 54 `Applies to:` lines and zero
`Iterates:` lines. Under the priority-budget directive (`phase4a.mjs:11-15`), the "state a behavior
ONCE" mandate (`phase4a.mjs:141`), and the 60,667 B size ceiling (ADR 0018), multi-value dimensions
collapsed into single prose scenarios. Phase-6 passed because absent dimensions have no ledger rows
to prove.

**Loss 3 — Scoring cannot see declarations; the judge's tree-analysis is fragile.** The acceptance
run used rubric v2 (pre-recall-credit); the scorer (`benchmarks/qa-plan-v2/lib/goldenOracle.mjs`)
hands the judge raw plan text with no mechanical expansion. Calibration trust fails on judge failure
modes (multi-form sibling-repetition detection, axis-path strictness) that rubric-text edits
measurably do not fix.

### Priority-budget findings (2026-07-13 investigation)

- **History:** introduced 2026-07-11 (`67f8845e`, shipped in #316/#317 v0.15.32.0). The formula
  `budget = ledgerRows + spineDimensionValues` is self-labeled `(placeholder, §8.1)` and has been
  **byte-identical since birth — never retuned**. The §8.1 calibration loop
  (`docs/2026-07-11-qa-plan-structural-coverage/items/001-spec.md:503-522`: "recall drop = budget
  cut real coverage → retune formula") was scaffolded but never exercised; the one benchmark signal
  it produced (recall 8.3%) was UNTRUSTED, so no retune happened.
- **Empirical (all 20 runs with a final plan):** exactly **one** run ever had a budget (BCIN-8337,
  budget 81). It **never bound numerically** — drafts grew monotonically 43→48→54→56→58, every band
  check `pass`, zero scenarios cut citing the budget. But the budgeted run under-produced the
  un-budgeted baseline of the same feature at every phase (4a 48 vs 54; 4b 54 vs 67; final 58 vs 76)
  — consistent with "aim for ≤ N" inducing drafting conservatism rather than the cap clipping.
  Confound stated honestly: the baseline's 76 contained ~18–22 duplicates, so ~56 unique behaviors
  is roughly the dedup-clean equivalent; the *proven* coverage loss (88 golden leaves) came from the
  spine gap, not demonstrably from the budget.
- **Structural defects regardless of the confound:**
  (a) "cut below the line with a recorded disposition" (`covered-by:` / `deferred: below-budget`)
  is **prompt-only** — no validator checks it; silent drops are undetectable
  (grep: the tokens appear only in prompt strings, `phase4a.mjs:14,78,157`, `phase4b.mjs:14`);
  (b) `isDraftOverPriorityBudget` uses `>=`, so a draft sitting exactly AT budget already switches
  the phase-5a lens amplifier from blocking to advisory (`qaPlanValidators.mjs:2640-2648`) —
  over budget ⇒ fewer forced coverage additions, a perverse incentive §8.1 itself flags as a risk;
  (c) the formula's inputs scale with the spine, so once Item 1 enriches the spine the budget
  auto-grows — but stays uncalibrated, and with richer spines the un-validated cut discipline is
  exactly where scenarios would silently vanish.
- **Conclusion:** the budget is an uncalibrated placeholder that today functions only as a drafting
  suppressor and a lens-audit kill-switch. It should stop being an input to drafting and become a
  post-compression diagnostic.

### Sibling-QA-plan miner findings (2026-07-13 investigation)

The resolver contract (`qa-spine-resolver.agent.md`, "Sources in priority order" #2) mandates mining
sibling QA plans from the 0_Feature Confluence index (CQT page 4895441192) for recurring dimensions,
for ALL feature types. **In the benchmark run it never executed**: zero of the 13 spine dimensions
carry a sibling-plan source (observed sources: `workflow:` design doc/contracts, `kb:mstr-docs`
producthelp pages from the resolver's own developer-parity research, `jira:`, taxonomy backstop);
no 0_Feature/CQT trace exists anywhere in the run dir; and no `unconfirmed[]` entry accounts for the
skip — unlike source #1, source #2 has **no attempt-accounting requirement**, so silent non-execution
is invisible. Contributing factor: feature-type routing handed the resolver
`feature_type: enhancement, legacy_reference: null, source: keyword-heuristic (tier T3),
type_unconfirmed` (`.orch-phase2_5-spine-BCIN-8337-manifest.json`) — the canonical parity-port
feature wasn't even routed as parity because `parity-map.json` is empty. Failure shape is identical
to the capability-matrix lane: **remote + optional + unaccounted → silently skipped**. This matters
for recall because the 0_Feature corpus is authored by the same QA org whose decomposition style the
golden encodes — sibling plans are where recurring matrix dimensions (metric data types, grid
structure) would have been mined from. (Ironically, the resolver contract's own schema example is
`"id": "metric-data-type", "values": ["Integer", …, "HTML"]` — the exact dimension the run missed.)

### Generate-all-then-dedup feasibility (2026-07-13 investigation)

Feasible — the machinery already exists and is wired together in the `--refine` verb:
- **Merge engine:** `scripts/lib/refine.mjs` (`merge-into`/`supersede`/`add`/`no-change` diff→apply).
- **Loss-proof validators:** `validateDraftCoveragePreservation` (`qaPlanValidators.mjs:1633-1668`,
  every unaudited disappearance fails), audit sidecar (`coveragePreservationAudit.mjs`),
  `validateSpineCoverage` per-value proof (`spineCoverageValidator.mjs:59-105`),
  journey-table preservation.
- **Candidate detector:** `duplicateGate.mjs` `findDuplicateCandidates` (lexical token-overlap ≥0.6,
  same function the benchmark oracle uses).
- **Merge target:** the `Applies to:`/`Iterates:` grammar — N per-surface/per-value scenarios
  compress into 1 scenario + matrix lines with per-value proof retained.
- **Precedent:** phase 4.5 XF audit is already generate-then-filter with per-item accountability
  (`xfAuditTransformer.mjs` — every reservoir entry gets APPLIED/ALREADY_COVERED/SKIPPED, nothing
  drops unaccounted).

Known obstacles (each addressed in Steps): phase-6 hard-fails >1.25× budget; drafting contracts ban
enumeration ("state ONCE", roll-up/bare-sampling bans); the phase-5a duplicate pre-pass is O(n²)
with flagged pairs injected inline into the prompt (explodes at 150+ near-identical titles);
review-loop cost scales with scenario count (FQPO_PHASE_MAX_ATTEMPTS=5); bulk removal needs one
sidecar entry per merged scenario. Largest plan to date: 88 scenarios / 60,667 B — exhaustive
drafting is 2-3× that, so compression must run BEFORE the review phases.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Where the legacy capability matrix lives | strategy-knowledge article with machine-liftable `## Capability matrix` section (tag `capability-matrix`), retrieved per-feature | Static `references/capability-matrix/<KEY>.md` in the skill | Low |
| Trust status of capability-matrix articles | Scoped trust: trusted for phase-2.5 dimension/value enumeration only; still UNTRUSTED as scenario content in phases 3/4 | Keep fully untrusted → gap persists | Low |
| Pipeline shape | **Generate-all-then-compress**: 4a/4b draft exhaustively (per ledger row / per value, no budget directive), new phase 4c mechanically+agent compresses into `Applies to:`/`Iterates:` form before 4.5/5a | Keep dedup-at-drafting and only enrich the spine (smaller delta, but recall then depends on drafter restraint calibration — the thing proven hard to calibrate) | **High** — this re-inverts the #316 architecture; contracts, validators, and prompts all change. Scrutinize this row hardest. |
| Priority budget role | Removed from 4a/4b prompts entirely; recomputed post-compress as a **diagnostic band** recorded in run telemetry (per §8.1); phase-6 rail applies to the compressed count only | Keep as drafting directive with a calibrated formula (requires the calibration data we don't have; §8.1 loop never ran) | Low — directive strings and one validator call site |
| Lens-amplifier demotion trigger | Decouple from budget: lens gaps stay blocking; demotion (if any) keys off post-compress band, boundary `>` not `>=` | Keep `>=`-budget demotion (kill-switch fires exactly at budget) | Low |
| Cut accountability | No "below the line" cuts exist anymore: every drafted candidate must end covered, merged (audited), or out-of-scope (audited) — enforced by extending `validateDraftCoveragePreservation` to the 4a→4c boundary | Add a `deferred: below-budget` disposition validator (keeps cuts legal but audited) | Low |
| How the oracle credits declarations | Deterministic pre-pass in `goldenOracle.mjs`: expand `Iterates:` values against golden terminal leaves before the judge; judge sees only the residual; binding (sibling-repeated) branch names precomputed and passed as data | Rely on judge Rule 3 alone (proven fragile: 83.3% pinned calibration) | Medium — scoring-semantics change; bundle version bump for comparability |
| Spine completeness enforcement | Mandatory taxonomy-axis disposition block, enforced by `validateSpineShape` | Keep taxonomy advisory (status quo → silent thin spines) | Low |
| Mobile platform legs | Open question Q2 — default: explicit spine disposition | Add Mobile-Android/iOS tokens to surface-coordinates registry | Medium — registry tokens propagate to every future plan |

## Assumptions & open questions (required)

Assumptions:
1. **Benchmark integrity**: the capability-matrix article is authored from legacy sources
   (KB236004 / KB8453 / KB220151 via tavily, `www2.strategy.com/producthelp`, Developer docs) —
   **never from `goldens/BCIN-8337.xmind`**. The golden is used only to verify afterwards.
2. The pinned calibration replay (83.3%) is trend-only per the 2026-07-12 operator decision. The
   deterministic pre-pass makes matrix-leaf credit trustworthy by construction; recall is reported
   split (`deterministic` + `judge trusted|untrusted`).
3. Exhaustive 4a drafting may exceed one subagent's comfortable output (~150-250 scenarios);
   mitigation: shard 4a by ledger section / top-layer into parallel drafting agents (phase 1
   already runs parallel source-family agents — same pattern).
4. Compress-before-review keeps 5a/5b prompt sizes and the O(n²) duplicate-pair block at today's
   scale; a defensive cap on the inline pair list is added anyway.

Open questions — ALL RESOLVED (operator 2026-07-13, defaults accepted; token budget explicitly
not a concern):
- **Q1 — Recall target:** ≥70% combined (deterministic + trusted-judge) on BCIN-8337, dup <5%,
  final size ≤ 60,667 B post-compress.
- **Q2 — Mobile legs:** explicit spine disposition (no registry tokens).
- **Q3 — TAVILY_API_KEY:** assumed available; verify at Item 1 authoring time.
- **Q4 — Rollout:** `FQPO_EXHAUSTIVE_DRAFT=1` flag first, flip default after one clean acceptance run.

## Grill-session resolutions (2026-07-13)

Operator-decided:
- **G1 — 4a enumeration unit = value-only** (per repeated axis), each candidate carrying its
  `Applies to:` line from the start. No value×surface cross-product — surface dedup stays the
  solved #316 machinery; surfaces remain checked at drafting (Applies-to contract), phase 6
  (platform_matrix + platform-leg-scope proof), and post-compress (preservation re-proof).
- **G2 — 4c over-compression guard = steps-identical rule.** A candidate group may merge ONLY when
  steps + expected results are identical modulo the iterated value (pure substitution); divergent
  expected results stay separate scenarios. Phase-5a's enumerate-vs-iterate challenge remains the
  human backstop.
- **G3 — Axis encoding = per-axis dimension ids** (`metric-data-type-rows` / `metric-data-type-columns`),
  expanded mechanically by the resolver from the capability-matrix article's "axes" field. Zero
  `Iterates:` grammar change; drafter authors per-axis scenarios; axis-path calibration
  disagreements dissolve via own-axis evidence.
- **G4 — Routing gate = conditional halt.** T3/type_unconfirmed routing + parity signals in evidence
  (Developer/legacy/old-Web/parity keywords) → `HALT_ROUTING_UNCONFIRMED`; operator's answer is
  written to parity-map.json (asked once per feature, ever). Non-parity-looking T3 proceeds with a
  loud warning.
- **G5 — Article keying = per-legacy-capability** (e.g. `capability-matrix-advanced-sort`), cited to
  KB/producthelp URLs with last-verified date; parity-map points features at it; feature-keyed
  articles remain run-history linking to it; uncited values degrade to `unconfirmed[]`.
- **G6 — Below-target protocol = one iteration round, then ship.** Analyze residual misses, one
  adjustment round (naming alignment / per-axis ids / matcher normalization), re-run once; if still
  below target, ship the improvements, record the honest number, file the residual as a named
  follow-up.

Codebase-derived (stated, not asked):
- **D1 — Phase order: 4a (sharded by ledger section, parallel) → 4c compress → 4b canonical
  grouping → 4.5 → 5a/5b → 6.** Compress precedes 4b because 4b is a single-agent full-draft
  rewrite; compressing first keeps 4b and all review phases at today's draft scale. ("c" = compress,
  not sequence position.)
- **D2 — Compress mechanics:** mechanical grouping (`findDuplicateCandidates`) → new `qa-compress`
  agent modeled on qa-refine-diff (JSON-validated merge dispositions, one candidate group per call)
  → mechanical assembly reusing the refine.mjs apply engine + audit sidecar; parse-lint on the
  assembled draft.
- **D3 — Lens demotion removed entirely:** the 9-lens audit is always blocking (bounded set; the
  budget kill-switch protected against a growth risk that no longer exists).
- **D4 — Deterministic matcher: exact normalized match only** (lowercase, trim, collapse
  whitespace/hyphens). No fuzzy matching; near-misses go to the judge.
- **D5 — Sibling selection:** component/surface-family match from the 0_Feature index, cap 5,
  newest first; outcome always recorded in `source_accounting`.
- **D6 — Golden's 2 non-behavioral URL leaves** (UX design / SE design): deterministically credited
  from the plan header's UX/Figma + design-doc rows when present; otherwise judge-scored. The
  golden is never edited.

## Steps

### Item 1 — Parity capability-matrix knowledge lane (fixes Loss 1; ~60 leaves)
Files: `skills/strategy-knowledge/**`, `knowledge/domain/…advanced-sort…BCIN-8337.md` (extend or sibling),
`skills/qa-plan-orchestrator/references/parity-map.json`, `scripts/lib/spineResolverInputs.mjs`,
`.github/agents/qa-spine-resolver.agent.md` + `.claude/agents/` mirror.
1. Machine-liftable article section format (values `|`-separated — `;` forbidden by the `Iterates:`
   grammar): dimension id, values, axes it repeats under, source citation.
2. Author the Advanced Sort capability-matrix article from legacy sources (Q3), keyed
   per-legacy-capability — `capability-matrix-advanced-sort` (G5): metric data types,
   grid-structure positions, object types, hierarchical variants, Xfunc modes, platform legs;
   each dimension records the axes it repeats under (drives per-axis id expansion, G3).
3. Populate `parity-map.json` for BCIN-8337 → the capability article + legacy source refs.
4. `spineResolverInputs.mjs`: pass phase-0 `wiki_knowledge_<featureId>.md` + capability-matrix
   articles + parity-map entry into the resolver prompt. Agent contract: local capability-matrix
   article = source #1 (trusted for dimension enumeration); remote fetch demoted to fallback;
   resolver sanitizes `;` out of emitted values (closes the filed `REFINE_SPINE_STALE` follow-up).
5. **Sibling-plan lane made local, like the capability matrix**: phase 1 gains a sibling-evidence
   fetch step — resolve the 0_Feature index (CQT 4895441192) via confluence-cli, select sibling
   features (same component/surface family), fetch their QA-plan pages into
   `context/sibling_plans_<KEY>/`, and pass those paths to the resolver. Phase 2.5 consumes local
   files only; no mid-run remote mining expected of the subagent.
6. **Routing fix** (G4): with `parity-map.json` populated, BCIN-8337-class features route as
   parity-port with a real `legacy_reference`. For features NOT in the map: T3/type_unconfirmed
   routing + parity signals in evidence → `HALT_ROUTING_UNCONFIRMED` (manual-resume handshake,
   HALT_UX_PREFLIGHT pattern); the operator's answer is written back to parity-map.json so each
   feature asks at most once. Non-parity-looking T3 proceeds with a loud warning.

### Item 2 — Mechanical spine-completeness contract
Files: `scripts/lib/runPhase2_5.mjs` (`validateSpineShape`), resolver agent contract, tests.
1. New spine block `taxonomy_dispositions[]`: every interrogation-taxonomy axis maps to ≥1 dimension
   or carries an explicit disposition + reason; `validateSpineShape` enforces (TDD).
2. Parity gate: routing = parity-port with no capability-matrix evidence consumed → loud
   `SPINE_PARITY_EVIDENCE_MISSING` warning + required `unconfirmed[]` rows.
3. **Per-source accounting**: new spine block `source_accounting` — one entry per contract source
   (`capability_matrix`, `sibling_plans`, `taxonomy_backstop`) with outcome
   `used | empty | unreachable | not-applicable` + evidence pointer; `validateSpineShape` requires
   the block, so a silently skipped source (the exact BCIN-8337 sibling-miner failure) becomes a
   validation error instead of an invisible gap.

### Item 3 — Pipeline inversion: exhaustive drafting → compress phase 4c → budget as diagnostic
Files: `phaseDescriptions/phase4a.mjs` + contract twin `references/phase4a-contract.md` (byte-pinned
sites per ADR 0018), `phase4b.mjs`, NEW `phaseDescriptions/phase4c.mjs` + runner wiring in
`runPhase.mjs`, `scripts/lib/refine.mjs` (extract reusable merge engine), `duplicateGate.mjs`,
`coveragePreservationAudit.mjs`, `priorityBudget.mjs`, `qaPlanValidators.mjs` (lens demotion),
`promptBuilders.mjs` (5a pair-list cap), SKILL.md phase table, new ADR.
1. **4a exhaustive** (G1): remove `buildPriorityBudgetDirective` from 4a/4b prompts. New mandate:
   one candidate scenario per ledger row per value — value-only, per repeated axis (G3), each
   candidate carrying its `Applies to:` line; NO value×surface cross-product. The "state behavior
   ONCE" / roll-up bans move OUT of 4a into 4c's output contract. Shard 4a by ledger section into
   parallel agents (D1).
2. **4c compress, between 4a and 4b** (G2, D1, D2): mechanical pre-pass (`findDuplicateCandidates`
   groups same-behavior candidates) + a new `qa-compress` agent (qa-refine-diff pattern,
   JSON-validated dispositions, one group per call) that merges a group into one scenario with
   `Applies to:`/`Iterates:` lines ONLY under the steps-identical rule — steps + expected results
   identical modulo the iterated value; divergent expected results stay separate. One audit-sidecar
   row per merged candidate; mechanical assembly via the refine.mjs apply engine. Post-conditions
   enforced by existing validators: `validateDraftCoveragePreservation` (4a-candidate-set → 4c
   output), `validateSpineCoverage` (every spine value still proven per-value), journey
   preservation, dup candidates ≤ threshold, parse-lint. Nothing may be dropped — only merged
   (audited) or out-of-scope (audited).
3. **Budget defanged**: `computePriorityBudget` no longer feeds any prompt; recompute after 4c and
   record `{candidate_count, compressed_count, band}` in `task.json` + run telemetry — this IS the
   §8.1 calibration data collection, run over real usage. Phase-6 band applies to compressed count.
   Lens demotion removed entirely — the 9-lens audit is always blocking (D3).
4. **5a defensive cap** on the inline duplicate-pair block in `promptBuilders.mjs` (pairs beyond N
   go to a sidecar file path reference).
5. New ADR documenting the inversion and superseding the affected §3 clauses of the
   structural-coverage spec (spec itself stays as history).

### Item 4 — Deterministic oracle credit (fixes Loss 3 without rubric-prompt tuning)
Files: `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`, score-bundle schema, tests. Pure functions, TDD.
1. Pre-pass: parse plan `Iterates:` declarations; deterministically credit golden terminal leaves on
   exact (case-insensitive) value match within the matching dimension, honoring binding ancestors;
   evidence = the declaration line; `credited_by: "declaration-expansion"`. Judge gets residual only.
2. Precompute the golden's sibling-repeated sub-branch names in code; inject into the recall
   manifest as data (fixes the multi-form detection root cause — data fix, not prompt rewording).
3. Recall reported split; score-bundle version bump.

### Item 5 — Acceptance re-run (proves it)
Regenerate BCIN-8337 end-to-end (same input-equivalence protocol as 2026-07-12), re-score, update
the ACCEPTANCE-RUN doc + spec §6 numbers. Re-run refine-leg dup check (0 new dups) and confirm
post-compress size ≤ baseline. Record the first real §8.1 telemetry row. Below-target protocol (G6):
one adjustment round + one re-run; if still < 70%, ship the improvements, record the honest number,
file the residual as a named follow-up.

Sequencing: Items 1+2 first (they gate everything), then 3, then 4 (parallelizable with 3), then 5.
Each item: worktree branch → TDD → self-test by spawning the affected subagent role → ship via PR.

## Verification (required)

- Item 1: live phase 2.5 for BCIN-8337 → `coverage_spine.json` contains metric-data-type (10 values),
  grid-structure position/count, full object-type set, hierarchical variants, Xfunc — assert by jq;
  unit test on `buildSpineResolverPrompt` includes knowledge paths.
- Item 2: vitest — `validateSpineShape` fails a spine missing a taxonomy axis without disposition,
  and fails a spine missing the `source_accounting` block or an entry per contract source;
  run without capability evidence prints `SPINE_PARITY_EVIDENCE_MISSING`.
- Item 1.5/1.6: live phase 1 produces `context/sibling_plans_BCIN-8337/` with ≥1 sibling plan;
  resulting spine has ≥1 dimension with a `sibling:` source or an explicit
  `source_accounting.sibling_plans = empty|unreachable` with reason; routing manifest shows
  parity-port + non-null `legacy_reference` for BCIN-8337.
- Item 3: vitest — 4c validator fails when a 4a candidate disappears without a sidecar row; fails
  when a spine value loses its per-value proof after compression; budget directive string absent
  from 4a/4b prompt builders (snapshot test); lens demotion no longer keyed to `isDraftOverPriorityBudget`
  at `>=` budget. Live: 4a candidate count ≥ ledger-row-value count; post-4c dup candidates below
  threshold; post-4c scenario count within phase-6 band; final bytes ≤ 60,667.
- Item 4: vitest — deterministic expansion credits a fixture leaf from an `Iterates:` line, refuses
  a near-miss (wrong dimension / binding ancestor); manifest carries the repeated-branch list;
  `npm test` green from repo root.
- Item 5: fresh `eval/golden_oracle_BCIN-8337.json` with combined recall ≥ target (Q1), dup < 5%,
  size ≤ baseline; telemetry row `{candidate_count, compressed_count, band}` present in task.json;
  results appended to the acceptance-run doc.

## Out of scope (required)

- Executor-side expansion of `Iterates:` into per-value browser executions in qa-browser-test
  (ADR 0018 non-goal; only `matrixExpansion.bcin8337.test.mjs` exists). Plan-level coverage only.
- Rubric prompt-text tuning for the pinned 83.3% calibration replay (operator-deferred, measured
  ineffective; superseded for matrix leaves by Item 4).
- Editing the golden xmind or calibration labels.
- Retuning the budget FORMULA itself — the formula becomes diagnostic-only; actual calibration waits
  for the §8.1 telemetry this plan starts collecting (needs multiple real runs).
- The `runRefine` header re-render fix (merged, PR #325).
