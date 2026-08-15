# Plan: QPO causal-runtime prevention after rejected Stage 4 canary

## Context (required)

Remediation Stage 4 is closed as rejected. The operator recorded
`CANARY-ACCEPTANCE: REJECT — missing causal runtime receipt` on 2026-08-13 in
`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/canary-acceptance.md`.
Attempt `BCVE-6124 / unified / trial 1 / attempt 1` is durably terminal and
unscored. Parent-plan Stage 4 (nine measured trials) remains unauthorized.

The mechanical canary completed (`QPO_TRIAL_COMPLETE`, exact 13/13, scoped
verify, report, dashboard). Trust failed because the Stage 4 resume executed
the evolving worktree instead of the locked sealed generator at `813ad29c`,
and no create-only receipt bound that source tree before execution. The
hardened post-backedge verifier now also rejects the retained migration
receipt: it has no digest-bound accepted-boundary `trace_prefix`.

This worktree was rebased onto `origin/main` `d9bf31e6` (`v0.16.45.0` /
PR #705, spawn envelope renamed to `dispatch`) before Stage 1. Version stays
`0.16.45.0`.

The next authorized work is **not** a replacement canary. The current
worktree already contains uncommitted prevention for the three reject
themes, mixed with leftover BCIN-9016 / BCIN-9122 artifacts that must never
land on this branch:

1. Sealed workspace — `productionQpoRuntime.mjs` pins execution to
   `workspace.workspacePath`. The dirty override was this injectable
   `generatorRoot`, not a CLI flag.
2. Digest-bound post-backedge prefix — `legacyBackedgeMigration.mjs`
   writes `trace_prefix` before `saveState`;
   `verify-canary-review-migration.mjs` fails the retained receipt.
3. Completed-resume lease re-verify — `campaignCli.mjs` acquires the
   attempt lease and requires `verifyBinding` before reprinting
   `QPO_TRIAL_COMPLETE`.

Those three fixes stop recurrence. They do **not** make attempt 1
trustworthy, and they still omit the create-only causal runtime receipt that
the reject named. A later replacement canary also cannot run at lock commit
`813ad29c`: that tree predates forward-only review, ownership-aware
convergence, and this prevention. Re-pinning `qpo_commit` is a new
`INPUT-LOCK-APPROVAL`, not this plan.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Scope of this plan | Prevention only: isolate, complete, and land the uncommitted hardening. No canary, no measured trial, no lock rewrite. | Fold a replacement canary into the same plan. | High if a canary starts before the causal receipt and a new lock exist: the last reject repeats. |
| Starting implementation | Review and complete the existing uncommitted prevention. Do not rewrite it from scratch. Close the named holes below. | Discard the working tree and re-implement. | Medium: the tests already encode the contracts. |
| Causal runtime receipt | Add a create-only, no-replace workspace execution receipt **before** the first `run.sh` spawn. Bind identity, `lane.qpo_commit`, workspace `HEAD`, workspace path, and a tree digest. Terminal binding and completed-resume re-verify must require it. | Rely on path pinning (`orchestratorRoot === workspacePath`) without a digest. | High after the next canary: reviewers cannot reconstruct which tree ran. |
| `orchestratorRoot` seam | Delete the injectable override. `executeQpo` / `runQpo` may only pass `workspace.workspacePath`. A mismatch is a hard failure. | Keep the parameter and “just don’t pass repoRoot”. | Low now; the last canary used exactly this hole. |
| Stage split | Two stages on the existing integration branch: `s3-r5` review-loop prevention, `s3-r6` campaign-runtime prevention plus the new receipt. | One mixed PR of the current dirty tree. | Low: the working tree is already mixed; splitting is bookkeeping. |
| Follow-on canary identity | **Not authorized here.** Recommended later: `BCVE-6124 / unified / trial 1 / attempt 3`. Keep attempt 2 reserved for measured trial 1. Amend `verify-canary-only.mjs` in that later plan so rejected `1/1` may remain as historical, not measured. | Reuse `1/1`, consume `1/2`, or add trial 4. | High: `1/1` is terminal; `1/2` is the parent Stage 4 measured row. |
| Follow-on lock | **Not authorized here.** The later canary plan must re-pin `qpo_commit` to a sealed commit that contains r5+r6 and obtain a new `INPUT-LOCK-APPROVAL`. | Run the next canary at `813ad29c` or with another dirty `repoRoot`. | High: `813ad29c` lacks the review-loop prevention; a dirty override is the reject reason. |

Reviewers should focus on the create-only receipt schema and on keeping the
replacement canary out of this approval.

## Assumptions & open questions (required)

- The 2026-08-12 handoff remaining list is the authority: do not resume
  attempt 1, do not create attempt 2, do not start semantic evaluation, do
  not start measured trials, do not open a PR to `main`.
- Approval of this plan authorizes only the two prevention stages. It does
  not authorize a replacement canary, lock re-pin, or `s4`.
- The uncommitted review-loop and campaign tests already cover most of the
  three named themes. Stage work is: isolate files, add the missing receipt,
  close the holes listed per stage, and land clean PRs into `s3`.
- The reject-docs commit is documentation of the reject and should merge to
  `s3` with Stage 1. It is not an accepted-canary merge.
- Leftover BCIN-9016 / BCIN-9122 knowledge, design/parity maps, tmp Jira
  dumps, the BCIN-8194 knowledge edit, and `.scratch/` stay unstaged.
- No open question blocks implementation of the prevention stages.

## Out of scope (required)

- Resuming, repairing, remigrating, or deleting attempt 1.
- Creating attempt 2 or any measured coordinate.
- Semantic evaluation, parent Stage 4, or an integration-to-`main` PR.
- Changing `inputs.lock.json`, corpus-tree digest, frozen evidence, golden
  answers, or `campaign.json` canary coordinates.
- Running a replacement canary.
- Committing BCIN-9016 / BCIN-9122 / BCIN-8194 leftovers.
- Bumping `VERSION` / `CHANGELOG.md`.

---

## Stages

**Integration branch:** `codex/qpo-golden-v1-unified-s3` — keep the existing
worktree at `/Users/xuyin/.codex/worktrees/cb9c/qa-skills`. Stage branches
are `codex/qpo-golden-v1-unified-s3-r5` and
`codex/qpo-golden-v1-unified-s3-r6`. Each PRs into the integration branch
and closes with `/stage-done`. Nothing targets `main`.

Before the first Stage 1 commit: create `s3-r5` from the rebased reject-docs
commit, then `git add` only the golden-backtest / QPO review-loop files
listed below. Leave every BCIN leftover unstaged.

### Stage 1 — Digest-bound review-loop prevention

**Milestone:** A future post-backedge migration is legal only when the
accepted Phase 5a close, Phase 5b entry, exact attempt-6 guardrail failure
with no Phase 5a reviewer dispatch, and a digest-bound `trace_prefix` exist
**before** normalization; the retained attempt-1 receipt stays rejected; no
Phase 5a round-6 reviewer can dispatch; and the public Phase 7 wiki compile
uses the canonical relay instead of `process.exit`.

**Branch:** `codex/qpo-golden-v1-unified-s3-r5`

**Files touched:**

- New `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/legacyBackedgeEvidence.mjs`
- New `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/legacyBoundaryReplayPolicy.mjs`
- New `skills/qa-plan-orchestrator/scripts/test/reviewLoop/legacyBoundaryReplayPolicy.test.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/legacyBackedgeMigration.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-canary-review-migration.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/reviewRoundPaths.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/maxAttemptsGuardrail.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/draftDiscovery.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/phase5aValidationBundle.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/foundationalReadinessContract.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/foundationalReadinessStore.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewContracts/phase5aAcceptanceGateContract.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/refactorAgentBuilder.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phaseAgentBuilders.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/wikiInjectionHook.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cost/costTrackerHook.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cost/suggestionArtifactTrace.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs`
- Focused tests already in the working tree under
  `scripts/test/reviewLoop/`, `scripts/test/postValidate/`,
  `scripts/test/reviewContracts/`, `scripts/test/spawn/`,
  `scripts/test/workflowState/`, `scripts/test/final/`, `scripts/test/cost/`
- This plan file
- Refresh `docs/handoffs/2026-08-12-qpo-golden-v1-unified.md`

Implementation details:

1. Branch from the rebased reject-docs commit. Stage only the files above.
   Confirm `git diff --cached --name-only` contains no BCIN-9016 /
   BCIN-9122 / BCIN-8194 / `.scratch` / `.tmp_jira_*` paths.
2. Keep the existing uncommitted review-loop tests. Add one fixture that
   matches the retained production receipt (post-backedge, seven source
   roles, **no** `trace_prefix`) and assert
   `verifyCanaryReviewMigration` fails with
   `post-backedge migration trace prefix binding is invalid`. Do not edit
   the live attempt-1 receipt.
3. Tighten `validPostBackedgeTrace` to require Phase 5a attempt **6**
   guardrail fail (not `attempt > 5`) and no Phase 5a reviewer `llm` /
   dispatch row between the Phase 5b open and that fail.
4. Publish `trace_prefix` from the pre-normalization `trace.jsonl` bytes
   before `saveState` / `appendMigrationTraceOnce`. `publishReceipt` stays
   exclusive; digest mismatch remains a halt. Already-`boundary_revalidated`
   runs, including attempt 1, must not remigrate.
5. Land the canary-discovered sealed-run defects that live in QPO scripts:
   repair/`_reconciled` draft discovery, dispatch-receipt attempt counting,
   `revalidate_current` before the max-attempts increment, and Phase 7 wiki
   compile through `runSingleAgent` instead of `process.exit`. New writers
   emit `dispatch`; readers use `dispatchOf` so leftover `openclaw`
   manifests still resolve.
6. Tests first for any hole that is not already red. Do not grow a module
   past the repo guideline without extracting.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Post-backedge migration requires the prefix and rejects a retained-shaped receipt | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/legacyBackedgeMigration.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewLoop/legacyBoundaryReplayPolicy.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewLoop/canaryReviewVerifier.test.mjs` | Exit 0; prefixed fixture accepted; no-prefix / missing 5a-close / missing 5b-open / missing attempt-6 fail / 5a reviewer dispatch fixtures rejected. |
| A2 | No Phase 5a round-6 reviewer dispatch on replay | `npx vitest run skills/qa-plan-orchestrator/scripts/test/reviewLoop/legacyPhase5bDispatch.test.mjs skills/qa-plan-orchestrator/scripts/test/spawn/maxAttemptsGuardrail.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs skills/qa-plan-orchestrator/scripts/test/workflowState/draftDiscovery.reconciledRound.test.mjs` | Exit 0; `phase5a_round` stays 5; next reviewer is Phase 5b r2. |
| A3 | Wiki compile uses the canonical relay | `npx vitest run skills/qa-plan-orchestrator/scripts/test/final/wikiInjectionHook.test.mjs skills/qa-plan-orchestrator/scripts/test/refine.wikiInjection.test.mjs` | Exit 0; no `process.exit` on pending compile. |
| A4 | Isolation | `git diff --cached --name-only \| rg -n 'BCIN-9016\\|BCIN-9122\\|BCIN-8194\\|\\.scratch\\|\\.tmp_jira'` | Exit 1 (no matches). |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Isolation status | `git status --short` and `git diff --cached --name-only` on `s3-r5` | Only QPO review-loop / plan / handoff files are staged; BCIN leftovers remain untracked or unstaged. | `output/stage-done/qpo-golden-v1-unified-s3-r5/isolation.md` |
| E2 | Retained canary still rejected | Read the A2 section of `review/canary-acceptance.md` next to the new no-prefix fixture name | Attempt 1 is still `FAIL AFTER HARDENING`; the new test names the missing `trace_prefix`, and no live receipt was rewritten. | `output/stage-done/qpo-golden-v1-unified-s3-r5/retained-receipt.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Post-backedge migrate only with close → 5b open → attempt-6 fail → prefix | A1, E2 |
| Retained attempt-1 receipt stays rejected | A1, E2 |
| No Phase 5a round-6 reviewer | A2 |
| Phase 7 wiki compile uses the public relay | A3 |
| BCIN leftovers are not in the commit | A4, E1 |

### Stage 2 — Sealed workspace, causal receipt, completed-resume re-verify

**Milestone:** Public `run`/`resume` can execute QPO only from the locked
sealed generator workspace; a create-only receipt binds that workspace’s
commit and tree digest before the first `run.sh` spawn; completed public
resume acquires the attempt lease and re-verifies the durable binding
(including that receipt) before `QPO_TRIAL_COMPLETE`; and no campaign
command can pass the dirty checkout as `generatorRoot`.

**Branch:** `codex/qpo-golden-v1-unified-s3-r6`

**Files touched:**

- New `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/workspaceExecutionReceipt.mjs`
- New `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspaceExecutionReceipt.test.mjs`
- New `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/boundTracePrefix.mjs` (already in the working tree)
- Dirty campaign-runtime modules already on this worktree:
  `campaignCli.mjs`, `campaignProjection.mjs`, `cliArgs.mjs`,
  `exactAttemptReader.mjs`, `exactSourceSnapshot.mjs`,
  `productionQpoBinding.mjs`, `productionQpoRuntime.mjs`,
  `qpoInvocation.mjs`, `reportRepository.mjs` and their focused tests
- This plan file
- Refresh `docs/handoffs/2026-08-12-qpo-golden-v1-unified.md`

Implementation details:

1. Keep the existing uncommitted campaign-runtime prevention. Do not
   rewrite it from scratch. Leave BCIN leftovers unstaged.
2. Add a create-only, no-replace workspace execution receipt **before**
   the first `run.sh` spawn. Bind identity, `lane.qpo_commit`, workspace
   `HEAD`, workspace path, and a tree digest. `workspace HEAD` must equal
   `lane.qpo_commit`. Replacement or digest drift is a hard failure.
3. Delete the injectable `orchestratorRoot` override. `executeQpo` /
   `runQpo` / `createQpoInvocation.invoke` may only pass
   `workspace.workspacePath` as `generatorRoot`. A mismatch is a hard
   failure. No campaign command can pass the dirty checkout as
   `generatorRoot`.
4. Terminal durable binding and completed public resume must require that
   receipt. Completed resume already acquires the attempt lease and calls
   `verifyBinding` before `QPO_TRIAL_COMPLETE`; the verifier must fail
   closed when the receipt is missing or drifted.
5. Land the adjacent campaign hardening already in the working tree
   (execution-gate assignment source, exact-reader retry vs freeze,
   bound-trace prefix, Phase 4c projection, exact recovery discovery).
   Do not repair, remigrate, or rewrite attempt 1.
6. Tests first for the receipt and the deleted override. Do not grow
   `productionQpoRuntime.mjs` (already over the guideline) — keep receipt
   logic in the new module.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Public run/resume can execute QPO only from the sealed workspace | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs` | Exit 0; `generatorRoot` is `workspace.workspacePath`; no `orchestratorRoot` override; dirty checkout is not accepted as `generatorRoot`. |
| A2 | Create-only workspace execution receipt before first spawn | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspaceExecutionReceipt.test.mjs` | Exit 0; receipt binds identity, `qpo_commit`, workspace HEAD, path, and tree digest; `HEAD === lane.qpo_commit`; second write of different bytes fails; missing receipt blocks spawn. |
| A3 | Binding and completed-resume require the receipt | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs` | Exit 0; verifier rejects a binding with no/drifted workspace-execution receipt; completed public resume acquires the lease and re-verifies before `QPO_TRIAL_COMPLETE`. |
| A4 | Isolation | `git diff --cached --name-only \| rg -n 'BCIN-9016\\|BCIN-9122\\|BCIN-8194\\|\\.scratch\\|\\.tmp_jira'` | Exit 1 (no matches). |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Isolation status | `git status --short` and `git diff --cached --name-only` on `s3-r6` | Only campaign-runtime / plan / handoff files are staged; BCIN leftovers remain untracked or unstaged. | `output/stage-done/qpo-golden-v1-unified-s3-r6/isolation.md` |
| E2 | Receipt is create-only and attempt 1 is untouched | Read the new receipt fixture next to the live attempt-1 tree | New receipt exists only in tests/runtime; live attempt-1 files were not rewritten. | `output/stage-done/qpo-golden-v1-unified-s3-r6/causal-receipt.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Public run/resume executes only from the sealed workspace | A1, E1 |
| Create-only receipt binds commit, path, and tree digest before first spawn | A2, E2 |
| Completed resume acquires the lease and re-verifies the binding including that receipt | A3 |
| No campaign command can pass the dirty checkout as `generatorRoot` | A1 |
| BCIN leftovers are not in the commit | A4, E1 |

---

## Follow-on plan (not authorized by this approval)

After both stages merge to `s3`, a **new** written plan is required before
any replacement canary. That later plan must, at minimum:

1. Re-pin `qpo_commit` to a sealed commit that contains r5+r6 and record a
   new `INPUT-LOCK-APPROVAL`.
2. Retarget `campaign.json` `canaries[]` to
   `BCVE-6124 / unified / trial 1 / attempt 3`.
3. Amend `verify-canary-only.mjs` so rejected `1/1` may remain as a
   historical terminal attempt and is not treated as measured.
4. Leave attempt 2 unused until a later *positive* `CANARY-ACCEPTANCE`.
5. Run the new canary only from the sealed workspace named in the
   Stage 2 receipt. No dirty `repoRoot`.

Do not start that plan from this approval.
