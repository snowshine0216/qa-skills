# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 4 capsule is written and `require-gate --stage 4` is green. Do **not** start Stage 5. Do **not** run `stage-done` until the user confirms E1/E2 and the P2 plan-hash amendment.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed (pending user E1/E2 + P2 + `stage-done`): **Stage 4 — Real owner research, calibrated proposals, and Stage 5 trust machinery**
  - Milestone: "A real sanitized five-project corpus and body-free raw pre-roster processor ledger lead to a separately approved 12-person roster disposition, post-approval multi-QE `processedBy[]` measurements with explicit complete/unresolved status, separate Jira-derived `currentAssignee`, a frozen evaluation, reconciled overall/per-QE/multi-QE statistics, eligible-only calibrated proposal decisions, isolated metrics/budgets, and tested Stage 5 predecessor/seal commands ready before Stage 5 starts."
  - Stage 4 candidate: `0450e975d1e8538a48e4e637506833a96df83cf3` (tree `9a162953eefb8621bb0aba7cbd10e567bb387db9`).
  - Capsule: written and required. Seal SHA-256 `c163f0219d1bb84cff5a241a7ce5eed0b8412e98c8a6390084b4634199368b15`. Predecessor Stage 3 seal `5e357b823ffee8d0f9d2386f9e7f431c349a0a3927d8225688e447013fbabfdb`. Next contract is Stage 5 A1–A4/E1–E2.
- Next after `stage-done`: **Stage 5 — Sealed-entry closed-defect knowledge synchronization**
- Remaining after that: Stage 6 service/UI/delivery; Stage 7 rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Stage 4 branch: `codex/customer-defect-triage-s4`. Fast-forward only into integration. PR: none yet.

Lane worktrees `qa-skills-s4-a/b/c` still exist and are fully merged. SDD ledger: `.superpowers/sdd/2026-08-09-customer-defect-triage-implementation/progress.md`.

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` still at Stage 3 close. Do not fast-forward until the user confirms E1/E2 + P2 and `stage-done`.
- Stage 4: `codex/customer-defect-triage-s4` local only. No PR.

## Environment & ports

- Node.js `v25.8.1`. Service `0.0.0.0:4319` not running.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Bound Stage 4 evidence is mode `0400`; `gate-capsule/` is `0500`/`0400`. The Stage 4 parent directory is `0700` so the publisher could create the capsule.
- Jira: load `/Users/xuyin/Documents/Repository/qa-skills/.env`. Live research is `--live --read-only`.
- Stage 1 as-of for the bound ledger is the Stage 2 inventory cutoff `2026-08-10T01:33:05.412Z`.

## Done (with evidence)

- [x] `require-gate --stage 3` green (candidate `94fb207a`).
- [x] Tasks 4.1–4.5 implemented, reviewed, merged.
- [x] Live five-project research: 33 issues / 216 comments, Stage 2 inventory identity match. Nine Jira-moved issues keep Stage 1 keys.
- [x] Diagnosed `RELOCATED_ARTIFACT_TREE_INVALID` as Stage 4 extras vs `STAGE2_POST_MIGRATION_FILES`. Fixed without v9: commit `3559a7c8`.
- [x] User approved aligning `validGroundProfile` to persist/cohesion shapes (2026-08-14). Commit `0450e975`: JSONL stays `comment-processor-ledger/v1`; corpus/roster/adjudication/frozen have no second document schema; E1/E2 markdown bind the five file SHA-256s. Focused 3 files / 47 tests green.
- [x] Recaptured persist + A1 25/25 + A2 13/13 + `gate-result.json` at `0450e975`.
- [x] `write-gate --stage 4 --approved-by xuyin` exit 0 (221s) after unlocking `gates/stage-4` to `0700` (`TRANSITION_WRITE_UNSAFE` when the parent was `0500`).
- [x] `require-gate --stage 4` exit 0 (232s). Candidate `0450e975`, seal `c163f021…`, next contract Stage 5.

## Remaining (ordered)

- [ ] Human E1/E2 and roster confirmation (all 12 currently eligible, including `lizhu` manager caveat and `shuanwang` OOO caveat).
- [ ] Resolve P2: plan still expects Stage 5 contract SHA-256 `63d5aa41…`; file is `2fed42417af00c01f2a060d14d33f3b5b3b82695aa906d0be001589974314ed7` after approved relocation `a6bd5b38`. Do not revert the file. Needs a plan-hash amendment before calling Stage 4 closed in the plan checkbox sense.
- [ ] `stage-done` into integration with fast-forward only. Preserve exact Stage 4 commit `0450e975` for Stage 5 entry. A later handoff-only descendant is fine for `require-gate`; Stage 5 must branch from the exact capsule candidate.

## Deviations

- Parallel lanes A/B/C, then serial 4.6.
- Recapture restamped existing corpus/ledger and re-ran persist writers; did not re-hit live Jira after the first live research.
- `validGroundProfile` aligned to persist/cohesion shapes by user approval. Not a v9 amendment.
- Stage 4 parent dir left `0700` after capsule write so later recapture can write; capsule itself is `0500`.
- P2 plan hash is still the relocated contract. Do not edit the Stage 5 contract file.

## Awaiting human confirmation

- E1: `gates/stage-4/eyeball/E1/ground-truth-review.md` and `processing-review.md` plus the frozen manifest. Confirm 12 mappings/caveats, all-12 eligibility (or name a smaller eligible subset), `BCDA-10700` processors + non-triage, no pre-approval reduction.
- E2: `gates/stage-4/eyeball/E2/proposal-evaluation.md`. Confirm 0.90/0.85 wording and cohort isolation.
- P2 plan-hash amendment vs relocated Stage 5 contract bytes.
- `stage-done` / fast-forward into `codex/customer-defect-triage`. Not confirmed.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Stage 5 must start from exact candidate `0450e975`. Do not use a later handoff commit as the Stage 5 parent.
- Jira redirects 9 Stage 1 keys; persist the requested Stage 1 key.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/`.
- `chmod 0500` on `gates/stage-4` itself makes `write-gate` fail `TRANSITION_WRITE_UNSAFE` (cannot mkdir `gate-capsule`). Leave the parent `0700`; lock only the capsule.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage-s4
# After the user confirms E1/E2 and the P2 plan-hash amendment:
#   inspect gates/stage-4/eyeball/E1 and E2
#   then run the stage-done skill (fast-forward only into codex/customer-defect-triage)
#   Stage 5 branch must start at 0450e975d1e8538a48e4e637506833a96df83cf3
```
