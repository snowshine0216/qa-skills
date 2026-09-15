# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-15T12:10:25Z`

## Goal

Stage 4 is closed into `codex/cdt-recovery`. Start **Stage 5 only** in a fresh root session. Preserve Statistics, Customer origins, independent Feature inventories, the restored investigation workspace, unrelated QPO/CQT work, and both agreed integration branches. Do not merge `main`. Do not start Stage 5 in the Stage 4 closure session.

Authoritative recovery plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md`. Execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **13**. Focused Stage 4 plan: `docs/plans/customer-defect-trends-recovery/stage4-plan.md`.

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **13**; file SHA-256 `760bbb93107b6b1be808c98a49f7515e71c4e5e10dea779af44c35e06b803ed1`
- Main plan SHA-256: `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`
- Focused Stage 4 plan SHA-256: `3943691a66086c8d0d5c7b344b44b28c014b4dce64446f4d587a187cb1c184bd`
- Canonical Stage 4 index: `docs/handoffs/evidence/customer-defect-trends-recovery/s4/implementation-plan.json`; file SHA-256 `85f80704422a2db0577493ed2aac5a90d48467fc73025b5fb1c4aca3b5a6477a`; canonical digest `b36ccb7a339ec8bbd3c9fa1be0404ebacb82b90e4e265109c07377b477e5d9e3`
- Approved Stage 4 execution packet: `1f034473eef4b2d06eefa85d26391c9e3cecf3f3a7fa0c388e3e9b2fea955a37`; packet file SHA-256 `2572de3a1111abe836a1d3a1ecf4d2327ec160af2a41f12e89666cea0f830ee6`
- Plan approval: `user-message:2026-09-15-approve-stage4-closure-remediation`
- Evidence acceptance: `user-message:2026-09-15-confirm-and-stage-done`
- Just closed: **Stage 4 — Connect historical test definitions and actual executions**
- Work-item IDs: `S4.1`, `S4.2`, `S4.3`, `S4.4`, `S4.5`, `S4.6`
- Requirement IDs: `R02`, `R03`, `R06`, `R10`, `R11`, `R13`, `R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session user ref: `user-message:2026-09-15-approve-stage4-closure-remediation`
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. Fresh Stage 4 root is operator-attested by user-message:2026-09-15-approve-stage4-closure-remediation; configured and loaded implementer role is GPT-5.6 Sol/high; runtime resolution remains unavailable; no fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s4/transition-receipt.json`
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills`
- Next stage: **Stage 5**, fresh root session required
- Next milestone (verbatim): "All 24 metric IDs have tested production presentation and real source-attempt dispositions, and eligible release/surface comparisons reconcile to their exact populations."
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`, `docs/design/customer-defect-trends/recovery-reference/`, and the nine frozen planning-input copies left untracked.
- Predecessor Stage 3 remains closed: QA merge `f82cb4206c240b7f3f3b9397441db07cd8604f4b` (PR #871). Stage 2 remains closed: `f1bc23487c5956fce18049765ce1e9dd3fea1946` (PR #870).

## Branch + PR

- Branch: `codex/cdt-recovery-s4`
- PR/ref: [PR #873](https://github.com/xuyin_mstr/qa-skills/pull/873)
- Integration target: `codex/cdt-recovery` only. Default branch `main` was not merged.

## Evidence receipts

Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4`. Stamp `2026-09-15T18-20-00-000Z`. Playwright root: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s4`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| A4.1 | `automated/A4.1/2026-09-15T18-20-00-000Z/report.json` | `03853ef8f4995941ca5b655720a1a11a35dce4e9b0a28148f0ea0c7755432992` | packet argv vitest historical source/content/lookup | pass | `user-message:2026-09-15-confirm-and-stage-done` |
| A4.2 | `automated/A4.2/2026-09-15T18-20-00-000Z/report.json` | `f71236316f3426c20e05674d4511b6a7d43962821094d2f328df67534db3aa07` | packet argv vitest planner/applicability | pass | same |
| A4.3 | `automated/A4.3/2026-09-15T18-20-00-000Z/report.json` | `557dc7d8baca73a0d1b0094676bfd6fb009d232fda886f519fb0b051bb67076c` | packet argv vitest execution store | pass | same |
| A4.4 | `automated/A4.4/2026-09-15T18-20-00-000Z/report.json` | `9657796171b85549eb9d859a3051856b35eebae88d362add5e5bbdeba191b5c9` | packet argv vitest qa-browser-test coverage-contract | pass | same |
| A4.5 | `automated/A4.5/2026-09-15T18-20-00-000Z/report.json` | `342d9f4d6762525b951165bc7d0c0f4fd2c03d3c666f885e0c0167f15628059f` | packet argv vitest coverage cells/matrix | pass | same |
| A4.6 | `automated/A4.6/2026-09-15T18-20-00-000Z/report.json` | `5a6042cb55de5bcaceca2eac1c8c4ef4915c3fc34bb09491733fefb0185fc0ee` | packet argv vitest case tests/matrix HTTP | pass | same |
| A4.7 | `automated/A4.7/2026-09-15T18-20-00-000Z/report.json` | `30c519e8ddc7107064703d1c9a763f2c878ff6e20f01cc4fba8aff90dba0a672` | `env CDT_RECOVERY_BROWSER_OUTPUT=…/s4 npx playwright test …/applicability.spec.mjs` | pass | same |
| A4.8 | `automated/A4.8/2026-09-15T18-20-00-000Z/report.json` | `a0d30b0657e9a65e3b2c56c2345652aa6e222327f7176c8896e884fafa3b7036` | packet argv vitest investigation/test-evidence render | pass | same |
| A4.9 | `automated/A4.9/2026-09-15T18-20-00-000Z/report.json` | `6061ebc01568bbd39359043cd700a1685b827d96e30c9a5066168108c8dd663e` | packet argv vitest historical acquisition/execution search | pass | same |
| A4.10 | `automated/A4.10/2026-09-15T18-20-00-000Z/report.json` | `ddfa18bc9cafff8fa120090931ed9319ae9327cfe736d36cdd05c1a7f745ea3e` | `env CDT_RECOVERY_BROWSER_OUTPUT=…/s4/regression npx playwright test investigation.spec.mjs origins.spec.mjs origin-observations.spec.mjs` | pass | same |
| A4.11 | `automated/A4.11/2026-09-15T18-20-00-000Z/report.json` | `db87333b68b4eacdd4098eac36d6004d1fcd32264487255d44c4f1c1c41eecd2` | packet argv vitest Stage 4 capture/observed identity | pass | same |
| A4.12 | `automated/A4.12/2026-09-15T18-20-00-000Z/report.json` | `25cb1aa794a9479110da6a40175c506ca733e76e83f0cd9ced0004a16e83b4ec` | `npx vitest run skills/customer-defect-trends/scripts/test tools/cdt-recovery/test lib/confluence/tests` | pass | same |
| A4.13 | `automated/A4.13/2026-09-15T18-20-00-000Z/report.json` | `dbe573c75240b03fe5ead56f647e76cd63c942ff4083bcfea91cddaa7448d681` | `npm test` | exit 0; 27541 passed; 20 approved unrelated skips; isolation/bats/cleanup passed | same |
| A4.13 json | `automated/A4.13/2026-09-15T18-20-00-000Z/raw-report.json` | `f1f4e134d4e21b3c32ffe989d1119fb5d35ff616214ae6e6484e43593b594fca` | sidecar after `npm test` | matches skip census | same |
| E4.1 | `isolated-capture-r13/browser-capture.json` | `2c0d42bbb7105e49531651007113437a03eca1835de006ca22d5caed54a31221` | candidate-isolated recapture, 4/4 journeys | pass | same |
| Closure gate | `gate-result.json` | `7b5da41aca18a76128d8bcec4e70cd16363f87a0a64546bf40326da83d5b50c3` | exact Stage 4 `closureGateHook.argv` | `cdt-stage-gate-result/v1` `ready`; empty issues | same |
| Accepted evidence | packet `1f034473…` | `7f78210170f8bacff6efce73f1aac80bffcb505b5457705540a4abcc276961d1` | gate `evidenceSha256` | matches approval | same |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/cdt-recovery-s4` | `codex/cdt-recovery` | [PR #873](https://github.com/xuyin_mstr/qa-skills/pull/873) | `dde21d06c806a5893465216daf8ac6d7298e4254` | `gh pr view 873`; `git fetch origin codex/cdt-recovery`; `git merge-base --is-ancestor` against the integration worktree HEAD; candidate commit `2ca549097fa61257a411b3260f351af25295bce6`; candidate tree `2605ed80cec6d93b51e4ee4ce40612f4e8bb59fd`; not an ancestor of `origin/main` |

Pre-merge checkpoint: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/closure-checkpoints/checkpoint-29226377f9651c06fd667129a74b530006b7161a80fcea84fc4d399feca9fc58.json` (file SHA-256 `29226377f9651c06fd667129a74b530006b7161a80fcea84fc4d399feca9fc58`). Not in the stage PR.

Accepted candidate: commit `2ca549097fa61257a411b3260f351af25295bce6`, tree `2605ed80cec6d93b51e4ee4ce40612f4e8bb59fd`.

## Environment & ports

- Mutable captures remain below the primary checkout `output/` tree. Do not recrawl. Do not write `CURRENT.json`.
- E4.1 recapture used a candidate-isolated server, not a live customer instance.
- Kept Stage 4 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills` on `codex/cdt-recovery-s4` at product commit `2ca549097fa61257a411b3260f351af25295bce6`.
- Integration worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills` on `codex/cdt-recovery`.
- Nine frozen planning-input copies and `.scratch/customer-defect-enhancements/` prototypes remain uncommitted.

## Done (with evidence)

- [x] S4.1–S4.6 landed and reviewed; R1/R2 identity and family-receipt repairs included.
- [x] A4.1–A4.13 and E4.1 accepted at digest `7f78210170f8bacff6efce73f1aac80bffcb505b5457705540a4abcc276961d1`.
- [x] Packet `1f034473…` gated `ready` with matching seven boundary fields.
- [x] PR #873 merged once into `codex/cdt-recovery`; both worktrees kept; `main` untouched.

## Remaining (ordered)

1. [ ] Fresh root session: read this handoff, the Stage 4 transition receipt, and the external terminal attestation.
2. [ ] Create `codex/cdt-recovery-s5` from current `codex/cdt-recovery` and execute only the approved Stage 5 packet.

## Deviations

- A4.13 permits exactly 20 hash-bound unrelated skips (12 unavailable legacy-fixture checks and eight external live-service checks) under `user-message:2026-09-15-approve-stage4-closure-remediation`. Two additional opt-in titles remain disabled (`unitTrace` skipIf and `defectRecall` `it.runIf`); they were not enabled.
- Production family receipts stay at `acquisition/family-receipts/`; revision-13 derived receipts are under `family-receipts-r13/`.
- E4.1 is candidate-isolated (`realInstanceAcceptance: false`); live-instance acceptance remains an unresolved limit.

## Awaiting human confirmation

- none for Stage 4. Stage 5 requires a fresh root session.

## Transition repair

- If terminal publication verification is absent or fails, treat the state as `transition-repair`, verify merge SHA `dde21d06c806a5893465216daf8ac6d7298e4254` on `origin/codex/cdt-recovery`, and repair only the exact handoff/receipt publication. Never merge Stage 4 a second time. Never merge `main`.

## Gotchas & landmines

- Never start Stage 5 in the Stage 4 closure session.
- Do not recapture A/E unless Stage 5 manifests change.
- Preserve protected foreign QPO/CQT work and the nine untracked planning-input copies.
- Do not call HEAD provenance a Stage 4 product commit after the closed-handoff commit; product tree is `2605ed80…` from `2ca549097…`.
- A later Stage 4 fix must use `HEAD:refs/heads/codex/cdt-recovery-s4`; never push the feature branch onto `codex/cdt-recovery` directly.
- Do not inject `QA_SKILLS_MAIN_ROOT` into A4.13; packet `GIT_CONFIG` must keep `maintenance.auto=false`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills && git fetch origin codex/cdt-recovery && git merge-base --is-ancestor dde21d06c806a5893465216daf8ac6d7298e4254 origin/codex/cdt-recovery && git show origin/codex/cdt-recovery:docs/handoffs/evidence/customer-defect-trends-recovery/s4/transition-receipt.json | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r["status"], r["merge"]["sha"])'
```
