# 001 — In-place persistence probe  (design §6.8 / build-step 6)

**Source:** design §6.8 + §6.1 (preflight gate) + §8 (GC) + §11 (5982/5991 targets). Pre-authored
from the reviewed R4 design; brainstorming/grill skipped (see MASTER-PLAN).

## Goal

Add a C2-class **in-place persistence probe** to the Stage-6 executor that exercises the dirty-flag /
persistence path on an **isolated scratch object** (never the canonical dashboard), so the
qa-browser-test run can detect the dirty-flag/persistence defect class (per
`xf_post_save_dirty_flag_clearing_atomic_with_persistence`). The probe is **report-only** and
**gated** so it never fires when the environment can't support it or the scenario has no Save step.

## Why a scratch, not the canonical object (design §6.8)

- The dirty-flag/persistence class lives on the **direct-save** path. Save-As takes a *different* path
  (`xf_post_save_dirty_flag_clearing…md:22`) and **displaces the editor onto the copy**
  (`dashboard-authoring.md:204`).
- So the probe: scratch **Save-As** (isolated throwaway) → **direct-Save the scratch** (exercises the
  dirty-flag path on an isolated object) → assert persistence on reopen → **delete the scratch + reload
  canonical `/edit`** before continuing. No canonical save ever happens (preserves Phase-1's
  "no canonical persistence" isolation invariant).

## Acceptance criteria

1. **Probe block renderer** — a pure function (e.g. `renderPersistenceProbeBlock()` in
   `executorProbes.mjs`) returns a markdown block instructing the executor to: record dirty state →
   Save-As a scratch named `qa-<run>-scratch-<sid>-<gen>-<rand>` → **direct-Save** the scratch (File
   menu → real-click "Save"; Ctrl+S/JS-click are known to fail per repo memory) → reopen → assert the
   change persisted AND the dirty flag cleared → **delete the scratch** → reload canonical `/edit`.
   Mirrors the existing `renderC2ProbesBlock()` shape (heading + bullets + recipe).
2. **Gating** — the block is injected into the executor prompt **only when**
   `persistenceProbeEnabled` (from `lanePreflight.decidePreflightOutcome`, already produced — true iff
   ≥2 concurrent scratch Save-As materialized) **AND** the scenario's `persists` flag is true.
   When either is false, the block is absent and the reason is observable (degradation is never silent
   — design §8).
3. **`persists` flag derivation** — a pure function derives `persists: boolean` for a scenario from its
   Save step (matrix `operation` containing a save/persist verb, or a step action matching a
   save pattern). Greenfield; unit-tested with positive + negative scenarios.
4. **Scratch naming** — a pure function (e.g. `deriveScratchObjectName(runDir, scenarioId, gen, rand)`
   in `sessionName.mjs`) yields `qa-<run>-scratch-<sid>-<gen>-<rand>`, consistent with
   `deriveLaneSessionName`'s run-token derivation.
5. **End-of-run GC (pure builder)** — a pure command-builder `buildScratchGcCommands(runDir)` yields
   the playwright-cli call(s) to list dashboards and delete any matching the `qa-<run>-scratch-` prefix
   (orphans from delete-failed / zombie mid-Save-As, design §8), plus a `scratchPrefix(runDir)` matcher.
   Prefix-scoped so it can never touch lane sessions or the canonical object. **Live finalize wiring is
   DEFERRED** to the Plan-D live-activation step — consistent with Plan C, which built the C3/C2
   executor-prompt primitives but left live `runStage.runExecution` activation (even `c3Enabled` /
   preflight) to "Plan D wires the live parallel call sites" (TODOS.md). The builder is fully
   unit-tested here; it is not executed inline in finalize (no live browser in this environment, and
   wiring GC alone would be inconsistent with the uniformly-deferred live activation).
6. **Threading (pure)** — `buildScenarioPrompt` accepts `persistenceProbeEnabled` in `opts` (same
   pattern as the existing `c3Enabled` flag) and derives `persists` from the scenario in hand; the new
   block renders only when `persistenceProbeEnabled && persists`. The live runStage opts-population
   (passing the preflight outcome into the `:1385` dispatch) is part of the same deferred Plan-D
   live-wiring — `c3Enabled` is likewise not yet populated there, so this item does not change that
   call site (keeps the critical `runStage` file untouched + the change purely additive).
7. **Tests (strict TDD)** — unit tests mirror `executorProbes.test.mjs` / `lanePreflight.test.mjs`:
   renderer keyword assertions (Save-As, scratch, direct-Save, dirty flag, reload canonical, delete);
   `persists` derivation positive/negative; scratch-name format; GC command builder; gating truth
   table (enabled×persists). Full vitest suite stays green (additive change).

## Constraints

- **No canonical save, ever.** The probe must only Save-As/direct-Save the scratch; the canonical
  dashboard is reloaded (`/edit`) at the end. This preserves Phase-1 fenced-promote isolation.
- **Pure logic + effect separation** (CLAUDE.md): renderers/derivers/command-builders are pure; the
  actual playwright-cli effects are driven by the executor subagent via the rendered recipe.
- **Additive + flag-gated**: default-off behavior must equal today's behavior when the gate is false
  (back-compat with the serial executor and with environments lacking concurrent Save-As).
- v20-safe APIs (orchestrator node is v20; `.nvmrc` = 22 — impl `nvm use 22`).

## Out of scope (this item)

- Live MSTR execution of the probe (no live env). The recipe is authored + unit-tested as text; live
  exercise is a Plan-D/live-env concern.
- The C1 invariant oracle (item 002) and issue-filing (item 003).
