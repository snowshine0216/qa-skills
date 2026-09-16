# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T12:41:41Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stages 1–3 are closed. Stage 4 is planned (packet rev 2 +
readiness review written, two material decisions awaiting operator `confirm`); nothing implemented.**

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@6e11cb0e1dcbcd3811034f3e438921c80c1fc6f6d1d56ad71c2fa08ac2ebd50a`
- Planned packet (NOT yet approved): `docs/plans/qbt-object-manifest-continuation/s4-work-items.json@44ce84b4555db346b30dc41fdab43c7b5c82aed52eb3146361194a944f224cf1` (revision 2)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s4-readiness-review.md@d39ffa424469ed8bd3c9655f00bfaece2f32542e080f27ca8f845f63c1f6b433`
- Closed packet (previous stage): `docs/plans/qbt-object-manifest-continuation/s3-work-items.json@eafb58f89d765fbfdd9b190d03e64fbc145122cf64581a19909e667e460f1337` (revision 3)
- Active: **Stage 4 — First-class run invalidation** (planning complete; implementation blocked on `confirm`)
- Work-item IDs: `S4.1, S4.2`
- Requirement IDs: `R1, R2, R3, R4, R5, R6`
- Root session ID: `none` (`operator-attested`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s3.json` (S3 close; no S4 receipt yet)
- Integration branch: `fix/qbt-object-manifest-continuation` (head `fcc301bfb`; contains merge `18e36514a` of PR #882)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills` (branch `fix/qbt-object-manifest-continuation-s4`)
- Next stage: Stage 4 implementation (S4.1 then S4.2, one PR), then Stage 5
- Next milestone (verbatim): "`--invalidate <KEY> --reason-file <path>` marks a run invalidated in `run.json` and `INVALIDATED.md` without moving it; `--resume`, `--continue`, and `--reuse-plan-from` refuse it with `source_invalidated`; `show-status` lists invalidated runs separately and recognises legacy hand-moved dirs."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only (listed read-only this session to verify CI-1; nothing written). Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s4` (created from `fix/qbt-object-manifest-continuation@fcc301bfb`; planning docs only)
- PR/ref: none yet — target will be `fix/qbt-object-manifest-continuation`, never `main`

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Packet structure | `docs/plans/qbt-object-manifest-continuation/s4-work-items.json` | `44ce84b4555db346b30dc41fdab43c7b5c82aed52eb3146361194a944f224cf1` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s4-work-items.json --root .` | `ready: false`; exactly 2 issues, both `OPEN_MATERIAL_DECISION` (OD-S4-3, OD-S4-6); 0 structural issues | pending operator `confirm` |
| Cold-implementer review | `docs/plans/qbt-object-manifest-continuation/s4-readiness-review.md` (CI table) | `d39ffa424469ed8bd3c9655f00bfaece2f32542e080f27ca8f845f63c1f6b433` | independent subagent vs packet rev 1 + source `fcc301bfb`; findings re-verified by orchestrator | CI-1..CI-3 blockers → rev 2; CI-4..CI-10 minor → rev 2 wording | pending operator `confirm` |
| Cross-stage review | same | same | independent subagent vs packet rev 1 + S1/S2/S3 packets/reviews + source | XS-1..XS-4 material → rev 2; XS-5..XS-10 non-material | pending operator `confirm` |
| S3 evidence (closed) | `docs/handoffs/evidence/qbt-object-manifest/s3/` | `54f284e5743ad8b256a0d66c8f03b3b90c5b5b3774ef12ae25a18c1c3d28d48f` | see git history of this handoff at `fcc301bfb` | bound through S3 gate/checkpoint/receipt | `user-message:confirm and /stage-done` (S3) |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` MERGED (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `6a7e3b61f3124eaefcaea16c2e352edde95b5f50` | `git merge-base --is-ancestor` on integration |
| `fix/qbt-object-manifest-continuation-s3` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/882 | `18e36514a442658ff9105e25670548df36dc6d18` | `git merge-base --is-ancestor 18e36514a fcc301bfb` → ancestor |
| `fix/qbt-object-manifest-continuation-s4` | `fix/qbt-object-manifest-continuation` | not-yet-merged | none | pending |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4.1.10.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1).
- qbt size ratchet is enforcing: `test-support/tests/qbtRatchetGate.test.mjs` vs `test-support/qbt-ratchet/baseline.json` (`showStatus.mjs` 412 / `main` 108 and `workflowState.mjs` 301 / `defaultTask` 57 are grandfathered and may not grow).

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Stage 2 S2.1–S2.5 merged — PR #879, merge `6a7e3b61f`
- [x] Stage 3 S3.1–S3.4 merged — PR #882, merge `18e36514a`
- [x] Branch `fix/qbt-object-manifest-continuation-s4` created from integration `fcc301bfb`
- [x] Stage 4 packet rev 1 written; `check-readiness.mjs --root .` structurally clean (`ready: true` before material ODs were raised)
- [x] Independent cold-implementer and cross-stage reviews run; every finding re-verified against source
- [x] Packet rev 2 + `s4-readiness-review.md` written; checker reports only the two operator-owned material decisions

## Decisions

Approved by operator 2026-09-16 (`confirm`, Stage 3): OD-1 defer, OD-5 fresh strategy-test run per
segment, OD-2 null `finalized_at` while a continuation is live; OD-3 / OD-4 adopted.

Stage 4 — **awaiting operator**:

- **OD-S4-3 (material, S4.1 classifier)** — which non-minted names under `runs/` count as a
  hand-renamed invalidated run. Recommendation: **positive binding evidence only** (dir name not a
  minted id AND `strategy_test_run_dir` names a *different* minted id under `/runs/`). Rev 1's
  name-shape rule would have invalidated all 17 migration-minted `legacy-*` runs on the primary
  checkout and broken S3's `runs/run-1` E2E fixture and S1's `runs/20260916T000000Z-s13only01` fixture.
- **OD-S4-6 (material, S4.2 bash call sites)** — `run.sh --repro-report` deletes
  `reverification_report.md` (run.sh:257) and `--resume` writes progress/preflight/log files before
  node can refuse. Recommendation: **`invalidate <runDir> --check`** read-only pre-flight at both
  sites (two one-line calls, one valueless flag).
- Non-material, adopted unless overridden: OD-S4-1 stamp `finalized_at` + finalize provenance on an
  unfinalized run; OD-S4-2 guard refuses every stage incl. post-completion; OD-S4-4 no lib/run-trace
  or strategy-test changes (follow-ups); OD-S4-5 different reason → `already_invalidated`.

## Awaiting human confirmation

- Operator `confirm` on OD-S4-3 and OD-S4-6 (recommendations in `s4-readiness-review.md`). On
  `confirm`: bump packet to revision 3 with both decisions `material: false` and the approval recorded
  in `revisionNote`, re-run the checker (expect `ready: true`, `issues: []`), then implement.

## Remaining (ordered)

1. [ ] Operator `confirm` (or override) OD-S4-3 / OD-S4-6 → packet rev 3 → `check-readiness.mjs --root .` `ready: true`.
2. [ ] Implement S4.1 (RED → GREEN per packet; spawn an `implementer` per work item; run its runner command incl. `qbtRatchetGate.test.mjs`).
3. [ ] Implement S4.2 (depends on S4.1; same PR).
4. [ ] Capture E1/A2 evidence to `docs/handoffs/evidence/qbt-object-manifest/s4/` via `QBT_S4_EVIDENCE_DIR`; run the second S4.2 verification command; `bash -n run.sh`.
5. [ ] Apply the plan-text amendments listed at the end of `s4-readiness-review.md`; open PR → `fix/qbt-object-manifest-continuation`; `/stage-done`.

## Deviations

- Handoff at `fcc301bfb` said integration head `18e36514a`; the actual head is `fcc301bfb` (the S3 handoff-close commit on top of the merge). No effect.
- Plan A2 names `scripts/test/pipeline/stageDispatch.test.mjs`, which does not exist; the packet's `stageDispatchInvalidated.test.mjs` supersedes it (amend at stage close).
- Rev 1's non-material OD-S4-3 was re-flagged material after CI-1 / XS-1; OD-S4-6 is new in rev 2.

## Transition repair

- none

## Gotchas & landmines

- PR target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Do not edit `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs`; `lib/run-trace` is read-only for Stage 4 (`parseRunId` import only).
- `latest_run_dir BCIN-9446` resolves TODAY to the hand-renamed, invalidated `runs/strategy-test` — `--continue BCIN-9446` and `--repro-report BCIN-9446` currently target it; do not run either against the primary checkout while testing.
- `lib/json-io.readJson` THROWS on a parse error (falls back only on ENOENT) — use `readJsonOrFailure` for the invalidation reads (XS-3), or `stageDispatchEarlyTrace.test.mjs` breaks.
- The runStage guard must sit BEFORE `preparePostCompletionLifecycle` (`stageDispatch.mjs:122`), which appends a lifecycle `start` event (CI-2 / XS-2); `stageDispatch.main` is 49 lines against the 50-line ratchet — add exactly one line.
- `showStatus.mjs` / `main` may not grow (ratchet baseline): move the reconcile and `run_usage.json` blocks out first (XS-4).
- Every spawning `it` needs `{ timeout }` ≥ spawns × 20000 × 2 + 5000 (`lib/spawnBudget`); keep ≤ 2 spawns per `it` (CI-7).
- `usage()` must keep the sentence matching `/Invalidated\s+runs are ineligible/` (`runShDryRun.test.mjs:38-43`).
- `run.sh` must NOT export `SCENARIO_FILTER` in continue mode (S3 CI-2); reopened stages run at lifecycle attempt = segment index (S3 CI-6).
- Migration-minted `legacy-*` dirs under `runs/` are NORMAL, active runs — never classify them invalidated by name.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s4-work-items.json --root .
```

## Fresh-session prompt (paste verbatim)

> Stage 4 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is planned but not
> approved. Read `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`,
> `docs/plans/qbt-object-manifest-continuation/s4-readiness-review.md` and
> `s4-work-items.json` (rev 2). Worktree `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`,
> branch `fix/qbt-object-manifest-continuation-s4`. I confirm OD-S4-3 and OD-S4-6 as recommended
> [or: override → …]. Bump the packet to rev 3, run `check-readiness.mjs --root .` (expect
> `ready: true`), then implement S4.1 and S4.2 test-first with `implementer` subagents, one PR into
> `fix/qbt-object-manifest-continuation`, never `main`. Do not touch other worktrees or
> `output/qa-browser-test/BCIN-9446/**`.
