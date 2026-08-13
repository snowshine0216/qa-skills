# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving the Stage 1→7 gates, human approvals, real outer-orchestrator evidence, and production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12. It is mandatory for the remaining work.

- Keep one root integrator on the current critical path and fill every other available agent slot with bounded, disjoint work.
- Stage promotion, trust seals, human approvals, real outer dispatch, and Stage 7 rollout ordering remain serial and fail closed.
- On resume: inspect `git status`, read this handoff, the acceleration plan, and the Stage 3 plan block. Stage 2 is promoted. Start Stage 3 on `codex/customer-defect-triage-s3`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 2 — Comment consolidation and real outer-orchestrator evidence** ([PR #707](https://github.com/xuyin_mstr/qa-skills/pull/707), fast-forwarded into `codex/customer-defect-triage` as `98dcf77fab45c9999c76b8c6a8450e6f13b9ef55`).
- Next: **Stage 3 — Lifecycle, projections, recent rows, and outbox state**
  - Milestone: "Jira plus committed journals replay to stable lifecycle generations, exact meaningful-progress clocks, four active summaries, reconciliation/recent rows, material deltas, independent channel outboxes, and atomically published projections with identical high-water marks after restart."
- Remaining after that: Stage 4 owner research; Stage 5 closed-defect knowledge sync; Stage 6 service/dashboard/actions/delivery; Stage 7 scheduling and rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)

Active authority is v7. V1–v6 packages and `attempts/v1`–`v6` are immutable superseded evidence. Do not mutate those bytes.

## Branch + PR

- Integration: `codex/customer-defect-triage` at `98dcf77f`.
- Stage 1 PR: [#688](https://github.com/xuyin_mstr/qa-skills/pull/688) — merged.
- Stage 2 PR: [#707](https://github.com/xuyin_mstr/qa-skills/pull/707) — merged, fast-forward only. Not squashed.
- Stage 3 PR: none yet. Create `codex/customer-defect-triage-s3` from current integration.

## Environment & ports

- Verified toolchain earlier: Node.js `v25.8.1`, npm `11.11.0`.
- Planned internal service: unauthenticated `0.0.0.0:4319`; not running.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- `/Users/xuyin/.qa-skills/output/customer-defect-triage` must stay absent.
- Live Jira reads need `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` via `lib/env.mjs`. Never print or commit them.
- Allowed-signers: `/usr/local/etc/customer-defect-triage/outer-dispatch-allowed-signers` is `root:wheel:0444`, Ed25519 fingerprint `SHA256:MJD/Q2admSPyXh345zD4FGcLtfqyHkn360oqPS6oBGo`.
- Installed verifier: `/usr/local/libexec/customer-defect-triage-authority-verifier` is `root:wheel:555`, SHA-256 `c26a446752a1bedd62961b4f8fa00dcf4f23a4d1b9400bc50d3f0a2176ee84ed`.
- Structured layout: `docs/design/customer-defect-triage/structured-layout.md`.
- Historical v6 capsule copy: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage-history/stage-2-v6-gate-capsule/`.

## Done (with evidence)

- [x] Stage 1 closed through PR #688 as `03102303`.
- [x] Stage 2 v7 amendment sealed; A1–A5/E1 recaptured under `attempts/v7/`.
- [x] Privileged v7 verifier installed (source pin `c26a4467…`).
- [x] Authenticated v7 real E2 signed, resumed, verified green, approved by `xuyin`.
- [x] `attempts/v7/gate-result.json` written; v7 capsule written; `require-gate --stage 2` exit 0 at `98dcf77f`.
- [x] This-turn A1 3 files / 34 tests; A2 2 files / 15 tests; A3 4 files / 173 tests. Sealed A4 `goldenMatchRate: 1`; A5 complete, zero missing bindings / invented zeros / cross-stream mismatches.
- [x] User waived the five pre-existing Bats nvm-harness cases for Stage 2 close.
- [x] User confirmed E1/E2 and closed the stage. PR #707 fast-forwarded integration to `98dcf77f`.

## Remaining (ordered)

- [ ] Branch `codex/customer-defect-triage-s3` from `codex/customer-defect-triage`. Implement Stage 3 with acceleration lanes A/B/C (see below). Do not edit Stage 2 protected files.
- [ ] Task 3.5 replay, integrated review, Stage 3 gate, then `stage-done` with `--ff-only`.
- [ ] Carry `processedBy[]` / assignment / statistics into Stage 4 and Stage 6. No processed boolean. No winner-only processor field.
- [ ] Address or schedule Stage 1 P1s in `TODOS.md` before unattended Stage 7.

### Stage 3 lane ownership (do not start until this handoff is the entry)

Lane A (3.1–3.2): `scripts/lib/lifecycle/{generation,progress,summaries,recentAssignment}.mjs` plus mirrored tests. Literal gate shims: `lifecycle-generation.test.mjs`, `meaningful-progress.test.mjs`, `triage-summaries.test.mjs`, `recent-assignment.test.mjs`.

Lane B (3.3–3.4): `scripts/lib/journal/{segment,lease}.mjs`, `scripts/lib/projection/publisher.mjs`, `scripts/lib/notification/{delta,outbox,inclusion}.mjs` plus mirrored tests. Literal shims: `notification-delta.test.mjs`, `notification-outbox.test.mjs`.

Lane C (fixtures / replay prep only): `scripts/test/fixtures/multi-generation-timeline.json`, `projection-crash-matrix.json`, `scripts/lib/lifecycle/{command,review}.mjs`. Do not edit `command-registry.mjs` / `cli.mjs` / `run.sh` until the serial join.

## Deviations

- A6 Vitest is green; A6 full `npm test` still has five pre-existing nvm-harness Bats cases. User waived them for this close.
- `gh pr merge --ff-only` is unavailable on this `gh`. Integration was fast-forwarded with `git push origin HEAD:codex/customer-defect-triage`. PR #707 shows `MERGED` at `98dcf77f`. Not squashed.
- Full `/ship` was not used: it would have added VERSION/CHANGELOG commits after the sealed candidate.
- Capsule write required an empty `gate-capsule/` (`prior: []`, `O_EXCL`). The live v6 four-file package was moved outside the production root first.
- Recaptured v7 A1–A3 Vitest JSON was mode `0644`; `readBound` requires `0400`. Those three files were chmod'd; bytes were not rewritten.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`. It is a v7 protected blob.
- Do not mutate sealed v1–v6 bytes under the canonical output root.
- Do not write customer-defect output under `/Users/xuyin/.qa-skills` or this worktree's `output/`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` or legacy CLI success as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`; SHA-256 must remain `63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b`.
- `processedBy[]` is the only stored processing fact. Assignment is separate. Comment bodies stay excluded. `BCDA-10700` stays `not_triage_eligible`.
- Keep Jira Integration `712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c` distinct from xuyin `5c6689ca27daf22edc5dc5be`.
- New Stage 3 production code must be mirrored under `scripts/lib/<domain>/` and `scripts/test/<domain>/`. Flat domain modules are forbidden except the literal A1–A4 test filenames and A5/E1 fixture paths.
- Do not import `stageTrust/` from Stage 3 domain reducers.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout -b codex/customer-defect-triage-s3
node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage 2
```
