# SKIPPED — qa-browser-test Phase 2

OUT-of-scope work, with blocker + recommended unblock path. The orchestrator does NOT retry these
without explicit user instruction.

> **UPDATE 2026-06-13 — Plan D buildable subset LANDED** (branch `plan-d/eval-harness-t1-wiring`).
> The parts that need NO live env are now built + CI-green (full vitest 500 files / 5082 tests):
> - **T1 trace-replay harness** formalized — `skills/qa-browser-test/benchmarks/t1Replay.mjs` +
>   `fixtures/t1-corpus.mjs` (state-sequenced BCED-4819: 6 High positives, lone-selector firewall
>   control, intermittency) + `t1.mjs` CLI + `test/t1Replay.test.mjs`. `benchmarks/adapter.mjs`
>   de-stubbed (surfaces `runT1()`; `runStage` is a real subprocess path + explicit deferral, not a
>   silent `{ok:true}`).
> - **Phase-2 opts wired** at `runStage.mjs` dispatch (`phase2Wiring.derivePhase2PromptOpts`,
>   default-OFF → byte-identical), end-of-run `buildScratchGcCommands` persistence, `commitUnit({parallel})`
>   threading, and the 2 `laneScheduler` validation nits.
>
> What remains below is **still blocked on a pinned defective MSTR build** (T2/T3/precision +
> live execution of the GC commands) and the §6.9 spec non-goal. The blockers are unchanged.

## §6.9 execution → reservoir auto-ingestion feedback loop

**Blocker:** Explicit spec **non-goal** — design §3 ("no execution→reservoir auto-ingestion until
precision is measured") and §6.9 ("Deferred — separate audited contracts: … execution→reservoir
feedback"). Auto-promoting executor-found defects back into the `knowledge/cross_functional/`
reservoir requires a measured precision floor and an audited contract that does not exist yet.

**Unblock path:** Land Item 003's report-only pipeline + Plan D's holdout precision measurement;
once precision ≥ the agreed bar on a holdout feature, design the audited reservoir-ingestion contract
as its own item.

## Actual holdout precision MEASUREMENT (T1 eval-harness green / T3 holdout recall)

**Blocker:** Requires **Plan D** (the eval harness — `benchmarks/adapter.mjs` is still the stub:
`runStage→{ok:true}`, stages 6–9 excluded) **and** a pinned **live defective MSTR build**. Neither is
available in this dev environment (the Phase-1 VERDICT run already hit this — defective-build deploy
status unverifiable; T1 corpus capture needs the pre-fix build before the High-fix PRs merge).

**What IS built instead (Item 003):** the `--file-defects` machinery, severity gate, defect→issue
adapter, fingerprint dedup at triage, and a **precision guard that defaults to refuse-to-auto-file**.
Turning real auto-filing ON requires a separate session that runs Plan D's holdout eval and records a
measured precision ≥ bar. This is faithful to the spec: the *machinery* is in scope; the *measurement*
is not.

**Unblock path:** A Plan-D session: replace the stub adapter (wire stages 6–9 to real subprocess
calls), build the state-sequenced T1 trace corpus, run T2 live-golden on a pinned defective build, and
T3 on a holdout feature from {BCDA-9155, BCIN-2681, BCIN-3830, BCIN-7289, BCIN-7624, BCIN-976}.

## Plan D itself (eval harness) — note, not a Phase-2 item

Plan D (T1 trace-replay + live-golden + holdout) is a **Phase-1** build-sequence deliverable (design
§7 step 4 / §6.10). It was **not** part of the original Phase-2 run (which was scoped to steps 5/6/7);
flagged here because the Phase-2 *validation bars* depend on it (see MASTER-PLAN "Validation note").

**2026-06-13:** the **deterministic, no-live-env subset** of Plan D is now built (T1 trace-replay
harness + adapter de-stub + the live-dispatch opt/GC/parallel wiring + laneScheduler nits) — see the
update banner at the top. Only the **live-golden T2 / T3 holdout / precision measurement** remain,
blocked on a pinned defective MSTR build as documented in the two sections above.
