# Phase 2 — Issue Report

Per the user's instruction ("no need to file a Jira ticket if you think it's an issue — just output the
issue report"), this captures the engineering findings, open dependencies, and in-flight bugs from the
Phase-2 build. **No live product defects were discovered** — Phase 2 is a *build* task (the C1 oracle,
persistence probe, and report-only filing machinery), not a live detection run against an MSTR
environment. The Phase-1 VERDICT (`output/qa-browser-test/BCED-4819-defect-driven/VERDICT.md`) already
recorded the BCED-4819 product defects.

---

## A. Open dependencies / gaps (carry-forward — NOT bugs in this work)

### A1. Live activation is deferred (all 3 items) — built + unit-tested, not yet live-wired
The Phase-2 logic is pure + fully unit-tested, but the **live `runStage.runExecution` dispatch is not
populated** with the new opts. This is deliberate and consistent with Plan C, which built the C3/C2
executor-prompt primitives but left live activation to "Plan D wires the live parallel call sites"
(`TODOS.md`). Concretely, at `skills/qa-browser-test/scripts/lib/runStage.mjs:1385` the
`buildScenarioPrompt(...)` call passes only `{ strategyTestRunDir }` — it does NOT yet pass
`persistenceProbeEnabled` (item 001), `boundInvariants` (item 002), or run the scratch GC. Even the
Plan-C `c3Enabled` is unpopulated there.
- **Impact:** the oracle/probe/GC do not fire in a live run until this opts-population lands.
- **Unblock:** a Plan-D/live-env session threads the preflight outcome + `bindInvariants(invariants.json)`
  result into the `:1385` dispatch and calls `buildScratchGcCommands` at end-of-run.

### A2. Plan D (eval harness) gates Phase-2's validation bars — not buildable here
Design §13's Phase-2 validation bars (T1 CI trace-replay for C1 logic; T2 live-golden ≥5/6 High recall
with 0 false on controls; T3 holdout) depend on **Plan D**, whose `benchmarks/adapter.mjs` is still the
stub (`runStage→{ok:true}`, stages 6–9 excluded) and on a **pinned live defective MSTR build**. Neither
is in this environment. Phase 2 ships the *logic* with strict unit-test coverage + a run-level
integrated `node -e` smoke (`final-verify.md` PASS); it does **not** measure the eval-protocol bars.
- **Unblock:** the Plan-D session in `SKIPPED.md`.

### A3. Issue-filing precision measurement is blocked → auto-file guarded OFF
Item 003 builds the `--file-defects` machinery + severity gate + defect→issue adapter, but the
**precision gate defaults to refuse-to-file** (`QA_BROWSER_DEFECTS_PRECISION_MEASURED` off). Measuring
precision needs Plan-D's holdout eval + a live env. Faithful to the spec non-goal ("no auto-filing
until precision is measured"). Default behavior = report-only (`product_defects_triage.json` only).

### A4. Open runtime-predicate question (design §12) — minimal mapping shipped
Design §12 left open "the exact runtime predicate the executor computes for each invariant's content
gate." As-built (`invariantOracle.deriveRuntimePredicate`): copy/move/duplicate patterns whose
`pattern_id` matches `association|parity|target|remap` → predicate `co_copied`; everything else →
`always` (assert unconditionally). This correctly handles the BCED association-parity / lone-selector
control (the only Phase-2 fixture with a runtime gate). As more XF articles gain `operation_class`,
some may need their own predicates rather than defaulting to `always`.

### A5. §6.9 execution→reservoir feedback — deferred (spec non-goal). See `SKIPPED.md`.

---

## B. In-flight defects caught by the per-item review gates and FIXED (quality-process record)

These were latent bugs surfaced by the autodev review/verify gates and fixed before merge — recorded
here for transparency (each is closed):

1. **`deriveScratchObjectName` empty-sanitization (item 001)** — an all-symbol `scenarioId`/`rand`
   sanitized to `''`, producing a malformed `qa-<run>-scratch--1-` name on which distinct inputs
   collide. Both post-ship reviewers flagged it. Fixed (`18b5179d`): throw on empty safe token
   (parity with `deriveSessionName`), + TDD cases.
2. **`emitEmptyReservoir` missing `invariants.json` (item 002, AC#3)** — on an empty/failed reservoir,
   Phase 4.5 returned without emitting `invariants.json`, so a downstream consumer expecting the file
   to always exist got nothing. This was a **FAIL** from pr-review. Fixed (`5c42db63`): always emit an
   empty `{schema_version:1, feature_key, invariants:[]}` + a new `runPhase4_5.emptyReservoirInvariants`
   test (empty/failed/feature_key cases).
3. **`intermittent: null` bypassed the optional-field guard (item 002)** — `typeof null === 'object'`
   let `null` pass. Fixed (`5c42db63`): reject null (+ arrays) + TDD.
4. **All-malformed `product_defects.jsonl` silently no-op'd (item 003)** — an existing-but-fully-corrupt
   store looked identical to a missing file (no triage artifact, no stage-level signal). Fixed
   (`e665de3e`): write a minimal triage artifact (`reason: no-parseable-defects`) when the file exists
   but parses to zero — never silent. + TDD case (e).
5. Cosmetic nits fixed: `traiagePath`→`triagePath`; defect-issue body label `Investigation`→`Invariant`.

---

## C. As-built vs design wording (deliberate refinements, documented)

| Design wording | As-built | Why |
|---|---|---|
| §6.7 "operation_class … derived on the qa-browser-test side from the matrix `operation`" | `deriveOperationClass` prefix-maps `Copy To→copy`, `Duplicate→duplicate`, `Move→move`, `Format*→format`, else kebab | The matrix `operation` values are free strings; a prefix map is the deterministic key |
| §6.6 / §7 "Stage 9 files issues only behind `--file-defects`" (parseArgs) | **env-var** gates (`QA_BROWSER_FILE_DEFECTS` / `QA_BROWSER_DEFECTS_PRECISION_MEASURED` / `QA_BROWSER_DEFECT_SEVERITY_GATE`) | Matches the existing `stageRunner` `DEFAULT_ENV` house pattern; avoids `runStage` parseArgs surgery (lower-risk) |
| §6.8 / §6.1 GC + preflight live wiring | pure builders shipped; live `runStage`/finalize activation deferred (A1) | Consistent with Plan C's deferral; no live browser here |
| CONTEXT.md "Source scenario ID" binds "through this exact identity" | glossary updated: binding is now two-stage `operation_class` + runtime predicate (id is the planning identity, not the join key) | doc-sync advisory — R4 moved off the non-injective id-join |

---

## Bottom line
Phase 2 ships the **C1 invariant oracle + in-place persistence probe + report-only/flag-gated issue
filing** as additive, flag-/env-gated, fully unit-tested logic that integrates end-to-end (run-level
`final-verify.md` PASS). It is **safe to land** (default behavior unchanged; nothing auto-fires or
auto-files). The two things it does NOT do — and cannot, here — are **live execution wiring** (A1) and
**eval-protocol/precision measurement** (A2/A3), both gated on Plan D + a live defective MSTR build.
