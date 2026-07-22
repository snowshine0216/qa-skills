# Next session — restructure stages 2–5 (QPO decomposition is DONE)

> **This is the TRACKED, authoritative handoff.** A working copy may also sit at the repo root as
> `HANDOFF.md`, but that path is gitignored (`.gitignore:41`) and lives inside one worktree only —
> it does not survive `git clean -fdx` or worktree removal. Trust **this file**, `git log`, and
> `progress.md`. Above all trust the ratchet: it is executable, the prose is not.

**Last updated:** 2026-07-22, after batches 5–9 completed on branch `claude/qpo-batches-5-9`
(HEAD `92a224e0`, **not yet pushed/merged** at time of writing — check `git log origin/main` before
trusting this line).

## The decomposition is COMPLETE — read this first

All nine batches are closed and the final whole-branch review returned READY TO MERGE (0 Critical,
0 Important). Verified at `92a224e0`: **0 modules >200 lines, 0 functions >50 lines**, import cycles
**empty** (from an 8-module SCC), domain→entrypoint reverse deps **0** (from 5), the ratchet baseline
fully empty and still biting, `--close-batch batch-1..9` all exit 0, QPO suite **438 files / 4078
tests** passing, and all five eval gates pass (capability-article exits 1 by design with
18/18/0-regressions/6-gates-PASS). `runPhase.mjs` went 2848 → 55 lines and remains the CLI operator
contract.

**The only outstanding QPO work is documentation/deferred, all Minor and shippable** — see
`progress.md`'s "FINAL WHOLE-BRANCH REVIEW" section and `discovered-defects.md` D5/D6/D7. D5
(`check:fixtures` permanently red since the stage-1 restructure) is the one worth doing next inside
QPO: regenerate `benchmarks/qa-plan-v2/.fixture-baseline.json` in its own reviewed commit, THEN wire
`check:fixtures` into the documented gate.

## Start here (restructure stages 2–5)

Branch each stage from `main` (after the batches-5-9 PR merges). One skill per stage, its own branch
and PR, never combined.

```bash
git fetch origin && git checkout -b <your-branch> origin/main
npm install                                   # root
for d in qa-plan-orchestrator qa-plan-gap-miner strategy-knowledge; do (cd skills/$d && npm install); done
```

**A missing `npm install` reads as mass test failure, not a regression.** If hundreds of tests fail
in a fresh worktree, check `node_modules` before believing anything is broken. (Note:
`skills/strategy-knowledge` has NO committed `package-lock.json` although its siblings do — running
`npm install` there generates an untracked one. Worth committing that lock in a standalone chore, but
it is unrelated to any decomposition/restructure work.)

Node 22+ via nvm; vitest pinned **exact** `4.1.10` in three manifests — do not float it (issue #374).

## Where things stand

| | Files | Modules >200 | Functions >50 | Cycles | Reverse deps |
|---|---:|---:|---:|---:|---:|
| Start (2026-07-21) | 125 | 36 | 63 | 1 SCC (8 mods) | 5 |
| Batches 5–9 done (2026-07-22) | 313 | **0** | **0** | **0** | **0** |

- **Batches 1–4: closed** (`--close-batch batch-1..4` all exit 0). PR #380, v0.15.42.0.
- **Batches 5–9: DONE** on `claude/qpo-batches-5-9` (HEAD `92a224e0`). Not yet pushed/merged.
- **Restructure stage 1 (`qa-plan-orchestrator`): done.** PR #385. `scripts/lib/` is now 30 domain
  directories + 9 entrypoints (batches 5–8 added `spawn/`, `postValidate/`, `phase0/`, `final/`,
  `cli/`, `refine/` and more); `scripts/test/` mirrors it. See `docs/.../final-module-map.md`.
- **Restructure stages 2–5: outstanding** — `qa-browser-test` (76 lib / 146 test),
  `strategy-knowledge` (34/49), `defects-analysis` (32 test), `qa-summary` (29 lib). One skill per
  stage, its own branch and PR, never combined.

## Never trust a path in this document — regenerate

```bash
for b in 5 6 7 8 9; do echo "--- batch-$b ---"; node test-support/qpo-ratchet/cli.mjs --close-batch batch-$b; done
node test-support/qpo-ratchet/cli.mjs --report     # full inventory as JSON
```

Live list as of 2026-07-21 (post-restructure paths):

### Batch 5 — prompt construction and phase-4 drafting (9)
```
M lib/promptDrafting/promptBuilders.mjs (968)  F buildPhase1ArtifactRequirements (125),
                                                 buildPhaseTaskText (73), buildSinglePhaseReviewAgent (61)
M lib/promptDrafting/phase4aShards.mjs (501)
M lib/promptDrafting/compressEngine.mjs (202)
F lib/xfAudit/buildXfAuditorPrompt.mjs :: buildXfAuditorPrompt (113)
F lib/phaseDescriptions/phase3.mjs :: buildPhase3Description (91)
F lib/phaseDescriptions/phase4b.mjs :: buildPhase4bDescription (56)
```
Organize by agent/phase contract. Each renderer takes explicit data and returns text; file discovery
and state reads stay outside renderers. **Required proof:** prompt snapshots byte-identical, shard
planning deterministic, no builder reads `process.env` directly, duplicate/collision behavior
unchanged.

### Batch 6 — phase drivers (5)
```
M lib/runPhase2_5.mjs (451)          F runPhase2_5 (205)
M lib/runPhase4_5.mjs (338)          F runPhase4_5 (155)
M lib/uxEvidence/uxAccessProbe.mjs (252)
```
**Batch 6.0 runs first and is non-negotiable.** Extract draft-path resolution out of `runPhase.mjs`
into a leaf *before* touching `runPhase4_5.mjs`, which statically imports `resolvePreviousDraftPath`
from the central dispatcher. Include `findLatestPhaseDraftPath` and tightly-coupled path helpers
where cohesion requires. Keep re-exports from `runPhase.mjs`. Repoint `runPhase4_5.mjs` **and**
`featureKeywordBag.mjs`'s dynamic import at the leaf. Follow the `spineShapeValidator.mjs` +
compatibility re-export pattern. This is also what starts breaking the cycle in gotcha 3.

Preserve the `OrchestratorSpawnSignal` throw/resume protocol exactly. Add characterization tests for
signal propagation **before** moving any catch block.

### Batch 7 — `refine.mjs` (4)
```
M lib/refine.mjs (1018)   F runRefine (260), resolveRefineSpine (90)
F lib/uxEvidence/refineUxGate.mjs :: runRefineUxGate (57)
```
Extract in order: baseline parse-lint and no-op decisions → evidence manifest → UX gate orchestration
→ capability-evidence preparation → spine refresh → disposition validation → scenario
transformation/apply → commit/archive transaction → CLI translation.

**Invariants:** parse halt precedes UX and no-op gates; `figma-pending` clears only on capture
arrival; discovery and spawn control-flow signals are never swallowed; failed validation leaves the
baseline untouched; archive and final-rewrite ordering unchanged. Exit 4 prints to **stderr** while
exits 3 and 5 print to **stdout** — `cliMatrix.refine.test.mjs` pins the stream, not just the text.

### Batch 8 — `runPhase.mjs` (15, largest module at 2,901 lines)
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

### Batch 9 — cleanup
- Remove compatibility facades once all imports are migrated (`rg` proves no consumer, plus a test
  pinning the public replacement).
- Empty the grandfathering baseline; prove zero modules >200 and zero functions >50.
- Prove zero cycles and zero domain→entrypoint reverse imports.
- **Update architecture/developer docs with the final module map** (still outstanding).
- Fix `cli.mjs`'s `pruneBaseline` duplicate-`path::name` handling (see `progress.md`).
- Revisit the `phaseDrivers/` grouping deferred in stage 1 (see "Restructure stages 2–5").

## Final gate

```bash
npm test
npm run ratchet:qpo
for b in 1 2 3 4 5 6 7 8 9; do node test-support/qpo-ratchet/cli.mjs --close-batch batch-$b; done
npm run eval:sibling-retrieval && npm run eval:feature-decision
npm run eval:phase2_5-integration && npm run eval:capability-acquisition
npm run eval:capability-article    # exits 1 BY DESIGN — see gotcha 1
npm run test:isolation
git status --porcelain
```

## Gotchas & landmines

1. **`eval:capability-article` exits 1 by design.** Accept it *only* when all four hold:
   `unsupported_confirmed` **exactly 18**, `misplaced_unconfirmed` **exactly 18**, baseline pin
   **PASS with 0 regressions**, all six other gates PASS. Anything else is a blocker — an extraction
   changed classification behavior. **Never** loosen `skills/qa-plan-orchestrator/benchmarks/capability-article/baseline.json`.

2. **`check` is not the completion gate — `--close-batch <id>` is.** Plain `check` gates only
   *regressions*: a function that shrinks 150 → 62 against a 50-line limit passes it. That trap bit
   Batch 1. After resolving violations run `--update` (prunes the baseline) then `--close-batch <id>`.

3. **A pre-existing `runPhase.mjs` ↔ `refine.mjs` cycle** (closed via `featureKeywordBag.mjs`'s
   dynamic import) spans 8 modules. Extracting code *out of* a cycle member into a new leaf adds that
   leaf to the cycle and the ratchet rejects it. Batch 2 hit this and had to keep two seams inline.
   Check `--report` before designing a seam. Batches 6.0/7/8 are what finally break it.

4. **Import from a name's physical home, never through a facade.** This recurred in three
   consecutive batches; it is now caught automatically, and the automated check found **127**
   instances where manual review had found 7. If the ratchet flags one, repoint the consumer — never
   weaken the facade. Facades stay until Batch 9.

5. **Never update a snapshot to silence drift you cannot explain.** Zero snapshots moved across
   batches 1–4. If one moves, stop and diagnose.

6. **Behavioral defects are recorded, not fixed.** Add to `discovered-defects.md` in its own commit.
   **D1 is FIXED** on `main` (PRs #382/#384, shared repo-root `lib/isMainModule.mjs`). **D2–D4 remain open.**

7. **`test-support/qpo-ratchet/ratchet.mjs` is at 199 lines** against the 200 it enforces on itself.
   Split rather than exceed.

8. **Don't run the full root `npm test` inside a subagent loop** — ~4 minutes, and this host
   saturates. Use the QPO suite as the working gate. Route subprocess spawns through
   `test-support/spawnResilient.mjs`; size vitest timeouts as `spawns × 2 × perSpawnTimeout`.

9. **Do not use `git stash`** — there are 26 pre-existing user stashes on this machine.

10. **`test-support/tests/mainGuardSymlink.test.mjs` has a HARDCODED `ENTRY_POINTS` list.** Any file
    move must update it, or the symlink gate silently stops covering the moved entry point. It is not
    path-discovered. This bit the stage-1 merge.

11. **A merge with `main` can break a moved file's relative import depth.** `main` kept adding
    `isMainModule` imports written for the flat layout; a file moved one level deeper needs one more
    `../`. Conflict resolution that keeps "our" side verbatim will not catch it — only the suite
    does. After **any** merge:
    ```bash
    grep -rln "isMainModule" skills --include='*.mjs' | grep -v node_modules | while read f; do
      spec=$(grep -oE "from '[^']*isMainModule\.mjs'" "$f" | head -1 | sed "s/from '//;s/'//")
      [ -z "$spec" ] && continue
      d=$(dirname "$f"); t=$(cd "$d" && node -e "console.log(require('path').resolve('$spec'))")
      [ -f "$t" ] || echo "BROKEN $f"
    done
    ```

12. **`VERSION` is the release authority — `package.json`'s `version` is NOT.** It sits at
    `0.15.7.0` deliberately and release commits never touch it. A release commit touches exactly
    `CHANGELOG.md`, `TODOS.md`, `VERSION`. The third component is the release counter
    (0.15.44 → 0.15.45). The CHANGELOG house style is long-form prose explaining *why*, not bullets.

13. **A broken `${SCRIPT_DIR}/…/*.mjs` path in `run.sh` or `generate-fixture.sh` is a SILENT
    no-op**, not an error (this was defect D1's mechanism). After any move, verify every shell and
    `package.json` entrypoint still resolves.

## How to verify — the techniques that actually caught bugs

Every real defect on this project was found by **executing**, never by reading. Reuse these:

- **Differential fuzz against the pre-batch tree.** Import old and new side by side; compare
  serialized return values *and* thrown error class + message over thousands of generated inputs.
  This proved byte-identity across 431,724 cases on the validator surface and 8,842 on the XMind
  converter. Highest-value check for any pure-function extraction.
- **Run the PRE-batch test suite, unmodified, against POST-batch code.** Catches what fuzz cannot
  reach (async, I/O, subprocess). Used at every review round.
- **Mutation testing to prove a test can fail.** Patch the behavior the test claims to pin, confirm
  RED, revert, confirm GREEN. This is how the compatibility oracle was shown to actually bite (a
  `SPAWN_MANIFEST` moved stdout→stderr) and how a vacuous source-pin test was exposed.
- **Corruption sweep after any bulk edit:** `node --check` over every `.mjs`, a grep for
  `from '…\.mjs[0-9]'`, and a NUL-byte scan (`tr -cd '\000' | wc -c`). An import-fixer bug appended
  digits to ~600 specifiers during stage 1, and an earlier session shipped NUL bytes that made git
  treat source as binary.

## Review discipline — do not skip it

Reviews here were not ceremonial. They found **2 Critical** in the ratchet itself (duplicate function
keys hiding a 55→199-line growth; `findCycles` OOM-crashing), **4 Important** in the compatibility
oracle, and — at pre-landing, after everything else was green — a **real regression the refactor had
introduced**: fixture-staleness detection had silently lost most of its coverage because three of the
six files it hashes had been hollowed into facades.

Request a review after each batch, and specifically after the `refine.mjs` and `runPhase.mjs`
extractions. Fix every Critical and Important finding before continuing.

## Restructure stages 2–5

Grouping is **by domain, not by technical layer** (CLAUDE.md is explicit — no `utils/`, `helpers/`,
`common/`, `misc/`). One skill per stage, its own branch and PR.

**Hard constraints on every stage:**

1. Test paths mirror source paths exactly: `lib/<domain>/foo.mjs` → `test/<domain>/foo.test.mjs`.
2. `baseline.json` and `assignments.json` are **path-keyed**. Sequence: `git mv` → update imports →
   regenerate both baselines **in the same commit** → prove `--close-batch` still exits 0.
3. **Pure moves only.** No content changes except import specifiers. A behavior change hidden in a
   470-file mechanical diff is unreviewable.
4. Include the skill's `benchmarks/` tree in the grep scope — stage 1 missed ~30 files there.
5. Run the corruption sweep above before committing.
6. Update `mainGuardSymlink.test.mjs`'s `ENTRY_POINTS` for anything moved.
7. Watch for test files colocated in `lib/` — stage 1 found three, each with a same-named but
   *different-content* counterpart in `test/`, and **both were running**.

**Stage 1 deviation to revisit:** no `phaseDrivers/` domain was created. The nine phase-driver
entrypoints and their 65 tests stay at root, because `run.sh:170` invokes `lib/runPhase.mjs` as the
operator contract, the ratchet's `CENTRAL_ENTRYPOINTS` hardcodes those paths, and Batch 8 will
decompose `runPhase.mjs` into modules needing real domain homes. **Revisit after Batch 8** — that is
when those 65 test files get their real homes.

## Reference

- `progress.md` — measured state, per-batch evidence, review findings, constraints
- `directory-map.md` — the full 485-file domain mapping
- `discovered-defects.md` — D1 (fixed) through D4
- `plan.md` — the approved decomposition plan
- `TODOS.md` — "qa-plan-orchestrator module decomposition — batches 5-9 outstanding"
