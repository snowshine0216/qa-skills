# Stage 2 frozen-evidence backtest — E1 fixture acceptance

This is fixture-only Stage 2 evidence. It does not dispatch a Stage 3 campaign,
retrieve live evidence, generate a QPO plan, or run a measured trial.

## Review artifacts

The fixture archive is under
[`scripts/test/frozenEvidence/fixtures/stage2-acceptance`](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/README.md).
`/fixture-root` is deliberately a synthetic absolute test-root marker, not an operator
path; the acceptance test binds its own absolute path and verifies the committed
source bytes before materialization.

- Provenance: [manifest](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/frozen-evidence-manifest.json), [task](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/task.json), and [run](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/run.json).
- Fourteen ordinary rows: [trace](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/trace.jsonl).
- GitHub lock inputs: [search ledger](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/inputs/github/search-ledger.json), [eligible catalog](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/inputs/github/catalog.json), [exclusion ledger](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/inputs/github/excluded-ledger.json), [raw-diff index](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/inputs/github_raw_diff_BCVE-6124/index.md), and [included patch](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/inputs/github_raw_diff_BCVE-6124/PR-10.patch).
- Generated trial-local knowledge changes: [Phase 0 diff](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/evidence/knowledge_diff_phase0.json) and [Phase 7 diff](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/evidence/knowledge_diff_phase7.json). These are before/after snapshots of the isolated knowledge clone, not manifest inputs. Phase 7's boundary starts after deterministic wiki seeding and isolates the three finalization files collected by the production hook.
- Executable acceptance evidence: [test](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/frozenFixtureAcceptance.test.mjs) and its [fixture-only seam](../../skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtureAcceptance.mjs).

## What a human should inspect

1. Confirm `task.json` and `run.json` carry the same manifest path/digest,
   lane, and trial. `run.json` additionally records six validation-history
   entries (59 validators), completed spawn history, and zero unsatisfied
   request requirements; it does not encode the fourteen phase rows.
2. Confirm the trace has 14 production stage-open/stage-close pairs in exact
   QPO order (including `phase4c`). The `wiki_knowledge_injection: skipped`
   record is the final Phase 7 hook step before the Phase 7 close; ordinary
   trace I/O rows follow that close. The invocation environment records
   `FQPO_ENABLE_SIBLING_PLANS: "0"`, and no sibling-plan artifact is emitted.
3. Confirm the catalog contains only the eligible merged PR, the raw-diff index
   maps PR-10 to `PR-10.patch`, and that patch's digest equals the catalog's
   complete-diff digest. The defect-referencing mixed-key candidates occur only in
   the exclusion ledger and have no patch bytes.
4. Confirm both knowledge diffs have `scope: "trial_local"`, one for Phase 0
   and one for Phase 7.
5. Run the acceptance test. Its malformed-ledger case proves
   `validateFrozenGithubCaptureResponse` rejects Node-invalid search/catalog/
   exclusion data before binding or materialization, while the happy path
   asserts the injected live-network sentinel is untouched.
6. Confirm the archive reports 12 hash-bound source files, 19 cached response
   artifacts, 59 passing Phase 4a–6 validators, zero unsatisfied request
   requirements, and no spawn receipt. The executable run also creates the
   Phase 2.5 spine, Phase 3 ledger, Phase 4c draft, Phase 4.5 audit, risk
   traceability, final plan, execution contract, objects manifest, and refine
   evidence manifest through their production consumers.

The generic operator contract is documented in
[`skills/qa-plan-orchestrator/SKILL.md`](../../skills/qa-plan-orchestrator/SKILL.md):
the exact option, incompatible inputs, immutable provenance, fail-closed
conditions, and unchanged ordinary phase flow.
