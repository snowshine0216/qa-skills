# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 6 capsule is written and `require-gate --stage 6` is green at candidate `f21b36dd`. Do **not** run `stage-done` until the user confirms recaptured E1/E2.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 5** (PR #716).
- In progress (capsule written, awaiting eyeball confirm + `stage-done`): **Stage 6 — Unauthenticated table-first service, Jira commands, and delivery**
  - Milestone: "The real service on `0.0.0.0:4319` serves three projection-only views, exposes per-issue and aggregate body-free `processedBy[]` truth including non-triage source issues, shows pending `assignmentCommand.selectedAccountId` and reread-confirmed `currentAssignee` separately, uses a separately approved recorded-operator directory, executes fenced Jira assignment/comment/recovery commands, renders responsive accessible table/card states, and reconciles hourly Teams plus daily Teams/Feishu delivery receipts."
  - Candidate: `f21b36ddef4d6ce5d55a10fe28995c39ae4d3ed8` (tree `67b0726dbcc4b820a3d1ebd83791d8ff0f769297`).
  - Capsule seal SHA-256: `8b067886ee3aa94864cf50c5af778b406c426ba51e9dd1c1998ca2f9208ab359`.
- Next after `stage-done`: **Stage 7 — Scheduling, retention, and real-cohort cutover**
  - Milestone: "Jenkins launches an idempotent outer-orchestrated `run-once` every hour while launchd independently supervises `serve`; incomplete/redacted candidates never publish or notify; exact retention holds apply; and immutable real shadow, canary, exercised rollback, and cutover evidence receive four separate approvals on one exact promoted cohort."
- Integration branch worktree: `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` (`codex/customer-defect-triage-s6`).
- Lane worktrees (keep until integrator no longer needs them):
  - `qa-skills-s6-a` / `codex/customer-defect-triage-s6-a` (Task 6.2, merged)
  - `qa-skills-s6-b` / `codex/customer-defect-triage-s6-b` (Tasks 6.3–6.4, merged)
  - `qa-skills-s6-c` / `codex/customer-defect-triage-s6-c` (Task 6.5, merged)

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` still at Stage 5 close (`64fba4ed` plus earlier).
- Stage 6: local `codex/customer-defect-triage-s6` at `f21b36dd`. No PR yet. Do not squash-merge into integration.

## Environment & ports

- Node.js `v25.8.1`.
- Service bind is `0.0.0.0:4319` via `serve` (not left running).
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Playwright captures: `output/playwright/customer-defect-triage/` (eleven PNGs + `results.json` + `accessibility.json` + `capture-accessibility-manifest.json`).
- Privileged verifier: `/usr/local/libexec/customer-defect-triage-authority-verifier` is `root:wheel:0555` SHA-256 `5a1e3ae38d120756892c3a4a4375f31a129812abfff143225b2f87c83f679956` and accepts `real-e2` plus `stage6-browser`. Allowed-signers: `/usr/local/etc/customer-defect-triage/outer-dispatch-allowed-signers` is `root:wheel:0444`, fingerprint `SHA256:MJD/Q2admSPyXh345zD4FGcLtfqyHkn360oqPS6oBGo`.

## Done (with evidence)

- [x] Entry `require-gate --stage 5` exit 0 at `64fba4ed` (candidate `cdf132b7`, seal `288ac4d1…`).
- [x] Task 6.1 `ee8dee8f` — recorded-operator directory + review/verify. Review approved (2 deferred minors).
- [x] Task 6.2 `c167ee2f` — fenced two-write assignment state machine. Review clean after two fix rounds.
- [x] Task 6.3 `17cbb07c` — projection-only HTTP + view models. Review clean after one fix round.
- [x] Task 6.4 `c1a776cd` — table-first page + A5 Playwright 11/11, 0 serious/critical. Review clean after one fix round.
- [x] Task 6.5 `b7647eb2` — hourly Teams / daily Teams+Feishu receipts. Review clean after one fix round.
- [x] Integrator merges `785b5133` (A+C) and `4b40f659` (B). Focused suite 26 files / 198 tests green.
- [x] Privileged reinstall of the authority verifier. Installed SHA-256 `5a1e3ae338d120756892c3a4a4375f31a129812abfff143225b2f87c83f679956`. Live `stage6-browser` probe: `decision: approved`.
- [x] Pin commit `f21b36dd` — `AUTHORITY_VERIFIER_SHA256` and `externalAuthority.test.mjs` match the installed hash. Focused test 1/1 green.
- [x] Restamped A3/A4/A5/A6/E1/E2 + `gate-result.json` to `f21b36dd` / `67b0726d`. Evidence files mode `0400`; A5 Playwright files remain `0644`.
- [x] `write-gate --stage 6 --approved-by xuyin` exit 0. Verification SHA-256 `25b7c1b29576204728881c989e4e60baf85c4422eb55df7db25047c270cb05c9`.
- [x] `require-gate --stage 6` exit 0. Capsule seal `8b067886ee3aa94864cf50c5af778b406c426ba51e9dd1c1998ca2f9208ab359`. Predecessor Stage 5 seal `288ac4d1…`. Capsule directory `0500`, files `0400`.

## Remaining (ordered)

- [ ] Human confirms recaptured E1 (`gates/stage-6/eyeball/E1/browser-command-delivery-review.md`): all eleven captures present, assignment/delivery residuals 0.
- [ ] Human confirms recaptured E2 (`gates/stage-6/approvals/operator-directory.json`): `decision: approved`, `reviewedBy: xuyin`, twelve enabled account IDs, directory SHA-256 `756b7d1b…`.
- [ ] Then `stage-done` with fast-forward only into `codex/customer-defect-triage`.
- [ ] P5/P2 plan-hash amendment still open: Stage 5 contract file is `2fed4241…`; plan still expects `63d5aa41…`. Do not revert the Stage 5 contract.

## Deviations

- Task 6.1 A3 `resume-after-removal` fixture does not actually remove; `snapshot.test.mjs` covers the real path. Isolation test is tautological. Both parked as minors.
- `write-gate --stage 6` at `4caca23a` previously failed `BROWSER_AUTHORITY_INVALID`. Reinstall + pin at `f21b36dd` cleared that.
- A1/A2 vitest reports were left at their earlier capture; they do not bind `candidateCommit` and remained valid for write-gate.

## Awaiting human confirmation

- Recaptured E1 eyeball: eleven Playwright captures present, assignment residuals 0, delivery residuals 0, bound to `f21b36dd`.
- Recaptured E2 operator-directory approval: `approved` by `xuyin`, twelve enabled IDs, directory hash `756b7d1b…`.
- `stage-done` / fast-forward into `codex/customer-defect-triage`. Not confirmed.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Gate evidence files must be mode `0400`; A5 repository Playwright files must stay mode `0644`.
- `write-gate` reads an existing `gates/stage-6/gate-result.json` (canonical v1, empty `evidence` objects). It does not create that file.
- `serve` starts a real listener. Do not invoke it from `cli.test.mjs`.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`.
- A handoff-only commit after `f21b36dd` does not require recapture; `require-gate --stage 6` accepts first-parent descendants of the capsule candidate.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# After the user confirms E1 and E2:
#   inspect gates/stage-6/eyeball/E1/browser-command-delivery-review.md
#   inspect gates/stage-6/approvals/operator-directory.json
#   then run the stage-done skill (fast-forward only into codex/customer-defect-triage)
```
