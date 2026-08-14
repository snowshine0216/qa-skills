# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 6 is closed and fast-forwarded. Start Stage 7 from integration tip after this handoff. Entry gate is `require-gate --stage 6`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 6 — Unauthenticated table-first service, Jira commands, and delivery** (PR #717, fast-forwarded into `codex/customer-defect-triage` as `d3e33252`)
- Next: **Stage 7 — Hourly orchestration, completeness, retention, and real cutover**
  - Milestone: "Jenkins launches an idempotent outer-orchestrated `run-once` every hour while launchd independently supervises `serve`; incomplete/redacted candidates never publish or notify; exact retention holds apply; and immutable real shadow, canary, exercised rollback, and cutover evidence receive four separate approvals on one exact promoted cohort."
- Remaining after that: final integration→base PR (open, do not merge).
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Lane worktrees (keep until integrator no longer needs them):
  - `qa-skills-s6-a` / `codex/customer-defect-triage-s6-a` (Task 6.2, merged)
  - `qa-skills-s6-b` / `codex/customer-defect-triage-s6-b` (Tasks 6.3–6.4, merged)
  - `qa-skills-s6-c` / `codex/customer-defect-triage-s6-c` (Task 6.5, merged)

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `d3e33252`.
- Stage 6: PR #717 https://github.com/xuyin_mstr/qa-skills/pull/717 — MERGED (fast-forward, not squash).
- Stage 7: branch `codex/customer-defect-triage-s7` not created yet.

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

## Remaining (ordered)

- [ ] Stage 7 on `codex/customer-defect-triage-s7`: hourly `run-once`, launchd `serve`, completeness/publication gates, retention, real shadow/canary/rollback/cutover with four separate approvals.
- [ ] After Stage 7 closes: open the final integration→base PR. Do not merge it.
- [ ] P5/P2 plan-hash amendment still open: Stage 5 contract file is `2fed4241…`; plan still expects `63d5aa41…`. Do not revert the Stage 5 contract.

## Deviations

- Task 6.1 A3 `resume-after-removal` fixture does not actually remove; `snapshot.test.mjs` covers the real path. Isolation test is tautological. Both parked as minors.
- Stage PR merged with fast-forward, not squash, because this workstream forbids squash into `codex/customer-defect-triage`.
- Fresh `/stage-done` A1–A6 wrote to `docs/handoffs/evidence/s6/` so the sealed capsule at `f21b36dd` was not rewritten.

## Awaiting human confirmation

- Live Jira assignment-evidence bundle `gates/stage-6/eyeball/E1/assignment-evidence/<command-id>/{manifest.json,jira-before.json,jira-after.json,receipts.json,assignment-confirmed.png}` was never written. Stage 6 closed with A4 replay + Playwright `assignment-confirmed.png` instead. User confirmed the close anyway.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Gate evidence files must be mode `0400`; A5 repository Playwright files must stay mode `0644`.
- `serve` starts a real listener. Do not invoke it from `cli.test.mjs`.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`.
- Stage 7 entry is `require-gate --stage 6`. The capsule candidate is `f21b36dd`; first-parent descendants (including `d3e33252`) are accepted.
- The final integration→base PR is opened, never merged by this skill.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout -B codex/customer-defect-triage-s7
node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 6
```
