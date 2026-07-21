# Module decomposition — progress record

**Branch:** `claude/orchestrator-decomposition-plan-3b36a5`
**Worktree:** `.claude/worktrees/orchestrator-decomposition-plan-3b36a5`
**Nothing pushed, nothing merged.**

This file is the authoritative, committed progress record. A scratch copy lives at
`.superpowers/sdd/progress.md` but that path is gitignored — trust this file and `git log`.

## Measured progress

| | Files | Modules > 200 lines | Functions > 50 lines |
| --- | ---: | ---: | ---: |
| Start (2026-07-21) | 125 | 36 | 63 |
| After Batch 2 | 154 | 19 | 51 |
| After Batch 3 | 204 | **13** | **30** |

Batches closed: **1, 2, 3**. Outstanding: **4, 5, 6, 7, 8, 9**.

Regenerate at any time:

```bash
node test-support/qpo-ratchet/cli.mjs                 # regression gate
node test-support/qpo-ratchet/cli.mjs --close-batch batch-N   # absolute gate for one batch
node test-support/qpo-ratchet/cli.mjs --report        # full inventory as JSON
```

## Prerequisite — drift-remediation Plan 1 is CLOSED

Marked `Completed` in `d549a7d5` after a fresh full gate run. Its blocker (nondeterministic
`qa-plan-gap-miner` subprocess failures under root `npm test`) was resolved on 2026-07-20 by the
vitest `4.1.10` pin (#374) and confirmed green here. Post-closure `git status --porcelain` was empty.

## Plan corrections applied before implementation (`d549a7d5`)

1. **`eval:capability-article` regression contract** replaced the unsatisfiable "all evaluations
   pass" language in **both** plans. It exits 1 by design; that is accepted **only** when
   `unsupported_confirmed` is exactly 18, `misplaced_unconfirmed` is exactly 18, the baseline pin
   reports PASS with zero regressions, and all six expected-green gates pass. Anything else is a
   blocker. `benchmarks/capability-article/baseline.json` is never to be loosened.
2. **Dependency protection moved from Batch 9 into Workstream 0.3** as an AST import-graph ratchet
   run after every extraction.
3. **Batch 6.0 added:** extract draft-path resolution out of `runPhase.mjs` into a leaf **before**
   decomposing `runPhase4_5.mjs`, which today statically imports `resolvePreviousDraftPath` from the
   central dispatcher.
4. **Batch acceptance tightened:** a batch cannot close while an assigned violation is noncompliant;
   moving a violation requires a machine-readable reassignment naming the receiving batch in the
   same commit. No prose escape hatch.
5. **Size-checker contract tightened** to a real JavaScript AST with an explicit RED-test list and
   fail-closed behavior on a parse error in an in-scope production file.

## Workstream 0 — the ratchet and the compatibility oracle

`test-support/qpo-ratchet/` (`npm run ratchet:qpo`), built test-first, 202 tests:

- **Size:** acorn-based AST measurement. `acorn@8.17.0` added as an explicit root devDependency via
  the required `ctx7` documentation flow — not a transitive parser.
- **Dependencies:** import graph covering static imports, re-exports, and relative dynamic imports;
  Tarjan SCC cycle detection; domain-to-entrypoint reverse-dependency detection.
- **Committed baselines:** `baseline.json` (shrinks only) and `assignments.json` (every violation →
  exactly one batch).
- **Modes:** `check` (regressions), `--update` (prunes resolved entries, **refuses** to absorb a
  regression), `--close-batch <id>` (absolute limits for one batch), `--report`, `--help`.

Verified live: exit 1 on a regression, `--update` refused and left the baseline byte-identical,
exit 2 on an unknown flag, exit 0 on a clean tree.

**Compatibility oracle:** 8 `scripts/test/cliMatrix.*.test.mjs` suites pinning exit codes,
structured markers, marker **order**, and which **stream** each marker uses, for `runPhase.mjs`,
`refine.mjs`, `runPhase2_5.mjs`, `runPhase4_5.mjs`, `run-eval-orchestrator.mjs`,
`canary-capability-fetch.mjs`, `generateFixture.mjs`, `costTrackerHook.mjs`. `runPhase4_5.mjs`
received its first-ever subprocess coverage. Proven to bite: patching a `SPAWN_MANIFEST` emission
from stdout to stderr turned the relevant tests RED, and reverting turned them GREEN.

### Review findings fixed in Workstream 0

The ratchet review found 2 Critical / 3 Important, all fixed in `038ddd94`:

- **C1** duplicate `path::name` function keys collapsed in a `Map`, hiding a 55 → 199-line growth.
- **C2** `findCycles` enumerated every elementary cycle and OOM-crashed (`n=24, outdeg=3` killed the
  process). Replaced with Tarjan SCC — 6 elementary cycles collapse to 1 canonical SCC over the
  **same 8 modules**; no module dropped out of the cycle set.
- **I3** `unresolvableDynamic` was measured but ungated, so rewriting `await import('./runPhase.mjs')`
  as `const p = './runPhase.mjs'; await import(p)` deleted a real edge and let `--update` prune the
  resulting "resolved" cycle permanently.
- **I4** a `?query`/`#hash` suffix silently dropped an edge.
- **I5** the failure-report text was never asserted.

Also removed two tool-authored NUL bytes in `importGraph.mjs` that made git treat it as binary.

The oracle review found 4 Important, all fixed in `abaa66b6`: a stream-blind marker helper used at
six unprotected sites; a source-pin test that went vacuous under the exact mutation it targeted; a
canary test whose offline guarantee rested on a host accident (`delete QA_SKILLS_HOME` fell back to
`~/.qa-skills/.env`, safe here only because that file has a trailing-space typo in its name); and a
missing directory-symlink case.

## Batch 1 — leaf modules (CLOSED, reviewed)

Ten modules. `--close-batch batch-1` exits 0.

`parityMapStore` 246→184 · `evalFixtures` 238→190 · `featureTypeRouting` 236→137 ·
`capabilityDraftPersistHelpers` 219→142 · `costTrackerHook` 203→164 · `artifactLookup` 213→121 ·
`buildQaPlanFeishuCard` 239→130 · `finalPlanSummary` 230→72 · `xmindmarkConverter` 204→71 ·
`phaseDescriptions/phase4a` 222→77.

**Review: 0 Critical.** The reviewer independently re-proved byte-identity well beyond the
implementer's claim — phase4a across 3,780 argument combinations, xmindmark across 8,842 fuzz cases,
pure surfaces across 1,723 cases, artifact writers across 60 cases: **zero mismatches**. Export
surfaces diffed programmatically, 10/10 clean. `costTrackerHook` survived 52 real subprocess
invocations with zero non-zero exits. No snapshot, golden, or fixture file changed.

Fixed in `14626f95`: two new leaves (`parityShardSchema.mjs`, `parityMapStore.mjs`) imported names
through the `featureTypeRouting.mjs` **facade** rather than their physical home
`referenceHashing.mjs` — latent breakage for Batch 9. Proved by deleting the facade names and
showing both still resolve. An acorn AST sweep audited all 22 touched modules; the rest are clean.
Also restored a `finalPlanSummary` side-effect ordering that the extraction had inverted.

## Batch 2 — capability-evidence domain (CLOSED, review outstanding)

`--close-batch batch-2` exits 0. 24 new leaf modules across both halves.

`capabilityFetchRunner` 555→147 · `capabilityHttpFetch` 352→199 · `capabilityFetchHelpers` 222→137 ·
`canary-capability-fetch` 218→145 · `ensureCapabilityEvidence` 456→193 · `capabilityDiscovery`
345→191 · `capabilityDraftPersist` 298→106 · `capabilityPromptExcerpts` function 58→~20.

Trust boundary (ADR 0025) re-verified: the runner remains the sole writer and hasher of grounding
bytes, and Tavily stays excluded from `GROUNDING_TOOLS`. `eval:capability-article` held its
four-condition contract exactly (18 / 18 / 0 regressions / six gates PASS).

**Batch 2 has NOT been code-reviewed yet.** That review is the next required step.

### Constraint discovered in Batch 2 — read before touching these files

`capabilityDiscovery.mjs` sits inside the **pre-existing** `runPhase.mjs` ↔ `refine.mjs` cycle,
closed via `featureKeywordBag.mjs`'s dynamic import of `runPhase.mjs`. Extracting its scorer into a
new leaf would add a member to that cycle, which the ratchet correctly rejects. Batch 2 therefore
kept the scorer and the discovery-halt-or-fetch decision inline and trimmed comments instead.

**Those seams become available only after Batch 6.0 / 7 / 8 break the cycle.** Anything touching
`featureKeywordBag.mjs`, `capabilityDiscovery.mjs`, `runPhase*.mjs`, `refine.mjs`, or
`buildXfAuditorInputs.mjs` must check this cycle first.

## Batch 3 — spine and validation contracts (CLOSED, review outstanding)

`--close-batch batch-3` exits 0. Split by the contract each validator enforces, never by helper type.

**3A** (`525546fd`..`f8ba6c2f`, 9 commits): `contextRules` 483→43 facade + 7 leaves ·
`spineCompletenessContract` 335→115 + 3 leaves · `sibling/ranker` 324→149 + 2 leaves ·
`spineResolverInputs` 323→173 + 3 leaves · `finalizeSpineContract` 206→177 + 1 leaf ·
`sibling/hydrate` 81 + 1 leaf · `coverageLedger` 167 · `spineCoverageValidator` 174 ·
`preRequisitesValidator` 76. No snapshot moved, no defects, no seam blocked by the cycle.

**3B** (`cd1665d0`..`505ecf9f`, 25 commits): **`qaPlanValidators.mjs` 2,704 → 94 lines**, now a pure
re-export facade with all 42 original public exports verified intact via an `Object.keys` diff.
Two near-misses were caught by RED tests during extraction (a wrongly-assumed-contiguous range and a
missed interstitial constant) and fixed before committing — no drift landed in any commit.

QPO suite after Batch 3: **364 files / 3688 tests** passing. All three evals exit 0.

**Batch 3 has NOT been code-reviewed yet**, and neither has Batch 2. Both reviews are outstanding.

## Known work for Batch 9

These still import through the `featureTypeRouting.mjs` facade and must be repointed to
`referenceHashing.mjs` before it can be dropped: `capabilityDiscovery.mjs`,
`capabilityDraftPersist.mjs`, `decisionContext.mjs`, `routingHalt.mjs`. Separately,
`artifactLookup.mjs` reaches `lib/json-io.mjs` through `workflowState.mjs`'s `fileExists`/`readJson`
facade — that one predates this plan, and `workflowState.mjs` belongs to Batch 4.

Also revisit: `cli.mjs`'s `pruneBaseline` does not handle duplicate `path::name` function entries as
robustly as `diffSized` does (harmless today, fails loud rather than silent).

## Process notes for every remaining batch

- After resolving violations a batch **must** run `--update` to prune the baseline, then
  `--close-batch <id>` to prove absolute compliance. Plain `check` gates only regressions and will
  pass a function that shrank from 150 to 62 lines while the limit is 50 — that trap bit Batch 1.
- Import from a name's **physical home**, never through a compatibility facade.
- Facades stay until Batch 9.
- Record behavioral defects in `discovered-defects.md`, unfixed, in their own commit.

## Discovered defects

Four recorded unfixed in `discovered-defects.md`. **D1 is the significant one:** every
`import.meta.url` main guard silently no-ops when invoked through a symlink (file *or* directory),
exiting 0 with no output. `run.sh:4` uses logical `pwd`, which preserves symlink spelling, and feeds
it to `PHASE_BIN` at `:170` — so a symlinked skill install would make **every phase a silent,
success-reporting no-op**.
