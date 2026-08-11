# Task 5 report — real frozen phase fixture, normal regression, docs, and E1

## Outcome

The Stage 2 fixture now invokes the production `runPhaseCli` boundary for this
literal fourteen-ID sequence:

`phase0`, `phase0_5`, `phase1`, `phase2`, `phase2_5`, `phase3`, `phase4a`,
`phase4c`, `phase4b`, `phase4_5`, `phase5a`, `phase5b`, `phase6`, `phase7`.

There is no fixture state machine, `TRACE_PIPELINE`, `EVAL_FIXTURES_DIR`, or
Stage 3 campaign dispatcher. Cached files stand in only for agent responses;
the production consumers own every transition and side effect.

## RED evidence

The first new integration assertion failed because the synthetic harness did
not create `coverage_spine.json`:

```text
frozen fixture acceptance > materializes ...
AssertionError: expected false to be true
```

After routing through the real runner, the next RED exposed a production frozen
consumer incompatibility:

```text
Spawn for jira/confluence/github must end in a completed status, got materialized
```

`finalizeFrozenPhase1` was writing `materialized`, but ordinary Phase 1
postvalidation accepts the terminal status `completed`. The production fix now
writes `completed`; frozen provenance remains independently recorded in the
bound manifest/runtime. The existing spawn test was updated first and the real
fixture then advanced through Phase 1.

Subsequent REDs were ordinary corpus validation failures (Phase 4b layering and
EndToEnd rationale, Phase 5a seeded hydration, Phase 6 priority budget, Phase 7
dependency routes, and a stale wiki digest). Each was resolved in fixture data
or fixture preparation without adding a parallel workflow.

## Fixture corpus and exact counts

- 12 hash-bound source files: Jira 2, GitHub 7, Confluence 1, frozen wiki
  context 1, and XF reservoir 1.
- 19 cached response/scaffold artifacts covering Phase 2.5 through Phase 7.
- 14 production stage opens and 14 production stage closes in exact order.
- 59 passing postvalidators: Phase 4a 6, Phase 4c 5, Phase 4b 11, Phase 5a
  14, Phase 5b 7, and Phase 6 16.
- 7 authored scenarios, priority budget 6, one expected non-blocking Phase 6
  budget-band advisory.
- 3 completed frozen Phase 1 source-family records and 0 unsatisfied request
  requirements.
- GitHub catalog: PR-10 only. Exclusion ledger: PR-11 and PR-12 both retain
  their searchable Story route plus captured Defect proof and are excluded as
  mixed story/defect candidates.
- Phase 0 and Phase 7 compute real before/after diffs of the isolated knowledge
  clone (`change_count` 2 and 3 respectively); both use `scope: trial_local`
  and neither is a frozen manifest input. The Phase 7 boundary begins after
  deterministic wiki seeding, so its three additions are solely the production
  finalization, summary, and developer-smoke artifacts collected by the hook.
- 0 live `fetch` calls, 0 `process.exit` calls, 0 `SPAWN_MANIFEST` or `.orch-*`
  receipts.

The Phase 7 fixture pre-renders the exact deterministic final-plan bytes under
the test's fixed clock, seeds a reviewed wiki article/catalog plus
`.compiled_from.json`, removes the preview, and lets real Phase 7 recreate the
same plan. The real post-finalization hook therefore records terminal
`article_already_current`/`skipped` without dispatch.

## Production side effects proved

The test requires the Phase 2.5 spine, Phase 3 ledger, Phase 4c draft, Phase 4.5
audit, risk traceability, Phase 7 final plan, execution contract, objects
manifest, refine-evidence manifest, parity-map resolution, request fulfillment,
terminal wiki hook, and a production-shaped GitHub raw-diff index/patch pair.
The sole eligible patch bytes hash to the catalog's complete-diff digest; the
defect-referencing candidates have no patch bytes. A throwing global
network sentinel and a throwing `process.exit` spy stay installed for the full
run.

The no-frozen regression invokes ordinary `runPhaseCli(['phase2', ...])` and
proves it creates no frozen runtime/provider inventory.

## Verification

```text
npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/frozenFixtureAcceptance.test.mjs
5 passed

npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs
52 passed

npx vitest run skills/qa-plan-orchestrator/scripts/test/phase0 \
  skills/qa-plan-orchestrator/scripts/test/promptDrafting \
  skills/qa-plan-orchestrator/scripts/test/postValidate \
  skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/spawn/runSpawnPhase.test.mjs
627 passed

bats tests/bash/run-sh-help-no-nvm.bats tests/bash/qa-plan-frozen-evidence.bats
13 passed

git diff --check
passed
```

`npm test` was also attempted. The JavaScript gate completed with 4 failed test
files, 11 failed tests, 1,624 passed files, 19,231 passed tests, 1 skipped file,
and 12 skipped tests. The failures were exactly six phase-description snapshot
mismatches, one qpoRatchetCloseBatch subprocess failure, three qpoRatchetGate
failures, and one traceRatchetGate stale-entry failure. Isolation, the complete
161-test Bats gate, and the 13-test cleanup-strays gate passed. These are the
current worktree results; this report does not classify their origin.

## Artifacts and files

- Executable harness: `scripts/test/frozenEvidence/fixtureAcceptance.mjs` plus
  `fixtureCorpus.mjs`, `fixtureKnowledgeDiff.mjs`, `fixtureWikiSeed.mjs`, and
  `frozenFixtureBuilders.mjs`.
- Integration/regression test: `frozenFixtureAcceptance.test.mjs`.
- Corpus and E1 archive:
  `scripts/test/frozenEvidence/fixtures/stage2-acceptance/`.
- Human review handoff: `docs/handoffs/2026-08-08-qpo-frozen-backtest-s2.md`.
- Production seam fix: `scripts/lib/spawn/spawnPhase1.mjs` with its existing
  `runSpawnPhase.test.mjs` coverage.

All new fixture modules are below 200 lines. No live evidence or measured trial
was run.

## Commit

This report is committed with `test(qpo): run frozen fixture through real phases`.

## Fix round 2 — raw-diff evidence and archive accuracy

The stale direct `spawnPhase1.test.mjs` reproduced the production vocabulary
change as RED: it expected `materialized` and received `completed`. The test now
expects the ordinary terminal status and separately seeds/asserts identical
`task.json`/`run.json` frozen provenance, proving completion vocabulary does not
erase the manifest identity.

The fixture RED expected 12 bound sources and received 10. The GitHub family now
includes the ordinary `context/github_raw_diff_BCVE-6124/index.md` and
`PR-10.patch` outputs, bringing the exact corpus to 12 hash-bound sources (Jira
2, GitHub 7, Confluence 1, wiki 1, XF 1). The index maps PR-10 to the only patch;
its 46 bytes hash to
`eb0985ea60a1752daeed71af413aeb1ec0c868cdc0824c66b77e918801260759`,
the eligible catalog row's `diff.sha256`. PR-11 and PR-12 remain exclusion-only
and have no raw patch files. The recaptured production trace contains 353 rows;
`github_raw_diff_capture` is terminal `ok` and records one real patch artifact.

The handoff now attributes the fourteen ordered phase rows to `trace.jsonl`, not
`run.json`. It describes `run.json` only as provenance, spawn, validation, and
request-fulfillment state. Sibling disablement is grounded in the invocation
environment (`FQPO_ENABLE_SIBLING_PLANS: "0"`) plus the absence of a sibling
artifact in the trace.

Fresh fix-round verification:

```text
npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/frozenFixtureAcceptance.test.mjs
5 passed

npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs
52 passed

npx vitest run skills/qa-plan-orchestrator/scripts/test/spawn/spawnPhase1.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/spawn/runSpawnPhase.test.mjs
9 passed

npx vitest run skills/qa-plan-orchestrator/scripts/test/phase0 \
  skills/qa-plan-orchestrator/scripts/test/promptDrafting \
  skills/qa-plan-orchestrator/scripts/test/postValidate \
  skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs
623 passed

bats tests/bash/run-sh-help-no-nvm.bats tests/bash/qa-plan-frozen-evidence.bats
13 passed

npm test
11 failed, 19,231 passed, 12 skipped across Vitest; remaining gates passed
```

Fix round 2 is committed as `test(qpo): complete frozen raw diff evidence`.
