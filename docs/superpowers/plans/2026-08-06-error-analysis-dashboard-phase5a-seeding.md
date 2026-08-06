# Plan: Error-Analysis Dashboard and Phase 5a Seed/Hydration

**Status:** Approved for implementation  
**Design authority:** `docs/superpowers/specs/2026-08-06-error-analysis-dashboard-phase5a-seeding-design.md`  
**Driving feature:** BCIN-8194  
**Driving runs:** `20260804T121337Z-20db7926`, `20260804T150842Z-d00df121`

## Context

The run dashboard at `http://127.0.0.1:4317/` currently has three observable defects:

1. Its L0 feature table has no bounded column tracks. The BCIN-8194 Skills cell expands
   and pushes Runs, Population, Status, Notes, and Gate outside the useful viewport.
2. `/api/artifact` returns `403 SENSITIVE_ARTIFACT` for `coverage_spine.json`, so the
   artifact viewer cannot display it.
3. The canonical `review_delta_BCIN-8194_phase5a_r1.md` row says
   `relocated/rejected`, but only the timestamped `.rejected-*` physical row opens.

Phase 5a already copies the input draft to seed the refactor output. It does not seed the
mechanical review-note tables. In the two driving runs, first-round post-validation halted
after reviewer/refactor calls had already been spent:

| Run | Phase 5a attempts | LLM calls | Wall time | Tokens |
|---|---:|---:|---:|---:|
| `20260804T121337Z-20db7926` | 4 | 8 | 5,625,081 ms | 16,849 |
| `20260804T150842Z-d00df121` | 3 | 6 | 2,984,292 ms | 7,943 |

The first run omitted deterministic scenario identities from Coverage Preservation Audit.
The second included rows but failed semantic preservation. This plan seeds only
deterministic identities and preserves all semantic validators.

The implementation must use TDD. Archived source runs are read-only. Fixture copies and
evaluation outputs stay under gitignored `output/`; credential-bearing artifacts are
never added to git.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| L0 layout | Existing bounded-table pattern plus an eight-track `colgroup` and natural wrapping | Clamp or truncate cells | Low |
| Credential-bearing artifacts | Remove the credential refusal and serve raw bytes locally | Redacted preview | Low code cost; high security-policy significance |
| Relocated identity | Keep canonical `identity_path`; server decorates a confined `open_path`; L3 reports `served_path`/`served_sha256` separately | Replace canonical rows with physical rows | Medium because annotations and provenance use canonical identity |
| Seed location | Immutable `seeds/phase5a_review_rN.{md,json}` outside `context/` | Exclude a context seed prefix from audit scanning | Low |
| Seed scope | Mechanical identities and strict schemas only | Pre-decide status/disposition/targets | High quality risk |
| Hydration timing | Validate before refactor; persist review-notes SHA; require exact byte equality in post-validation | Validate only after refactor | Medium token waste and provenance risk |
| Experiment switch | Sticky `FQPO_PHASE5A_REVIEW_SEED=0|1`, production default initially off | Separate implementation branches for control/treatment | Low |
| Experiment repetitions | Two counterbalanced repetitions for each of two fixtures | One treatment rerun per source run | Medium confidence loss |
| Token metric | Existing dashboard `tokens_total = input + output`; cache fields diagnostic only | Four-component token sum | Low, but it would break historical comparability |

## Assumptions & open questions

- The approved raw-serving decision intentionally weakens local secret protection.
  Loopback binding, Host validation, path confinement, size cap, `nosniff`, and `no-store`
  remain mandatory.
- Natural wrapping means rows may grow beyond two lines; no content is clamped.
- All four treatment executions must avoid `HALT_REASON: validation-failed`.
- Aggregate treatment time and tokens must be at most 80% of control. Every matched
  fixture/repetition treatment/control ratio must also be at most 1.05.
- A phase 5a blind-grader score below 4/5 or more than 0.5 below paired control is a
  quality regression.
- No open question blocks implementation.

## Out of scope

- Remote dashboard access, authentication, or secret-safe artifact preview.
- Mutating or restamping archived run evidence.
- Weakening phase 5a semantic, risk, fixture, journey, or executable-step validators.
- Automatically choosing merge targets, risk deferrals, or out-of-scope decisions.
- Redesigning phase 5b, phase 6, or phase 7.
- Commit, push, PR creation, or merge without a separate request.

## Stages

**Integration branch:** `codex/error-analysis-phase5a-seeding`

Stage branches are:

- `codex/error-analysis-phase5a-seeding-s1`
- `codex/error-analysis-phase5a-seeding-s2`
- `codex/error-analysis-phase5a-seeding-s3`
- `codex/error-analysis-phase5a-seeding-s4`

Each stage closes through `stage-done`; stage worktrees remain until the final integration
branch is accepted.

### Stage 1 — Bounded dashboard and openable artifacts

**Milestone:** The real BCIN-8194 L0 row keeps every column bounded and naturally wrapped;
`coverage_spine.json` opens with HTTP 200; canonical rejected-artifact rows open their
confined relocated bytes without changing annotation identity.

**Branch:** `codex/error-analysis-phase5a-seeding-s1`

**Files touched:**

- `tools/run-dashboard/static/views/feature-board.mjs`
- `tools/run-dashboard/static/views/artifact-links.mjs`
- `tools/run-dashboard/static/views/artifact-table.mjs`
- `tools/run-dashboard/static/views/artifact-viewer.mjs`
- `tools/run-dashboard/static/styles/shell.css`
- `tools/run-dashboard/static/styles/tables.css`
- `tools/run-dashboard/artifactOpenPath.mjs` (new)
- `tools/run-dashboard/server.mjs`
- `tools/run-dashboard/tests/tableOverflow.test.mjs`
- `tools/run-dashboard/tests/tableOverflow.browser.test.mjs`
- `tools/run-dashboard/tests/artifactTable.test.mjs`
- `tools/run-dashboard/tests/artifactOpenPath.test.mjs` (new)
- `tools/run-dashboard/tests/server.test.mjs`

**Interfaces:**

- `artifactOpenCandidate(artifact): string | null`
- `decorateArtifactOpenPaths({ artifacts, runDir, confineFile }): Artifact[]`
- Artifact presentation fields:
  `{ identity_path, identity_sha256, open_path, served_path, served_sha256 }`

**TDD steps:**

- [ ] Extend `tableOverflow.test.mjs` first: require L0 `bounded-table`, one colgroup
  track per header, and wrap-capable Skill badges.
- [ ] Extend `tableOverflow.browser.test.mjs` first with the real eight-column L0 shape at
  1440×900 and 390×844. Pin document/wrapper/table widths, header geometry, wrapped Skills
  lines, and unclipped cell dimensions.
- [ ] Implement the L0 colgroup and shared bounded wrapping. Keep `.tbl-wrap` as the
  mobile-only horizontal overflow boundary.
- [ ] Add failing raw-serving server tests for credential-shaped JSON/text and rendered
  Markdown. Require HTTP 200, exact bytes, SHA, `nosniff`, and `no-store`.
- [ ] Replace the `SENSITIVE_ARTIFACT` tests and remove credential discovery/scanning from
  `routeArtifact`. Keep every confinement and size test.
- [ ] Add failing pure tests for present, dangling, and outside-run relocation targets.
- [ ] Implement server-edge `open_path` decoration after view-model reduction. Re-confine
  the path in `/api/artifact`.
- [ ] Keep annotation keys on `identity_path`; show identity and served-target paths/hashes
  separately in L3.
- [ ] Verify both driving runs through fresh Playwright CLI snapshots and save desktop and
  mobile evidence.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| S1-A1 | L0 DOM and CSS contract | `npx vitest run tools/run-dashboard/tests/tableOverflow.test.mjs tools/run-dashboard/tests/artifactTable.test.mjs tools/run-dashboard/tests/artifactOpenPath.test.mjs` | Exit 0; eight bounded tracks and relocation presentation assertions pass |
| S1-A2 | Real browser geometry | `npx playwright test tools/run-dashboard/tests/tableOverflow.browser.test.mjs --workers=1` | Exit 0 at 1440×900 and 390×844; document does not horizontally overflow and cells are not clipped |
| S1-A3 | Raw serving and confinement | `npx vitest run tools/run-dashboard/tests/server.test.mjs` | Exit 0; credential-shaped in-run bytes return 200 while traversal, symlink escape, missing files, and oversize files remain blocked |
| S1-A4 | Dashboard regression | `npx vitest run tools/run-dashboard/tests/` | Exit 0; all dashboard unit/integration tests pass |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| S1-E1 | L0 desktop wrapping | Playwright CLI open `http://127.0.0.1:4317/` at 1440×900 | Feature through Gate are visible; BCIN-8194 skills wrap naturally; no document horizontal scroll | `output/playwright/error-analysis-dashboard/stage-1/l0-desktop.png` |
| S1-E2 | L0 mobile boundary | Same page at 390×844 | Document does not scroll sideways; only `.tbl-wrap` may scroll; content is not clipped | `output/playwright/error-analysis-dashboard/stage-1/l0-mobile.png` |
| S1-E3 | Credential-bearing spine | Open run `20260804T121337Z-20db7926`, click `coverage_spine.json` from a fresh snapshot | L3 shows HTTP 200 and visible JSON with served SHA | `output/playwright/error-analysis-dashboard/stage-1/coverage-spine.png` |
| S1-E4 | Canonical rejected artifact | In each driving run, click canonical `review_delta_BCIN-8194_phase5a_r1.md` | L3 shows rejected content, canonical identity, physical served path, and HTTP 200 | `output/playwright/error-analysis-dashboard/stage-1/rejected-review-deltas.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every L0 column is bounded and naturally wrapped | S1-A1, S1-A2, S1-E1, S1-E2 |
| `coverage_spine.json` opens with real bytes | S1-A3, S1-E3 |
| Canonical rejected artifacts open relocated bytes | S1-A1, S1-A3, S1-E4 |
| Annotation identity and served-byte provenance stay distinct | S1-A1, S1-E4 |

### Stage 2 — Pure seed, manifest, and hydration contracts

**Milestone:** Given a pre-phase-5a draft and completed prepass artifacts, pure contracts
produce a deterministic immutable seed/manifest containing every required mechanical
identity, and strict hydration validation rejects every incomplete or invalid table
without making a semantic judgment.

**Branch:** `codex/error-analysis-phase5a-seeding-s2`

**Files touched:**

- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/phase5aReviewSeed.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/phase5aReviewSeedStore.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/phase5aHydrationValidator.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/reviewRoundPaths.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseArtifactOwnership.mjs`
- `skills/qa-plan-orchestrator/scripts/test/reviewLoop/phase5aReviewSeed.test.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/test/reviewLoop/phase5aReviewSeedStore.test.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/test/reviewLoop/phase5aHydrationValidator.test.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs`

**Interfaces:**

- `buildPhase5aSeedModel(inputs): Phase5aSeedModel`
- `renderPhase5aSeed(model): string`
- `buildPhase5aSeedManifest({ model, inputHashes, generatorDigest }): SeedManifest`
- `resolvePhase5aSeedPaths({ runDir, round }): { markdown, manifest }`
- `ensurePhase5aSeed({ paths, model, manifest }): Promise<'created' | 'reused'>`
- `validatePhase5aHydration({ notes, manifest }): HydrationResult`

**TDD steps:**

- [ ] Write failing identity tests for every artifact/section, prior scenario path, ten
  canonical sections, AC, nine lenses, and risk vectors.
- [ ] Pin strict hydration vocabularies to existing exported contracts:
  context dispositions, coverage statuses, checklist `pass|fail|n/a`, AC dispositions,
  lens `yes|no` plus `pass|fail|n/a`, risk coverage, and exact risk dispositions.
- [ ] Implement pure normalization, ordered identities, Markdown rendering, canonical JSON,
  and SHA-256 digesting. Exclude timestamps and absolute checkout paths.
- [ ] Write failing store tests for atomic create, identical reuse, one-file partial seed,
  changed-input drift, and non-overwrite behavior.
- [ ] Implement `seeds/phase5a_review_rN.{md,json}` storage outside `context/`.
- [ ] Write mutation-style hydration tests deleting each identity, duplicating rows, leaving
  sentinels, supplying bad enums, punctuation-only text, missing conditional evidence, or
  invalid manifest digests.
- [ ] Implement strict structural/substantive validation only; do not grant semantic
  preservation or risk credit.
- [ ] Register seed paths as phase 5a orchestrator artifacts without classifying them as
  reviewer-authored context.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| S2-A1 | Seed determinism and identity completeness | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/phase5aReviewSeed.test.mjs` | Exit 0; same inputs are byte-identical and every required identity appears exactly once |
| S2-A2 | Atomic immutable storage | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/phase5aReviewSeedStore.test.mjs` | Exit 0; reuse is idempotent and partial/drift states fail closed |
| S2-A3 | Hydration strictness | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/phase5aHydrationValidator.test.mjs` | Exit 0; every mutation is rejected and no semantic conclusion is synthesized |
| S2-A4 | Artifact ownership | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs` | Exit 0; seed files belong to phase 5a and remain outside context-audit inputs |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| S2-E1 | Generated seed and manifest | Open the deterministic BCIN-8194 synthetic fixture outputs from S2-A1 | All mechanical rows exist; semantic fields are unresolved sentinels; digest inputs are explicit; no secret values are copied into committed evidence | `docs/superpowers/plans/evidence/error-analysis-phase5a-seeding/stage-2-seed-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Seed contains every deterministic identity | S2-A1, S2-E1 |
| Seed is immutable, deterministic, and non-recursive | S2-A1, S2-A2, S2-A4 |
| Hydration cannot pass on placeholders or malformed judgments | S2-A3 |
| Seed generation does not decide quality | S2-A1, S2-A3, S2-E1 |

### Stage 3 — Phase 5a workflow, resume safety, and semantic handoff

**Milestone:** Phase 5a creates its seed after all artifact-producing prepasses, validates
hydrated reviewer evidence before spending a refactor call, resumes every partial state
without overwriting evidence, and proves `qa-refactor` did not alter review notes before
running unchanged semantic validators.

**Branch:** `codex/error-analysis-phase5a-seeding-s3`

**Files touched:**

- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phaseAgentBuilders.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/runReviewRefactorRound.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/archiveReviewRound.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/refactorAgentBuilder.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/workflowStateDefaults.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/runtimeInputNormalization.mjs`
- `skills/qa-plan-orchestrator/scripts/test/promptDrafting/phaseAgentBuilders.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/reviewLoop/runReviewRefactorRound.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/cliMatrix.runPhase.test.mjs`

**Interfaces/state:**

- Env: `FQPO_PHASE5A_REVIEW_SEED=0|1`
- Sticky task field: `phase5a_review_seed_enabled: boolean`
- Round state:
  `{ seed_digest, hydrated_review_notes_sha256, seed_schema_version }`
- Typed errors:
  `SEED_INPUT_DRIFT`, `PHASE5A_PARTIAL_REVIEW_OUTPUT`,
  `PHASE5A_HYDRATION_INVALID`, `PHASE5A_REVIEW_EVIDENCE_CHANGED`

**TDD steps:**

- [ ] Extend prompt-builder tests first: collapse and duplicate prepasses finish before seed
  hashing; reviewer prompt names seed paths/digest and instructs hydration without editing
  the seed.
- [ ] Implement sticky flag resolution before the first phase 5a dispatch. Reject benchmark
  runs with unset flag; production unset initially resolves to false.
- [ ] Extend review-loop tests with every recovery-matrix row: absent, valid seed only,
  complete review triad, missing seed with occupied outputs, partial seed, partial review
  triad, invalid hydration, and digest mismatch.
- [ ] Implement archive-before-reuse for occupied partial states and trace every relocation.
  Never dispatch reviewer or refactor into occupied output paths.
- [ ] Validate hydrated notes after reviewer completion. Persist their SHA before refactor.
  Do not dispatch refactor when hydration fails.
- [ ] Pass immutable notes/delta paths to refactor. After refactor, require review-notes
  byte SHA equality before existing phase 5a validations.
- [ ] Add regression tests showing a complete but semantically false `clarified` row still
  fails the existing coverage-preservation validator.
- [ ] Verify failed rounds archive hydrated notes, seeds, manifest, draft, summaries,
  sidecars, and prompt artifacts together; next round derives a fresh seed.
- [ ] Run real subprocess smoke tests for the spawn/resume/post-validation path.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| S3-A1 | Prompt/prepass ordering and sticky flag | `npx vitest run skills/qa-plan-orchestrator/scripts/test/promptDrafting/phaseAgentBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/cliMatrix.runPhase.test.mjs` | Exit 0; seed hashes final prepass inputs and flag cannot drift on resume |
| S3-A2 | Review/refactor recovery matrix | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/runReviewRefactorRound.test.mjs` | Exit 0; every partial state archives or resumes without overwrite or duplicate dispatch |
| S3-A3 | Hydration and semantic separation | `npx vitest run skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs` | Exit 0; byte changes and false semantic claims fail while valid hydration reaches existing validators |
| S3-A4 | Phase 5a regression suite | `npx vitest run skills/qa-plan-orchestrator/scripts/test/postValidate/ skills/qa-plan-orchestrator/scripts/test/reviewLoop/` | Exit 0; all phase 5a validation/archive/resume tests pass |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| S3-E1 | Synthetic seeded round trace | Open the test-produced `trace.jsonl`, seed manifest, reviewer prompt, hydrated notes, and refactor prompt | Ownership and sequence read: prepass → immutable seed → reviewer → hydration gate → refactor → byte check → semantic validators | `docs/superpowers/plans/evidence/error-analysis-phase5a-seeding/stage-3-workflow-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Seed sees all final prepass artifacts | S3-A1, S3-E1 |
| Invalid hydration spends no refactor call | S3-A2, S3-A3, S3-E1 |
| Resume never overwrites partial evidence | S3-A2 |
| Refactor cannot alter reviewer evidence | S3-A3 |
| Existing semantic gates remain authoritative | S3-A3, S3-A4 |

### Stage 4 — Paired replay, blind grading, and rollout decision

**Milestone:** Two immutable pre-phase-5a fixtures complete two counterbalanced
control/treatment repetitions each; all four treatment executions avoid validation-failed
halts, preserve quality, and satisfy aggregate and per-pair time/token gates in a
reproducible comparison report.

**Branch:** `codex/error-analysis-phase5a-seeding-s4`

**Files touched:**

- `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/README.md` (new)
- `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/config.json` (new)
- `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/lib/fixtureSnapshot.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/lib/experimentState.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/lib/gradingProjection.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/lib/comparison.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/test/*.test.mjs` (new)
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/phase5a.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/test/phase5a.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/llmGrader.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/llmGrader.test.mjs`

**Interfaces:**

- CLI: `run.mjs <prepare|next|complete|report|verify> --experiment-id <id>`
- `snapshotPrePhase5aRun({ sourceRunDir, fixtureDir }): Promise<FixtureManifest>`
- `buildPhase5aGradingProjection({ notes, opaqueCaseId }): GradingProjection`
- `compareExperiment(executions): ComparisonReport`
- `verifyExitGates(report): { ok, failures }`

**TDD steps:**

- [ ] Write fixture tests first: sorted file hashes, source run/commit/VERSION, generator
  digest, removal of phase5a+ outputs, no source mutation, and refusal to place fixtures
  outside gitignored output.
- [ ] Implement fixture preparation for both fixed source runs under
  `output/eval-harness/phase5a-review-seed/fixtures/`.
- [ ] Fix the registered phase 5a evaluator and LLM grader to resolve latest round-specific
  review notes/delta through the production review-round resolver.
- [ ] Add grading-projection tests for structured `QPO_PHASE5A_EVAL_META` stripping,
  malformed marker rejection, repeatable caller-supplied opaque ids, resume reuse, and
  legitimate “access control” prose preservation.
- [ ] Implement experiment state before arm assignment, with persisted opaque grader ids,
  AB/BA order, fixture/code/agent/model/runtime/evaluator digests, and dispatch receipts.
- [ ] Implement manifest-driven `next`/`complete` flow. It must use orchestrator dispatch;
  no script may shell out to an agent CLI.
- [ ] Add comparison tests for complete `input + output` token measurements, separate
  cache diagnostics, cost-event attempt timing, invalid pair exclusion, exact unrounded
  ratios, four independent treatment quality gates, aggregate ≤0.80, and every per-pair
  ratio ≤1.05.
- [ ] Run the two fixtures × two repetitions × two arms experiment using one attested
  runtime/model/settings cohort.
- [ ] Run deterministic phase 5a evaluators and blind graders. Generate JSON and Markdown
  reports with every execution identity, ratio, quality delta, and invalidation reason.
- [ ] If and only if `verify` passes, change production unset behavior for
  `FQPO_PHASE5A_REVIEW_SEED` from false to true in a separate final TDD slice and retain
  explicit `0` rollback.
- [ ] Re-open both treatment runs in the dashboard and capture phase 5a costs, attempts,
  artifacts, seed provenance, and zero validation-failed halts.

**Operator commands**

```bash
node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs prepare \
  --experiment-id bcin-8194-phase5a-seed-20260806

node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs next \
  --experiment-id bcin-8194-phase5a-seed-20260806

node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs report \
  --experiment-id bcin-8194-phase5a-seed-20260806

node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs verify \
  --experiment-id bcin-8194-phase5a-seed-20260806
```

Repeat `next` after each orchestrator-dispatched manifest until it prints
`EXPERIMENT_COMPLETE`. `verify` must refuse incomplete, unattested, or incomparable pairs.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| S4-A1 | Harness and fixture safety | `npx vitest run skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/test/` | Exit 0; immutable fixture, state, projection, comparison, and CLI contracts pass |
| S4-A2 | Round-aware evaluators and blind projection | `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/test/phase5a.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/llmGrader.test.mjs` | Exit 0; current round artifacts resolve and arm metadata cannot reach the grader |
| S4-A3 | Experiment exit gate | `node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs verify --experiment-id bcin-8194-phase5a-seed-20260806` | Exit 0; four treatment executions pass quality/halt gates, aggregate ratios ≤0.80, every pair ≤1.05 |
| S4-A4 | Focused QPO regression | `npx vitest run skills/qa-plan-orchestrator/scripts/test/postValidate/ skills/qa-plan-orchestrator/scripts/test/reviewLoop/ skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/test/phase5a.test.mjs` | Exit 0; production and evaluator behavior remain green |
| S4-A5 | Full repository gate | `npm test` | Exit 0; no test failures |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| S4-E1 | Comparison report | Open experiment Markdown report | All eight executions, AB/BA order, identities, quality, halt, time, token, cache, exact ratios, and invalidations are explicit | `output/eval-harness/phase5a-review-seed/bcin-8194-phase5a-seed-20260806/comparison.md` |
| S4-E2 | Treatment phase 5a dashboard | Open all four treatment run details at `http://127.0.0.1:4317/` | Seed/manifest and hydrated artifacts are visible; no validation-failed halt; phase accounting agrees with report | `output/playwright/error-analysis-dashboard/stage-4/treatment-phase5a.png` |
| S4-E3 | Rejected treatment evidence, if any | Open any ordinary reviewer-return relocation | Rejected evidence remains visible/openable and is not misreported as missing | `output/playwright/error-analysis-dashboard/stage-4/treatment-relocations.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Fixtures reproduce both pre-phase-5a states without source mutation | S4-A1 |
| Grading is round-aware, blind, and reproducible | S4-A2, S4-E1 |
| All four treatment executions avoid validation-failed halts | S4-A3, S4-E1, S4-E2 |
| Quality is preserved | S4-A2, S4-A3, S4-E1 |
| Time and tokens meet aggregate and per-pair gates | S4-A3, S4-E1 |
| Dashboard accounting and artifact provenance match the report | S4-E2, S4-E3 |

## Final integration verification

After all stage branches merge into the integration branch:

```bash
npx vitest run tools/run-dashboard/tests/
npx playwright test tools/run-dashboard/tests/tableOverflow.browser.test.mjs --workers=1
npx vitest run skills/qa-plan-orchestrator/scripts/test/postValidate/ \
  skills/qa-plan-orchestrator/scripts/test/reviewLoop/ \
  skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/test/phase5a.test.mjs \
  skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/test/llmGrader.test.mjs
node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs verify \
  --experiment-id bcin-8194-phase5a-seed-20260806
npm test
```

All commands must exit 0. Final Playwright CLI evidence must be recaptured from the
integration branch at `http://127.0.0.1:4317/`; screenshots from isolated stage servers
do not replace final integration evidence.
