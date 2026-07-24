# Plan: Activate the dormant v3 surface-collapse for parity-port runs (Proposal #1, "P1 core")

_Route chosen: **Producer (v3 activate)**, in `qa-plan-orchestrator`. Scope: **P1 core** — surface triplication only; acceptance-check dedup (P2) falls out for free. P3/P4 out of scope._

---

## ✅ IMPLEMENTED (2026-07-24) — mechanism simplified after the Step-1 fail-fast

The fail-fast probe found a **materially simpler fix** than the seeder this plan first assumed, still within Route A. Campaigns are built from *scenarios* (not risk vectors), and a risk-less contract passes v1 schema — so the fix is a **surgical carve-out**, not a risk-vector seeder:

- `skills/qa-plan-orchestrator/scripts/lib/execution/executionContractEmission.mjs`
  - New pure predicate `isParityCapabilityRun(spine)` (true iff `feature_type==='parity-port'` && `capability_applicability==='required'`).
  - `prepareExecutionContract`: emit the sidecar (built from scenarios) when a parity-capability run has no `risk_vectors[]` — `if (parsed.riskVectors === null && !parityRun) return null`; `readExistingSidecar` treats parity as valid machinery; `riskVectors: parsed.riskVectors ?? []`.
- Tests: `scripts/test/execution/executionContractEmission.parity.test.mjs` (4, green). Full skill suite **4573 pass** (2 failures pre-existing env noise in `vitestConfigParity`, unrelated).

**Verified:** real BCIN-8194 collapses **283 master units / 617 checks → 13 masters / 23 canaries / 245 master-checks**; carve-out passes the github-evidence + value-equivalence gates end-to-end.

**This supersedes the risk-vector seeder in Decision #2 / Steps 2–4 below** (kept for context). Dropped surface: no seeder, no phase-3 subagent-prompt change, no risk-ledger alignment work. **Trade-off accepted:** the parity sidecar carries no risk ledger → execution scheduling (the P1 collapse) but not risk-based master selection or risk traceability. Layerable later.

### Two regen caveats (for the BCIN-8194 regen / Step 7)
1. **Github evidence status.** The phase-7 `assertGithubEvidenceUsable` gate blocks iff Jira names PRs **and** github status is `unavailable`. BCIN-8194 passes today only because `evidence_state` is absent (status `null`). A fresh regen that writes github status `unavailable` for this parity feature **would block** — ensure it is `legitimately_empty`.
2. **Fixture binding.** Activating the sidecar subjects parity runs to the existing rule that P0/P1 campaigns need bound/`none_required` fixtures. The stale on-disk `objects_to_create.json` keys fixtures by `scenario-001` while current `parseQaPlan` emits `scenario-01`; a fresh regen regenerates the manifest with matching ids. Confirm bindings resolve during regen.

---

## Context (required)

**Symptom.** BCIN-8194's QA plan expands to **283 browser units / 617 checks** with `secondary_units: 0`. Verified at source: [qa_plan_final.md](../../../output/qa-plan-orchestrator/BCIN-8194/qa_plan_final.md) has 107 scenarios, **89 of which list Report+Document+Dashboard on one `Applies to:` line** (near-perfect triplication).

**Why (root cause, fully traced).** BCIN-8194 is `feature_type: parity-port` ([coverage_spine.json](../../../output/qa-plan-orchestrator/BCIN-8194/coverage_spine.json), `legacy_reference: "MicroStrategy Web History List subscription"`). Its risk derivation draws **only from change evidence** — `phase3.mjs:90` ("Jira defects, design matrices, GitHub changed conditions, shared consumers, platform branches"). A parity port off a legacy capability matrix has **no `github_traceability_*.md`** (confirmed absent) and no change rows, so the phase-3 subagent emitted a ledger with **no `risk_vectors[]` key** (confirmed). The chain then goes inert:

1. `phase3RiskGate.mjs:99-104` — `riskVectors === null` + zero change rows → returns (legacy-inert).
2. `executionContractEmission.mjs:128` — `if (parsed.riskVectors === null) return null` → **no `qa_execution_contract.json` sidecar** written at phase 7 (`phase7PlanPromotion.mjs:96`).
3. Consumer `qa-browser-test`: no sidecar → `runStage.mjs:807` falls to the **legacy `expandMatrix` path** (`matrixExpansion.mjs:14-21`), one unit **per surface×mode** → 283 units.
4. Legacy classifier keys master/secondary on **mode, never surface** (`masterMode.mjs`); all units are `consumption` → every surface duplicate is a master → `secondary_units: 0`.

**The fix already exists but is dormant.** The v3 execution contract collapses a multi-surface behavior to **1 evidence-selected master + canaries**:
- Producer: `executionContractBuilder.mjs:67,87-88` (`buildCampaign`) → `executionMasterSelection.mjs:81-102` (`selectMasterCoordinate` returns 1 master + the rest as canaries, `unlock_when: master_pass`).
- Consumer: `executionContractV3.mjs` (`canaryUnitsOf` re-runs only `checks.slice(0,1)` per canary), `masterMode.mjs:28-31` (`selectContractMaster`); default rollout is **`enforce`**.
- Campaign granularity: `executionCampaignGrouping.mjs:1-9` — **one meta row per scenario** (idempotent scenarios batched), so ~94 scenarios → ~94 campaigns → ~94 masters + canaries, not ×3.

**Key enabling insight.** BCIN-8194's spine already carries **20 resolved `dimensions[]`** that map directly onto the 7 `RISK_VECTOR_KINDS` (`state-transition`, `boundary`, `option-membership`, `shared-dependency`, `platform`, `persistence`, `negative-visibility`): e.g. `subscription-type-selector`→state-transition, `email-field-visibility`→negative-visibility, `privilege-gated-type-availability`→option-membership, `server-version-compatibility`→platform, `email-notification-setting-persistence`→persistence. The parity spine **is** a latent risk inventory; it just isn't emitted as `risk_vectors[]`. The risk-vector schema admits this — `source_refs` is required but `change_ids` is optional (`riskVectorContract.mjs:42,48,68`), so a vector can be sourced from `capability_matrix_draft_*.md` / `design_contracts_*.md` (both present on disk) without a GitHub change_id.

**So the entire P1 fix reduces to: make a `parity-port` run emit `risk_vectors[]` from its parity/spine evidence.** Everything downstream (sidecar emission, campaign master+canary collapse, consumer enforce) is already built and tested.

## Decisions likely to change (required)

| Decision | Chosen | Alternative rejected | Reversal cost |
|---|---|---|---|
| **Risk-vector source for parity** | Derive `risk_vectors[]` from the resolved spine `dimensions[]`/`interactions[]` (+ `capability_matrix_draft`/`design_contracts` as `source_refs`) when `feature_type=parity-port` and no GitHub change rows | Keep GitHub-change-only derivation (status quo → no reduction) | Moderate — additive, gated on `feature_type`; disable by not seeding |
| **Derivation mechanism** | Deterministic pure seeder (`spine dimensions → risk_vectors`) that pre-fills the ledger JSON, then the phase-3 subagent enriches/validates | Prompt-only change (LLM invents vectors) — non-deterministic, hard to test | Low — swap the seeder; prompt text stays |
| **Master surface per campaign** | Let `selectMasterCoordinate` decide (evidence → lexical default = any one Library surface); surface-**divergent** behaviors remain author-split into separate scenarios (distinct `Applies to:`) → separate campaigns, preserving exhaustive coverage where surfaces truly differ | Force `legacy_reference`'s surface as master | Low — evidence tuning only |
| **Consumer rollout** | Rely on default `QA_EXECUTION_CONTRACT_MODE=enforce` consuming the sidecar | `shadow` first (builds+compares but still executes legacy → no reduction yet) | Env flag flip |
| **Plan artifact home** | Worktree-root plan file now; graduate to an ADR (companion to ADR 0025) if the parity→risk-vector rule becomes a standing contract | Inline-only | Low |

## Assumptions & open questions (required)

1. **[BLOCKING — verify first] Activating risk machinery must not trip phase-7 promotion-refusal gates that were dormant.** `executionContractEmission.mjs` runs value-equivalence and GitHub-evidence gates before writing the sidecar. A parity feature where Jira does *not* name implementation PRs and GitHub is `legitimately_empty` should pass, but **P0/P1 collapsed-value equivalence** must resolve against the spine's equivalence evidence. **Open:** does BCIN-8194's spine carry resolvable equivalence for its P0/P1 dimensions, or will the gate block? Fail-fast probe in Step 1.
2. **Assume default `enforce` makes the smaller manifest the *executed* one.** SKILL.md:178-180 mentions a "designed gate pending the browser-test maintainer's shadow→enforce approval." **Open:** confirm that gate governs live browser *dispatch*, not manifest construction — i.e. the manifest shrinks regardless, and the maintainer (you) only approves live execution.
3. **Assume campaign grouping yields ~1 campaign per surface-invariant scenario.** Verify on a dry regen (expect masters ≈ #scenarios, not ×3).
4. **Assume the seeder can infer a defensible `kind` + precondition→transition→oracle per dimension** so rows pass `validateRiskVectors` (no category-only rows, `riskVectorContract.mjs:56-68`). Dimensions lacking transition/oracle detail get subagent enrichment rather than a synthetic stub.

## Steps

**Step 0 — Reproduce (RED).** Add a failing test: a `parity-port` fixture ledger with capability/spine evidence but no GitHub change rows currently yields `riskVectors === null`; assert it *should* carry derived vectors. (`scripts/test/…parityRiskSeeder.test.mjs`.)

**Step 1 — Fail-fast gate probe.** Before building anything, hand-seed 2-3 representative BCIN-8194 dimensions as `risk_vectors[]` into a scratch ledger and run `assertPhase3RiskVectors` + the phase-7 emission dry path to confirm the promotion-refusal gates (value-equivalence, GitHub-evidence) pass for this parity feature. If they block, surface it — the derivation design must then supply the missing equivalence evidence. *(De-risks assumption #1 before real work.)*

**Step 2 — Producer: deterministic parity risk seeder (GREEN).** New pure module `scripts/lib/risk/parityRiskSeeder.mjs`: `spine.dimensions[]`/`interactions[]` → `risk_vectors[]`, inferring `kind` from dimension semantics, `source_refs` → `capability_matrix_draft_<id>.md` / `design_contracts_<id>.md` / spine, `priority` from dimension role. Pure, unit-tested against BCIN-8194's 20 dimensions.

**Step 3 — Wire seeder into phase-3 prep.** Where `coverage_ledger_<id>.json` is seeded before the subagent runs, pre-fill `risk_vectors[]` for `feature_type=parity-port` + `capability_applicability=required` + zero GitHub change rows. Subagent then enriches/validates (not invents-from-nothing). Update `phase3.mjs` description to name the parity capability matrix / spine dimensions as a valid risk source (`source_refs` to those artifacts, `change_ids` optional).

**Step 4 — Markdown alignment.** Ensure the ledger `.md` emits `## Change Impact Inventory` (parity-derived analogs) + `## Risk Interaction Matrix` when risk_vectors present, so `assertMarkdownRiskSections` (`phase3RiskGate.mjs:73-79`) passes.

**Step 5 — Verify sidecar + collapse (producer).** Confirm `executionContractEmission` no longer returns null for the parity run; the built contract's campaigns each carry 1 master + canaries; `npm run eval:execution-contract-shadow` reports initial amplification **≤1.5**.

**Step 6 — Verify consumer.** In default `enforce`, confirm `qa-browser-test` consumes the sidecar; the manifest shows `master` + `canary`/`secondary` roles, master units ≈ #scenarios (not ×3), checks ≈250. Document (or confirm absent) any human gate on live dispatch.

**Step 7 — Regenerate BCIN-8194 (workstream Phase 2 hand-off).** Re-run phase 3→7 to emit the sidecar; regen the qa-browser-test manifest per the HANDOFF recipe; verify counts dropped **before** any execution.

## Verification (required)

- `npm test` (qa-plan-orchestrator): seeder maps BCIN-8194's 20 spine dimensions to risk vectors of correct kinds; `assertPhase3RiskVectors` passes (non-inert) for the parity fixture; all rows pass `validateRiskVectors` (no category-only rows).
- Step-1 probe output: phase-7 emission path does **not** refuse promotion for BCIN-8194 (or a named, addressed blocker).
- `npm run eval:execution-contract-shadow`: initial amplification ≤1.5, realized ≤2.0.
- Post-regen `jq` on the new `coverage_execution_manifest.json`: `execution_units` master count ≈ #scenarios (not 283); `secondary`/`canary` roles present (>0); total checks ≈250 (down from 617). Show the before/after `jq` counts as proof.

## Out of scope (required)

- **P2** as a separate mechanism — it falls out of P1 (canaries run one representative check).
- **P3** depth tiers and **P4** Iterates sampling — deferred (P4 ≈0 yield here: 19/20 dimensions binary).
- **Route B** (surface-collapse in the qa-browser-test legacy `expandMatrix`) — not doing; producer route chosen.
- Changing the `selectMasterCoordinate` algorithm or the value-boundary registry.
- **Live browser execution** of BCIN-8194 — that's the later workstream phase, gated on the smaller manifest being verified and (if required) maintainer enforce-approval.
