# Handoff — QPO requirements clarification

## Goal

Complete the [QPO requirements clarification Wayfinder map](../../.scratch/qpo-requirements-clarification/map.md): produce an approved, implementation-ready design that prevents `qa-plan-orchestrator` from publishing executable authority when requirement semantics are unclear, and carries closure proof into `qa-browser-test` and `qa-wdio-author`.

The map destination is the staged plan: [`docs/plans/2026-09-02-qpo-requirements-clarification.md`](../plans/2026-09-02-qpo-requirements-clarification.md). Implementation is on the integration worktree; the research checkout stays planning-only.

## Stage status

- Plan: `docs/plans/2026-09-02-qpo-requirements-clarification.md`
- Just closed: **Stage 6 — Frozen recall campaign** (PR #815, squashed into `wayfinder/qpo-requirements-clarification` as `017b2a331`)
- Next: none (Stage 6 was last)
- Remaining after that: operator may land the integration branch on `m2021` when they ask
- Integration branch: `wayfinder/qpo-requirements-clarification` (worktree kept at `/Users/xuyin/.codex/worktrees/qpo-clarification/qa-skills`)
- Research worktree (map history only): `/Users/xuyin/.codex/worktrees/72fb/qa-skills`

## Branch + PR

- Research branch: `research/qpo-clarification-insertion-seams` — planning artifacts; do not implement QPO here
- Implementation branch: `wayfinder/qpo-requirements-clarification` at `017b2a331` (`v0.17.3.7`)
- Stage 6 PR: https://github.com/xuyin_mstr/qa-skills/pull/815 — merged (squash)
- Integration → `m2021`: opened at stage close, not merged

## Environment & ports

- Implementation worktree: `/Users/xuyin/.codex/worktrees/qpo-clarification/qa-skills` — `nvm use` (22.13+), `npx vitest`, `npm run eval:clarification`, `CLARIFICATION_RECALL_CORPUS_GATE=1 npm run eval:clarification-recall`
- Research worktree: `/Users/xuyin/.codex/worktrees/72fb/qa-skills` — map/plan/handoff only
- `TEST_SPAWN_OUTPUT_MODE=materialize` for Stages 1–5 pipeline tests; live analysis is load-or-dispatch via `qa-clarification-analyzer`
- Always `cd` into the implementation worktree before running tests

## Done (with evidence)

- [x] Tickets 01–08 resolved; operator authorized Stage 1.
- [x] Stage 1 closed: PR #810 squashed as `648c4a9e7`.
- [x] Stage 2 closed: PR #811 squashed as `6f4164531`.
- [x] Stage 3 closed: PR #812 squashed as `52f394791` (`v0.17.3.4`).
- [x] Stage 4 closed: PR #813 squashed as `c60d3f1e7` (`v0.17.3.5`).
- [x] Stage 5 closed: PR #814 squashed as `7562da32e` (`v0.17.3.6`).
- [x] Stage 6 closed: PR #815 squashed as `017b2a331` (`v0.17.3.7`).
  - A1 `npx vitest run skills/qa-plan-orchestrator/scripts/test/benchmarks/clarificationRecall.test.mjs` — 12 passed, 1 skipped, exit 0 (no env flag; planner path does not name sealed classification)
  - A2 `CLARIFICATION_RECALL_CORPUS_GATE=1 npm run eval:clarification-recall` — ALL GATES PASSED; training BCED-5432 / BCVE-6124 / BCED-5250 recall 1.00 precision 1.00; holdout miss shapes 1.00; holdout overall 1.00 / 1.00 median of 3; canary unscored; contamination 0
  - A3 sealed-token `rg` of `scripts/lib` and `frozen-inputs` — no matches
  - A4 `npm run eval:clarification` — 32 cases, `family_pass_rate` 1.0000
  - Pre-push core suites 161 files / 2793 tests, exit 0
  - E1/E2 confirmed: `docs/handoffs/evidence/qpo-clarification/s6/{report.md,contamination.md}`

## Remaining (ordered)

- [ ] Land `wayfinder/qpo-requirements-clarification` on `m2021` only when the operator asks. Do not merge the integration→base PR unprompted.
- [ ] Commit and PR the tracked map/plan/handoff/CONTEXT.md work on the research branch when convenient. Planning-only.

## Deviations

- Ticket 06 rejected freeze-the-round. Resume recaptures live through the spine and consumes the provided original.
- Stage 2 ingest maps Choice labels to `choice_id` without LibreOffice-calculated column I. Provenance fingerprint includes extras. Truncated `ingest.json` is provenance-only recovery.
- Stage 3 Refine with no outstanding round used to proceed with empty claims when `TEST_SPAWN_OUTPUT_MODE` is unset. Stage 6 load-or-dispatch spawns `qa-clarification-analyzer`; existing Refine tests write `candidate_claims.json` as `[]`.
- After ingest, `keepAskedItems` subtracts accepted/vacated rows so the gate does not rebuild a first-round packet and re-halt 9.
- Recapture authoring routing miss throws `error.code = 5` (restore, no ingest). Refine's assemble-time recapture remains a no-op; halt-5 is later in `runRefine`.
- Stage 4: missing `candidate_claims.json` still publishes a vacuous closed proof (`claims: []`) so existing Phase 7/Refine tests keep promoting. Zero-question with real source-closed properties is a present claims file, not an absent one.
- Stage 5: shared pure gate is QPO `scripts/lib/clarification/consumerGate.mjs` with an explicit `present` boolean (JSON `null` is invalid, not absence). Each consumer has an I/O wrapper.
- Stage 5: `published/closed/` is plan + closure + v2 automation sidecar; no schema-4 execution sidecar. Stamp is proven via `buildV3Manifest`.
- Stage 5: WDIO table fallback is only `closure.fallback` (legacy switch **and** closure absent). Valid modern closure with no automation sidecar packs `SIDECAR_MISSING`. `--legacy-plan` stamps `task.legacy_plan` so `--resume` keeps it.
- Stage 5: WDIO new runs mint `wdio-author-contract/v3`; v1/v2 resume stays on that version.
- Stage 6 enhancement key is **BCED-5250** (Library object description/rename; not timestamp/9016-adjacent).
- Stage 6 holdout trials 2/3 are paraphrased copies of trial 1; median-of-3 still runs.
- Stage 6 contamination walk is `scripts/lib/clarification/` plus planner `inputs/` because case-insensitive `Last Updated` false-positives on generic “source last updated” in `evidenceStaleness.mjs`. E2 `rg` of full `scripts/lib/` is case-sensitive and clean.

## Awaiting human confirmation

- none (Stage 6 E1/E2 confirmed). Feishu/Teams halt delivery and operational budgets remain map fog (not stage-blocking). Overlay un-apply on `--reask-clarification` and unreadable-spine overlay fallback remain P1 followups in `TODOS.md`.

## Gotchas & landmines

- Do not implement QPO on `research/qpo-clarification-insertion-seams`.
- Do not treat `[PROVISIONAL]` scenarios as closure.
- First ingest locks provenance; more answers on a later `--resume` refuse until a successor round / `--reask-clarification`.
- `--reask-clarification` re-opens named ids in `decisions.json` but does not currently un-apply live `out-of-scope` overlay stamps.
- `overlayLiveSpine` returns fallback `{}` for present-but-unreadable `coverage_spine.json` and can mint `{}` when the file is missing.
- Historical plan-quality `QPO_PHASE_ROWS` stays 14; production supersequence is via `campaignOrderPreservedIn`. Dashboard reserved rows are now 15 (`phase_clarification` after 2.5).
- Node SQLite `ExperimentalWarning` on stderr breaks `cliMatrix.*` / isolation-gate tests that assert empty stderr. Pre-push does not run that gate.
- Running `s3Evidence.test.mjs` (pulled in by `npx vitest run skills/qa-plan-orchestrator/scripts/test/clarification`) rewrites tracked Stage 3 evidence; restore with `git checkout -- docs/handoffs/evidence/qpo-clarification/s3/`. Same for `s4Evidence.test.mjs` and `s4/`.
- Browser operator `--legacy-plan` is `run.sh` exporting `QA_CLARIFICATION_LEGACY=1`. Direct `runStage.mjs --legacy-plan` does not set that env; test_plan helpers pin `QA_CLARIFICATION_LEGACY=1`.
- `buildV3Manifest` must not add a null `clarification_sha256` key — that would change every existing v3 `content_hash`.
- Sealed holdout labels live only in `campaigns/recall-v1/sealed/classification.json`. Do not copy them into planner `inputs/` or `scripts/lib/`.
- Unset `TEST_SPAWN_OUTPUT_MODE` with a missing claims file now emits `SPAWN_MANIFEST` for `qa-clarification-analyzer`. An on-disk `[]` file is the explicit no-question signal.
- Parent stays orchestrator. Spawn `implementer` for each bounded code slice. On Grok the child inherits this session's model and thinking effort.

## Next command to run

Do not start a new implementation stage. Land integration on `m2021` only when the operator asks:

```bash
cd /Users/xuyin/.codex/worktrees/qpo-clarification/qa-skills && git status && git log --oneline -8
```

Do not implement QPO on `research/qpo-clarification-insertion-seams`.
