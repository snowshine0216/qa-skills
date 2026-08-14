# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 7 Tasks 7.1–7.4 are implemented, reviewed, and merged on `codex/customer-defect-triage-s7` at `66c13394`. Next is Task 7.5 real shadow → canary → rollback → cutover. Do not simulate that evidence.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 6 — Unauthenticated table-first service, Jira commands, and delivery** (PR #717, fast-forwarded into `codex/customer-defect-triage` as `d3e33252`)
- In progress: **Stage 7 — Hourly orchestration, completeness, retention, and real cutover**
  - Milestone: "Jenkins launches an idempotent outer-orchestrated `run-once` every hour while launchd independently supervises `serve`; incomplete/redacted candidates never publish or notify; exact retention holds apply; and immutable real shadow, canary, exercised rollback, and cutover evidence receive four separate approvals on one exact promoted cohort."
- Remaining after that: final integration→base PR (open, do not merge).
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`, currently checked out as `codex/customer-defect-triage-s7`)
- Lane worktrees (merged; keep until 7.5 no longer needs them):
  - `qa-skills-s7-a` / `codex/customer-defect-triage-s7-a` (Tasks 7.1–7.2 + fixes, merged)
  - `qa-skills-s7-b` / `codex/customer-defect-triage-s7-b` (Task 7.3, merged)
  - `qa-skills-s7-c` / `codex/customer-defect-triage-s7-c` (Task 7.4 + fix, merged)

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `9d4a8667`.
- Stage 6: PR #717 https://github.com/xuyin_mstr/qa-skills/pull/717 — MERGED (fast-forward, not squash).
- Stage 7: `codex/customer-defect-triage-s7` at `66c13394`. No PR yet. Do not PR to integration until Task 7.5 real evidence and four approvals exist.

## Environment & ports

- Node.js `v25.8.1`.
- Service bind is `0.0.0.0:4319` via `serve` (not left running).
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Playwright captures: `output/playwright/customer-defect-triage/` plus copies under `docs/handoffs/evidence/s6/E1/captures/`.
- Privileged verifier: `/usr/local/libexec/customer-defect-triage-authority-verifier` is `root:wheel:0555` SHA-256 `5a1e3ae38d120756892c3a4a4375f31a129812abfff143225b2f87c83f679956` and accepts `real-e2` plus `stage6-browser`.

## Done (with evidence)

- [x] Stage 6 A1 view models — 30/30, exit 0. `docs/handoffs/evidence/s6/A1/vitest.json`
- [x] Stage 6 A2 HTTP — 12/12, exit 0. `docs/handoffs/evidence/s6/A2/vitest.json`
- [x] Stage 6 A3 operator directory — green, residuals 0. `docs/handoffs/evidence/s6/A3/result.json`
- [x] Stage 6 A4 assignment replay — residuals 0. `docs/handoffs/evidence/s6/A4/result.json`
- [x] Stage 6 A5 Playwright — 11/11, 0 serious/critical. `docs/handoffs/evidence/s6/playwright/`
- [x] Stage 6 A6 delivery replay — residuals 0. `docs/handoffs/evidence/s6/A6/result.json`
- [x] `require-gate --stage 6` exit 0. Candidate `f21b36dd`, seal `8b067886ee3aa94864cf50c5af778b406c426ba51e9dd1c1998ca2f9208ab359`.
- [x] E1 confirmed. `docs/handoffs/evidence/s6/E1/browser-command-delivery-review.md` and 11 PNGs in `docs/handoffs/evidence/s6/E1/captures/`.
- [x] E2 confirmed. `docs/handoffs/evidence/s6/E2/operator-directory.json` — approved by `xuyin`, 12 enabled IDs.
- [x] PR #717 fast-forwarded into `codex/customer-defect-triage` at `d3e33252`.
- [x] Stage 7 branch created. First `require-gate --stage 6` failed `DIRTY_BOUND_PATH` on leftover Playwright files; moved to `/tmp/cdt-s7-untracked-s6-playwright-20260814T203708`.
- [x] `require-gate --stage 6` exit 0 after 613s on clean `9d4a8667`. Candidate `f21b36dd`, seal `8b067886ee3aa94864cf50c5af778b406c426ba51e9dd1c1998ca2f9208ab359`, next contract Stage 7 A1–A5/E1.
- [x] Integrator predeclare `c1f017ba` — Stage 7 command names + empty handler modules.
- [x] Task 7.1 `d692ef39` + fix `63aa6dfe` — review APPROVED. Hourly `run-once`, Jenkins 24×7 Asia/Shanghai, launchd `serve`, Shanghai hour id when `--run-id` omitted.
- [x] Task 7.2 `cebca684` + fix `72a16f22` — review APPROVED. Completeness before publish/notify; open later cost attempt and missing oracle do not replace last-known-good.
- [x] Task 7.3 `62b20fc0` — review APPROVED. Exact 90d/400d/24m, holds, content-free deletion manifests.
- [x] Task 7.4 `55f8869a` + fix `1e382662` — review APPROVED. A5 green on live Stage 1/4/6 approvals; verify fails closed.
- [x] Lanes merged A then B then C to `66c13394`. Focused suite 22 files / 131 tests plus `noBridgeSelector`. Temp A1–A5 CLI all `status: green` residual 0 (`/tmp/cdt-s7-a1a5.qoq2e0`).

## Remaining (ordered)

- [ ] Task 7.5: commit the Stage 7 candidate, run production A1–A5 under the gate root, then real shadow → canary → rollback rehearsal → cutover with four separate `xuyin` approvals and `verify-real-rollout`. Then E1 dossier, `write-gate --stage 7`, `require-gate --stage 7`, `stage-done`.
- [ ] After Stage 7 closes: open the final integration→base PR. Do not merge it.
- [ ] P5/P2 plan-hash amendment still open: Stage 5 contract file is `2fed4241…`; plan still expects `63d5aa41…`. Do not revert the Stage 5 contract.

## Deviations

- Task 6.1 A3 `resume-after-removal` fixture does not actually remove; `snapshot.test.mjs` covers the real path. Isolation test is tautological. Both parked as minors.
- Stage PR merged with fast-forward, not squash, because this workstream forbids squash into `codex/customer-defect-triage`.
- Fresh `/stage-done` A1–A6 wrote to `docs/handoffs/evidence/s6/` so the sealed capsule at `f21b36dd` was not rewritten.
- Stage 7 domain code lives under `scripts/lib/{operations,completeness,retention,rollout}/` rather than the plan's flat `scripts/lib/run-once.mjs` names, matching `structured-layout.md`.

## Awaiting human confirmation

- Live Jira assignment-evidence bundle `gates/stage-6/eyeball/E1/assignment-evidence/<command-id>/{manifest.json,jira-before.json,jira-after.json,receipts.json,assignment-confirmed.png}` was never written. Stage 6 closed with A4 replay + Playwright `assignment-confirmed.png` instead. User confirmed the close anyway.
- Stage 7 Task 7.5 real shadow/canary windows, channel receipts, and four rollout approvals are not yet captured. Simulation A5 cannot substitute.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Gate evidence files must be mode `0400`; A5 repository Playwright files must stay mode `0644`.
- `serve` starts a real listener. Do not invoke it from `cli.test.mjs`.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`.
- Stage 7 entry is `require-gate --stage 6`. The capsule candidate is `f21b36dd`; first-parent descendants (including `d3e33252` and `9d4a8667`) are accepted.
- The final integration→base PR is opened, never merged by this skill.
- Installed authority verifier does not yet accept `authorityKind: "jenkins"`. Expect `JENKINS_AUTHORITY_INVALID` on Stage 7 write-gate until a separately approved privileged rebuild, same pattern as Stage 6 browser authority.
- Production `runtime/version-bundles/promoted.json` does not exist yet; Task 7.5 capture commands require it.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage-s7
# Task 7.5 starts here. Do not invent real rollout evidence.
# First landmines: create runtime/version-bundles/promoted.json, then a privileged
# verifier rebuild that accepts authorityKind jenkins (same pattern as Stage 6 browser).
# Then follow plan Task 7.5 capture/review commands under
# /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-7/rollout/real/
```
