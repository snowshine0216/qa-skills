# Plan: QPO golden-backtest-v1 post-campaign landmines

## Context (required)

Stage 4 measurement is closed. Nine measured unified rows are scored and the
digest-bound report is issued. The rematerialize lock that unblocked BCED
exact evaluate is committed on `codex/qpo-golden-v1-unified-s4` as
`256c97a9c005832d595e8f05e902d0a2a218dd92`.

- Report: `output/plan-quality/golden-backtest-v1/reports/preliminary.md`
- Report digest: `a7705790ff0b46a099aa9ddd97199b4027dbf6d350fe8fd76d3b2aafe7b914ea`
- Generator pin still: `qpo_commit` `c7ba95e616c3045425c3b4adcbadafedf85288f7`
- Handoff: `docs/handoffs/2026-08-12-qpo-golden-v1-unified.md`

Landmine **0a** (duplicate BCED `source_path`) is done in the corpus. Do not
re-open it. Leave `exactSourceSnapshot.mjs` path-keyed.

The remaining landmines were recorded during the nine measured trials. They
blocked or burned operator time. Implementing them **moves the generator
pin**. The already-scored rows stay the Stage 4 result. Do not re-run or
re-score those nine rows under the new pin as if they were the same
measurement.

Current code that produced the pain:

| # | Symptom | Current code |
|---|---|---|
| 0 | Frozen BCED capability article has no `## Capability matrix`; required consumption cannot be repaired under frozen binding; campaign `resume` cannot pass `FQPO_FEATURE_TYPE` | `capabilityArticle.mjs:96-99` (`CAPABILITY_ARTICLE_NO_MATRIX_SECTION`); `finalizeAndValidateSpine.mjs:38-41` (NEXT_ACTION names `FQPO_FEATURE_TYPE`); `qpoInvocation.mjs:6,44` (`SAFE_ENV` strips it) |
| 1 | Phase 7 persist of `parity-map/<KEY>.json` dirties the sealed workspace; public `resume` prints `WORKSPACE_EXECUTION: workspace is dirty` | `workspaceExecutionReceipt.mjs:18-26,55-56` ignores only `knowledge/`; Phase 7 persist is intended (`PHASE_7_PARITY_MAP_PERSISTED`) |
| 2 | Green 5a repair + `return phase5a` prints `PHASE_5A_COMPLETE` then 5b halt `HALT_PHASE5_FOUNDATION_DRIFT` | `reviewTransition.mjs:20-32` (`return phase5a` → `self_loop`); `legacyBoundaryReplayPolicy.mjs:8-10` certifies only `advance` (or legacy replay); `postValidatePhase5a.mjs:101-126` still prints `PHASE_5A_COMPLETE` |
| 3 | 5a rewrite put a design-vocab token on `* <P?>`; executable-steps failed | `executableStepsContract.mjs:24-29` lints every bullet at indent ≥ 8; indent-4 subcategory headings are skipped |
| 4 | Phase 6 risk-traceability is exact `transitions[]` string match; close synonyms fail | Gate stays exact. `phase6.mjs` has no line telling the child to paste `risk_vectors[].transitions[]` verbatim |

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Integration branch | New `codex/qpo-golden-v1-post-campaign` from `256c97a9`. `s4` stays the Stage 4 measurement + rematerialize snapshot. | Landmine PRs directly onto `s4`. | Low now; mixing pin-move code into the measurement branch makes later bisect harder. |
| Stage order | 1 → 2 → 3 → 4 → 0. Landmine 1 is the smallest campaign-only change and also removes the `assume-unchanged` wedge used for landmine 0. | Handoff order 0, 1, 2, 3, 4. | Low. Reorder stages before implementation if you prefer capability first. |
| Landmine 1 fix | Ignore tracked `skills/qa-plan-orchestrator/references/parity-map/<KEY>.json` in `dirtyOutsideKnowledge`, same pattern as `knowledge/`. Keep Phase 7 persist. | Persist the map outside the workspace git tree, or auto-restore after persist. | Medium after a campaign rerun relies on the ignore. |
| Landmine 2 fix | On `self_loop`, do **not** print `PHASE_5A_COMPLETE`, do **not** write the certificate, stay in 5a and dispatch r2. Certify only on `advance` / legacy replay (current `shouldCertifyPhase5a`). | Certify after any green repair even when the delta says `return phase5a`. | High: would let 5b start without an `accept`. |
| Landmine 3 fix | Prompt + rubric language only. Put design-vocab tokens on an indent-4 subcategory heading. Do not loosen `validateExecutableSteps`. | Exempt design-vocab tokens on indent-8 `* <P?>` titles. | High: that line is treated as an action step. |
| Landmine 4 fix | One Phase 6 prompt line: on the scenario that claims each `risk_<8hex>`, emit that row’s `transitions[]` text verbatim as an action step. Keep the exact-string gate. | Fuzzy-match transitions. | High: the gate is the contract. |
| Landmine 0 fix | Do **not** recapture BCED. After landmine 1, writing the workspace parity-map to `not-applicable` is enough for the campaign dirty check. Also let campaign `SAFE_ENV` forward `FQPO_FEATURE_TYPE` so the documented NEXT_ACTION is reachable. Do **not** skip a malformed article while applicability is still `required`. | Recapture a machine-stanzas article (new lock, new measurement). Or ignore malformed articles even when required. | Recapture is a new campaign. Ignoring required is a coverage hole. |
| Re-measure | No. Do not re-score the nine Stage 4 rows under the new pin. | Spin a new campaign / new pin after these land. | High if mixed into Stage 4 accounting. |

## Assumptions & open questions (required)

- Operator asked to plan these landmines after the rematerialize commit. Implementation waits on approval of **this** plan.
- TDD is mandatory. Parent stays orchestrator; each stage is an `implementer` handoff.
- `nvm use 25.8.1` on this workstation.
- Open question (does **not** block Stages 1–4): for landmine 0, is forwarding `FQPO_FEATURE_TYPE` wanted in addition to the parity-map ignore, or is the map write enough? Default in this plan: do both. Say so if you want only one.

## Out of scope (required)

- Re-running or re-scoring BCVE / BCFR / BCED measured rows.
- Exact-scoring BCED trial 1 / attempt 1 or semantically scoring BCVE 1/3.
- Weakening path-keyed exact materialization (landmine 0a).
- Recapturing the BCED capability article or re-issuing the lock.
- Changing live `--parent-receipt` Codex Sol/high attestation.
- Teaching Grok named `qa-*` types.
- Opening a PR to `main`.
- Committing BCIN-9016 / 9122 / 8194 leftovers.

---

## Stages (required for multi-stage work)

**Integration branch:** `codex/qpo-golden-v1-post-campaign` — created from
`256c97a9` after this plan is approved. Worktree can stay the current s4
checkout until that branch is cut; do not mix landmine commits onto `s4`
once the integration branch exists.

Stage sub-branches are `codex/qpo-golden-v1-post-campaign-s1` … `-s5`.

### Stage 1 — Ignore Phase 7 parity-map porcelain

**Milestone:** A sealed workspace whose only tracked dirty path is
`skills/qa-plan-orchestrator/references/parity-map/<KEY>.json` inspects
clean. Any other tracked dirty path still fails `workspace is dirty`.
Phase 7 still persists the feature-type decision.

**Branch:** `codex/qpo-golden-v1-post-campaign-s1`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/workspaceExecutionReceipt.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspaceExecutionReceipt.test.mjs`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Dirty-check tests | `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 25.8.1 && npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspaceExecutionReceipt.test.mjs` | Exit 0 |
| A2 | Isolation | `npm run test:isolation` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Ignore is scoped to the parity-map shard | Diff of `workspaceExecutionReceipt.mjs` | Only `parity-map/<KEY>.json` is added next to `knowledge/`. No blanket `references/` ignore. | `docs/superpowers/plans/evidence/qpo-golden-v1-landmines/s1-dirty-check.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Parity-map-only dirty inspects clean | A1 |
| Other tracked dirty still fails | A1 |
| Phase 7 persist is unchanged | E1 |
| No extra ignore surface | E1, A2 |

### Stage 2 — Stay in 5a on `return phase5a`

**Milestone:** After a green 5a repair whose review delta still says
`return phase5a`, stdout does not print `PHASE_5A_COMPLETE`, no
`foundational_readiness_<KEY>.json` is written, and the task remains in
5a. An `accept` still certifies, prints `PHASE_5A_COMPLETE`, and advances
to 5b.

**Branch:** `codex/qpo-golden-v1-post-campaign-s2`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase5a.mjs`
- `skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/legacyBoundaryReplayPolicy.mjs` (only if a comment/test needs the existing contract restated; do not certify on `self_loop`)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | 5a post-validate + certify policy | `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 25.8.1 && npm run test:vitest -- skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase5a.test.mjs skills/qa-plan-orchestrator/scripts/test/reviewLoop/legacyBoundaryReplayPolicy.test.mjs` | Exit 0; new cases cover `self_loop` vs `advance` |
| A2 | Isolation | `npm run test:isolation` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | `PHASE_5A_COMPLETE` is no longer printed on self-loop | Diff of `postValidatePhase5a.mjs` around `finalizePhase5aSuccess` | `console.log('PHASE_5A_COMPLETE')` is inside the `shouldCertify` / `advance` path only | `docs/superpowers/plans/evidence/qpo-golden-v1-landmines/s2-phase5a-complete.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `return phase5a` does not complete 5a | A1, E1 |
| No certificate on self-loop | A1 |
| `accept` still certifies and completes | A1 |
| Legacy replay still certifies | A1 |

### Stage 3 — Design-vocab prompt language

**Milestone:** Phase 5a reviewer / qa-refactor / phase-description text
tells the child to put design-vocabulary tokens on an indent-4 subcategory
heading (`- Execution round and <token>`), never on a `* <P?>` line.
`validateExecutableSteps` is byte-identical in behavior.

**Branch:** `codex/qpo-golden-v1-post-campaign-s3`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs` and/or the live 5a reviewer path named in that file’s header (`buildSinglePhaseReviewAgent`)
- Matching 5a rubric under `skills/qa-plan-orchestrator/references/`
- `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs` (snapshot update)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Prompt snapshot | `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 25.8.1 && npm run test:vitest -- skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs` | Exit 0 |
| A2 | Executable-steps tests unchanged in intent | `npm run test:vitest -- skills/qa-plan-orchestrator/scripts/test/reviewContracts` | Exit 0; no new indent-8 exemption |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Prompt language | Diff of the 5a description / rubric | Explicit “indent-4 subcategory, never `* <P?>`” for tokens such as `msDynamicUCAffectedViews` | `docs/superpowers/plans/evidence/qpo-golden-v1-landmines/s3-design-vocab.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Prompt/rubric names indent-4 | E1, A1 |
| Validator not loosened | A2 |

### Stage 4 — Phase 6 verbatim `transitions[]`

**Milestone:** The Phase 6 task text contains one instruction to emit each
claimed `risk_vectors[].transitions[]` string verbatim as an action step
on the claiming scenario. The risk-traceability validator still requires
exact string match.

**Branch:** `codex/qpo-golden-v1-post-campaign-s4`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase6.mjs`
- `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Phase 6 snapshot | `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 25.8.1 && npm run test:vitest -- skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs` | Exit 0; new line present in the Phase 6 description |
| A2 | Isolation | `npm run test:isolation` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Prompt line | Diff of `phase6.mjs` | One sentence: paste each claimed row’s `transitions[]` verbatim as an action step. No synonym language. | `docs/superpowers/plans/evidence/qpo-golden-v1-landmines/s4-transitions.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Phase 6 prompt has the verbatim line | A1, E1 |
| Exact-string gate unchanged | E1 |

### Stage 5 — Capability declaration reachable (landmine 0)

**Milestone:** Campaign `resume` can declare
`capability_applicability=not-applicable` via `FQPO_FEATURE_TYPE` (SAFE_ENV
forwards that one key). A malformed frozen capability article still fails
when applicability is `required`. Combined with Stage 1, writing the
workspace parity-map no longer needs `assume-unchanged`.

**Branch:** `codex/qpo-golden-v1-post-campaign-s5`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/qpoInvocation.mjs`
- matching campaign invocation tests under
  `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/`
- capability / spine tests only if a skip-when-N/A path is added (default:
  no skip; forwarding env is enough)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | SAFE_ENV forwards only `FQPO_FEATURE_TYPE` (and existing allowlist) | `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 25.8.1 && npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/plan-quality/test` | Exit 0; a test shows `FQPO_FEATURE_TYPE` present and `FQPO_CONFIRM_COLLAPSE` still stripped |
| A2 | Required malformed article still fails | existing capability / spine tests plus any new case | Exit 0; `CAPABILITY_ARTICLE_NO_MATRIX_SECTION` still fatal when required |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | SAFE_ENV allowlist | Diff of `qpoInvocation.mjs` | `FQPO_FEATURE_TYPE` added. Collapse env still absent. No other FQPO_* added. | `docs/superpowers/plans/evidence/qpo-golden-v1-landmines/s5-feature-type-env.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `FQPO_FEATURE_TYPE` reachable on campaign resume | A1, E1 |
| Collapse env still stripped | A1, E1 |
| Required malformed article still fatal | A2 |
| No BCED recapture | E1 |

## Implementation notes (after approval)

1. Cut `codex/qpo-golden-v1-post-campaign` from `256c97a9`.
2. One stage, one implementer, TDD, then `/stage-done`.
3. Refresh `docs/handoffs/2026-08-12-qpo-golden-v1-unified.md` at each stage
   close (same purpose slug).
4. Do not run `eval:plan-quality` measured trials as part of these stages.
