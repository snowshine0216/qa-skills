# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T06:30:00.000Z`

## Goal

Plan and then execute **Stage 6 only**. Milestone (verbatim): "Supported findings lead into case investigations and reviewed action proposals, with proof, action application and later effectiveness kept distinct."

Current state: **Stage 6 approved and dispatched; implementation not started — it belongs to a fresh session.** `user-message:2026-09-16-accept-the-proposed-decisions` accepted the planning revision 2 plan and decisions D6-DEST, D6-PROOF, D6-SKIPS; the r16 contract amendment is applied; `startStage` allowed and built dispatch packet `244bb5a1…3abee`. The planning session stopped here on `user-message:2026-09-16-stop-implement-is-another-session`. No product file is modified, no RED test is authored, no `S6.n-red-green.json` receipt exists; nothing below claims Stage 6 product work.

Authoritative plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md` SHA-256 `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`. Active execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision 16 SHA-256 `d6617abbca5dfc1e5cad7b516a843c1fc65d2b3a30afffe2280ce58fd0c89083` (r15 base `27e0980c…ce36`). Focused Stage 6 plan: `docs/plans/customer-defect-trends-recovery/stage6-plan.md`. Canonical index: `docs/plans/customer-defect-trends-recovery/stage6/implementation-plan.json`. Preserve Statistics, Customer origins, independent Feature inventories, restored investigation C, and all protected QPO/CQT work. Do not merge `main`. Do not start Stage 7.

## Stage status

- Plan/revision: execution contract revision 16, SHA-256 `d6617abbca5dfc1e5cad7b516a843c1fc65d2b3a30afffe2280ce58fd0c89083`; amendment `docs/plans/customer-defect-trends-recovery/stage6/contract-amendment.json` **applied** (`appliedRevision:16`, `approvalRef` recorded)
- Plan approval: `user-message:2026-09-16-accept-the-proposed-decisions` (recorded in index `stageBinding.approvalRef`, `readiness.json`, both review files, amendment, packet `planApproval`)
- Dispatch packet: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/dispatch-packet.json`, `packetDigest` `244bb5a11f131c89ca934752481aaa1b0a1f6992233b11ae4c6d0bdaff63abee`, raw SHA-256 `294627c13763d70d443726d575bc1465b48c91a5215cc173ace75342ca31afd2`; `implementationPlanSha256` (canonical) `eaef9b5f05f78c824f00c5b9895564c20452297596a349aace9a07ba0e5b4266`; 73 owned paths, 21 metadata-only
- Readiness (`check-readiness.mjs`): `ready:true`, zero issues; `docs/plans/customer-defect-trends-recovery/stage6/readiness.json`
- Active: **Stage 6 — Deliver findings, causal dossiers and preventive-action tracking** (dispatched; S6.1 is the first work item for the implementation session)
- Work-item IDs: `S6.1`, `S6.2`, `S6.3`, `S6.4`, `S6.5`
- Requirement IDs: `R03`, `R04`, `R10`, `R11`, `R14`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session reference: `user-message:2026-09-16-continue-handoff-plan-stage6-then-stop` (planning session, closed by `user-message:2026-09-16-stop-implement-is-another-session`). The implementation session must record its own fresh-session user reference here and in its receipts; the packet's `freshSessionUserRef` stays the planning reference.
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. This Stage 6 root is a fresh session distinct from the Stage 5 closure session; configured/loaded implementer identity is GPT-5.6 Sol/high per contract `modelPolicy`; runtime resolution unavailable; no fallback used. One S6.1 implementer was spawned by the planning session and interrupted on the user's instruction before any production edit; its single untracked RED test draft was deleted so the implementation session authors RED itself.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s6/transition-receipt.json` (not yet written)
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills` (fresh, created from `codex/cdt-recovery` at `bb3572308`; `node_modules` symlinked from the Stage 5 worktree)
- Next stage: not-applicable until Stage 6 closes
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, `skills/qa-plan-orchestrator/`, `skills/qa-browser-test/`, and the nine frozen planning-input copies left untracked in this worktree.
- Predecessors remain closed: Stage 5 merge `72ec229f8eed51f47d223be6b0cdbb951c894916` (PR #876); Stage 4 `dde21d06c806a5893465216daf8ac6d7298e4254` (PR #873); Stage 3 `f82cb4206c240b7f3f3b9397441db07cd8604f4b` (PR #871); Stage 2 `f1bc23487c5956fce18049765ce1e9dd3fea1946` (PR #870).

## Branch + PR

- Branch: `codex/cdt-recovery-s6` from `bb3572308` (Stage 5 closed-handoff commit on `codex/cdt-recovery`). Commits on this branch so far contain planning metadata, the applied r16 contract and the dispatch binding only.
- PR/ref: none

## Evidence receipts

Planning artifacts (tracked, this branch). Digests are for the dispatched r16 binding; any later revision must update this table and the digest table in `stage6-plan.md`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Focused plan | `docs/plans/customer-defect-trends-recovery/stage6-plan.md` | see `git show HEAD` | parent orchestrator, from three read-only inspection reports | decisions table, A6.1–A6.8, E6.1, coverage map | `user-message:2026-09-16-accept-the-proposed-decisions` |
| Canonical index | `docs/plans/customer-defect-trends-recovery/stage6/implementation-plan.json` | `3c99f263bc068a54ca5d6d5191ca01270ab18c0b31d4b141e111769a51207bc0` (canonical `eaef9b5f…b4266`) | generator run from `/tmp` (not committed), bound by `bind-stage6.mjs` | `implementation-plan/v1`; 5 work items; 110 indexed paths; 73 touched paths; `status:approved-for-stage6-dispatch-r16` | `user-message:2026-09-16-accept-the-proposed-decisions` |
| Readiness | `docs/plans/customer-defect-trends-recovery/stage6/readiness.json` | `f45e6f80434407cb674ac693281e2923509c124ce5b63194a5436109f8120253` | `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs stage6/implementation-plan.json --root <worktree>` | `ready:true`; 0 issues | approval recorded as `approvalRef` |
| Contract amendment r15→r16 | `docs/plans/customer-defect-trends-recovery/stage6/contract-amendment.json` | `edf8337ada5164379f999900e815910e7d0a88d9fda1981aceea1c5fd20c6610` | `bind-stage6.mjs`; `validateContract` → `valid:true` on the written r16 | 73 owned paths, 21 metadata-only, A6.1–A6.8, corrected E6.1, two capture runs; `status:applied` | `user-message:2026-09-16-accept-the-proposed-decisions` |
| Proof-search proposal (D6-PROOF) | `docs/plans/customer-defect-trends-recovery/stage6/proof-search-proposal.json` | `26d89317a5949cc91c0c5c08d71fd217de1ad6f7d94fa65c5bd60bf35a8b6c97` | parent, from primary output-root survey (file counts verified) | 15 exact roots/file lists = 352 files, budget 400, node:fs only, zero remote reads, six pilot cases | D6-PROOF accepted (first read-only pass) |
| Cold implementer review | `docs/plans/customer-defect-trends-recovery/stage6/cold-implementer-review.json` | `58c53d8e8e5a37c7385250ce77f3856c1550168b799653bd7ce0ec5c7112fcb9` | independent read-only subagent against index r1 `6605497d…`; dispositions normalised + `CI6-RECONCILED-R2` by parent | 9 r1 findings (4 material → resolved in r2) + reconciliation finding | bound to `planSha256` |
| Cross-stage contract review | `docs/plans/customer-defect-trends-recovery/stage6/cross-stage-contract-review.json` | `f6f7bdf6e906a95ec01bbbc627c598c6696e8d4c4ede3991d859564727934d46` | independent read-only subagent against index r1; dispositions normalised + `S6-XC-12` by parent | 11 r1 findings (3 material → resolved in r2) + reconciliation finding | bound to `planSha256` |
| Dispatch packet | `docs/handoffs/evidence/customer-defect-trends-recovery/s6/dispatch-packet.json` | `294627c13763d70d443726d575bc1465b48c91a5215cc173ace75342ca31afd2` | `startStage` via `<s6 evidence root>/dispatch/bind-stage6.mjs` → `allowed:true`, `start-stage-result-r16.json` | packetDigest `244bb5a1…3abee`; predecessor Stage 5 handoff `bb3572308` digest verified | operator-attested fresh session |

Stage 6 evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6` (`dispatch/` holds `bind-stage6.mjs`, r15 lineage copies, `start-stage-result-r16.json`, `binding-summary-r16.json`, `S6.n-work-item.json`).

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

Reviewers did not re-run against revision 2; the parent normalised their reviewer-local dispositions into the dispatch vocabulary (material → `resolved` with r2 files, non-material → `non-material`) and appended one reconciliation finding per review under the approval reference. The parent re-ran `check-readiness.mjs` (`ready:true`) and `validateContract` (valid) on the bound r16 bytes.

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| — | — | none | — | Stage 6 has not merged anything |

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write `CURRENT.json`. Do not restart production `:4320`.
- E6.1 target is the actual `http://127.0.0.1:4320/?view=origins` (D6-DEST); a failed live attempt remains evidence and candidate-isolated capture is never relabelled production acceptance.
- Stage 6 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills` on `codex/cdt-recovery-s6`. Stage 5 worktree `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills` and integration worktree `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills` are kept untouched.
- Nine frozen planning-input copies and the 14 `.scratch/customer-defect-enhancements/` reference sources (digest-verified against `recovery-reference/manifest.json`, required by `startStage`) remain uncommitted in this worktree (same policy as prior stages).

## Done (with evidence)

- [x] Fresh Stage 6 worktree and branch created from the integration branch; frozen planning inputs copied and digest-verified against the contract `approvedPlan.digestSet`.
- [x] Three parallel read-only inspections of the Stage 6 owners (findings/observations/projection/HTTP/UI; prevention lifecycle; restored C, persisted server, capture/closure tooling) folded into `currentBehaviorEvidence`.
- [x] `stage6-plan.md`, `stage6/implementation-plan.json`, `stage6/contract-amendment.json`, `stage6/proof-search-proposal.json` written; readiness checker shows only the four intended material decisions; amended contract validates.
- [x] Independent cold-implementer and cross-stage reviews recorded against index r1 and reconciled into r2 (see Review reconciliation).
- [x] User accepted plan and D6-DEST/D6-PROOF/D6-SKIPS (`user-message:2026-09-16-accept-the-proposed-decisions`); r16 amendment applied and validated; readiness `ready:true`; dispatch packet built via `startStage` (`allowed:true`) and archived in-repo and under the s6 evidence root.
- [x] Shared implementer brief written at `<s6 evidence root>/dispatch/implementer-brief.md` (owned-path rule, RED→GREEN procedure, exact `S6.n-red-green.json` receipt shape mirroring Stage 5, report format). Work-item packets at `<s6 evidence root>/dispatch/S6.n-work-item.json`.

## Remaining (ordered)

1. [x] User review and approval (`user-message:2026-09-16-accept-the-proposed-decisions`).
2. [x] r16 amendment applied, validated, rehashed.
3. [x] Dispatch packet built via `startStage`; `closureGateHook.expected.contractSha256` frozen, `packetSha256` stays `null` in the plan (packet binds the plan digest, as in Stage 5).
4. [ ] **Implementation session (fresh root):** record its fresh-session user reference, then spawn implementers (GPT-5.6 Sol/high per `modelPolicy`) per work item in order S6.1 → S6.2 → S6.3 (S6.3 may run parallel to S6.2) → S6.4 → S6.5, each given `implementer-brief.md` plus its `S6.n-work-item.json`; RED before GREEN; receipts at `docs/handoffs/evidence/customer-defect-trends-recovery/s6/S6.n-red-green.json`; parent verifies each receipt's command itself before the next item.
5. [ ] S6.5: bounded proof search (dry-run then real), capture `--stage 6` (live attempt first), fulfillment, closure gate `ready`, user acceptance, `/stage-done` into `codex/cdt-recovery` only.

## Deviations

- Contract r15 E6.1 `urlState` `http://127.0.0.1:4320/findings` is not a served route; the amendment proposes `http://127.0.0.1:4320/?view=origins` (D6-DEST) instead of adding a destination.
- Contract r15 A6.1 `expectedTests` (`finding to dossier to action`, `review gates`) are not discovered test identities; the amendment replaces them with the exact proposed/existing titles in the index. Proposed titles are not claimed as existing passes.
- Live hypothesis tables are labelled exploratory because prior outcomes were inspected (D6-HYP, resolved by section 5 / D5-STATS); confirmatory family policy is exercised only in hermetic fixtures.
- No live approval, implementation or trial is planned (D6-LIVE-ACTION, resolved by `quantitative-implementation.md` section 6); the full lifecycle is demonstrated only as labelled synthetic evidence in the candidate-isolated capture.
- `customer-first-discovery-share` stays the existing deferred exception. Coverage instrumentation and exposure remain the Stage 5 accepted typed limitations.
- Skip-policy bytes were not modified (SHA-256 `19dcf812c79a48f87051173782fd5c3f725c37aae4342275296d034acdaa6992`).

## Awaiting human confirmation

- None for dispatch: plan, D6-DEST (`?view=origins`), D6-PROOF (first read-only pass, zero remote reads) and D6-SKIPS (reuse the 20-row census) were accepted by `user-message:2026-09-16-accept-the-proposed-decisions`.
- Later: E6.1 visual acceptance and `/stage-done` closure require a fresh user message.
- Start of implementation: the user must open the implementation session (this planning session was told to stop; `user-message:2026-09-16-stop-implement-is-another-session`).

## Transition repair

- Not applicable: no Stage 6 merge or publication has occurred. If this handoff and the `stage6/` planning files disagree, the committed bytes on `codex/cdt-recovery-s6` are authoritative and the digest table above must be regenerated from them.

## Gotchas & landmines

- Implementers must work only inside the 73 owned paths in packet `ownedPaths`; `closureGateHook.expected.contractSha256` is frozen to r16 `d6617abb…9083`; any ownership growth needs a further amendment (Stage 5 r15 precedent).
- The implementation-plan generator lived in `/tmp/s6plan/build.mjs` and is not part of the repository; edit the JSON directly or regenerate and rehash all three digest tables together.
- Six purposive pilot cases are never a population denominator; accepted lineage is never CDA proof; a later test run is never historical proof; a checked implemented flag without locator/revision is not implementation.
- Restored C `NODE_IDS` order, slots and `recovery-reference/manifest.json` hashes must not change; `restored-C-layout-remains-unchanged` and `six nodes are present and ordered for every ticket` guard this.
- Do not restart `:4320`, write `CURRENT.json`, or perform any remote read outside an approved proposal.
- Preserve protected foreign QPO/CQT work and the nine untracked planning-input copies; never stage, stash or reset them.

## Next command to run

```bash
# Implementation session: verify the frozen binding, confirm a clean product tree, then start S6.1.
cd /Users/xuyin/.codex/worktrees/cdt-recovery-s6/qa-skills && git status --short | grep -v '^?? \(\.scratch\|docs/plans/\)' ; shasum -a 256 docs/plans/customer-defect-trends-recovery/execution-contract.json docs/handoffs/evidence/customer-defect-trends-recovery/s6/dispatch-packet.json && python3 -c 'import json; d=json.load(open("docs/handoffs/evidence/customer-defect-trends-recovery/s6/dispatch-packet.json")); print(d["packetDigest"], d["implementationPlanSha256"], len(d["ownedPaths"]))' && cat /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage6/s6/dispatch/implementer-brief.md | head -20
```
