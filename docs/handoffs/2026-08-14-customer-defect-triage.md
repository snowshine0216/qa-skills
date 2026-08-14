# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

The user approved [Parallel-Lane Acceleration](../superpowers/plans/2026-08-12-customer-defect-triage-acceleration.md) on 2026-08-12.

On resume: read this handoff first. Stage 4 is blocked on a sealed `validGroundProfile` vs persist-document contradiction. Do not start Stage 5. Do not invent a v9 trust amendment.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Just closed: **Stage 3** (unchanged). Capsule candidate `94fb207ace3b1bbe1f9b04cfe1fe2c0303aae2b6`, seal `5e357b823ffee8d0f9d2386f9e7f431c349a0a3927d8225688e447013fbabfdb`.
- In progress: **Stage 4 — Real owner research, calibrated proposals, and Stage 5 trust machinery**
  - Milestone: "A real sanitized five-project corpus and body-free raw pre-roster processor ledger lead to a separately approved 12-person roster disposition, post-approval multi-QE `processedBy[]` measurements with explicit complete/unresolved status, separate Jira-derived `currentAssignee`, a frozen evaluation, reconciled overall/per-QE/multi-QE statistics, eligible-only calibrated proposal decisions, isolated metrics/budgets, and tested Stage 5 predecessor/seal commands ready before Stage 5 starts."
- Remaining after that: Stage 5 closed-knowledge sync; Stage 6 service/UI/delivery; Stage 7 rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`)
- Stage 4 branch: `codex/customer-defect-triage-s4` at `3559a7c8e7744ed8bf4734601602912338328c99` (tree `04b49338151424223a29584144e1e759df3a6b7b`). No Stage 4 PR yet.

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
- [x] Tasks 4.1–4.5 implemented on isolated lanes, reviewed, and merged.
- [x] Stage 4 CLI verbs registered via `stage4/runtime.mjs`.
- [x] Live five-project research: 33 issues / 216 comments, identities match Stage 2 `full-comment-inventory.json`. Nine Jira-moved issues keep Stage 1 keys.
- [x] Diagnosed `RELOCATED_ARTIFACT_TREE_INVALID`: Stage 4 files were extra vs `migration-manifest.sha256` + `STAGE2_POST_MIGRATION_FILES`. No symlink, no hash mismatch, no missing manifest rows. v4–v7 durable-records are governed separately.
- [x] Fixed RELOCATED without a new amendment. v8 `compareHeadMap` does not re-bind successor blobs at descendant HEAD. Commit `3559a7c8` admits `STAGE_4_CONTRACT` evidence + `measurements.json` + Stage 4 `gate-result.json` / `gate-capsule/*`. Focused publisher test RED then GREEN (1/1). `stage-trust.mjs` is 197 lines.
- [x] Recaptured persist writers + A1/A2 vitest + `gate-result.json` onto `3559a7c8` / tree `04b49338`. A1 25/25, A2 13/13. All Stage 4 files mode `0400`.
- [x] `write-gate --stage 4 --approved-by xuyin` at `3559a7c8` no longer hits RELOCATED (241s). Exit 3 `EVIDENCE_PROFILE_INVALID`.
- [x] Per-artifact profile diagnostic: A1–A5 and E1 markdown + E2 pass. E1 indices 2–6 fail `validGroundProfile` schema names.
- [x] Cohesion diagnostic on the same bytes: `validCorpus` / `validLedger` / `validRoster` / adjudication match / frozen exact keys / hash `linked()` all true. Inventory 216/216. `validStage4Cohesion` true. `validStage4Artifacts` false only because E1/E2 markdown omit the five binding SHA-256s (`reviewEvidenceBinds`).

## Remaining (ordered)

- [ ] **AUTONOMY-STOP:** user must approve a targeted `stageTrust/stage4.mjs` `validGroundProfile` alignment. Persist cannot satisfy both checkers: cohesion `fields()` rejects document-level `schemaVersion`, while `validGroundProfile` requires `owner-corpus-manifest` / `pre-roster-processor-evidence` / `final-eligible-roster-approval` / `owner-adjudication-manifest` / `frozen-owner-evaluation-manifest`. Ledger rows already use `comment-processor-ledger/v1` (`validLedger`); profile index 3 wants `pre-roster-processor-evidence/v1`. This is not a v9 amendment (v8 does not re-check this blob at descendant HEAD). Smallest fix: make `validGroundProfile` accept the already-tested cohesion/persist shapes.
- [ ] Persist follow-on (after or with that approval): include the five binding hashes in E1/E2 markdown so `reviewEvidenceBinds` passes. Then restamp/recapture at the new HEAD, rewrite `gate-result.json`, `chmod 0400`, retry `write-gate`.
- [ ] After write-gate is green: `require-gate --stage 4`.
- [ ] Resolve P2: plan still expects Stage 5 contract SHA-256 `63d5aa41…`; file is `2fed4241…` after approved relocation `a6bd5b38`. Do not revert the file. Needs a plan-hash amendment.
- [ ] Human E1/E2 and roster confirmation (all 12 currently eligible, including `lizhu` manager caveat and `shuanwang` OOO caveat).
- [ ] `stage-done` into integration with fast-forward only. Preserve the exact Stage 4 commit for Stage 5 entry.

## Deviations

- Parallel lanes A/B/C per the approved acceleration plan, then serial 4.6.
- Live research hydrates Stage 1 reconciliation keys, pins requested issue keys after Jira moves, and binds `sourceRevision`/`asOfCutoff` from the Stage 2 inventory. Cutoff is inventory `2026-08-10T01:33:05.412Z`.
- Gate persist documents drop extra keys because sealed `fields()` is an exact key set. Issue-level `processedBy[]` measurements live in `adjudication/measurements.json` and are allowlisted but not on `STAGE_4_CONTRACT`.
- Comment-level gate `processedBy` is `[authorAccountId]` or `[]`. Issue-level object arrays remain in measurements.
- Recapture after `3559a7c8` restamped existing corpus/ledger and re-ran persist writers; did not re-hit live Jira.
- `write-gate --stage 4` is not green. Do not claim Stage 4 closed.

## Awaiting human confirmation

- Approve targeted `validGroundProfile` alignment in `skills/customer-defect-triage/scripts/lib/stageTrust/stage4.mjs` (no v9 package). Recommended: accept cohesion/persist shapes — document-level E1 JSON is candidate-bound and body-free without a second schema name; JSONL rows stay `comment-processor-ledger/v1`.
- E1: `gates/stage-4/eyeball/E1/ground-truth-review.md` and `processing-review.md` plus the frozen manifest. Confirm 12 mappings/caveats, all-12 eligibility (or name a smaller eligible subset), `BCDA-10700` processors + non-triage, no pre-approval reduction.
- E2: `gates/stage-4/eyeball/E2/proposal-evaluation.md`. Confirm 0.90/0.85 wording and cohort isolation.
- P2 plan-hash amendment vs relocated Stage 5 contract bytes.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md`.
- Do not mutate sealed v1–v8 bytes or `trust-amendments/v8`.
- Do not squash-merge into `codex/customer-defect-triage`. Fast-forward only.
- Do not treat `run.sh require-gate` as authority. Only `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Recapture after every candidate-changing commit. Live artifacts currently bind `3559a7c8`. A later handoff-only commit makes them stale for write-gate (candidate is current HEAD).
- Jira now redirects 9 Stage 1 keys to new projects; persist the requested Stage 1 key.
- Adding `schemaVersion` to persist corpus/roster/adjudication/frozen would pass `validGroundProfile` and then fail `validStage4Artifacts` `fields()`. Do not try that path.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/`. Evidence files must be mode `0400` (`readBound`).
- `publisher.test.mjs` "shared temp root" case can fail in isolation (`BOUND_ANCESTOR_RACED`); pre-existing, not this change.

## Next command to run

After the user approves the `validGroundProfile` alignment (TDD in `profiles.test.mjs` / `stage4` tests, then persist hash-binding in `stage4/review.mjs`):

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
git checkout codex/customer-defect-triage-s4
git log -1 --oneline
# implement approved stage4.mjs + review hash binding, commit, restamp/recapture, then:
node skills/customer-defect-triage/scripts/stage-trust.mjs write-gate --stage 4 --approved-by xuyin
```

If approval is refused, stop. There is no persist-only path through both sealed checkers.
