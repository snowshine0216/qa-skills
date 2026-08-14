<!-- Copy to `git rev-parse --show-toplevel` as HANDOFF.md — the worktree's own root when in a
     worktree, never the main repo's root. New session: "continue from HANDOFF.md". -->

# Handoff

## Goal

Recover the live BCIN-9122 pending wiki compile onto the exact run, and close
both reported dashboard cases (BCIN-9016 Phase 6/7 truth and BCIN-9122 wiki).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-13-error-dashboard-wiki-finalization.md`
- Just closed: **Stage 4 — Recover BCIN-9122 and close both reported dashboard cases**
- Next: none — all four stages are closed on `codex/error-dashboard-wiki-finalization`
- Remaining after that: none
- Integration branch: `codex/error-dashboard-wiki-finalization` (worktree kept at `/Users/xuyin/.codex/worktrees/error-dashboard-wiki/qa-skills`)

Stages 1–4 closed (SHAs on this integration line):

| Stage | Branch | SHA |
|---|---|---|
| 1 | `codex/error-dashboard-wiki-finalization-s1` | `8f8ae4768ae755049412a8ec9418120b35032537` |
| 2 | `codex/error-dashboard-wiki-finalization-s2` | `6f9509d1964eb8720568610ffc49b50c46065c83` |
| 3 | `codex/error-dashboard-wiki-finalization-s3` | `9670d99c68d41bff23a7e5e7ba2a4d75931029f2` (follow-up `b3333008ac07d14b389ae9c00b7a4c0c6a6cbb62`) |
| 4 | `codex/error-dashboard-wiki-finalization-s4` | `dcdc94ed97ece993fd6ef0a9d88abbc1a3a45701` (follow-up `7a9fcf3875be968e990f01487c934e22dc9cfbc4`) |

## Branch + PR

- Branch: `codex/error-dashboard-wiki-finalization`
- PR: none yet

## Environment & ports

- Candidate dashboard (this checkout): `http://127.0.0.1:4318` with `--main-root /Users/xuyin/Documents/Repository/qa-skills`
- Existing dashboard on **4317** was left untouched (PID 22161). Do **not** restart 4317 from this task.
- After merge, restart 4317 onto the landed build so the primary viewer matches accepted truth.
- Mutable recovery output lives only under `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9122/runs/20260812T071804Z-4df3b0f7/`
- Compiler input (unchanged): `/Users/xuyin/.codex/worktrees/cb9c/qa-skills/knowledge/raw/qa-plan-orchestrator/BCIN-9122/llm_compile_output.md`

## Done (with evidence)

- [x] Compiler output hash confirmed before mutation — `87645208023b517cf049c5e6ea5a1201f41718d91fab91aaff55c147986a8a12`
- [x] Pending-only Phase 7 resume compiled the wiki, kept `finalized_at=2026-08-12T10:55:24.130Z`, wrote no `qa_plan_final_*.md` archive, and appended Phase 7 open/close + snapshot IO (trace 1445 → 1558)
- [x] Canonical article + run-local snapshot SHA match — `6e7e2c75bbb9d355866ec1a32843af206c92c789f4574e1d9f56b79700d175c7`
  - Article: `knowledge/operational/library-sql-view-save-plan-recovery-BCIN-9122.md`
  - Snapshot: `context/wiki_article_BCIN-9122.md` in the live run dir
- [x] Machine acceptance — `output/verification/error-dashboard-wiki-finalization/acceptance.json` is `{ "ok": true, "failures": [] }` (exit 0)
- [x] A2 rendered artifact curl exit 0 — raw contains `Library SQL View Save Plan Recovery`
- [x] Screenshots (worktree `output/playwright/error-dashboard-wiki-finalization/s4/`, copied next to acceptance.json):
  - `bcin-9016-final.png`
  - `bcin-9122-final.png`
  - `bcin-9122-wiki-article.png`
- [x] Focused vitest — 113 files, 2013 tests, exit 0
- [x] `npm run ratchet:trace` exit 0; `npm run ratchet:qpo` exit 0; `git diff --check` exit 0
- [x] Acceptance unit tests — 12 passed
- [x] Stage 2 test/ratchet follow-up — `phaseDeclaredIo.mjs` is 200 lines; refine/runPhase/frozen wiki tests pass (95 tests)

## Remaining (ordered)

- [ ] Open the integration PR from `codex/error-dashboard-wiki-finalization` (none yet)
- [ ] After merge, restart port 4317 onto the landed build
- [ ] **Operator action:** rotate the exposed Feishu credential (no value recorded here)

## Deviations

- Acceptance tests live at `skills/qa-plan-orchestrator/scripts/test/verification/errorDashboardWikiAcceptance.test.mjs` to match the existing `bcin8194` layout, not colocated under `scripts/verification/`.
- BCIN-9122 Phase 7 dashboard disposition is `paused` (`cost+trace`) with wiki `compiled`. The Stage 4 contract treats closed/paused with wiki done as terminal. Historical Phase 7 had two opens and no close; resume appended a new open+close without rewriting history. Cost `end` was never written because recovery invoked `runPhase.mjs` directly, not `run.sh`.
- Screenshots are clipped to the phase ledger / Phase 7 card / L3 viewer rather than unusable 6MB full-page dumps of the entire live run.
- `7a9fcf38` fixed the workstream ratchet/test fallout from Stage 2 (`phaseDeclaredIo` size, pending-wiki signal, staging rawDir, frozen skip stamp).

## Awaiting human confirmation

- Eyeball E1–E3 screenshots above. BCIN-9016 Phase 6/7 are executed (API: `closed_with_recorded_errors` / `closed_clean`, `lifecycle_source=trace`). BCIN-9122 Phase 7 shows wiki `compiled` and the article viewer renders the recovered title/frontmatter.
- Coverage gap: full `npm test` still fails on `knowledgeOpsOracle.test.mjs` and five `run-sh-node-runtime.bats` helper cases. Both also fail on current `main`.

## Gotchas & landmines

- Do not hand-edit `run.json` or `trace.jsonl` of the live runs.
- Do not restart 4317 until the landed build is the one being served.
- `EVAL_FIXTURES_DIR` must stay unset for a real wiki compile.
- The original compiler output lives in the `cb9c` worktree; a removed worktree would strand a legacy pending path. Stage 2 now stages under `<runDir>/.staging/wiki/`.
- `phaseDeclaredIo.mjs` is 200 lines; Phase 7 outputs live in `phaseDeclaredIo.phase7.mjs`.

## Next command to run

```
# after review: open the integration PR; after merge, restart 4317 onto the landed build
git log --oneline -6 --decorate
```

## Tests run (exact)

```
npx vitest run skills/qa-plan-orchestrator/scripts/test/verification/errorDashboardWikiAcceptance.test.mjs
# EXIT 0 — 12 passed

node skills/qa-plan-orchestrator/scripts/verification/errorDashboardWikiAcceptance.mjs \
  --base-url http://127.0.0.1:4318 \
  --output output/verification/error-dashboard-wiki-finalization/acceptance.json
# EXIT 0 — { "ok": true, "failures": [] }

curl -fsS 'http://127.0.0.1:4318/api/artifact?skill=qa-plan-orchestrator&feature=BCIN-9122&run=20260812T071804Z-4df3b0f7&path=context%2Fwiki_article_BCIN-9122.md&view=rendered' \
  | jq -e '.kind == "markdown" and (.raw | contains("Library SQL View Save Plan Recovery"))'
# EXIT 0

npx vitest run lib/run-trace/tests skills/qa-plan-orchestrator/scripts/test/final skills/qa-plan-orchestrator/scripts/test/cli tools/run-dashboard/tests skills/strategy-knowledge/scripts/test/compile
# EXIT 0 — 113 files, 2013 tests

npm run ratchet:trace
# EXIT 0

npm run ratchet:qpo
# EXIT 0 — after 7a9fcf38

git diff --check
# EXIT 0

npm test
# EXIT 1 — see pre-existing failures below
```

### Remaining `npm test` failures (also fail on current `main`)

- `tools/knowledge-dashboard/test/browser/knowledgeOpsOracle.test.mjs` — knowledge-ops UI oracle, unrelated
- `tests/bash/run-sh-node-runtime.bats` cases 117–119, 122, 123 — local PATH/node-floor helper

Workstream vitest + `ratchet:qpo` are green after `7a9fcf38`. Isolation and cleanup-strays passed.

## Operator action

Rotate the exposed Feishu credential. No credential value is recorded in this handoff, the acceptance JSON, the screenshots, or the compiled article.
