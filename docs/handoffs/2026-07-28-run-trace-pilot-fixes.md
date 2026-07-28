# Handoff — run-trace pilot fixes

**Date:** 2026-07-28
**Plan:** [`plans/2026-07-28-run-trace-pilot-fixes.md`](../../plans/2026-07-28-run-trace-pilot-fixes.md)
**Source finding set:** [`docs/handoffs/2026-07-28-run-trace-pilot.md`](2026-07-28-run-trace-pilot.md)
**Parent plan:** [`plans/2026-07-26-run-trace-observability.md`](../../plans/2026-07-26-run-trace-observability.md) (revision 3)

## Goal

Remove the four operator frictions and eight defects the 2026-07-27 BCIN-8194 run-trace pilot
surfaced, **before** the stratified-5 backtest pays each of them five more times and contaminates
the zero-point cohort. All of Part A and Part B are done; the gating re-run (Part C) is not.

## Branch + PR

- Branch: `claude/run-trace-pilot-fixes-3b97cf` (worktree `qa-plan-orchestrator-impl-b9c548`)
- PR: [#435](https://github.com/xuyin_mstr/qa-skills/pull/435) — OPEN, MERGEABLE at `0564e8ac`
- Six commits: `632ec547` (A1), `c7f8761a` (A2), `32247b09` (A3+B5/B7/B8), `cbe2e971` (A4+B1),
  `84fe649e` (B2/B3/B4+B6), `0564e8ac` (plan record)
- VERSION at time of writing: `0.15.53.0`

## Environment & ports

Nothing new to bring up. Node 22+ via nvm; `npm test` runs all four gates (vitest, isolation,
bats, cleanup-strays).

**New env knobs introduced by this work** — all optional, all with safe defaults:

| Var | Set by | Effect |
|---|---|---|
| `FQPO_DESIGN_MAP_DIR` | tests/benchmarks | Redirects the design-map shard store away from the committed `references/design-map/` |
| `FQPO_DESIGN_INGESTION` | `--no-design` | Only ever `skipped`; read as a declaration, never a dispatch switch |
| `FQPO_DESIGN_DECIDED_BY` | operator | Names the signer of a `--no-design` decision; falls back to `JIRA_EMAIL` / `USER` |
| `FQPO_REUSE_EVIDENCE_FROM` | `--reuse-evidence-from` | Run id or `latest` to carry evidence forward from |
| `FQPO_FORCE_WIKI_COMPILE` | `--force-wiki-compile` | Recompile the wiki article even when unchanged |

**`SPAWN_BRIDGE` is gone and must never come back.** `lib/tests/noBridgeSelector.test.mjs` fails
the build on any production reference to it, comments included.

## Done (with evidence)

- [x] **A1 — dispatch-mode selector deleted repo-wide.** `lib/spawn-bridge.mjs` removed outright;
      nothing in it had a surviving consumer. Evidence: `632ec547`; `noBridgeSelector.test.mjs`
      green and demonstrably live (it detects a synthetic re-introduction).
- [x] **A2 — design-link ask-once halt.** Evidence: `c7f8761a`, plus a three-run sequence through
      `runPhase.mjs`: bare → exit 7 with **no shard written**; `--no-design` → shard carrying
      `decided_by`/`decided_at`; bare again → exit 0, no halt, traced `shard_skipped:`.
- [x] **A3 — `--reuse-evidence-from`.** Evidence: `32247b09`, plus a real phase-0 run copying the
      three families byte-identical (`sha256sum` both sides), leaving `github_*`,
      `sibling_plans_*` and `wiki_knowledge_*` untouched, and stamping `evidence_reuse` into
      `run.json`.
- [x] **A4 — conditional phase-7 wiki compile**, with `--force-wiki-compile`. Evidence: `cbe2e971`
      and 7 tests over the skip branch.
- [x] **B1 — the unsatisfiable phase-5a loop.** Detection at phase 3, the remedy file,
      `--defer-risk`, and `HALT_VALIDATION_UNSATISFIABLE`. Evidence: `cbe2e971`, plus a replay of
      the pilot's real four risks — 4 detected with correct `deferrable` flags, P0 deferral
      refused, signed P2 deferral accepted, stale remedy file cleared on the next pass.
- [x] **B2** resolver schema contract (both `.agent.md` mirrors byte-identical) — `84fe649e`
- [x] **B3** sibling-citation check + accounting repair — `84fe649e`
- [x] **B4** rejected-round relocation records — `84fe649e`
- [x] **B5** phase-0 outcome codes + `steps_without_outcome_code` metric — `32247b09`
- [x] **B6** `runSpawnPhase` archive call site instrumented — `cbe2e971`
- [x] **B7** `feature_type`/`routing_source` provenance + `collectFlags` keeps flag names — `32247b09`
- [x] **B8** `llm_tokens_source` badge — `32247b09`
- [x] **Full suite:** 13,450 passing, 4 failing — the *same* 4 tests in the *same* 3 files that
      were red at `HEAD` before this work. Confirmed by running `HEAD` in a detached worktree and
      diffing the failing test names, not by assuming.

## Remaining (ordered)

1. **Merge [#435](https://github.com/xuyin_mstr/qa-skills/pull/435).**
2. **The gating BCIN-8194 re-run.** From merged `main`, supervised, budget **4–5 h** of pipeline
   time. Pass criteria, each to be *read* from the artifact rather than inferred:
   - no bridge env var in the invocation, and dispatch still lands on subagents;
   - the design halt either does not fire (shard answers) or fires exactly once with a usable remedy;
   - jira/design/figma dispatches **0**, github **1**;
   - phase 5a converges, or halts with `HALT_VALIDATION_UNSATISFIABLE` rather than burning to the cap;
   - phase 7 produces `knowledge/raw/qa-plan-orchestrator/BCIN-8194/` on the first finalize and
     logs a skip with its reason on the second;
   - completeness gate reports **0** `missing_declared_artifact` across the rejected rounds;
   - `run_report.json` carries `feature_type`, `flags: ["--feature-type", …]`, `llm_tokens_source`
     and `evidence_reused_from`.
3. **The stratified-5 backtest** — `BCIN-8171`, `BCIN-8038`, `BCVE-8234`, `BCED-4819`, `BCIN-8337`.
   Check `references/parity-map/<KEY>.json` per feature first; three already have shards.
4. **S7** (cross-run index + eligibility floor), then re-decide S9. S8 only if an
   `lib/eval-harness` consumer is written first — the pilot's Decision 11 stands unchanged.

## Deviations

Three, all recorded in the plan's implementation record:

1. **`lib/spawn-bridge.mjs` deleted rather than hollowed out.** The plan assumed
   `parseVerdictResponse` would survive; it had no production consumer.
2. **`rca-orchestrator` gained more than the planned emitter.** Replacing the shell's inline `jq`
   manifest with `generate-rcas.mjs` also fixed `--reuse` being silently ignored on the
   orchestrator path — an operator asking to reuse yesterday's RCAs regenerated all of them.
3. **The eval CLI's standalone-invocation guard was retired, not ported.** It existed to prevent
   serial execution through the inline fallback; with no fallback there is nothing to prevent, and
   keeping it would have meant keeping the selector alive purely to be checked. Its removal also
   un-broke `--help`, which the guard swallowed (a divergence its own test documented).

## Gotchas & landmines

- **The bridge gate covers comments.** A comment naming the removed machinery is indistinguishable
  from a live call site to the next person grepping, so `noBridgeSelector.test.mjs` fails on it.
  Write "orchestrator dispatch", not the old name. `lib/tests/noBridgeSelector.test.mjs` is the
  only file allowed to name it, and it assembles the banned tokens from fragments so it contains
  no decoy literals.
- **The qpo ratchet forbids facade re-exports.** When you split a module, importers must reach the
  *physical* home — a convenience `export { x } from './newHome.mjs'` fails
  `qpoRatchetCloseBatch`. Modules are capped at 200 lines and functions at 50; several files here
  sit at exactly 200.
- **`--no-design` must never be chosen by an agent.** It is a coverage decision recorded against a
  human's name. Same for `--defer-risk`'s `--approved-by` / `--approval-role`.
- **The wiki-compile digest excludes pipeline scratch files** (`spawn_manifest_compile.json`,
  `llm_compile_output.md`, …). It has to: the emit path writes the manifest *into* the directory
  it just digested, so counting it means the digest never matches and the skip gate never fires.
  The exclusion list lives in `compileSkipContract.mjs`, beside the digest.
- **Risk deferrals resolve through `id_migrations`.** `reconcileRiskVectorIds` recomputes semantic
  ids every phase-3 round, so any new consumer of `deferred_coverage` must migrate ids the way
  `findUnsatisfiableRisks` and `validateDeferredEntry` do — otherwise a signed approval is
  silently ignored the moment a risk is renamed.
- **Four tests are red on `main` and are not yours.** `lib/tests/qaSkillDocumentationDiagrams`,
  `runPhase2_5` (matching-digest spine reuse), `featureKeyedBacklink` (×2). Prove any suspected
  regression against a *detached worktree at HEAD* — never `git stash`.
- **`TEST_SPAWN_OUTPUT_MODE=materialize` is the only non-AI test seam left.** Several shells and
  `orchestrate.mjs` files branch on it to keep pipeline integration tests runnable; that branch is
  load-bearing, not vestigial.

## Next command to run

```bash
gh pr merge 435 --squash --delete-branch
```

Then, from the main checkout, the gating re-run:

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && git pull && bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 --feature-type "parity of MicroStrategy Web History List subscription" --reuse-evidence-from 20260727T111947Z-b9510658
```
