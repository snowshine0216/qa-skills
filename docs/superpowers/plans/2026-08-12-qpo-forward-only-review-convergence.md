# Plan: QPO forward-only review convergence and trial observability

## Context

Stage 3 is paused on the single unscored
`BCVE-6124 / unified / trial 1 / attempt 1` canary. Phase 5a passed on its
fifth reviewer/refactor round, Phase 5b emitted `return phase5a`, and the next
public resume halted because Phase 5a had already consumed the five-attempt
guardrail. The exact failure and unchanged campaign boundary are recorded in
`docs/handoffs/2026-08-12-qpo-golden-v1-unified.md` and
`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/canary-acceptance.md`.

Today the phase boundary is both permissive and under-specified:

- `skills/qa-plan-orchestrator/SKILL.md:1104-1156` calls the loop “max 3
  rounds,” while the public guardrail is already five fresh phase attempts.
- `scripts/lib/postValidate/postValidatePhase5b.mjs:167` copies a free-text
  Phase 5b disposition into `task.return_to_phase`, and
  `scripts/lib/workflowState/phaseLifecycle.mjs:28-34` reopens any requested
  phase without enforcing monotonic phase movement.
- The Phase 5b rubric, prompt, checklist, and phase description explicitly
  permit `return phase5a`, including for supporting-context readiness
  (`references/review-rubric-phase5b.md:42-46,80`). This lets Phase 5b mix
  foundational, checkpoint, and operator-owned findings into one backward
  transition.
- `scripts/lib/postValidate/validationRunner.mjs:91-128` archives an entire
  failed review round. Draft-only deterministic failures therefore discard
  valid reviewer analysis and pay for another reviewer/refactor cycle.
- The error-analysis index discovers managed runs below
  `output/<skill>/<feature>/runs/<run-id>`
  (`lib/run-trace/indexIo.mjs:260`), while plan-quality attempts live below
  `output/plan-quality/<campaign>/trials/.../attempt-<n>/qpo`. Dashboard detail,
  artifact, and annotation routes resolve only the managed layout through
  `runDirFor` (`tools/run-dashboard/server.mjs:213,558,665`). The canary’s
  useful failure history is consequently invisible to the dashboard.

The desired design is a deeper review module with a small, typed transition
interface. Phase 5a and Phase 5b remain independently bounded at five reviewer
rounds, but findings are resolved by their owning phase and phase movement is
strictly forward or self-looping. Plan-quality attempts are exposed through a
read-only dashboard source adapter; they are never copied or linked into the
managed QPO runs tree.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Review transition model | Introduce one pure `decideReviewTransition` policy. Phase 5a allows `accept` or `return phase5a`; Phase 5b allows `accept` or `return phase5b`; any request for an earlier phase is invalid. Apply the monotonic invariant centrally to every review phase. | Continue storing an arbitrary phase name in `task.return_to_phase` and special-case Phase 5b. | Medium: the typed result is consumed by lifecycle, post-validation, prompts, traces, and migration. Reverting would reopen ambiguous back-edges. |
| Foundational/checkpoint ownership | Phase 5a must produce a digest-bound foundational-readiness certificate using the shared subset of checks that Phase 5b currently rediscovers. Phase 5b owns all remaining checkpoint findings and refactors its own draft. A stale or impossible foundation is a typed invariant halt, never a back-edge. | Let Phase 5b mutate the Phase 3 ledger, or let it reopen Phase 5a. | Medium-high: moving ownership later would change artifact lineage and final validation inputs. |
| Validator repair granularity | Preserve valid reviewer notes/delta when only refactor-owned draft checks fail; allow at most two refactor-only repairs inside the same reviewer round. Reviewer-owned/schema failures still consume the next reviewer round. | Archive the whole round for every deterministic failure, or make every repair an unbounded inner loop. | Low-medium: the repair cap is isolated configuration, but artifact names and trace semantics become part of diagnostics. |
| Round budget | Document and enforce exactly five reviewer rounds independently for Phase 5a and Phase 5b. Refactor-only repairs do not increment the reviewer-round or `FQPO_PHASE_MAX_ATTEMPTS` counters. | Merely increase the global attempt guardrail, or count refactor repair dispatches as new review rounds. | Low: the number remains configurable, but changing counter semantics would affect recovery and cost history. |
| Legacy paused-state recovery | On resume, detect the exact legacy shape “Phase 5a accepted, Phase 5b requested Phase 5a, task points backward,” validate its artifacts, and atomically normalize it to a one-time Phase 5a boundary replay followed by a Phase 5b self-loop. Preserve all Phase 5a artifacts/counters and emit a migration trace event; consume no Phase 5a reviewer round or phase attempt. | Silently jump over Phase 5a, manually edit the canary state, discard the attempt, or grant a sixth Phase 5a attempt. | Medium: the migration is one-way and versioned, but it avoids evidence mutation, visibly validates the new Phase 5a boundary, and makes older runs resumable. |
| Trial dashboard integration | Add a read-only run-source seam with managed-run and plan-quality-trial adapters. Trial rows use a stable synthetic dashboard coordinate derived from validated campaign identity and retain their actual QPO directory as the artifact root. | Symlink/copy trial QPO directories into canonical `runs/`, or build a separate dashboard. | Medium: the source interface touches index/detail/artifact/annotation resolution, but adapters stay isolated. |
| Trial report freshness | Refresh the attempt-local `run_report.json` after every QPO pause, halt, and completion, and also permit read-only on-demand regeneration when an old attempt lacks it. | Publish only terminal reports, or require a manual import job. | Low-medium: the hook is at the campaign boundary and does not alter QPO execution state. |

Reviewers should focus especially on the two-repair inner bound and the exact
contents of the foundational-readiness certificate. Both are deliberately
isolated so later tuning does not reopen phase-transition semantics.

## Assumptions & open questions

- The user’s “max 5 rounds each” means five **reviewer** rounds for Phase 5a
  and five for Phase 5b. It does not authorize more than five fresh phase
  attempts or an unbounded number of refactor dispatches.
- “Never allows backward phase transition” applies to the review workflow as a
  system invariant, not only the observed Phase 5b → Phase 5a edge. A review
  phase may accept, retry itself, or halt; it may not reopen a prior phase.
- Phase 5b’s refactor owns every ordinary Phase 5b finding. If deterministic
  verification proves its Phase 5a certificate is stale or internally
  contradictory, silently editing an earlier artifact is forbidden; the run
  halts with evidence and operator guidance.
- The existing canary remains unscored and is resumed in place. Its immutable
  campaign inputs, prior review artifacts, and event history are not edited.
- The acceptance resume begins at the durable Phase 5a state. It revalidates
  the accepted round-5 draft against the new Phase 5a boundary and may use only
  the bounded refactor-repair lane within that same round; it does not dispatch
  a sixth Phase 5a reviewer round.
- Dashboard consumption means trial failures appear in the existing L0–L3
  error-analysis views, detail/artifact routes work, and annotations can attach
  to the synthetic coordinate. It does not make the dashboard a campaign
  control plane.
- No open question blocks implementation. Approval of this plan authorizes the
  implementation stages, but the existing recovery contract still requires a
  canonical operator-decision receipt before the Stage 4 canary resume.

## Out of scope

- Starting any measured Stage 4 attempt, semantic judge, or replacement canary.
- Changing the approved input-lock, corpus-tree, frozen evidence, golden answer
  material, or the completed backtest-only frozen-design projection.
- Skipping or rewriting Confluence URLs in ordinary/live QPO. Live runs keep
  the supplied URL and persisted live design-map behavior unchanged.
- Increasing `FQPO_PHASE_MAX_ATTEMPTS` above five or treating a larger retry
  ceiling as the convergence fix.
- Letting Phase 5b mutate Phase 3’s coverage ledger or Phase 5a’s accepted
  review artifacts.
- Adding resume/run controls to the error-analysis dashboard.
- Scoring the canary after exact-only verification; it must remain
  `unscored_canary`.

---

## Stages

**Integration branch:** `codex/qpo-golden-v1-unified-s3` — the existing Stage 3
branch and worktree remain the integration boundary. Stage sub-branches are
`codex/qpo-golden-v1-unified-s3-r1`, `-r2`, `-r3`, and `-r4`. Each is PR’d into
the integration branch and closed with `/stage-done`; no stage branch targets
the base branch directly.

### Stage 1 — Typed forward-only review transitions and legacy migration

**Milestone:** Phase 5a and Phase 5b each expose exactly five reviewer rounds,
Phase 5b cannot request Phase 5a, every new review transition is monotonic, and
the paused legacy canary state deterministically migrates to a one-time Phase
5a boundary replay followed by a Phase 5b self-loop without consuming or
rewriting a Phase 5a reviewer round.

**Branch:** `codex/qpo-golden-v1-unified-s3-r1`

**Files touched:**

- New `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/reviewTransition.mjs`
- New `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/legacyBackedgeMigration.mjs`
- New `skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-canary-review-migration.mjs`
- New `skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-canary-only.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5b.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase6.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/reviewDispositionParsing.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/checkpointDeltaContract.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/phaseLifecycle.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phaseAgentBuilders.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5b.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/docs/phaseLegendNotes.mjs`
- `skills/qa-plan-orchestrator/references/review-rubric-phase5b.md`
- `skills/qa-plan-orchestrator/references/subagent-quick-checklist.md`
- `skills/qa-plan-orchestrator/SKILL.md`
- New/focused tests below `skills/qa-plan-orchestrator/scripts/test/reviewLoop/`,
  `scripts/test/postValidate/`, `scripts/test/reviewContracts/`, and
  `scripts/test/workflowState/`

Implementation details:

1. Write failing tests for an explicit transition value
   `{ action, currentPhase, nextPhase, reasonCode }`. Reject unknown targets and
   every `nextPhase` earlier than `currentPhase`; do not let free text mutate
   lifecycle state.
2. Restrict Phase 5a dispositions to `accept | return phase5a` and Phase 5b to
   `accept | return phase5b` in the contract, rubric, reviewer prompt,
   checklist, phase descriptions, docs, and snapshots. Phase 5b `accept` is
   invalid while any blocking checkpoint finding remains open.
3. Replace the general “open a requested past phase” behavior with self-loop
   lifecycle state. Preserve the public CLI/relay boundary and existing cache
   validation; only transition interpretation changes.
4. Implement a versioned legacy migration that recognizes the current canary
   shape from durable Phase 5a acceptance plus Phase 5b checkpoint artifacts,
   revalidates their digests/round lineage, restores the latest accepted Phase
   5a draft, and sets a one-time `revalidate_current` action. The Phase 5a
   boundary replay emits `legacy_review_backedge_migrated`, consumes no fresh
   phase/reviewer attempt, and then advances to a Phase 5b self-loop. It does
   not translate the old Phase 5b prose into Phase 5a feedback. Any near-match
   fails closed.
5. Correct `SKILL.md` to say “max 5 reviewer rounds each” everywhere. Document
   that the existing default guardrail is five, that cached validation and
   refactor-only repair do not consume a reviewer round, and that backward
   phase transitions are forbidden.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Transition policy rejects every Phase 5b → Phase 5a/backward request and permits only accept/self-loop | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/reviewTransition.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/reviewDispositionParsing.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewContracts/checkpointContract.test.mjs` | Exit 0; no backward transition fixture is accepted. |
| A2 | Lifecycle migration preserves Phase 5a round 5, replays its boundary once, and then moves to Phase 5b without incrementing Phase 5a | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/legacyBackedgeMigration.test.mjs skills/qa-plan-orchestrator/scripts/test/workflowState/phaseLifecycle.test.mjs skills/qa-plan-orchestrator/scripts/test/workflowState/resumeLoop.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs` | Exit 0; migration test asserts `phase5a_round === 5`, Phase 5a source artifacts unchanged, one `revalidate_current`, and next agent dispatch is Phase 5b. |
| A3 | Phase 5b contracts, prompts, and docs expose no Phase 5a return route and document five rounds | `node -e "const fs=require('node:fs'); const paths=['skills/qa-plan-orchestrator/references/review-rubric-phase5b.md','skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5b.mjs','skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phaseAgentBuilders.mjs','skills/qa-plan-orchestrator/references/subagent-quick-checklist.md']; const bad=paths.filter(p=>fs.readFileSync(p,'utf8').includes('return phase5a')); if(bad.length) throw new Error(bad.join(',')); const skill=fs.readFileSync('skills/qa-plan-orchestrator/SKILL.md','utf8'); if(!skill.includes('Phase 5a/5b Review Loop (max 5 rounds each)')) throw new Error('five-round contract missing')"` | Exit 0. |
| A4 | Existing Phase 5a/5b and CLI regression suites remain green | `npx vitest run skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5b.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewLoop/runReviewRefactorRound.test.mjs skills/qa-plan-orchestrator/scripts/test/cliMatrix.runPhase4_5.test.mjs` | Exit 0; zero failures. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Review workflow contract | Render the changed Phase 5 section of `skills/qa-plan-orchestrator/SKILL.md` and the Phase 5b rubric diff | The prose says five reviewer rounds for each phase, shows only self-loops, distinguishes refactor repair from a reviewer round, and contains no implication that Phase 5b can reopen Phase 5a. | `output/stage-done/qpo-golden-v1-unified-s3-r1/review-contract.md` |
| E2 | Legacy migration audit | Read the captured before/after state summary and trace event from the dedicated migration fixture | Resume visibly enters the Phase 5a boundary; Phase 5a remains accepted at round 5; Phase 5b is the only agent phase reopened; source artifact digests are identical; the migration reason is explicit. | `output/stage-done/qpo-golden-v1-unified-s3-r1/legacy-migration.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Each phase exposes exactly five reviewer rounds | A3, E1 |
| Phase 5b cannot request Phase 5a and review movement is monotonic | A1, A3, E1 |
| Legacy canary state replays Phase 5a once, then migrates to Phase 5b without consuming/revising a Phase 5a reviewer round | A2, E2 |
| Existing public CLI/relay behavior remains compatible | A4 |

### Stage 2 — Ownership-aware convergence and reduced rework

**Milestone:** Phase 5a cannot accept until Phase 5b’s foundational prerequisites
are certified, Phase 5b resolves all ordinary checkpoint findings within Phase
5b, and draft-only validator failures reuse valid reviewer analysis instead of
restarting the whole review round.

**Branch:** `codex/qpo-golden-v1-unified-s3-r2`

**Files touched:**

- New `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/foundationalReadinessContract.mjs`
- New `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/reviewFailureOwnership.mjs`
- New `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/refactorRepairPaths.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/phase5aValidationBundle.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5b.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/validationRunner.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/roundArchival.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/checkpointDeltaContract.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/runReviewRefactorRound.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/refactorAgentBuilder.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/archiveReviewRound.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phaseAgentBuilders.mjs`
- `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`
- `skills/qa-plan-orchestrator/references/review-rubric-phase5b.md`
- `skills/qa-plan-orchestrator/SKILL.md`
- New/focused tests below `skills/qa-plan-orchestrator/scripts/test/reviewContracts/`,
  `scripts/test/reviewLoop/`, and `scripts/test/postValidate/`

Implementation details:

1. Write failing fixtures from the canary’s observed starvation shapes:
   context-audit omissions, risk-traceability/executable-language failures,
   prior-round coverage-preservation loss, standard-checklist shape drift,
   and Phase 5b analog/checkpoint contradictions.
2. Extract a pure foundational-readiness contract shared by Phase 5a acceptance
   and Phase 5b input validation. It covers source/ledger accounting,
   contradiction adjudication, required analog gates, exact standard-checklist
   shape, foundational integration/i18n/regression coverage, and draft/ledger
   lineage. Phase 5a writes a digest-bound
   `context/foundational_readiness_<feature-id>.json` only after all checks pass.
3. Phase 5b validates that certificate before its first reviewer dispatch. Its
   normal findings carry stable IDs, `owner: phase5b`, status, evidence, and a
   required resolution. `return phase5b` always invokes the Phase 5b refactor.
   A missing/stale certificate produces `HALT_PHASE5_FOUNDATION_DRIFT` with the
   exact failed checks; it never edits or reopens Phase 5a.
4. Classify deterministic checks as reviewer-owned, refactor-owned, or
   operator-owned. When only refactor-owned checks fail, preserve and hash-pin
   reviewer notes/delta, archive only the bad refactor output/draft/sidecars,
   dispatch an exact-feedback repair, and write repair-specific artifacts. A
   reviewer/schema failure starts the next reviewer round. An operator-owned
   failure halts with no automatic retry.
5. Bound refactor-only repairs at two per reviewer round. Repairs are traced and
   costed but do not increment reviewer-round or phase-attempt counters. If the
   second repair fails, advance to the next reviewer round with the accumulated
   failure set; if reviewer round 5 is exhausted, halt with a complete owner and
   attempt history.
6. For the legacy canary’s Phase 5a boundary replay, run the same foundational
   contract against the accepted round-5 draft. If only refactor-owned checks
   fail, use the round-5 repair-only lane; never dispatch a round-6 reviewer.
   This is the real-run acceptance path for the reduced-rework design.
7. Preserve the existing Phase 5a mechanical seed/hydration path. Extend it
   with readiness/check ownership; do not create a parallel seeding mechanism.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Phase 5a acceptance and Phase 5b input share one foundational readiness contract | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewContracts/foundationalReadinessContract.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewContracts/phase5aAcceptanceGateContract.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5b.test.mjs` | Exit 0; every starvation fixture fails Phase 5a acceptance before Phase 5b and a valid certificate passes both boundaries. |
| A2 | Draft-only failures preserve reviewer artifacts and use at most two refactor repairs | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/reviewFailureOwnership.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewLoop/refactorOnlyRepair.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewLoop/runReviewRefactorRound.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/validationRunner.test.mjs` | Exit 0; reviewer dispatch count stays 1 across repair-only failures, repair count never exceeds 2, and all failure labels survive. |
| A3 | Phase 5b owns its findings and cannot hide open blockers behind accept | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewContracts/checkpointContract.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewContracts/checkpointDeltaOwnership.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5b.test.mjs` | Exit 0; open blockers reject `accept`, resolvable findings produce only `return phase5b`, and stale foundation halts with `HALT_PHASE5_FOUNDATION_DRIFT`. |
| A4 | Full repository suite remains green | `npm test` | Exit 0; zero failing tests. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Failure-ownership dossier | Read the synthetic five-round timeline generated from the canary fixtures | Each finding has one owner; draft-only failures keep the same reviewer digest; Phase 5b findings are fixed in Phase 5b; no row points backward. | `output/stage-done/qpo-golden-v1-unified-s3-r2/failure-ownership.md` |
| E2 | Foundational certificate | Read the rendered certificate and its source/draft digest table | Every shared prerequisite is terminal and evidence-backed; digest inputs are explicit; there is no waiver or mutable earlier-phase overlay. | `output/stage-done/qpo-golden-v1-unified-s3-r2/foundational-readiness.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Phase 5a certifies Phase 5b foundational prerequisites | A1, E2 |
| Phase 5b resolves ordinary checkpoint findings inside Phase 5b | A3, E1 |
| Draft-only failures reuse valid reviewer work | A2, E1 |
| Repair bounds do not become an unbounded retry increase | A2 |
| Existing orchestration behavior remains regression-clean | A4 |

### Stage 3 — Read-only plan-quality trial adapter for error analysis

**Milestone:** Valid plan-quality QPO attempts, including paused and failed
trials, appear once in the existing error-analysis dashboard with campaign
identity, L0–L3 error history, working artifacts and annotations, while
remaining outside production QPO run discovery and resume control.

**Branch:** `codex/qpo-golden-v1-unified-s3-r3`

**Files touched:**

- New `lib/run-trace/runSources.mjs`
- New `lib/run-trace/managedRunSource.mjs`
- New `lib/run-trace/planQualityTrialSource.mjs`
- `lib/run-trace/indexIo.mjs`
- `lib/run-trace/reportIo.mjs`
- `lib/run-trace/layout.mjs`
- `tools/run-dashboard/server.mjs`
- New `tools/run-dashboard/scripts/verify-plan-quality-trial.mjs`
- `tools/run-dashboard/static/views/feature-row.mjs`
- `tools/run-dashboard/static/views/run-banners.mjs`
- `tools/run-dashboard/static/views/run-detail.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignPaths.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`
- New/focused tests in `lib/run-trace/tests/`, `tools/run-dashboard/tests/`, and
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/`

Implementation details:

1. Define a deep run-source interface used by index, detail, artifact, and
   annotation routes: list sources, resolve one synthetic coordinate, and
   return `{ sourceKind, dashboardKey, runDir, identity, readOnly }`.
2. Keep the managed-runs adapter behavior identical. Add a plan-quality adapter
   that scans only validated `trials/<case>/<lane>/trial-N/attempt-M/qpo`
   coordinates, verifies campaign state, attempt identity, QPO binding/run
   identity, containment, and real-directory status, and rejects aliases or
   partial impersonators.
3. Use stable keys such as
   `pq-golden-backtest-v1--BCVE-6124--unified--t1--a1`. Carry source kind,
   campaign, lane, trial, attempt, canary/measured role, and terminal/scored
   status into index rows. Deduplicate by canonical physical run directory.
4. Resolve dashboard detail, artifact ownership, and annotation existence via
   the source seam. Annotation bytes remain below `output/.annotations/`; trial
   QPO directories stay read-only.
5. At the campaign boundary, refresh the attempt-local `qpo/run_report.json`
   after pause, halt, and completion. For pre-existing attempts, permit the
   dashboard adapter to generate a report in memory without changing workflow
   state. Do not symlink/copy trials under a canonical QPO `runs/` directory.
6. Add a visible “plan-quality trial / unscored canary” badge and campaign
   coordinate to L1–L3. This is a small frontend change, so capture Playwright
   evidence at representative desktop and mobile widths.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Trial adapter validates identity, rejects aliases, and deduplicates physical runs | `npx vitest run lib/run-trace/tests/runSources.test.mjs lib/run-trace/tests/planQualityTrialSource.test.mjs lib/run-trace/tests/indexIo.test.mjs` | Exit 0; one valid attempt yields one row and every escaped/aliased/mismatched fixture is rejected. |
| A2 | Dashboard index/detail/artifact/annotation routes resolve trial coordinates read-only | `npx vitest run tools/run-dashboard/tests/planQualityTrials.test.mjs tools/run-dashboard/tests/server.test.mjs tools/run-dashboard/tests/artifactOwnership.test.mjs lib/run-trace/tests/annotationsIo.test.mjs` | Exit 0; trial endpoints return 200, unsafe artifacts return 4xx, and only the annotation store changes. |
| A3 | Campaign pauses and completions refresh reports without changing campaign/QPO lifecycle state | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/trialRunReport.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs` | Exit 0; state/event digests differ only by expected report publication events and no resume/run operation is exposed. |
| A4 | Dashboard trial presentation works at desktop and mobile widths | `npx playwright test tools/run-dashboard/tests/planQualityTrials.browser.test.mjs --workers=1` | Exit 0; screenshots and accessibility assertions pass. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Trial row and L0–L3 error analysis | Open the test dashboard’s synthetic BCVE-6124 trial and navigate from index to phase/error detail | The row is visibly marked `plan-quality`, `unscored canary`, and `qpo_paused`; Phase 5a/5b failures are readable and appear only once. | `output/playwright/error-analysis-dashboard/plan-quality-trial-desktop.png` |
| E2 | Mobile detail and artifact view | Open the same fixture at the Playwright mobile viewport and open a validator-feedback artifact | Identity/badges do not overlap, error text is legible, and artifact navigation remains inside the trial QPO root. | `output/playwright/error-analysis-dashboard/plan-quality-trial-mobile.png` |
| E3 | Read-only boundary | Read the captured filesystem before/after table for a detail/artifact/annotation session | Only `output/.annotations/` changes; no file under the trial QPO directory or managed QPO runs tree is created, linked, or modified by dashboard reads. | `output/stage-done/qpo-golden-v1-unified-s3-r3/read-only-boundary.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Paused/failed plan-quality trials appear once with campaign identity and L0–L3 history | A1, A2, E1 |
| Artifact and annotation routes work | A2, E2 |
| Trial ingestion is read-only and outside production resume discovery | A2, A3, E3 |
| Dashboard presentation is usable at representative widths | A4, E1, E2 |

### Stage 4 — Resume the existing canary and prove refinement

**Milestone:** The same unscored
`BCVE-6124 / unified / trial 1 / attempt 1` resumes at its durable legacy Phase
5a state, revalidates/refines the accepted round-5 draft without a sixth
reviewer round, records the forward-only migration, completes Phase 5b/6/7 through the
unchanged public CLI/relay loop, reaches `QPO_TRIAL_COMPLETE`, passes exact and
scoped terminal verification, remains unscored, and is consumable in the
error-analysis dashboard; no measured attempt exists.

**Branch:** `codex/qpo-golden-v1-unified-s3-r4`

**Files touched:**

- No production code expected
- The primary checkout’s mutable
  `output/plan-quality/golden-backtest-v1/` attempt/event/report tree
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/canary-acceptance.md`
- `docs/handoffs/2026-08-12-qpo-golden-v1-unified.md`

Execution details:

1. After plan implementation and its stage reviews are accepted, record the
   user’s approval as the canonical operator-decision artifact/receipt for
   halted event
   `qpo_paused-BCVE-6124-unified-1-1-1786505022289`. Do not edit an old receipt
   or attempt file.
2. Re-run only the exact public `resume` coordinate below with that canonical
   receipt. Relay each emitted manifest through the existing operator loop and
   re-run the same command until the attempt is terminal. Do not use a private
   phase runner and do not create attempt 2.
3. Inspect the migration trace before accepting a Phase 5b dispatch: it must
   show entry at the Phase 5a boundary, the new readiness result (and any
   round-5 refactor-only repairs), preserved Phase 5a reviewer artifacts and
   counters, and then a Phase 5b self-loop.
4. Once `QPO_TRIAL_COMPLETE` exists, run exact-only evaluation, scoped verify,
   and scoped report. Do not start semantic evaluation.
5. Open the live dashboard against the primary output root and capture the
   exact trial’s error/convergence history. Confirm no measured coordinate was
   created, then stop for `CANARY-ACCEPTANCE`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Same-attempt public resume reaches terminal through the forward-only migration | `npm run eval:plan-quality -- resume --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 1 --operator-decision-receipt /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-1/qpo/operator-decisions/qpo_paused-BCVE-6124-unified-1-1-1786505022289.json` | Final invocation exits 0 and prints `QPO_TRIAL_COMPLETE`; prior invocations may pause only on valid public relay manifests. |
| A2 | Resume replays the new Phase 5a boundary, migration is forward-only, and no Phase 5a round 6 is consumed | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-canary-review-migration.mjs --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 1` | Exit 0; trace contains one Phase 5a boundary replay and one `legacy_review_backedge_migrated`, readiness is valid, `phase5a_round` remains 5, no Phase 5a r6 artifacts exist, and Phase 5b self-refactor precedes Phase 6. |
| A3 | Exact-only evaluation succeeds for the canary | `npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 1 --exact-only` | Exit 0; exact receipt is valid and no semantic judge workspace/archive is created. |
| A4 | Scoped terminal verification succeeds | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 1` | Exit 0; trusted trial verification passes. |
| A5 | Scoped report keeps the canary outside score denominators | `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCVE-6124` | Exit 0; row is `unscored_canary` and measured denominator is zero. |
| A6 | Dashboard consumes the exact trial and exposes its failure/convergence history | `node tools/run-dashboard/scripts/verify-plan-quality-trial.mjs --main-root /Users/xuyin/Documents/Repository/qa-skills --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 1` | Exit 0; one synthetic row resolves, L0–L3 contain Phase 5a/5b records, and artifact ownership checks pass. |
| A7 | No measured or replacement attempt exists | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-canary-only.mjs --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 1` | Exit 0; the configured unscored canary is the only attempt directory and every measured coordinate is absent. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Exact Phase 5 transition timeline | Read the generated migration verifier report | Resume starts at the Phase 5a boundary, readiness/refactor-only repair is visible, Phase 5a round 5 remains accepted, one legacy edge is normalized, Phase 5b owns and fixes its findings, and no new event transitions backward. | `output/stage-done/qpo-golden-v1-unified-s3-r4/review-transition-timeline.md` |
| E2 | Terminal canary dossier | Read the updated `review/canary-acceptance.md` | It binds the same input/corpus/attempt digests, records A1–A7 results, states no semantic/measured attempt ran, and requests a fresh `CANARY-ACCEPTANCE` decision. | `output/stage-done/qpo-golden-v1-unified-s3-r4/canary-dossier.md` |
| E3 | Live error-analysis dashboard | Open the primary-root dashboard at the exact synthetic plan-quality coordinate | The canary is labeled unscored, shows the historical Phase 5a starvation and Phase 5b refinement/terminal outcome, and exposes the supporting validator artifacts without duplication. | `output/playwright/error-analysis-dashboard/bcve-6124-canary-terminal.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Same attempt resumes at the legacy Phase 5a boundary, validates the refinement, and migrates forward | A1, A2, E1 |
| Phase 5b/6/7 complete through the public CLI/relay loop | A1, E1 |
| Canary reaches `QPO_TRIAL_COMPLETE` and passes exact/scoped terminal verification | A1, A3, A4, E2 |
| Canary remains unscored with no measured/replacement attempt | A3, A5, A7, E2 |
| Exact canary history is consumable in error analysis | A6, E3 |

Stage 4 ends at the `CANARY-ACCEPTANCE` gate. A positive decision is required
before returning to the parent unified plan’s measured Stage 4; this plan never
starts those attempts itself.
