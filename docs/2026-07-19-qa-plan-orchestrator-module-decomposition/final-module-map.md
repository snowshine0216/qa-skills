# qa-plan-orchestrator `scripts/lib/` + `scripts/test/` — final module map (batch 9)

This supersedes `directory-map.md`, which was the **stage-1 proposal** (nothing moved yet, written
before batches 1–9 ran). Most of that proposal was realized; some of it was not (see "Divergences
from the stage-1 proposal" below) and one domain was deliberately never created (`phaseDrivers/` —
see "Judgment call: `phaseDrivers/` grouping"). `directory-map.md` is retained for its research
method and per-file reasoning (still useful history) but its domain list and mapping table are
**stale** — use this document for the current, accurate layout.

## Final state (verified 2026-07-22, end of batch 9)

- **313 production files** under `skills/qa-plan-orchestrator/scripts/**` (was 125 before batch 1).
- **0 modules over 200 lines, 0 functions over 50 lines** (was 36 oversized modules before batch 1).
- **Import cycles: `[]`** (was an 8-module SCC before batch 6 collapsed it).
- **Domain→entrypoint reverse dependencies: `[]`** (was 2, both closed in batch 9 — see below).
- `test-support/qpo-ratchet/baseline.json` is **empty across every category** (batch 9, task 2) —
  every prior grandfathered violation has genuinely been fixed, not just re-baselined.
- QPO test suite: **438 files / 4078 tests**, all passing.
- All nine `--close-batch batch-1` … `batch-9` checks exit 0.

## Domain directories (`scripts/lib/<domain>/`, mirrored at `scripts/test/<domain>/`)

30 domains. File counts are top-level `.mjs` files directly inside each directory (lib / test).

| Domain | Purpose | lib | test |
| --- | --- | ---: | ---: |
| **capability** | Capability-matrix evidence acquisition end-to-end: Confluence/Tavily fetch adapters, DNS/URL/budget policy, canary verification, draft grounding/persistence/review/admin (promote/demote), the legacy parity-map store+schema (ADR 0025 §6). | 38 | 44 |
| **spine** | Coverage-spine schema, resolution, finalization, and all `spine*Contract`/`spine*Validator` legs (ADR 0013/0020), including the phase-2.5 sibling-manifest gate and the coverage-ledger-mapping table (batch-8 extraction from `runPhase.mjs`). | 17 | 21 |
| **eval** | The eval-orchestrator CLI and its case loading/dispatch/reporting/state for regression-testing the skill's own phases. | 12 | 8 |
| **context** | Phase-0/1 context-governance contracts split from `contextRules.mjs`'s original single file. | 9 | 8 |
| **qaPlanGrammar** | Low-level, review-agnostic parsing/matching primitives over `qa_plan_final.md`'s markdown structure. | 8 | 5 |
| **reviewContracts** | Phase 4a–6 promotion-gate rubric validators split out of the former single `qaPlanValidators.mjs` (batch 3B). | 19 | 25 |
| **layeringContracts** | The canonical top-layer taxonomy and the phase4a/4b/final contracts that enforce a subcategory never splits across layers. | 5 | 3 |
| **coveragePreservation** | The `## Coverage Preservation Audit` table contract, its header-shape sub-check, the audit-sidecar schema, and the phase5a completeness-lens audit. | 6 | 6 |
| **xfAudit** | Cross-functional pattern injection/audit for QPO Phase 4.5/5b: auditor-prompt construction, reservoir categorization/partition, merge/render/reconcile, the feature keyword-bag builder, the phase5b reconciliation writer. | 18 | 31 |
| **final** | Phase-6/7 final-plan document assembly and finalization: header + summary rendering, phase7 promote/write + companion-artifact writes (finalization record, objects manifest, XMindMark), phase7 dispatch. | 7 | 7 |
| **notify** | Teams/Feishu adaptive-card construction and dispatch for the QA-plan-ready notification. | 4 | 4 |
| **xmind** | XMind/XMindMark export: the markdown→XMindMark converter, its per-line rule table, and the exported-content post-processor. | 3 | 4 |
| **workflowState** | `task.json`/`run.json` persistence: defaults, input normalization, request-fulfillment model/tracking, phase order/lifecycle, draft discovery, run-dir I/O. The `workflowState.mjs` compatibility facade (a 57-line re-export shim over these 8 leaves) was **removed outright in batch 9** — every consumer now imports each primitive from its physical home directly. | 10 | 10 |
| **runtimeSetup** | Phase-0 runtime-setup orchestration: the approved-source-command registry, its markdown report renderer, and repo-root discovery. | 4 | 2 |
| **featureRouting** | The T0 operator-declaration grammar and feature-type-decision resolution: `decisionContext`, `declarationParser`, `featureTypeRouting`, `routingHalt`, `referenceHashing`. `featureTypeRouting.mjs`'s re-export of `referenceHashing.mjs`/`declarationParser.mjs` primitives (facade debt tracked since batch 1) was **removed in batch 9** — its own real exports (`resolveFeatureDecision`, `capabilityAssociationMatchesDecision`, `validateDecisionCompleteness`, `mergeParityEntry`) are its physical home and stay. | 5 | 5 |
| **cost** | Cost-tracker-hook bridge and run-dir resolution for per-phase agent-cost accounting. | 3 | 6 |
| **artifact** | Source-artifact lookup/metadata/text-extraction from phase-1 fetched materials, plus generic Confluence page-id URL parsing. | 4 | 3 |
| **fixtureGeneration** | The `generate-fixture.sh`/`checkFixtureStaleness.mjs` pipeline: directory hashing, manifest planning, run validation, skill-root resolution, snapshot writing (`EVIDENCE_SOURCE_FILES`, batch-9 updated for the removed `workflowState.mjs` facade). | 6 | 5 |
| **promptDrafting** | Phase-4 prompt construction and exhaustive-draft mechanics, including the compress-engine (phase4c) and phase4a sharding/breakdown/assembly-header. | 22 | 33 |
| **scenarioOps** | Scenario-text-level operations shared by refine/phase4c: block location+edit primitives, token-overlap equivalence, duplicate-candidate listing. | 3 | 4 |
| **uxEvidence** | The Figma/UX-preflight evidence gate end-to-end: access probe, deferred-evidence sentinel, preflight decision core + halt renderer, capture-arrival recognizer, the `--refine` UX gate. | 7 | 7 |
| **knowledge** | The strategy-knowledge wiki-integration boundary: the phase-0 auto-promote env gate and the wiki-query-text builders. | 2 | 3 |
| **sibling** *(pre-existing)* | Sibling-plan retrieval: candidate discovery, evaluation/scoring/ranking, hydration, provenance, XMind archive/convert for sibling plans. | 27 | 22 |
| **phaseDescriptions** *(pre-existing)* | Per-phase agent-task description text renderers (`phase3.mjs` … `phase6.mjs`) plus shared iterates-grammar/evidence/scenario-section helpers. | 12 | 7 |
| **skillGovernance** *(test-only)* | Drift-remediation and architecture-guard meta-tests (SKILL.md frontmatter, ADR presence, CLI-option/doc parity, vitest-manifest parity, no-feature-coupling guard). No lib/ source. | 0 | 13 |
| **cli** *(new in batch 8, not in the stage-1 proposal)* | The phase-id -> handler dispatch table (`phaseDispatch.mjs`) extracted out of `runPhase.mjs` — the actual "which function runs for phase N" logic; `runPhase.mjs` itself stays a thin CLI wrapper around this. | 1 | 1 |
| **draftPaths** *(new in batch 6, not in the stage-1 proposal)* | Draft-path resolution (`resolveDraftPath`, `findLatestPhaseDraftPath`, `seedOutputDraftCopy`, …) — extracted specifically to break a `runPhase4_5.mjs` -> `runPhase.mjs` reverse dependency that was part of the pre-batch-6 8-module import cycle. | 1 | 1 |
| **phase0** *(new in batch 8, not in the stage-1 proposal)* | Phase-0 (runtime setup) orchestration logic extracted out of `runPhase.mjs`, including the Confluence-URL seed step. | 4 | 4 |
| **postValidate** *(new in batch 8, not in the stage-1 proposal)* | Every `postValidatePhaseN` leaf (1, 3, 4a, 4b, 4c, 5a, 5b, 6), the shared validation runner/artifact writer, the audit-sidecar shape check, deep-research-artifact validation, and the post-validation dispatcher — all extracted out of `runPhase.mjs`. | 17 | 17 |
| **refine** *(new in batch 7, not in the stage-1 proposal)* | The pure/edge helpers `refine.mjs`'s `runRefine` composes: parse-lint baseline, round-state loading, decision resolution, refined-plan assembly, round commit, evidence-manifest hashing, CLI-error classification. `refine.mjs` itself stays a thin composition at the root (see "phaseDrivers" below). | 18 | 20 |
| **spawn** *(new in batch 8, not in the stage-1 proposal)* | Per-phase agent-spawn dispatch (`spawnPhase1Agents`, `spawnPhase4aShards`, `spawnPhase4cAgents`), the shared `runSpawnPhase`/max-attempts-guardrail dispatcher, the eval-fixture issue filter, gesture-lint artifact, sibling backfill, and round-feedback prepend — all extracted out of `runPhase.mjs`. | 9 | 9 |

Test-only extras not tied 1:1 to a lib domain: `test/fixtures/` (2 files — vitest fixture data, not
tests) and `test/integration/` (1 file — a cross-domain integration test that doesn't belong to any
single domain).

## The dispatch tier: root-level files (deliberately not a domain)

Two locations hold CLI-entrypoint-shaped code that stays **flat**, not grouped into a domain
subdirectory:

**`scripts/*.mjs`** (top-level CLI roots, always been flat, untouched by this decomposition):
`canary-capability-fetch.mjs`, `capability-draft-admin.mjs`, `checkFixtureStaleness.mjs`,
`run-eval-orchestrator.mjs`.

**`scripts/lib/*.mjs`** (9 files, 0 subdirectory) — the "phase driver" tier:
`runPhase.mjs` (55 lines, the CLI entrypoint `run.sh:170` invokes for every phase — batch 9 removed
its 74-line compatibility-facade re-export block, dropping it from 132 lines), `refine.mjs` (the
`--refine` verb), `runPhase0_5.mjs`, `runPhase2_5.mjs`, `runPhase4_5.mjs`,
`runPhase5bReconciliation.mjs` (auxiliary phase-round CLI drivers), `spawnAgents.mjs` (the shared
subagent-dispatch protocol every phase driver uses), `normalizeSpawnInput.mjs` and
`objectsManifestEmitter.mjs` (shared dispatch-adjacent primitives).

### Judgment call: `phaseDrivers/` grouping — decided NO

Stage 1 deliberately deferred grouping these 9 files, reasoning that batch 8 was about to decompose
`runPhase.mjs` into modules needing real domain homes first. Batch 8 has now happened —
`runPhase.mjs`'s actual logic lives in `cli/`, `spawn/`, `postValidate/`, `phase0/`, `final/`, etc.
(the six new domains above), and batch 9 hollowed `runPhase.mjs` itself down to 55 lines. The
question this batch had to answer: now that the extraction is done, should these 9 leftover files
move into a `phaseDrivers/` subdirectory?

**Decided: no, leave them at `scripts/lib/` root.** Reasoning:

1. **Two of the nine are hardcoded external contracts, not ordinary leaves.** `run.sh:170` invokes
   `${SCRIPT_DIR}/lib/runPhase.mjs` by literal path; the ratchet's `CENTRAL_ENTRYPOINTS`
   (`test-support/qpo-ratchet/graphAnalysis.mjs`) hardcodes both `lib/runPhase.mjs` and
   `lib/refine.mjs`; `fixtureSnapshotWriter.mjs`'s `EVIDENCE_SOURCE_FILES` hardcodes
   `scripts/lib/runPhase.mjs`; and `test-support/tests/mainGuardSymlink.test.mjs`'s `ENTRY_POINTS`
   list (43 entries across the whole repo, hand-maintained, not path-discovered) has its own QPO
   entries. Moving these two files means touching all four of those — and per defect D1's own
   mechanism, a `${SCRIPT_DIR}/…/*.mjs` path that goes stale in `run.sh` or `generate-fixture.sh` is
   a **silent no-op**, not an error. That is a real, previously-proven failure mode on this exact
   class of path string, not a theoretical risk.
2. **A partial move is worse than no move.** The other 7 files could move into `phaseDrivers/`
   without touching any hardcoded external path — but `runPhase.mjs` and `refine.mjs` genuinely
   cannot move without that blast radius. Grouping only 7 of the 9 conceptually-identical
   "phase-driver" files while leaving the two most important ones at root splits one tier across two
   locations, which reads as more confusing than the current flat layout, not less.
3. **Precedent already treats this tier as CLI-adjacent, not domain logic.** The 4 `scripts/*.mjs`
   top-level CLI roots have never been proposed to move into a domain subdirectory either — they
   stay flat by convention, one level up from every domain. The 9 `scripts/lib/*.mjs` files are the
   `scripts/lib/`-level continuation of that same convention: dispatch/entrypoint code, not domain
   logic, allowed to stay flat.
4. **The benefit is purely organizational.** All nine files are already well under the 200-line
   limit, already have test coverage (some now genuinely direct, post batch-9 task 6), and the
   import graph is already acyclic with zero reverse dependencies. Grouping them would not fix
   anything currently broken — it would only rename 9 lib files + move ~65 test files, for a benefit
   that is entirely aesthetic, at the tail end of a stability-focused 9-batch project where a wrong
   path edit fails silently.

If a future batch wants to revisit this, the safe order is: fix the hardcoded path references FIRST
(make `run.sh`, `CENTRAL_ENTRYPOINTS`, `EVIDENCE_SOURCE_FILES`, and `mainGuardSymlink.test.mjs`'s
`ENTRY_POINTS` all resolve from a single source of truth, or add a symlink/re-export shim at the old
path that the D1 fix's `isMainModule` machinery already makes safe), and only then move files.

## `check:fixtures` recommendation (task 8)

`npm run check:fixtures` has been red on every clean-tree run since the stage-1 restructure (defect
D5, `discovered-defects.md`) — the committed `.fixture-baseline.json` still holds pre-restructure
flat source paths, and its `fixture_hashes` is an empty object, so it fails identically regardless of
input and cannot currently detect a real regression. It is absent from the project's documented final
gate for that reason (nobody wired in a check that's always red).

**Decided: wire it into the documented final gate, but only AFTER the baseline is regenerated in its
own separate, clearly-justified commit — not as part of this batch.** Sequencing:

1. A follow-up commit (own PR, own reviewer — D5 is explicit that this "rewrites the very artifact
   the gate exists to protect" and deserves scrutiny) regenerates `.fixture-baseline.json` via
   `checkFixtureStaleness.mjs`'s `--seed` path against the current, correct source-file list.
2. That commit verifies `npm run check:fixtures` exits 0 on a clean tree, AND separately proves the
   gate still bites — mutate a tracked source file, confirm it goes red, revert (the same mutation
   discipline this batch applied to the size ratchet and `pruneBaseline`).
3. Only then does `check:fixtures` get added to the documented gate command list (this doc, `plan.md`,
   and wherever else the gate sequence is written down).

Wiring it in before step 1 would make the "documented final gate" red on day one for a pre-existing,
already-diagnosed reason — worse than leaving it undocumented, since a red gate that's expected to be
red trains reviewers to ignore red gates.

## Divergences from the stage-1 proposal (`directory-map.md`)

- **`phaseDrivers/` was proposed but never created** — see the judgment call above.
- **Six domains not in the original 26-domain proposal emerged during batches 6–8**: `cli/`,
  `draftPaths/`, `phase0/`, `postValidate/`, `refine/`, `spawn/`. All six exist because `runPhase.mjs`
  (batch 8) and `refine.mjs` (batch 7) needed real domain homes for their extracted logic, and the
  stage-1 proposal — written before that extraction happened — could not have named them.
- Every other domain in the table above matches the stage-1 proposal's shape closely enough that
  `directory-map.md`'s per-domain "Belongs / Does not belong" reasoning (section 1) is still a good
  read for the *rationale*, even though its file-count numbers and exact mapping table are now stale.

## Where deeper detail still lives

- `plan.md` — the original decomposition plan and its phase/batch structure.
- `progress.md` — batch-by-batch progress log; "Known work for Batch 9" (now resolved — see the
  facade-removal and `pruneBaseline` commits) and the process notes for every batch.
- `discovered-defects.md` — D1–D7, every behavioral (and dead-code) defect found during the
  decomposition, left unfixed per the structural-refactor-only rule, with D6/D7 added in batch 9.
- `fragile-guards.md` — guard/test fragility notes accumulated across batches.
- This document — the current, accurate module map. Update it (not `directory-map.md`) the next time
  the domain layout changes.
