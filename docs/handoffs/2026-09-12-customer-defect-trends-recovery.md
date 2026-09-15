# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-15T07:47:13Z`

## Continuation audit — 15 September

This is the active handoff in `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills`. The copy in the original `a2cf` worktree is historical Stage 0/1 state. Stages 1–3 are closed; Stage 4 remains open and uncommitted. The continuation verified Stage 3 ancestry and remote integration tip `1c896b172825baa9532535c1a86c43a1018472c3`.

Three executable reproductions establish additional Stage 4 defects: missing observed asset hashes are filled from expected identity (and extra observations dropped); planner-only later evidence can produce a captured/complete execution-family receipt; and a denied execution search returns the same history as an uncapped empty search because truncation is lost. The defects violate existing Stage 4 requirements. No product code has been changed in this continuation.

The concrete remediation proposal is [plan.md](../plans/customer-defect-trends-recovery/stage4-closure-remediation/plan.md), with [revision 13 amendment](../plans/customer-defect-trends-recovery/stage4-closure-remediation/contract-amendment.json). Auxiliary index canonical digest: `cd8b58bf68dade56036196e34bc7d2602e0479a93946c461c0ddf026803a097f`. It preserves active S4.1–S4.6 IDs. The audited omission is 19 paths: 17 Stage 4 paths and two explicitly scoped predecessor test/fixture corrections.

The six historical repository-test failures were reproduced as an environment race: detached Git maintenance repacks a temporary repository during fixture copying. Command-local `maintenance.auto=false` passes all five affected files, **20/20 tests, zero failures/skips**. Neither `COPYFILE_DISABLE=1` nor `gc.auto=0` alone resolves it. The local recall opt-in passes **13/13**. No global Git configuration or qa-browser-test code was changed.

The remaining skip-policy proposal permits only 20 exact, hash-bound unrelated tests: 12 unavailable legacy-fixture checks and eight external live-service checks. Every mandatory Stage 4 test must still pass without skipping, and `npm test` must exit 0. **This changes the approved zero-total-skip requirement and is not yet approved.** The readiness checker has no structural defects and reports only the skip-policy decision and amendment approval as open material decisions.

Evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/continuation-2026-09-15/`. Read `ownership-audit.json`, `ownership-reproductions.mjs`, `persisted-family-receipt-audit.json`, and `test-diagnosis/diagnosis.md`. The optional full diagnostic run in `verification-worktree` was intentionally interrupted (exit 143) after confirming that product repairs and a policy decision are required; it is not passing A4.13 evidence. Its logs and interruption receipt are retained.

All 182 pre-existing changed/untracked file bytes were verified unchanged before this explicit handoff refresh. Global `CURRENT.json` still hashes to `273852e11f5aedcfcb03102a2f951a4dbe3dbcd57e5ed08453b9bbf985616d28`. Original evidence, active revision 12, frozen packet, protected work and staged entries remain unchanged. The original `a2cf` worktree was not edited.

**Next:** resolve the concrete remediation proposal's two user decisions, complete the six-item contract/packet rebinding, implement R1/R2 with TDD, reconcile derived receipts from retained originals, run required checks and recapture affected E4.1. Do not transfer historical E4.1 acceptance onto changed claims. No closure gate, commit, push, PR, merge or Stage 5 work is authorized by this audit alone.

## Goal

Finish **Stage 4 only**: the six pilot dossiers distinguish historical applicable tests and actual executions from later, unrelated or unavailable evidence, with auditable coverage cells. Preserve Statistics, Customer origins, independent Feature inventories, the restored investigation workspace, unrelated QPO/CQT work, and both agreed integration branches. Do not merge `main`. Do not start Stage 5.

Authoritative recovery plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md`. Execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **12**. Focused Stage 4 plan: `docs/plans/customer-defect-trends-recovery/stage4-plan.md`.

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **12**; file SHA-256 `676ee7c4a89a0c83b9441bb23b166d33bc3f5de2c7b90e6127c7d670672e587c`
- Main plan SHA-256: `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`
- Focused Stage 4 plan SHA-256: `3943691a66086c8d0d5c7b344b44b28c014b4dce64446f4d587a187cb1c184bd`
- Canonical Stage 4 index: `docs/handoffs/evidence/customer-defect-trends-recovery/s4/implementation-plan.json`; file SHA-256 `516c8c7f8db05125e14d51baa5cea3a9ea791dfc01ac9ae522deae66a17c4aa5`; canonical digest `6acd9f5eb0af3c733553e512a998e3b61fd3353ac837c75ef0cd7336893fa9ee`
- Approved Stage 4 execution packet: `deef2f1c3cfe03165e58b792d628cee053a1bbbbdb00355ed0c31307689985b7`; packet file SHA-256 `888c5d4136f90139f47150fcc3e326f274343053edb7fc6f420d5c10d4311a87`
- Plan approval: `user-message:2026-09-15-approve-stage4-plan`
- Active: **Stage 4 — Connect historical test definitions and actual executions**
- Work-item IDs: `S4.1`, `S4.2`, `S4.3`, `S4.4`, `S4.5`, `S4.6`
- Requirement IDs: `R02`, `R03`, `R06`, `R10`, `R11`, `R13`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session user ref: `user-message:2026-09-15-approve-stage4-plan`
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. Fresh Stage 4 root is operator-attested by user-message:2026-09-15-approve-stage4-plan; configured and loaded implementer role is GPT-5.6 Sol/high; runtime resolution remains unavailable; no fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s4/transition-receipt.json` (file not created; Stage 4 has not merged)
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills`
- Next stage: Stage 4 remains active. Stage 5 is not-applicable until Stage 4 reaches `handoff-committed`.
- Next milestone (verbatim): "The six pilot dossiers distinguish historical applicable tests and actual executions from later, unrelated or unavailable evidence, with auditable coverage cells."
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/` (dirty in this worktree; do not stage), `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, and the nine frozen planning-input copies left untracked.
- Predecessor Stage 3 remains closed: QA merge `f82cb4206c240b7f3f3b9397441db07cd8604f4b` (PR #871). Stage 2 remains closed: `f1bc23487c5956fce18049765ce1e9dd3fea1946` (PR #870).

## Branch + PR

- Branch: `codex/cdt-recovery-s4` at `1c896b172825baa9532535c1a86c43a1018472c3` (Stage 3 handoff commit; Stage 4 product is uncommitted)
- PR/ref: none
- Integration target: `codex/cdt-recovery` only. Default branch `main` was not merged.
- Remote tracking currently points at `origin/codex/cdt-recovery`. A later stage push must use `HEAD:refs/heads/codex/cdt-recovery-s4`.

## Evidence receipts

Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4`. Stamp `2026-09-15T06-50-00-000Z`. Playwright root: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s4`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| A4.1 | `automated/A4.1/2026-09-15T06-50-00-000Z/raw-report.json` | `1f60d405ff713dbf15ba4f1483b1b09d0046927fcc7ba26794cd8d3e91519a9a` | packet argv vitest historical source/content/lookup | 81/81; 0 skips; expected titles present | pending packet gate |
| A4.2 | `automated/A4.2/2026-09-15T06-50-00-000Z/raw-report.json` | `e40388ce0eb9f437f11fec8b8997a1bec36e1df2bad93f3932361dbcfa7222b2` | packet argv vitest planner/applicability | 39/39; 0 skips | pending packet gate |
| A4.3 | `automated/A4.3/2026-09-15T06-50-00-000Z/raw-report.json` | `8d26165ef70ba0b93148f48ade7b9ce438243d81dbc240104b28ddd4a40417b6` | packet argv vitest execution store | 30/30; 0 skips | pending packet gate |
| A4.4 | `automated/A4.4/2026-09-15T06-50-00-000Z/raw-report.json` | `6d638b3ad1c9dcd660780405c0293c8210c21b31f9e4d96765676954fd9bbd1e` | packet argv vitest qa-browser-test coverage-contract | 109/109; 0 skips | pending packet gate |
| A4.5 | `automated/A4.5/2026-09-15T06-50-00-000Z/raw-report.json` | `e70a1fbf70f344f8e504f099ee6f9ebb89cb30a9b469b606c30bd9fc927c0115` | packet argv vitest coverage cells/matrix | 60/60; 0 skips | pending packet gate |
| A4.6 | `automated/A4.6/2026-09-15T06-50-00-000Z/raw-report.json` | `1b9dc89990b6fc752f2494e54e274fed8049f9556526f0f80476f1ecf87ac70c` | packet argv vitest case tests/matrix HTTP | 18/18; 0 skips | pending packet gate |
| A4.7 | `automated/A4.7/2026-09-15T06-50-00-000Z/playwright-report.json` | `4924a62afe8f157bdb0f04e538e719a81e1c2061bb7772f3f8f973d9cbbef5d3` | `env CDT_RECOVERY_BROWSER_OUTPUT=…/s4 npx playwright test …/applicability.spec.mjs` | 6/6; 0 skips | pending packet gate |
| A4.8 | `automated/A4.8/2026-09-15T06-50-00-000Z/raw-report.json` | `345976b572bfcb68960dba809fa6223eb33e6a27c01deff3d0e3017b20f42710` | packet argv vitest investigation/test-evidence render | 23/23; 0 skips | pending packet gate |
| A4.9 | `automated/A4.9/2026-09-15T06-50-00-000Z/raw-report.json` | `7e3e4ffd3e1fb18823ffbec41873096c20b2041ea78a047d8ab4e501bc60a88a` | packet argv vitest historical acquisition CLI/config/budget | 4/4; 0 skips | pending packet gate |
| A4.10 | `automated/A4.10/2026-09-15T06-50-00-000Z/playwright-report.json` | `9b7084dbe28ca3806cf3d72877046280d061c756902e9dce2a59a09863136621` | `env CDT_RECOVERY_BROWSER_OUTPUT=…/s4/regression npx playwright test investigation.spec.mjs origins.spec.mjs origin-observations.spec.mjs` | 40/40; 0 skips | pending packet gate |
| A4.11 | `automated/A4.11/2026-09-15T06-50-00-000Z/raw-report.json` | `1d455e49aee2798af9c6e078abce6e6231315c787b0ba729d7fd8e3f40f73df5` | packet argv vitest Stage4 capture/identity | 3/3; 0 skips | pending packet gate |
| A4.12 | `automated/A4.12/2026-09-15T06-50-00-000Z/raw-report.json` | `330acaf4898089cbfa89a6ab0cd5576c15defb5e2722b32d230733f67b2fb445` | `npx vitest run skills/customer-defect-trends/scripts/test tools/cdt-recovery/test lib/confluence/tests` | 2021/2021; 0 skips | pending packet gate |
| A4.13 | `automated/A4.13/2026-09-15T06-50-00-000Z/execution.json` | `691e5a6a497414547001b1df7fa00d0bb6afba0e9c05b81db0e8a40188ef59bc` | `npm test` (`./test-all.sh`) | **fail, exit 1**; vitest 6 failed / 27514 passed / **21 skipped**; isolation/bats/cleanup passed | none — blocks closure |
| E4.1 | `isolated-capture/browser-capture.json` | `d5cb175ec9e8e03fd8dff0da1e457a1016ca5180b3a15c41627bca908e70145c` | candidate-isolated capture at `http://127.0.0.1:59993/` | 4/4 journeys; live `:4320` unavailable | `user-message:2026-09-15-approve-and-stage-done` (intended; gate not run) |
| E4.1 review | `code-test-review.html` | `fe76d60c2c566412355aca7219603c4abdddcb5fb5e19278682bcf8a3f291fbd` | review HTML over isolated screenshots | candidate-isolated; not live-instance | same |
| Live probe | `live-capture/browser-capture.json` | `bc5e09f67a0ee862f4156025a8f8a3870d5f26cadc4350da4c517832537bc5c6` | `:4320` probe | `LIVE_INSTANCE_UNAVAILABLE` | not production acceptance |
| Closure gate | none | none | packet `closureGateHook.argv` | not invoked | pending |
| Stage 4 merge | none | none | none | not-yet-merged | pending |

A4.13 stdout SHA-256 `13ae06fea806adfc79b5412169c8c351848c3c23bf67cee0bc8e73e7ccf68569`; stderr SHA-256 `557dced7a2543c1d95807a90a4a054ae24ce64920c8757a3cca4e362069e6fac`. Failures are all `skills/qa-browser-test/scripts/test/testHelpers.mjs` `cp -Rpc` extended-attribute copies of temp git fixtures. That skill is not Stage 4-owned.

S4.1–S4.6 implementation receipts under `docs/handoffs/evidence/customer-defect-trends-recovery/s4/` remain `implementation-verified-awaiting-stage-evidence-acceptance` (S4.6 file SHA-256 `f1962877bf0524fbc0309c895d72e487b2ac040b2c02ecde2c2f032b638eced1`).

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/cdt-recovery-s4` | `codex/cdt-recovery` | none | none | not-yet-merged |

Predecessor Stage 3 merge remains `f82cb4206c240b7f3f3b9397441db07cd8604f4b` on `codex/cdt-recovery` (PR #871). Current integration tip equals Stage 4 branch HEAD `1c896b172825baa9532535c1a86c43a1018472c3`.

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write global `CURRENT.json` (retained digest `273852e11f5aedcfcb03102a2f951a4dbe3dbcd57e5ed08453b9bbf985616d28`; backup `…/s4/preparation/CURRENT.json.before-s4-publish`).
- Last candidate serve: `http://127.0.0.1:59993/` from the Stage 4 worktree (live `:4320` unavailable).
- Kept Stage 4 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills` on `codex/cdt-recovery-s4`.
- Integration worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills` on `codex/cdt-recovery`.
- Campaign root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends`.
- Nine frozen planning-input copies and `.scratch/customer-defect-enhancements/` prototypes remain uncommitted.

## Done (with evidence)

- [x] Stage 3 closed into `codex/cdt-recovery` at `f82cb420…` — PR #871.
- [x] Stage 4 plan approved — `user-message:2026-09-15-approve-stage4-plan`; packet `deef2f1c…`.
- [x] S4.1–S4.6 implementation receipts written under `docs/handoffs/evidence/customer-defect-trends-recovery/s4/`.
- [x] A4.1–A4.12 re-run this turn; expected packet titles present; 0 skips — stamp `2026-09-15T06-50-00-000Z`.
- [x] E4.1 candidate-isolated capture written; live `:4320` recorded unavailable.

## Remaining (ordered)

1. [ ] Obtain a decision on the concrete remediation plan/revision 13 proposal and exact 20-test skip policy. Revision 12 remains active until approved rebinding.
2. [ ] Compose approved repairs into S4.1–S4.6; validate exact ownership, current reviews, readiness and dispatch bindings. Implement R1/R2 using observed RED/GREEN tests.
3. [ ] Reconcile all 30 family receipts against retained originals and write new derived revisions. Rebuild capture identity, rerun affected A checks and E4.1; preserve original evidence and obtain fresh affected acceptance.
4. [ ] Run A4.13 with command-local maintenance suppression and the approved policy; no failure or mandatory skipped test may be waived. The interrupted diagnostic run supplies no A4.13 pass.
5. [ ] Use ship/stage-done with exact owned paths, the literal accepted gate and checkpoint. Push only the Stage 4 branch, merge once into integration, publish the terminal handoff/receipt, and stop before Stage 5.

## Deviations

- Live E4.1 on `:4320` was unavailable; the capture is candidate-isolated on `:59993`. `user-message:2026-09-15-approve-and-stage-done` binds that capture as intended human acceptance; it does not close the stage while A4.13 is red.
- A4.13 failed on foreign `qa-browser-test` `cp -Rpc` xattr copies and reported 21 skipped tests / 2 skipped files. Isolation, bats, and cleanup-strays passed in the same `npm test`.
- Frozen packet `ownedPaths` omits several files that owned Stage 4 modules import. A clean PR of only owned paths would not contain those modules.
- Stage 4 product remains uncommitted on `codex/cdt-recovery-s4`.
- VERSION/CHANGELOG/TODOS were not bumped (unowned for this stage).

## Awaiting human confirmation

- Approve the concrete Stage 4 closure remediation plan and revision 13 ownership proposal.
- Accept the exact 20-test unrelated skip census for A4.13, or retain strict zero total skips and define the broader legacy-fixture/live-service scope. The proposed exception is unapplied; all required Stage 4 titles remain mandatory.

## Transition repair

- none. Stage 4 has not merged. Predecessor Stage 3 repair, if ever needed, still verifies merge SHA `f82cb4206c240b7f3f3b9397441db07cd8604f4b` only and never merges Stage 3 again.

## Gotchas & landmines

- Never start Stage 5 in this root session.
- Do not recrawl Jira/Confluence for Stage 4; do not write global `CURRENT.json`.
- Later BCIN-9122 / `26.09` is a source-text later-evidence label, not 25.11 historical validation and not `env_build_identity`.
- 25.11 publication is sequential and partial: selected pin `3fcf503819d4752bbb87ce60`; do not select partial lastAttempt `1a19341bdd84beeee2e88618`.
- `listExecutionsFor` must use v3 `history.journal` when `attempts` is empty; do not nest `qa-browser-test/qa-browser-test`.
- Absence, cap, or `not-attempted` is not “no testing.”
- Push must target `HEAD:refs/heads/codex/cdt-recovery-s4`; never push this branch onto `codex/cdt-recovery` directly.
- Host `Task` rejected `gpt-5.6-sol-high`; `model_source` is `parent_attested_runtime`. Do not claim Sol runtime.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills && cat docs/plans/customer-defect-trends-recovery/stage4-closure-remediation/plan.md
```
