# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T06:10:00.000Z`

## Goal

Plan and then execute **Stage 6 only**. Milestone (verbatim): "Supported findings lead into case investigations and reviewed action proposals, with proof, action application and later effectiveness kept distinct."

Current state: **Stage 6 planning revision 2 (revision 1 plus reconciled independent reviews) is complete and awaiting user review.** No plan approval reference exists, the execution contract is still revision 15, no dispatch packet has been built and no implementer has been spawned. Nothing below claims Stage 6 product work.

Authoritative plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md` SHA-256 `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`. Active execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision 15 SHA-256 `27e0980c8ad133bb2755befcf0abcc32dc7ec6aada0c857f140b88eef464ce36`. Focused Stage 6 plan: `docs/plans/customer-defect-trends-recovery/stage6-plan.md`. Canonical index: `docs/plans/customer-defect-trends-recovery/stage6/implementation-plan.json`. Preserve Statistics, Customer origins, independent Feature inventories, restored investigation C, and all protected QPO/CQT work. Do not merge `main`. Do not start Stage 7.

## Stage status

- Plan/revision: execution contract revision 15, SHA-256 `27e0980c8ad133bb2755befcf0abcc32dc7ec6aada0c857f140b88eef464ce36`; proposed r16 amendment `docs/plans/customer-defect-trends-recovery/stage6/contract-amendment.json` is **unapplied**
- Dispatch packet: none (blocked on plan approval and the three material decisions)
- Readiness (`check-readiness.mjs`, planning-only): `ready:false` with exactly three `OPEN_MATERIAL_DECISION` issues (D6-DEST, D6-PROOF, D6-SKIPS) and zero structural issues; `docs/plans/customer-defect-trends-recovery/stage6/readiness.json`
- Active: **Stage 6 — Deliver findings, causal dossiers and preventive-action tracking** (planning)
- Work-item IDs: `S6.1`, `S6.2`, `S6.3`, `S6.4`, `S6.5`
- Requirement IDs: `R03`, `R04`, `R10`, `R11`, `R14`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session reference: `user-message:2026-09-16-continue-handoff-plan-stage6-then-stop` (this session; user asked to finish the plan, refresh the handoff and stop for review)
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. This Stage 6 root is a fresh session distinct from the Stage 5 closure session; no implementer has been resolved or spawned.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/transition-receipt.json` (not yet written)
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills` (fresh, created from `codex/cdt-recovery` at `bb3572308`; `node_modules` symlinked from the Stage 5 worktree)
- Next stage: not-applicable until Stage 6 closes
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, `skills/qa-plan-orchestrator/`, `skills/qa-browser-test/`, and the nine frozen planning-input copies left untracked in this worktree.
- Predecessors remain closed: Stage 5 merge `72ec229f8eed51f47d223be6b0cdbb951c894916` (PR #876); Stage 4 `dde21d06c806a5893465216daf8ac6d7298e4254` (PR #873); Stage 3 `f82cb4206c240b7f3f3b9397441db07cd8604f4b` (PR #871); Stage 2 `f1bc23487c5956fce18049765ce1e9dd3fea1946` (PR #870).

## Branch + PR

- Branch: `codex/cdt-recovery-s6` from `bb3572308` (Stage 5 closed-handoff commit on `codex/cdt-recovery`). Commits on this branch so far contain planning metadata only.
- PR/ref: none

## Evidence receipts

Planning artifacts (tracked, this branch). Digests are for planning revision 2; any later revision must update this table and the digest table in `stage6-plan.md`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Focused plan | `docs/plans/customer-defect-trends-recovery/stage6-plan.md` | see `git show HEAD` | parent orchestrator, from three read-only inspection reports | decisions table, A6.1–A6.8, E6.1, coverage map | pending user review |
| Canonical index | `docs/plans/customer-defect-trends-recovery/stage6/implementation-plan.json` | `6ae5dcfc7e3728543e881251de23552968bddafe083fbb766556da884101c326` | generator run from `/tmp` (not committed) | `implementation-plan/v1`; 5 work items; 110 indexed paths; 73 touched paths in `proposedOwnershipAmendment` | pending user review |
| Readiness | `docs/plans/customer-defect-trends-recovery/stage6/readiness.json` | `54ba44efa1b31b9901572e9d098d49c727548eece88b8f0b406324427e3576b4` | `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs stage6/implementation-plan.json --root <worktree>` | `ready:false`; exactly 3 `OPEN_MATERIAL_DECISION`; 0 structural | not approval |
| Contract amendment r15→r16 | `docs/plans/customer-defect-trends-recovery/stage6/contract-amendment.json` | `040aad45c162550c008915a14b6fa9d4b30f39c9f4f25830335475d78da60c9c` | generator; `validateContract` over contract with stage "6" replaced → `valid:true, issues:[]` | 73 owned paths, 21 metadata-only, A6.1–A6.8, corrected E6.1, two capture runs | pending user approval; unapplied |
| Proof-search proposal (D6-PROOF) | `docs/plans/customer-defect-trends-recovery/stage6/proof-search-proposal.json` | `26d89317a5949cc91c0c5c08d71fd217de1ad6f7d94fa65c5bd60bf35a8b6c97` | parent, from primary output-root survey (file counts verified) | 15 exact roots/file lists = 352 files, budget 400, node:fs only, zero remote reads, six pilot cases | pending user approval |
| Cold implementer review | `docs/plans/customer-defect-trends-recovery/stage6/cold-implementer-review.json` | `b046c9d63f69730caac802c246273af45776fd0dc1cbb7c58ae628455a96e190` | independent read-only subagent against index r1 `6605497d…` | 9 findings, 4 material → all reconciled in r2 | — |
| Cross-stage contract review | `docs/plans/customer-defect-trends-recovery/stage6/cross-stage-contract-review.json` | `bd99d66dddff34b68b6eb7841ac0182493e1d67fff3e2f2c4975638396b4eb92` | independent read-only subagent against index r1; `validateContract` valid | 11 findings, 2 material → reconciled in r2 | — |

Stage 6 evidence root for execution (not yet created): `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6`.

## Review reconciliation

Both reviews ran read-only against index revision 1 (`6605497d…`). Revision 2 folds in every material finding and the non-material ones that changed text:

| Finding | Materiality | Reconciliation in revision 2 |
|---|---|---|
| CI6-CLASSIFY-CALLER / S6-XC-04 | material | Evidence corrected: `classifyDriverClaim` is reached via `assemble.claimsOf` → `analytics.investigation.claims`. S6.2 owns `investigation/assemble.mjs`; mechanism source is that array with an explicit caseKey/familyId copy-and-join rule; a claim without either identity fails envelope validation. |
| CI6-LEGACY-STUB-WRITER | material | `test/runtime/cli.test.mjs` owned by S6.1; exact replacement title asserts a not-collected v2 envelope (reason `no-input`) with no customer text; `prevention.json` stub unchanged. |
| CI6-LINKED-ACTION-SOURCE | material | Client-side pure join `static/investigation/linked-action.mjs:linkedActionFor` over additive `action.links {caseKeys, findingIds}`; case packets and `caseSemanticDigest` untouched; ambiguity reported, never first match. |
| CI6-SYNTHETIC-IN-LIVE-CAPTURE / CI6-LIVE-REPUBLISH-STEP | material / non-material | Two declared capture runs (live 4320; candidate-isolated non-4320 port), one `sourceMode` each, per-journey `requiredMode`; synthetic journey only in the isolated run; no republish/restart, a live instance predating the candidate is recorded as such. |
| S6-XC-02 | material | A6.8 argv now includes `origin-observations.spec.mjs`; its four retained titles bound in S6.5. |
| S6-XC-09 | material | Proof-search allowlist pinned to 352 exact files (per-case snapshot files only, `metrics.json.s2.bak` excluded); `maxFiles` 400; over-count is drift → exit 3. |
| S6-XC-06 | non-material | Stage 6 owns its own declared-URL rule (query `view=origins|investigation` allowed in both modes; isolated port ≠ 4320). |
| S6-XC-08 | material (by design) | D6-LIVE-ACTION downgraded to non-material (resolved by `quantitative-implementation.md` section 6); D6-DEST, D6-PROOF, D6-SKIPS remain user decisions. |
| S6-XC-10 | non-material | Identities renamed to `cdt.stage5.comparison` (Stage 5 name) and `cdt.stage6.sourceObservations` (first named identity for the Stage 2 field). |
| S6-XC-11 | non-material | Ownership narrowed to the 73 touched paths (greenChange ∪ RED tests ∪ bound test files); read-only reference files are not owned. |
| CI6-VIEW-ORIGINS-URL, CI6-HYPOTHESIS-TABLES-FIELD, CI6-STRUCTURAL-VERIFIED, S6-XC-01/03/05/07 | non-material | Verified facts; no change. |

Reviewers did not re-run against revision 2; `readiness.json` records the reviewed and reconciled digests. The parent re-ran `check-readiness.mjs` (three `OPEN_MATERIAL_DECISION`, zero structural) and `validateContract` (valid) on revision 2.

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| — | — | none | — | Stage 6 has not merged anything |

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write `CURRENT.json`. Do not restart production `:4320`.
- E6.1 target is the actual `http://127.0.0.1:4320/?view=origins` (D6-DEST); a failed live attempt remains evidence and candidate-isolated capture is never relabelled production acceptance.
- Stage 6 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills` on `codex/cdt-recovery-s6`. Stage 5 worktree `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills` and integration worktree `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills` are kept untouched.
- Nine frozen planning-input copies remain uncommitted in this worktree (same policy as prior stages).

## Done (with evidence)

- [x] Fresh Stage 6 worktree and branch created from the integration branch; frozen planning inputs copied and digest-verified against the contract `approvedPlan.digestSet`.
- [x] Three parallel read-only inspections of the Stage 6 owners (findings/observations/projection/HTTP/UI; prevention lifecycle; restored C, persisted server, capture/closure tooling) folded into `currentBehaviorEvidence`.
- [x] `stage6-plan.md`, `stage6/implementation-plan.json`, `stage6/contract-amendment.json`, `stage6/proof-search-proposal.json` written; readiness checker shows only the four intended material decisions; amended contract validates.
- [x] Independent cold-implementer and cross-stage reviews recorded against index r1 and reconciled into r2 (see Review reconciliation).

## Remaining (ordered)

1. [ ] **User review** of `stage6-plan.md` and decisions D6-DEST, D6-PROOF (first read-only pass), D6-SKIPS. Approval must arrive as a user message; record it as `approvalRef` in the index `stageBinding`, `readiness.json` and here.
2. [ ] Parent applies the r16 amendment (bind `proofSearchProposal.sha256`, set `appliedRevision`, `appliedContractSha256`, `approvalRef`, `appliedAt`), re-runs `validateContract`, rehashes.
3. [ ] Parent builds the dispatch packet via `startStage` with the approved plan, readiness, both reviews, plan approval, owned/protected paths and closure hook; freezes `packetSha256`/`contractSha256` in `closureGateHook.expected`; archives under the s6 evidence root.
4. [ ] Spawn implementers per work item in order S6.1 → S6.2 → S6.3 (S6.3 may run parallel to S6.2) → S6.4 → S6.5; RED before GREEN; record `S6.n-red-green.json` receipts.
5. [ ] S6.5: bounded proof search (dry-run then real), capture `--stage 6` (live attempt first), fulfillment, closure gate `ready`, user acceptance, `/stage-done` into `codex/cdt-recovery` only.

## Deviations

- Contract r15 E6.1 `urlState` `http://127.0.0.1:4320/findings` is not a served route; the amendment proposes `http://127.0.0.1:4320/?view=origins` (D6-DEST) instead of adding a destination.
- Contract r15 A6.1 `expectedTests` (`finding to dossier to action`, `review gates`) are not discovered test identities; the amendment replaces them with the exact proposed/existing titles in the index. Proposed titles are not claimed as existing passes.
- Live hypothesis tables are labelled exploratory because prior outcomes were inspected (D6-HYP, resolved by section 5 / D5-STATS); confirmatory family policy is exercised only in hermetic fixtures.
- No live approval, implementation or trial is planned (D6-LIVE-ACTION, resolved by `quantitative-implementation.md` section 6); the full lifecycle is demonstrated only as labelled synthetic evidence in the candidate-isolated capture.
- `customer-first-discovery-share` stays the existing deferred exception. Coverage instrumentation and exposure remain the Stage 5 accepted typed limitations.
- Skip-policy bytes were not modified (SHA-256 `19dcf812c79a48f87051173782fd5c3f725c37aae4342275296d034acdaa6992`).

## Awaiting human confirmation

- Stage 6 focused plan and canonical index (planning revision 2).
- D6-DEST: findings inside Customer origins (`?view=origins`) vs a fifth destination.
- D6-PROOF: read-only retained-evidence proof search with zero remote reads vs a separately bounded Jira/GitHub read before closure.
- D6-SKIPS: reuse the exact Stage 4/5 approved 20-row skip census for the Stage 6 `npm test` row.

## Transition repair

- Not applicable: no Stage 6 merge or publication has occurred. If this handoff and the `stage6/` planning files disagree, the committed bytes on `codex/cdt-recovery-s6` are authoritative and the digest table above must be regenerated from them.

## Gotchas & landmines

- Do not spawn an implementer before the user approval reference exists and the dispatch packet is built; `closureGateHook.expected.packetSha256/contractSha256` null is a preparation blocker, not a wildcard.
- The implementation-plan generator lived in `/tmp/s6plan/build.mjs` and is not part of the repository; edit the JSON directly or regenerate and rehash all three digest tables together.
- Six purposive pilot cases are never a population denominator; accepted lineage is never CDA proof; a later test run is never historical proof; a checked implemented flag without locator/revision is not implementation.
- Restored C `NODE_IDS` order, slots and `recovery-reference/manifest.json` hashes must not change; `restored-C-layout-remains-unchanged` and `six nodes are present and ordered for every ticket` guard this.
- Do not restart `:4320`, write `CURRENT.json`, or perform any remote read outside an approved proposal.
- Preserve protected foreign QPO/CQT work and the nine untracked planning-input copies; never stage, stash or reset them.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills && git status --short docs/plans/customer-defect-trends-recovery/stage6 docs/plans/customer-defect-trends-recovery/stage6-plan.md docs/handoffs/2026-09-12-customer-defect-trends-recovery.md && node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/customer-defect-trends-recovery/stage6/implementation-plan.json --root "$PWD" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("ready", d["ready"], [i["code"] for i in d["issues"]])'
```
