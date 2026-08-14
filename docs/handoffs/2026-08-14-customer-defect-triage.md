# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 6 implementation of Tasks 6.1–6.5 is merged on `codex/customer-defect-triage-s6`. `write-gate --stage 6` is blocked on privileged browser authority.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 5** (PR #716).
- In progress: **Stage 6 — Unauthenticated table-first service, Jira commands, and delivery**
- Remaining after that: Stage 7 rollout.
- Integration branch worktree: `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` (`codex/customer-defect-triage-s6`).
- Lane worktrees (keep until integrator no longer needs them):
  - `qa-skills-s6-a` / `codex/customer-defect-triage-s6-a` (Task 6.2, merged)
  - `qa-skills-s6-b` / `codex/customer-defect-triage-s6-b` (Tasks 6.3–6.4, merged)
  - `qa-skills-s6-c` / `codex/customer-defect-triage-s6-c` (Task 6.5, merged)

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` still at Stage 5 close (`64fba4ed` plus earlier).
- Stage 6: local `codex/customer-defect-triage-s6` at `1f77ce1d`. No PR yet. Do not squash-merge into integration.

## Environment & ports

- Node.js `v25.8.1`.
- Service bind is `0.0.0.0:4319` via `serve` (not left running).
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Playwright captures: `output/playwright/customer-defect-triage/` (eleven PNGs + `results.json` + `accessibility.json` + `capture-accessibility-manifest.json`).
- Privileged verifier: `/usr/local/libexec/customer-defect-triage-authority-verifier` still SHA-256 `c26a4467…` (real-e2 only). Source is now `5a1e3ae3…` and also accepts `stage6-browser`.

## Done (with evidence)

- [x] Entry `require-gate --stage 5` exit 0 at `64fba4ed` (candidate `cdf132b7`, seal `288ac4d1…`).
- [x] Task 6.1 `ee8dee8f` — recorded-operator directory + review/verify. Review approved (2 deferred minors).
- [x] Task 6.2 `c167ee2f` — fenced two-write assignment state machine. Review clean after two fix rounds.
- [x] Task 6.3 `17cbb07c` — projection-only HTTP + view models. Review clean after one fix round.
- [x] Task 6.4 `c1a776cd` — table-first page + A5 Playwright 11/11, 0 serious/critical. Review clean after one fix round.
- [x] Task 6.5 `b7647eb2` — hourly Teams / daily Teams+Feishu receipts. Review clean after one fix round.
- [x] Integrator merges `785b5133` (A+C) and `4b40f659` (B). Focused suite 26 files / 198 tests green.
- [x] A1–A4 and A6 ran green; E1 dossier and E2 approval written (last restamp at `4caca23a` — **stale vs current HEAD `1f77ce1d`**).
- [x] A5 Playwright 11 passed; manifest rewritten at `4caca23a` (also stale vs current HEAD).

## Remaining (ordered)

- [ ] **Privileged reinstall** of the authority verifier so `write-gate --stage 6` can get `stage6-browser` approval:
  1. Run `skills/customer-defect-triage/scripts/authorityVerifier/install-wizard.sh` (sudo; interactive).
  2. Set `AUTHORITY_VERIFIER_SHA256` in `scripts/lib/stageTrust/authority.mjs` to the new installed hash (currently source `5a1e3ae338d120756892c3a4a4375f31a129812abfff143225b2f87c83f679956`).
  3. Make `scripts/test/stageTrust/externalAuthority.test.mjs` match.
- [ ] Restamp A3/A4/A5/A6/E1/E2 + `gate-result.json` to that new HEAD.
- [ ] `node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 6 --approved-by xuyin`
- [ ] `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 6`
- [ ] Human E1/E2 confirmation, then `stage-done`.
- [ ] P5/P2 plan-hash amendment still open: Stage 5 contract file is `2fed4241…`; plan still expects `63d5aa41…`. Do not revert the Stage 5 contract.

## Deviations

- Task 6.1 A3 `resume-after-removal` fixture does not actually remove; `snapshot.test.mjs` covers the real path. Isolation test is tautological. Both parked as minors.
- `write-gate --stage 6` at `4caca23a` reached evidence validation then failed `BROWSER_AUTHORITY_INVALID` because the installed verifier only accepts `real-e2`.
- `externalAuthority.test.mjs` is red until the installed verifier hash matches the new source.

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

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# After the user completes the privileged verifier install:
# 1) update AUTHORITY_VERIFIER_SHA256 + externalAuthority.test.mjs
# 2) restamp A3–A6/E1/E2/gate-result to HEAD
# 3) write-gate and require-gate:
node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 6 --approved-by xuyin
node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 6
```
