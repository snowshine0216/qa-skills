# Handoff — QPO Phase 7 double-generation

## Goal
Stop QPO from generating the plan twice after Phase 7 refuses. Plan: `docs/plans/2026-09-07-qpo-phase7-double-generation.md`. Grounded in BCIN-9123 run `20260907T005828Z-c6dd8937` and `improvement_suggestions.md` items 2, 6, and 7.

## Stage status
- Plan: `docs/plans/2026-09-07-qpo-phase7-double-generation.md`
- Just closed: **Stage 3 — Covering join is a 5b gate; other_payload is not an oracle** (PR #841, squashed into `fix/qpo-phase7-double-generation` as `15954dfa7`)
- Next: Final integration → `main` PR (opened, not merged)
  - Milestone: n/a — this was the last plan stage
- Remaining after that: user merges the integration PR
- Integration branch: `fix/qpo-phase7-double-generation` (worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-07-qpo-double-gen-s1`)

## Branch + PR
- Branch: `fix/qpo-phase7-double-generation`
- Stage 3 PR: https://github.com/xuyin_mstr/qa-skills/pull/841 — merged (squash) as `15954dfa7`
- Stage 2 PR: https://github.com/xuyin_mstr/qa-skills/pull/839 — merged (squash) as `177deaca7`
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/836 — closed as superseded (landed inside #839)
- Version: v0.17.3.22 (`15954dfa7`)
- Final PR: https://github.com/xuyin_mstr/qa-skills/pull/842 — open, targeting `main`, not merged

## Environment & ports
- Worktree: `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-07-qpo-double-gen-s1`
- Node: repo `.nvmrc` (v22.13 floor; this gate used vitest 4.1.10; supported 22.13–22.x or 23.4+)
- Tests: `npx vitest run <paths>` for focused; `npm test` is `./test-all.sh` (~18 min)
- Primary output root: `/Users/xuyin/Documents/Repository/qa-skills/output/` — never a managed clone `output/`
- No app/server. Do not set `CONFLUENCE_BIN` to an absolute path.

## Done (with evidence)
- [x] Stage 1 (landed via #839 squash): 5b `return phase5b` does not print `PHASE_5B_COMPLETE`; throws `Phase5bReviewReturn`; `runSpawnPhase` re-dispatches 5b
- [x] Stage 2 (landed via #839 squash `177deaca7`): unresolved cores cannot reach v5-draft; reopen packet is non-empty
- [x] Stage 3 A1: untyped comparison `{ statement: "can't understand this question, what does it main?" }` → `Save Filter As: appear standalone filter` — `expectedProjection.test.mjs` 7 passed
- [x] Stage 3 A2: joinCoverings still exact on core bytes — `coveringJoin.test.mjs` 8 passed
- [x] Stage 3 A3: 5b accept + missing covering throws `/phase5b clarification covering|no covering/`; no `PHASE_5B_COMPLETE`
- [x] Stage 3 A4: human P0 + P3 Covering `trc_e6f575c3` → `{ ok: true }` and `PHASE_5B_COMPLETE`
- [x] Stage 3 A5: clarification + postValidate — 57 files / 348 tests passed (includes coveringBrief)
- [x] Stage 3 E1: `/Users/xuyin/Documents/Repository/qa-skills/output/verification/qpo-double-generation/s3/covering-vs-p0.md`
- [x] Pre-push core suites: 162 files / 2803 tests passed
- [x] PR #841 squashed into integration as `15954dfa7`

## Remaining (ordered)
- [ ] Merge https://github.com/xuyin_mstr/qa-skills/pull/842 into `main` (opened by `/stage-done`, not merged)
- [ ] Cleanup of this worktree only if the user asks after that PR lands

## Deviations
- Accept-skip is Final Disposition `accept`, not the plan’s “findings-only + 0 overrides”. Reviewers never edit drafts, so skipping all findings-only would skip `return phase5b` rewrites.
- Accept-skip is off when a pending refactor-only repair exists.
- Stage 1 E1 is postValidate + lifecycle + simulated `run.sh`, not a full live `run.sh` 5b→7 walk.
- Stage 1 PR #836 was still open at Stage 2 close. Squash of #839 onto integration included Stage 1; #836 was closed as superseded.
- Unique source-closed auto-append is `sourceClosedCoreProposals`; empty synthesized gaps are never auto-closed (Ticket-03: do not invent the four oracles).
- Open `affected_property` gaps keep the parent slug via `declared_affected_property` so persist does not mint a sibling `trc_*`.
- A cores-only second ingest can drop extras from `decisions.json` (ingest writes the current packet only). Extras then re-ask rather than proceed.
- Stage 3 runValidations check omits `owner` (same as executable-steps). Label is `phase5b clarification covering`.
- Missing `candidate_claims.json` is empty claims / `{ ok: true }`. Invalid JSON is fail-closed.
- `clarificationCoveringContract.mjs` has no mirrored unit-test file; A3/A4 cover it through `postValidatePhase5b`.
- Plan said “instruct” covering pairs. Pre-landing review found that instruct-only stalls 5b because frozen snapshot cannot see `candidate_claims.json`. Live v5-draft now prepends a covering occupancy table of exact renderer bytes (`prependCoveringBrief`).

## Awaiting human confirmation
- none

## Gotchas & landmines
- Parent stays orchestrator. Each stage is one `implementer` slice (TDD). On Grok, inherit this session’s model; do not pick a cheaper one.
- Do not commit the original worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-07-8ae76edc` (`fix/clarification-workbook-choice-lists`).
- Clarification tests rewrite `docs/handoffs/evidence/qpo-clarification/**`. Restore with `git checkout -- docs/handoffs/evidence/qpo-clarification`. Untracked `rounds/<sha>/` dirs also appear; `rm -rf` those.
- `runSpawnPhase.mjs` is exactly 200 lines. `postValidatePhase5b.mjs` is 199 lines.
- `decideReviewTransition` maps `accept` → `advance`. Policy keys on `advance` / `self_loop`.
- Ticket-03 stays: do not auto-invent all four executable-core oracles.
- Do not re-open BCIN-9123. Proof is tests + fixtures.
- Do not invent execution-gate owners.
- Integration PRs to `main` once at the end. This `/stage-done` opens that PR and does not merge it.
- Covering expected is `renderExpected` after dropping untyped extras. Grammar-valid extras still append; the occupancy table copies those exact bytes.

## Next command to run
```
gh pr view 842 --web
```
Inspect https://github.com/xuyin_mstr/qa-skills/pull/842 (integration → `main`, open, not merged). Merge is the user’s call. Worktree stays at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-07-qpo-double-gen-s1` on `fix/qpo-phase7-double-generation`.
