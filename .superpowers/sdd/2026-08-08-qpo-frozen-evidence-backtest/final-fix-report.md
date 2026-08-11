# Stage 2 final fix report

## Outcome

Closed the four final-review integrity findings and the three scoped re-review
findings without adding Stage 3 behavior:

1. Every `--resume` now enters the resume validator. Supplying a manifest on
   resume requires the existing frozen binding, and an ordinary partial run
   cannot be converted or have task/run provenance repaired in place. The
   initial bind path also requires a fresh target, so an externally selected
   existing run cannot bypass this rule by omitting `--resume`.
2. Every production exhaustive Phase 4a shard receives the same frozen
   supplemental-research allowlist and `FROZEN_EVIDENCE_GAP` protocol as the
   standard drafting path. Ordinary exhaustive prompts remain unchanged.
3. GitHub PR membership is derived from exact-search ledger routes plus
   canonical title/body/head/base/commit/Jira-comment metadata. The derived set
   must equal `matchedKeys` before classification; retained Defect/Bug keys can
   no longer be hidden by candidate-authored fields, and every derived key must
   have an authoritative Jira inventory row before the capture can lock.
4. Runtime/provider mode detection now treats missing, malformed, unbound, or
   provenance-mismatched frozen runtime markers as binding-integrity failures
   before Phase 0, Phase 1, capability, prompt, or post-validation code can
   fall through to live behavior. Task/run provenance now binds a canonical
   digest of the complete runtime evidence projection, including `asOf` and
   every family/file selection, so a forged allowlist or traversal target is
   rejected. Runs with neither marker nor provenance remain ordinary and
   return `null`.

The Task 1 report now names both its initial implementation commit and its
review-fix commit explicitly.

## RED evidence

- Resume unit seam: `resumeFrozenEvidence` returned
  `{ resumedFrozenEvidence: false }` for a normal partial run even when an
  expected manifest was supplied.
- Real Bash front door: `--resume --frozen-evidence-manifest` rebound the
  normal run through `--bind`; the new test observed the conversion instead of
  a refusal.
- Exhaustive Phase 4a subprocess seam: both generated shard prompt sidecars
  omitted `Frozen evidence mode`, the materialized source allowlist, and the
  missing-topic gap artifact.
- GitHub hostile catalog: a merged PR whose canonical metadata named `DEF-3`
  passed as generator-visible when its self-declared `matchedKeys` listed only
  `STORY-2`.
- Runtime/provider seams: missing runtime plus persisted frozen provenance
  returned `null`; throwing live sentinels were reached in Phase 0, Phase 1,
  and capability preparation. Malformed and provenance-mismatched markers also
  escaped the binding-integrity vocabulary.
- Scoped re-review bind seam: direct `bindFrozenEvidence` over an existing
  ordinary task/run succeeded, changed both persisted files, and wrote the
  frozen runtime despite the absence of `--resume`.
- Scoped re-review runtime seam: a marker with the bound path/digest/lane/trial
  but forged `asOf` and `families[].target_path = ../../outside.md` resolved as
  frozen because only the shallow identity fields were compared.
- Scoped re-review GitHub seam: an excluded candidate whose canonical metadata
  introduced `UNKNOWN-9` passed validation even though Jira inventory contained
  no authoritative type for that key.

## GREEN evidence

```text
npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs
9 files passed; 61 tests passed

npx vitest run skills/qa-plan-orchestrator/scripts/test/phase0 \
  skills/qa-plan-orchestrator/scripts/test/promptDrafting \
  skills/qa-plan-orchestrator/scripts/test/postValidate \
  skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs
72 files passed; 626 tests passed

bats tests/bash/run-sh-help-no-nvm.bats tests/bash/qa-plan-frozen-evidence.bats
16 tests passed

npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/phaseDescriptions/phaseDescriptions.byteIdentical.test.mjs \
  test-support/tests/qpoRatchetCloseBatch.test.mjs \
  test-support/tests/qpoRatchetGate.test.mjs \
  test-support/tests/traceRatchetGate.test.mjs
4 files passed; 53 tests passed

npm test
Default-parallel Vitest reached 1,627 passed files / 19,248 passed tests but
9 unrelated qa-browser-test fixture copies exceeded their hard 4-second timeout.
The other three repository gates completed green in the same command:
Isolation passed; Bats 164 passed; cleanup-strays 13 passed.

npx vitest run \
  skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs \
  skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs
2 files passed; 9 tests passed

npm run test:vitest -- --maxWorkers=4
Vitest: 1,629 passed files, 19,257 passed tests, 1 skipped file, 12 skipped tests

Cleanup-strays: 13 passed

node --check (all changed production JavaScript), bash -n run.sh,
and git diff --check: passed
```

The Stage 2 archived fixture was hash-refreshed for its stricter canonical
GitHub metadata and now records the full runtime-projection provenance digest.
It still runs the literal fourteen production phase IDs, materializes twelve
bound sources, exposes only PR-10 and its complete patch, excludes PR-11/PR-12,
and performs no live call.

## Commit

This report is included in the single cohesive commit
`fix(qpo): close frozen evidence integrity gaps`.

## Concerns

None blocking. The stronger GitHub and runtime-provenance contracts deliberately
invalidate legacy captures that lack canonical PR metadata, authoritative Jira
inventory rows, or the new full-projection runtime digest; those captures must
be rebound/recaptured rather than grandfathered into an input lock.

The repository's default-parallel Vitest invocation can saturate the temporary
filesystem enough for unrelated qa-browser-test fixture copies to exceed their
hard 4-second subprocess timeout. Both affected files passed isolated (9/9),
and the complete 19,257-test denominator passed with four workers; no timeout
involved a Stage 2 file or code path.
