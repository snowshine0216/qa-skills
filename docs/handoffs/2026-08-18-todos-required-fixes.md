# Handoff — Required TODOS fixes

## Goal

Clear the slim required backlog in [`TODOS.md`](../../TODOS.md). Stage 1 (customer-defect-triage
live ops) is implemented. Next session starts Stage 2 (customer-defect-analysis publish).

Plan: [`docs/superpowers/plans/2026-08-18-todos-required-fixes.md`](../superpowers/plans/2026-08-18-todos-required-fixes.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-18-todos-required-fixes.md` (written 2026-08-18 after Stage 1 landed; `/stage-done` could not close Stage 1 because this plan did not exist yet).
- Just closed (code + A1 this turn; no stage PR): **Stage 1 — Customer defect triage live ops**
- Next: **Stage 2 — Customer defect analysis publish**
  - Milestone: "`init`'s printed absolute `--file` path publishes; a failed attach/comment prints Jira `errorMessages`; two `--file`s that share a basename do not collide on the wiki thumbnail."
- Remaining after that: Stages 3–7 as listed in the plan / `TODOS.md`
- Integration branch: `cursor/1b5b2eee` (worktree kept at `/Users/xuyin/.cursor/worktrees/qa-skills/i2m3`)

## Branch + PR

- Branch: `cursor/1b5b2eee`
- PR: none
- Stage 1 lives on the integration branch (no `cursor/1b5b2eee-s1`). Stage 2 should use `cursor/1b5b2eee-s2` if `/stage-done` will be used again.

## Environment & ports

- Live page: http://127.0.0.1:4319/ and http://10.197.104.237:4319/ — `serve-live` on Documents checkout, hour `run-2026-08-18T17-30` at last restart.
- Production output: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` only. Never write this campaign under `~/.qa-skills` or a worktree `output/`.
- launchd: `com.qa-skills.customer-defect-triage.refresh`, `QA_SKILLS_HOME=/Users/xuyin/Documents/Repository/qa-skills`. Timer runs the Application Support *copy* of `refresh-and-serve.sh`, not this worktree's file.
- Stage 1 A1:

```bash
npx vitest run \
  skills/customer-defect-triage/scripts/test/deploy/refresh-hour.test.mjs \
  skills/customer-defect-triage/scripts/test/deploy/refresh-timer.test.mjs \
  skills/customer-defect-triage/scripts/test/deploy/hourProjection.test.mjs \
  skills/customer-defect-triage/scripts/test/view/assign-actions.test.mjs \
  skills/customer-defect-triage/scripts/test/view/page-state.test.mjs \
  skills/customer-defect-triage/scripts/test/view/assign-outcome.test.mjs \
  skills/customer-defect-triage/scripts/test/view/view-refresh.test.mjs
```

## Done (with evidence)

- [x] Slim `TODOS.md` + archive — commit `89b6e8c4e`
- [x] Restart `:4319` on Documents `7592a1e66` (v0.17.1.12) serving `run-2026-08-18T17-30` (no mid-hour ingest rebuild)
- [x] Stage 1 refresh items 2–5 — `hourProjection.mjs`, wrapper fail-loud, latest-hour archive, skip-ingest reuse
- [x] Stage 1 assign items 6–7 — `view-refresh.mjs`, `assign-outcome.mjs`, `assign-submit.mjs`
- [x] A1 this turn — 7 files, 76 passed, vitest 4.1.10, exit 0 (2026-08-18 18:18)

## Remaining (ordered)

- [ ] Stage 2 — accept absolute `--file`; keep Jira `errorMessages` on failed attach/comment; disambiguate colliding attachment basenames
- [ ] Stage 3 — v5 leftover stamp / consume / clear `FQPO_GENERATOR_CLI`
- [ ] Stage 4 — managed-clone node load, copied-run rebase, human-only lock-in, qa-summary `--post` idempotent
- [ ] Stage 5 — wiki compile resume / SPAWN_MANIFEST / Phase 7 cost / retry / skip stamp
- [ ] Stage 6 — triage scheduled-rollout gates (before unattended Stage 7)
- [ ] Stage 7 — QPO forward-only review
- [ ] Install the new `refresh-and-serve.sh` onto the launchd Application Support copy so items 2–3 fire on the timer

## Deviations

- `/stage-done` was invoked without a `### Stage <N>` plan. Merge/PR steps were not run. This plan was written after Stage 1 so later stages can close cleanly.
- Stage 1 did not use a `*-s1` sub-branch or PR.
- Item 1 restarted `serve-live` on the current hour instead of `refresh-and-serve.sh` so mid-hour ingest would not throw before items 4–5 landed.

## Awaiting human confirmation

- E1 (LAN HTTP Assign & comment after hard-refresh on http://10.197.104.237:4319/) — uncaptured; no screenshot this session.
- Coverage map claim "LAN HTTP mint works on live :4319" has no artifact.

## Gotchas & landmines

- Do not confuse this workstream with [`docs/handoffs/2026-08-18-customer-defect-triage.md`](2026-08-18-customer-defect-triage.md) (BCSA processedBy gate — different plan, already past its Stages 1–3).
- launchd does not `git pull`. Wrapper changes in this worktree do not reach `:00`/`:30` until Application Support is recopied.
- `assertSafeFilenames` currently rejects `isAbsolute` — that is the Stage 2 first item; tests in `attach-comment.test.mjs` assert the reject today.
- Keep sealed Stage 4 five-project `EXACT_SOURCE_PROJECTS` and the sealed 12-name roster. Live overlay stays six projects including BCSA.
- Parent stays orchestrator; spawn implementers for code. TDD. Modules ≤ 200 lines.

## Next command to run

```bash
# new session: continue Stage 2 from this handoff
git -C /Users/xuyin/.cursor/worktrees/qa-skills/i2m3 checkout cursor/1b5b2eee
npx vitest run skills/customer-defect-analysis/scripts/test/publish/attach-comment.test.mjs skills/customer-defect-analysis/scripts/test/publish/wiki-comment.test.mjs skills/customer-defect-analysis/scripts/test/publish/attach-and-comment.test.mjs
```
