# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 4 implementation is on `codex/customer-defect-triage-s4` (not yet write-gated). Do not start Stage 5.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 3** (unchanged). Capsule candidate `94fb207ace3b1bbe1f9b04cfe1fe2c0303aae2b6`, seal `5e357b823ffee8d0f9d2386f9e7f431c349a0a3927d8225688e447013fbabfdb`. `require-gate --stage 3` exit 0 on this branch (358s).
- In progress: **Stage 4 — Real owner research, calibrated proposals, and Stage 5 trust machinery**
  - Milestone: "A real sanitized five-project corpus and body-free raw pre-roster processor ledger lead to a separately approved 12-person roster disposition, post-approval multi-QE `processedBy[]` measurements with explicit complete/unresolved status, separate Jira-derived `currentAssignee`, a frozen evaluation, reconciled overall/per-QE/multi-QE statistics, eligible-only calibrated proposal decisions, isolated metrics/budgets, and tested Stage 5 predecessor/seal commands ready before Stage 5 starts."
- Remaining after that: Stage 5 closed-knowledge sync; Stage 6 service/UI/delivery; Stage 7 rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Stage 4 branch: `codex/customer-defect-triage-s4` at `9bb86a7130cff5db88e41fa3c7d15c31c58f38b3` (tree `2a0253e1a7db9e07d85cb614be8c0762c6817cff`). No Stage 4 PR yet.

Lane worktrees `qa-skills-s4-a/b/c` still exist and are fully merged. SDD ledger: `.superpowers/sdd/2026-08-09-customer-defect-triage-implementation/progress.md`.

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` still at Stage 3 close (`fb1092f5` plus prior). Do not fast-forward until Stage 4 write-gate is green.
- Stage 4: `codex/customer-defect-triage-s4` local only. No PR.

## Environment & ports

- Node.js `v25.8.1`. Service `0.0.0.0:4319` not running.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Jira: load `/Users/xuyin/Documents/Repository/qa-skills/.env` (`JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`). Live research is `--live --read-only`.
- Stage 1 as-of used for the bound ledger is the Stage 2 inventory cutoff `2026-08-10T01:33:05.412Z`, not reconciliation `generatedAt`.

## Done (with evidence)

- [x] `require-gate --stage 3` green on `codex/customer-defect-triage-s4` (candidate `94fb207a`).
- [x] Tasks 4.1–4.5 implemented on isolated lanes, reviewed, and merged. Focused integrator suite 10 files / 82 tests green at `9bb86a71`.
- [x] Task 4.1: exact 12-person universe + body-free raw ledger. Commit `76164d10` + timestamp/persist fixes.
- [x] Task 4.2: `approveEligibleRoster` / `deriveProcessedBy` / freeze. Commit `5656f8b3` + unresolved/min-max fix `7d50c567`.
- [x] Task 4.3: eligible ranking, decisions, budgets. Commit `67458cdb` + one-slot fix `9c76ef18`.
- [x] Task 4.4: Wilson calibration + merged-generation 0.85 bound. Commit `2b53d4d0` + `cb137c76`.
- [x] Task 4.5: `recordStage5Predecessor` / `sealStageEntry` / `validateSealedStageEntry`. P1 17 named tests + gate-command. Commit `f32a8867` + dirty-rename/cycle fix `97e7cc6b`.
- [x] Stage 4 CLI verbs registered via `stage4/runtime.mjs` (`c8ba465b` and follow-ups).
- [x] Live five-project research: 33 issues / 216 comments, identities match Stage 2 `full-comment-inventory.json`, no `processedBy` on the raw ledger, RFC3339 Z times. Nine Jira-moved issues keep Stage 1 keys (e.g. `BCDA-2945` not `CILI-65`).
- [x] Roster approval written with `--approved-by xuyin`; all 12 marked eligible. Adjudication has 216 comment-level records + sidecar measurements. CLI verify/A2–A5/E1–E2 writers exit 0.
- [x] Live measurements (issue-level): 10 processed / 23 complete-empty / 0 unresolved / 2 multi-QE. Per-QE issue counts: pchen 3, xuezhang 2, yihu 2, xuyin/yaolli/sxiong/miyan/yatong 1. `BCDA-10700` has pchen `roster_comment` and `membershipReason: not_triage_eligible`.

## Remaining (ordered)

- [ ] Diagnose `write-gate --stage 4 --approved-by xuyin` → exit 3 `RELOCATED_ARTIFACT_TREE_INVALID` (same class Stage 3 hit before capsule close). Do not invent a new trust amendment.
- [ ] After write-gate is green: recapture A1/A2 vitest JSON (already written once; rewrite if HEAD changes), then `require-gate --stage 4`.
- [ ] Resolve P2: plan still expects Stage 5 contract SHA-256 `63d5aa41…`; file is `2fed4241…` after approved relocation `a6bd5b38`. Do not revert the file (that restores `~/.qa-skills` paths). Needs a plan-hash amendment.
- [ ] Human E1/E2 and roster confirmation (all 12 currently eligible, including `lizhu` manager caveat and `shuanwang` OOO caveat).
- [ ] `stage-done` into integration with fast-forward only. Preserve the exact Stage 4 commit for Stage 5 entry.

## Deviations

- Parallel lanes A/B/C per the approved acceleration plan, then serial 4.6.
- Live research hydrates Stage 1 reconciliation keys, pins requested issue keys after Jira moves, and binds `sourceRevision`/`asOfCutoff` from the Stage 2 inventory so `completeInventoryCoverage` can pass. Cutoff is inventory `2026-08-10T01:33:05.412Z`.
- Gate persist documents drop extra keys because sealed `fields()` is an exact key set. Issue-level `processedBy[]` measurements live in `adjudication/measurements.json`.
- Comment-level gate `processedBy` is `[authorAccountId]` or `[]` to satisfy sealed `stage4.mjs`. Issue-level object arrays remain in measurements.
- A3 evaluation used the frozen manifest through the new CLI; Wilson + pinned affine-sigmoid, not a fitted transform. Fitting remains optional later offline work.
- `write-gate` / `require-gate --stage 4` not green. Do not claim Stage 4 closed.

## Awaiting human confirmation

- E1: `gates/stage-4/eyeball/E1/ground-truth-review.md` and `processing-review.md` plus the frozen manifest. Confirm 12 mappings/caveats, all-12 eligibility (or name a smaller eligible subset), `BCDA-10700` processors + non-triage, no pre-approval reduction.
- E2: `gates/stage-4/eyeball/E2/proposal-evaluation.md`. Confirm 0.90/0.85 wording and cohort isolation.
- P2 plan-hash amendment vs relocated Stage 5 contract bytes.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Recapture after every candidate-changing commit. Live artifacts currently bind `9bb86a71`.
- Jira now redirects 9 Stage 1 keys to new projects; persist the requested Stage 1 key.
- Sealed `validLedger` wants `comment-processor-ledger/v1`; `validGroundProfile` index 3 wants `pre-roster-processor-evidence/v1`. If write-gate gets past RELOCATED, this contradiction may be next. Do not edit `stageTrust/stage4.mjs`.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage-s4
git log -1 --oneline
node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 4 --approved-by xuyin
```

Diagnose `RELOCATED_ARTIFACT_TREE_INVALID` from `stageTrust/transition.mjs` / `fs.mjs` (symlink, extra tree files vs migration manifest, or Stage 1 source tree). Then recapture if HEAD moves and retry write-gate.
