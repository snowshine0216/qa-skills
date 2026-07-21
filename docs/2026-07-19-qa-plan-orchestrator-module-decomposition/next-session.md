# Next session — qa-plan-orchestrator decomposition batches 5–9 + restructure stages 2–5

> **This is the TRACKED copy.** A working copy also exists at the repo root as `HANDOFF.md`, but
> that path is gitignored (`.gitignore:41`) and lives only inside one worktree — it does not survive
> `git clean -fdx` or worktree removal. **Trust this file, `git log`, and `progress.md`.**
>
> **Before starting: check whether restructure stage 1 is on `main` yet.**
> `git show origin/main:skills/qa-plan-orchestrator/scripts/lib/ | head` — if you do not see domain
> directories (`capability/`, `spine/`, …), then [PR #385](https://github.com/xuyin_mstr/qa-skills/pull/385)
> is still open and `main` still has the **flat** layout. Starting batch 5 from `main` in that state
> will conflict hard with #385 across ~470 files. Either merge #385 first, or branch from it.

## Goal

Finish the `qa-plan-orchestrator` production-module decomposition: **every production module ≤ 200
physical lines, every production function ≤ 50 lines**, preserving behavior exactly. Batches 1–4 are
merged; 5–9 remain. Separately, flatten-out the `scripts/lib/` and `scripts/test/` directories, which
now hold 190 and 295 files respectively at a single level.

## Branch + PR

- Branch: `claude/qpo-decomposition-batches-5-9` (off `main` at `edc32a86`)
- Merged already: [PR #380](https://github.com/xuyin_mstr/qa-skills/pull/380) — batches 1–4 +
  Workstream 0, v0.15.42.0
- **This branch: restructure stage 1 only.** Batches 5–9 have NOT been started on it. When picking
  the work back up, decide whether to continue on this branch or cut a fresh one off the merged
  restructure.

## Environment

Node 22+ via nvm, vitest 4.1.10 (pinned exact in three manifests — do not float it, see #374).
No services, no credentials, no network needed. If `node_modules` is missing in a fresh worktree,
`npm install` at the repo root **and** in `skills/qa-plan-orchestrator`,
`skills/qa-plan-gap-miner`, `skills/strategy-knowledge` — a missing install reads as mass test
failure, not a regression.

## Done (with evidence)

- [x] Prerequisite drift-remediation Plan 1 closed — `d549a7d5`; fresh full gate run green
- [x] Six reviewed-plan blockers corrected — `d549a7d5`
- [x] Workstream 0: AST size + dependency ratchet, committed baselines, CLI compatibility oracle
      for all 8 entrypoints — `npm run ratchet:qpo` exits 0; oracle proven to bite by mutation
- [x] Batches 1–4 — `--close-batch batch-1..4` each exit 0
- [x] **36 → 8 modules over 200 lines, 63 → 25 functions over 50**, 125 → 229 files
- [x] Merged to `main` as `edc32a86`; post-merge `npm test` **909 files / 9745 tests, 4/4 gates, exit 0**

## Remaining (ordered)

### 0. Decide the directory restructure sequencing (BLOCKING — see "Open decisions")

`scripts/lib/` has **190** `.mjs` files at one level; `scripts/test/` has **295**. The decomposition
caused most of that growth and batches 5–9 will add roughly 80 more. Doing the restructure **before**
5–9 means new leaves land in the right subdirectory instead of being moved twice.

### 0b. Paths in this document are PRE-restructure for batches 5–8

The violation lists below were captured before stage 1 moved files into domain subdirectories. Most
of the named modules have moved. **Regenerate the live list rather than trusting these paths:**

```bash
for b in 5 6 7 8; do echo "--- batch-$b ---"; node test-support/qpo-ratchet/cli.mjs --close-batch batch-$b; done
```

The five phase-driver entrypoints (`runPhase.mjs`, `refine.mjs`, `runPhase0_5/2_5/4_5.mjs`,
`runPhase5bReconciliation.mjs`, `spawnAgents.mjs`, `normalizeSpawnInput.mjs`,
`objectsManifestEmitter.mjs`) are still at `lib/` root — so batches 6, 7 and 8 are unaffected by the
move. Batch 5's targets did move: `promptBuilders.mjs` and `buildXfAuditorPrompt.mjs` are now under
`lib/promptDrafting/`, `phase4aShards.mjs` and `compressEngine.mjs` under their own domains.

### 1. Batch 5 — prompt construction and phase-4 drafting (9 violations)

```
M lib/promptBuilders.mjs (968)   F buildPhase1ArtifactRequirements (125), buildPhaseTaskText (73),
                                   buildSinglePhaseReviewAgent (61)
M lib/phase4aShards.mjs (501)
M lib/compressEngine.mjs (202)
F lib/buildXfAuditorPrompt.mjs :: buildXfAuditorPrompt (113)
F lib/phaseDescriptions/phase3.mjs :: buildPhase3Description (91)
F lib/phaseDescriptions/phase4b.mjs :: buildPhase4bDescription (56)
```

Organize by agent/phase contract. Each renderer takes explicit data and returns text; file discovery
and state reads stay outside renderers. **Required proof:** prompt snapshots byte-identical, shard
planning deterministic, no builder reads `process.env` directly, duplicate/collision behavior
unchanged.

### 2. Batch 6 — phase drivers (5 violations)

**Batch 6.0 runs first and is non-negotiable.** Extract draft-path resolution out of `runPhase.mjs`
into a leaf (e.g. `draftPathResolver.mjs`) *before* touching `runPhase4_5.mjs`, which today
statically imports `resolvePreviousDraftPath` from the central dispatcher. Include
`findLatestPhaseDraftPath` and tightly-coupled path helpers where cohesion requires. Keep re-exports
from `runPhase.mjs`. Repoint `runPhase4_5.mjs` *and* `featureKeywordBag.mjs`'s dynamic import at the
leaf. Follow the `spineShapeValidator.mjs` + compatibility re-export pattern.

```
M lib/runPhase2_5.mjs (451)   F runPhase2_5 (205)
M lib/runPhase4_5.mjs (338)   F runPhase4_5 (155)
M lib/uxAccessProbe.mjs (252)
```

Preserve the `OrchestratorSpawnSignal` throw/resume protocol exactly. Add characterization tests for
signal propagation **before** moving any catch block.

### 3. Batch 7 — `refine.mjs` (4 violations)

```
M lib/refine.mjs (1018)   F runRefine (260), resolveRefineSpine (90)
F lib/refineUxGate.mjs :: runRefineUxGate (57)
```

Extract in order: baseline parse-lint and no-op decisions → evidence manifest → UX gate orchestration
→ capability-evidence preparation → spine refresh → disposition validation → scenario
transformation/apply → commit/archive transaction → CLI translation.

**Invariants:** parse halt precedes UX and no-op gates; `figma-pending` clears only on capture
arrival; discovery and spawn control-flow signals are never swallowed; failed validation leaves the
baseline untouched; archive and final-rewrite ordering unchanged. Note exit 4 prints to **stderr**
while exits 3 and 5 print to **stdout** — `cliMatrix.refine.test.mjs` pins the stream.

### 4. Batch 8 — `runPhase.mjs` (15 violations, the largest module at 2,900 lines)

```
F runPhase0 (132), runPhase7 (160), runSpawnPhase (93), runPhaseCli (79),
  postValidatePhase5b (97), validateDeepResearchArtifacts (87), postValidatePhase5a (80),
  postValidatePhase6 (78), spawnPhase4aShards (62), spawnPhase1Agents (61),
  postValidatePhase4c (57), runValidations (54), spawnPhase4cAgents (53)
F lib/runPhase5bReconciliation.mjs :: runPhase5bReconciliation (95)
```

Move **one phase service at a time**. `runPhase.mjs` stays the CLI dispatcher and re-export facade
until Batch 9. Phase boundaries must not import the dispatcher back. Each phase extraction needs its
subprocess smoke tests plus the full QPO suite.

### 5. Batch 9 — cleanup

- Remove compatibility facades once all imports are migrated (`rg` proves no consumer, plus a test
  pinning the public replacement).
- Repoint the four modules still importing through the `featureTypeRouting.mjs` facade:
  `decisionContext.mjs`, `routingHalt.mjs`, and any that reappear — `npm run ratchet:qpo` names them.
- Empty the grandfathering baseline; prove zero modules >200 and zero functions >50.
- Prove zero cycles and zero domain→entrypoint reverse imports; the baseline must shrink to empty.
- **Update architecture/developer docs with the final module map** (still outstanding).
- Fix the `cli.mjs` `pruneBaseline` duplicate-`path::name` handling noted in the progress record.

### 6. Final gate

```bash
npm test
npm run ratchet:qpo
for b in 1 2 3 4 5 6 7 8 9; do node test-support/qpo-ratchet/cli.mjs --close-batch batch-$b; done
npm run eval:sibling-retrieval && npm run eval:feature-decision
npm run eval:phase2_5-integration && npm run eval:capability-acquisition
npm run eval:capability-article   # exits 1 BY DESIGN — see contract below
git status --porcelain
```

## Gotchas & landmines

1. **`eval:capability-article` exits 1 by design.** Accept it *only* when all four hold:
   `unsupported_confirmed` **exactly 18**, `misplaced_unconfirmed` **exactly 18**, baseline pin
   **PASS with 0 regressions**, all six other gates PASS. Anything else is a blocker — an extraction
   changed classification behavior. **Never** loosen `benchmarks/capability-article/baseline.json`.

2. **`check` is not the completion gate — `--close-batch <id>` is.** Plain `check` gates only
   *regressions*: a function that shrinks 150 → 62 against a 50-line limit passes it. That trap bit
   Batch 1. After resolving violations, run `--update` (prunes the baseline) then
   `--close-batch <id>`.

3. **A pre-existing `runPhase.mjs` ↔ `refine.mjs` cycle** (closed via `featureKeywordBag.mjs`'s
   dynamic import) spans 8 modules. Extracting code *out of* a cycle member into a new leaf adds that
   leaf to the cycle and the ratchet rejects it. Batch 2 hit this and kept two seams inline. Check
   `--report` before designing a seam. Batches 6.0/7/8 are what finally break the cycle.

4. **Import from a name's physical home, never through a facade.** This defect recurred in three
   consecutive batches; it is now caught automatically, and the automated check found **127**
   instances where manual review had found 7. If the ratchet flags one, repoint the consumer — never
   weaken the facade.

5. **Never update a snapshot to silence drift you cannot explain.** Zero snapshots moved across
   batches 1–4. If one moves, stop and diagnose.

6. **Behavioral defects are recorded, not fixed.** Add to `discovered-defects.md` (D1–D4 format) in
   its own commit. **D1 has since been FIXED on `main`** (PRs #382/#384) via a shared
   `lib/isMainModule.mjs`, with `test-support/tests/mainGuardSymlink.test.mjs` as the recurrence
   gate. D2–D4 remain open.

10. **`test-support/tests/mainGuardSymlink.test.mjs` has a HARDCODED `ENTRY_POINTS` list.** Any
    future file move must update it, or the symlink gate silently stops covering the moved entry
    point. It is not path-discovered. This bit the stage-1 restructure merge.

11. **A merge with `main` can break a moved file's relative import depth.** `main` kept adding
    `isMainModule` imports written for the flat layout (`../../../../lib/…`); a file this branch had
    moved one level deeper needs one more `../`. Conflict resolution that keeps "our" side verbatim
    will not catch it — only running the suite does. After any merge, re-run:
    ```bash
    grep -rln "isMainModule" skills --include='*.mjs' | grep -v node_modules | while read f; do
      spec=$(grep -oE "from '[^']*isMainModule\.mjs'" "$f" | head -1 | sed "s/from '//;s/'//")
      [ -z "$spec" ] && continue
      d=$(dirname "$f"); t=$(cd "$d" && node -e "console.log(require('path').resolve('$spec'))")
      [ -f "$t" ] || echo "BROKEN $f"
    done
    ```

7. **`test-support/qpo-ratchet/ratchet.mjs` is at 199 lines** against the 200 it enforces on itself.
   Split rather than exceed.

8. **Do not run the full root `npm test` inside a subagent loop** — ~4 minutes, and this host
   saturates. Use the QPO suite as the working gate; route subprocess spawns through
   `test-support/spawnResilient.mjs`.

9. **Do not use `git stash`** — there are 26 pre-existing user stashes on this machine.

## Directory restructure — DECIDED, runs BEFORE batches 5–9

**Decisions (2026-07-21):** restructure first; grouping **by domain**; scope **staged, one skill at a
time**, in this order. Each stage is its own branch, PR, and merge — never combine stages.

| Stage | Skill | lib | test | Status |
| --- | --- | ---: | ---: | --- |
| 1 | `qa-plan-orchestrator` | 190 | 295 | **DONE** — `5b2d418e`, `2bae11d6`, `b9c00dcf` |
| 2 | `qa-browser-test` | 76 | 146 | not started |
| 3 | `strategy-knowledge` | 34 | 49 | not started |
| 4 | `defects-analysis` | — | 32 | not started |
| 5 | `qa-summary` | 29 | — | not started |

### Stage 1 result

`lib/` is now **24 domain subdirectories + 9 top-level entrypoints** (was 190 flat). `test/` is 27
subdirectories + 65 top-level. Root `npm test` 906 files / 9745 tests green, ratchet exit 0,
`--close-batch batch-1..4` all exit 0, all five evals held, one snapshot moved as a pure git rename
with zero content diff and zero orphans.

Domains: `artifact capability context cost coveragePreservation eval featureRouting final
fixtureGeneration knowledge layeringContracts notify phaseDescriptions promptDrafting qaPlanGrammar
reviewContracts runtimeSetup scenarioOps sibling spine uxEvidence workflowState xfAudit xmind`.

The full mapping is `docs/2026-07-19-qa-plan-orchestrator-module-decomposition/directory-map.md`.

### Deviation from the approved map (deliberate)

The map proposed a `phaseDrivers/` domain (9 lib / 65 test files). **It was not created.** Those
files stay at `lib/` and `test/` root because:

- `scripts/run.sh:170` invokes `${SCRIPT_DIR}/lib/runPhase.mjs` — that path is the operator contract,
  and defect D1 shows a broken dispatch path fails **silently**, not loudly.
- `test-support/qpo-ratchet/graphAnalysis.mjs`'s `CENTRAL_ENTRYPOINTS` hardcodes these paths.
- Batch 8 decomposes `runPhase.mjs` into ~15 modules that need real domain homes anyway, so
  `phaseDrivers/` would be a parking spot dismantled immediately. Those 65 test files should follow
  the modules Batch 8 creates rather than move twice.

**Revisit this after Batch 8** — that is when the 65 top-level test files get their real homes.

### Stage 1 lesson for stages 2–5

The import-fixer used in stage 1 had a callback-arity bug that appended stray digits to ~600 import
specifiers. It was caught by `node --check` before anything was committed, but only because the check
was run. **For every later stage: after the mechanical move, run `node --check` over every `.mjs` in
the skill and grep for `from '…\.mjs[0-9]'` before committing.** Also scan for NUL bytes
(`tr -cd '\000' | wc -c`) — a previous session shipped tool-authored NUL bytes that made git treat a
source file as binary.

`benchmarks/**` was outside the map's scope but had ~30 files importing moved paths. Include the
skill's `benchmarks/` tree in the grep scope from the start in later stages.

Grouping is **by domain, not by technical layer** — CLAUDE.md is explicit ("group by feature/domain,
not by technical layer"), and the domains are already encoded in the filename prefixes: capability
(30), eval (12), spine (11), run/phase (17), context (8), coverage (7), qaPlan (6), xf (5), final
(5), xmind (3), request (3), cost (3), artifact (3).

### Hard constraints on every stage

1. **CLAUDE.md requires test paths to mirror source paths.** Every `lib/` subdivision is applied
   identically to `test/`, filenames unchanged: `lib/capability/foo.mjs` → `test/capability/foo.test.mjs`.
2. **`test-support/qpo-ratchet/baseline.json` and `assignments.json` are path-keyed.** A move
   invalidates both. Sequence: `git mv` (preserves history) → update imports → regenerate both
   baselines **in the same commit** → prove `--close-batch batch-1..4` still exit 0. The ratchet's
   scope rules are recursive, so no scope change is needed for subdirectories.
3. **Pure moves only.** No file contents change except import specifiers. No renames, no merges, no
   "while I'm here" edits. A behavior change hidden inside a 485-file mechanical diff is unreviewable.
4. Verify with the compatibility oracle: full QPO suite, `ratchet:qpo`, all five evals, and the
   `cliMatrix.*` suites. Zero snapshots may move.

### Finding to resolve during stage 1 — three test files live in `lib/`

`lib/promptBuilders.test.mjs`, `lib/runPhase.test.mjs`, and `lib/spawnAgents.test.mjs` are colocated
with source, which CLAUDE.md forbids. Each has a **same-named but different-content** counterpart in
`test/`:

| File | in `lib/` | in `test/` |
| --- | --- | --- |
| `promptBuilders.test.mjs` | 219 lines, 16 tests | 808 lines, 61 tests |
| `runPhase.test.mjs` | 66 lines, 2 tests | 761 lines, 36 tests |
| `spawnAgents.test.mjs` | 201 lines, 9 tests | 104 lines, 7 tests |

Both copies currently **run** — the vitest config excludes only `node_modules`, so all 27 `lib/`
tests execute and are counted in the suite totals. They are real tests, not dead duplicates.

They cannot simply be moved: the names collide. Resolve by merging each `lib/` file's cases into its
`test/` counterpart, or by moving it under a distinct name in the same domain directory. **Do this as
its own commit, separate from the mechanical move**, and confirm the suite's test count changes by
exactly the expected amount so nothing is silently dropped.

## Reference

- Committed progress record: `docs/2026-07-19-qa-plan-orchestrator-module-decomposition/progress.md`
- Plan: `docs/2026-07-19-qa-plan-orchestrator-module-decomposition/plan.md`
- Defects: `docs/2026-07-19-qa-plan-orchestrator-module-decomposition/discovered-defects.md`
- Backlog entry: `TODOS.md` → "qa-plan-orchestrator module decomposition — batches 5-9 outstanding"

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/orchestrator-decomposition-plan-3b36a5
node test-support/qpo-ratchet/cli.mjs --close-batch batch-5
```
