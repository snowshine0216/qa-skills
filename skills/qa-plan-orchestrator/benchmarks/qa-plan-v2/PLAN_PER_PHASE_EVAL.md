# Per-Phase Eval Extension Plan

> Companion to `README.md`. Adds per-phase observability and quality grading
> on top of the existing end-to-end harness. The current four final-output
> validators stay as-is — everything below is **additive**.

---

## 1. Soundness assessment of the current benchmark

Before extending it, here is an honest read of `benchmarks/qa-plan-v2/` as it
stands today.

### What is solid

- **Right testing layer.** Freezing phases 0-2 and running phases 3-7 live is
  the correct trade-off: you exercise prompts and orchestration without paying
  the 20-40 min Jira/Confluence/GitHub round-trip every time. TTHW <10 min is a
  real win.
- **Tamper-evident fixtures.** `evidence_manifest.json` stores per-file SHA256
  plus a `generator_code_hash` over phase 0-2 source. Stale fixtures fail loudly
  rather than silently producing garbage. `.fixture-baseline.json` even pins the
  expected validator and fixture hashes against a baseline commit, so drift is
  visible at a glance.
- **Spawn-protocol fidelity.** `run-eval.mjs:runPhaseAsync` correctly relays
  `SPAWN_MANIFEST:` to the outer orchestrator and re-runs the phase for
  post-validation. The eval harness behaves like production at the orchestration
  seam — agents are real, the only mocked thing is upstream evidence I/O.
- **Two execution modes.** `--validators-only --run-dir` lets you regression-test
  the validators headlessly against any saved run, separate from the LLM-driven
  full pass. That is exactly the right split.
- **Pure-function discipline.** `evalFixtures.mjs` is genuinely pure (path safety
  is enforced, `assertSafePath` uses `path.relative`, hashing is deterministic).
  Easy to extend.

### What is thin

| Gap | Why it matters | Severity |
| --- | --- | --- |
| **One fixture (BCIN-7289, user_facing).** README explicitly admits "necessary but not sufficient." | A single ticket can't surface code-path divergence (non_user_facing branch in `validateE2EMinimum`, `validatePhase4bCategoryLayering` checklist conditionals, `validateFinalLayering` with empty coverage ledger, etc.). | **High** |
| **Grading is binary on the final draft only.** All four validators score the post-phase-6 draft. A regression in phase 4a — say, every coverage-ledger feature loses its scenarios but phase 6 reshuffles enough text that `validateFinalLayering` still passes — is invisible. | You can't bisect the prompt that broke. | **High** |
| **No per-phase timing or token capture.** `run-eval.mjs` measures wall clock at the case level only. You can't tell whether a slowdown is 4a vs 5a vs 6, or whether a prompt change blew up token cost. | Cost regression is silent until billing. | **Medium** |
| **No subjective quality signal.** Validators check structure (banned phrases, layer presence, hierarchy syntax) but not whether scenarios are concrete or review notes are actionable. A draft can pass all four validators while being prose-mush. | The interesting failure mode is exactly the one validators can't catch. | **Medium** |
| **Threshold calibration is naive.** README acknowledges it: "all validators must pass." LLM stochasticity isn't measured, so any flake is a hard fail. No retry, no quantile gate. | Eventually false-fails block CI. | **Medium** |
| **No dashboard.** Output is a JSON dump on stdout plus stderr summary lines. There is no way for a human reviewer to scan multiple cases or compare iterations visually. | Hard to spot patterns; no path to share with non-engineers. | **Medium** |
| **No grader-vs-validator separation.** Production phases already run their own post-validators via `runPostValidation` — those failures bubble up as harness failures, but you can't see *which* phase's post-validation failed in aggregate. | Post-validation signal is wasted. | **Low** |

### Verdict

**Sound enough to catch wiring regressions and prompt-quality cliffs on a
single user_facing ticket. Not yet sound enough to claim coverage.** The hash
discipline and spawn-protocol fidelity are the load-bearing parts and should
not be touched. Everything else in this plan is additive.

---

## 2. Goals for the extended harness

1. **Per-phase signal.** After every phase that produces an artifact, run a
   small validator module specific to that phase, capture timing + token cost,
   and persist the result.
2. **LLM-graded subjective dimensions.** Spawn grader subagents in parallel
   with the phase runs (so wall-clock cost is bounded by the phases themselves)
   that score concreteness, actionability, and other dimensions a regex can't
   catch.
3. **Cross-shape coverage.** Add ≥1 non_user_facing fixture and ≥1 fixture
   that stresses a different code path (different source families and/or a
   different feature shape).
4. **Dashboard.** Aggregate everything into a single static HTML page using
   the skill-creator's `generate_review.py --static`, with a per-phase tab
   that shows a pass-rate heatmap, timing/token charts, and click-through
   to each phase's raw artifact.

Non-goals (explicitly out of scope):

- Replacing the existing four final-output validators. Those already pin the
  end-to-end contract and remain the merge gate.
- Building a custom HTML viewer. The skill-creator already has one — reuse it
  with an extra tab rather than fork.
- Replacing the spawn protocol or the fixture format. Those are working.

---

## 3. Architecture

### 3.1 Hook surface in `run-eval.mjs`

The natural seam is inside `runCase()` in `run-eval.mjs:239`, immediately after
`runPhaseAsync()` returns for each phase:

```
for (const phaseId of effectivePhases) {
  const t0 = Date.now()
  const phaseResult = await runPhaseAsync(phaseId, featureId, runDir, fixtureDir)
  const t1 = Date.now()

  // NEW: per-phase capture
  const phaseEval = await evaluatePhase({
    phaseId, featureId, runDir,
    durationMs: t1 - t0,
    stdout: phaseResult.stdout,
    stderr: phaseResult.stderr,
  })
  result.phases[phaseId] = { ...phaseResult, evaluation: phaseEval }

  if (!phaseResult.ok) { ... }
}
```

`evaluatePhase()` lives in a new file `lib/perPhaseEval.mjs` and dispatches to a
phase-specific validator module. The original `result.phases[phaseId]` field
keeps its existing shape for backward compatibility — only the `evaluation` key
is new.

**Token capture.** The orchestrator-bridge spawn protocol does not surface
per-call token counts to the eval harness today. Two options:

1. **Best-effort scrape.** Have `runSingleAgent`/spawn helpers in
   `scripts/lib/spawnAgents.mjs` write a side-car JSON `<phase>_spawn_meta.json`
   into the run dir with `{tokens_in, tokens_out, model, finish_reason}` when
   the bridge surfaces it. The eval harness reads that file if present, leaves
   tokens null otherwise. This keeps the change additive and degrades cleanly
   on bridges that do not provide token counts.
2. **Defer.** Track only `duration_ms` for now; circle back to tokens once we
   wire a bridge that reports them.

Recommend option 1 — even partial token data is more useful than none.

### 3.2 Per-phase validator modules

Layout:

```
benchmarks/qa-plan-v2/
  perPhase/
    index.mjs              ← exports PHASE_EVALUATORS map
    phase3.mjs             ← coverage mapping
    phase4a.mjs            ← subcategory draft
    phase4b.mjs            ← top-category draft
    phase5a.mjs            ← review/refactor
    phase5b.mjs            ← checkpoint refactor
    phase6.mjs             ← quality refactor
    phase7.mjs             ← finalization
    shared/
      readArtifact.mjs     ← I/O helpers (load draft, ledger, delta files)
      verdict.mjs          ← parse "## Verdict / ## Final Disposition" blocks
```

**Module contract.** Each phase module exports a single async function:

```js
export async function evaluate({ runDir, featureId, task, run }) {
  return {
    phase: 'phase3',
    quantitative: {       // counts, sizes, structural metrics
      ledger_canonical_layers_present: 7,
      ledger_features_total: 12,
      ledger_features_with_scenarios: 12,
      orphan_features: 0,
      ...
    },
    validators: [         // structural pass/fail with names that read well in the viewer
      { name: 'ledger_has_all_canonical_layers', ok: true,  failures: [] },
      { name: 'every_feature_mapped',            ok: true,  failures: [] },
      { name: 'no_orphan_features',              ok: true,  failures: [] },
    ],
    artifact_paths: [     // for click-through in the dashboard
      'context/coverage_ledger_BCIN-7289.md',
      'context/coverage_ledger_BCIN-7289.json',
    ],
    notes: [],            // freeform observations from the validator
  }
}
```

The output is JSON-serializable, deterministic given inputs, and pure
(except for reading files). It is consumed both by the aggregator (Section 6)
and saved to `runDir/eval/<phase>.json` for click-through.

### 3.3 Phase-by-phase validator content

| Phase | Artifact under test | Structural validators | Quantitative counts | Notes |
| --- | --- | --- | --- | --- |
| **Phase 3** (coverage mapping) | `context/coverage_ledger_<id>.{md,json}` | (a) all canonical layers present in ledger; (b) every feature has ≥1 mapped scenario; (c) no orphan features (feature listed without a candidate row); (d) `analog_gate` candidates parse cleanly. | layer count, feature count, candidate count, blocking-required count | Reuse `coverageLedger.mjs:collectRequiredAnalogRowIds` to extract counts — don't reparse the markdown. |
| **Phase 4a** (subcategory draft) | `drafts/qa_plan_phase4a_r1.md` | (a) every coverage-ledger feature has at least one subcategory scenario; (b) no banned-phrase placeholder text (delegate to the existing `BANNED_VAGUE_PHRASES` constant in `qaPlanValidators.mjs`); (c) journey-synthesis table present when `feature_classification === user_facing`. | scenario count, subcategory count, line count, banned-phrase hits | Wraps existing pure validators — does not duplicate them. |
| **Phase 4b** (top-category draft) | `drafts/qa_plan_phase4b_r1.md` | (a) every top-layer label is a subset of `ALLOWED_TOP_LAYERS` (canonical + standard + conditional); (b) `validateCanonicalLayerCompleteness` passes for the case's classification; (c) coverage preserved vs phase 4a (delegate). | top-layer count, scenarios per layer (mean/min/max) | Catches the regression where 4b drops a canonical layer or invents a non-canonical one. |
| **Phase 5a** (review/refactor) | `context/review_delta_<id>.md`, `context/review_notes_<id>.md` | (a) `## Verdict` / `## Final Disposition` block exists with one of `accept | return phase4a | return phase4b`; (b) review notes cite at least N specific criteria (e.g., reference at least 2 named sections of the draft); (c) section review checklist complete. | round number, criteria-citation count, draft delta in lines | Verdict parsing already lives in `runPhase.mjs:840 extractReturnToPhase` — extract into `shared/verdict.mjs` and reuse. |
| **Phase 5b** (checkpoint refactor) | `context/checkpoint_delta_<id>.md`, `context/checkpoint_audit_<id>.md` | (a) verdict present; (b) all 11 required checkpoints addressed in audit; (c) blocking-analog rows from coverage ledger acknowledged. | checkpoint count, unresolved blocking count | Same pattern as 5a. Reuses `validateCheckpointAudit` for the structural part; adds the citation-density count. |
| **Phase 6** (quality refactor) | `drafts/qa_plan_phase6_r<N>.md`, `context/quality_delta_<id>.md` | The current four validators (`xmind_hierarchy`, `executable_steps`, `final_layering`, `e2e_minimum`) plus `validateQualityDelta`. No new structural checks — this phase is what end-to-end already covers. | round count, scenario count, executable-step compliance % | Re-runs the existing validators *under the per-phase namespace* so the dashboard heatmap has the same shape as other phases. |
| **Phase 7** (finalization) | `qa_plan_final.md`, `context/finalization_record_<id>.md`, `context/final_plan_summary_<id>.md` | (a) `qa_plan_final.md` exists and is non-empty; (b) `finalization_record_<id>.md` written with `Source:` line pointing at a real draft; (c) `final_plan_summary_<id>.md` non-empty. | final draft size, summary size, lineage row count | Cheap structural checks — phase 7 is mostly a copy-and-record step. |

### 3.4 LLM-judged quality grader

For dimensions structural validators can't catch — scenario concreteness,
review-note actionability, naturalness of layer naming — spawn a grader
subagent **in parallel** with the phase that produced the artifact.

**Wiring.** Inside `evaluatePhase`:

```js
const structural = await structuralEvaluator(ctx)
const llmGraderPromise = ENABLE_LLM_GRADER
  ? spawnLlmGrader(phaseId, ctx)   // returns immediately; resolves later
  : null

// Don't await llmGraderPromise here — let it run while the next phase runs.
// Collect results at end of runCase().
return { ...structural, llm_grader_promise: llmGraderPromise }
```

At the end of `runCase()`, `await Promise.all(promises)` and merge each grader
result into `result.phases[phase].evaluation.llm_grade`.

**Grader prompt template** (one per phase, kept in
`benchmarks/qa-plan-v2/perPhase/graderPrompts/<phase>.md`):

```
You are scoring the output of qa-plan-orchestrator <phase>.

Read the artifact below and score it on each dimension (1-5):
  - <dimension 1>: <one-sentence rubric>
  - <dimension 2>: <one-sentence rubric>
  ...

Output JSON only:
{
  "scores": { "<dimension>": <int>, ... },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

Artifact:
<<<
{{artifact_content}}
>>>
```

Per-phase dimensions (starter set; tune after first run):

| Phase | Dimensions |
| --- | --- |
| 3 | ledger_completeness, candidate_specificity |
| 4a | scenario_concreteness, expected_result_specificity |
| 4b | layer_naming_quality, scenario_distribution_balance |
| 5a | review_note_actionability, criteria_citation_quality |
| 5b | checkpoint_audit_depth, blocker_clarity |
| 6 | overall_polish, executable_step_quality |
| 7 | summary_clarity (final_plan_summary only) |

**Grader runtime.** Use the same `runSingleAgent`/`SPAWN_MANIFEST` mechanism
the harness already uses for production phases. Bridge: `orchestrator` (so
Claude Code dispatches the grader subagent natively). Output file:
`runDir/eval/grader_<phase>.json`. Timeout: 5 min (graders read one artifact
and return JSON — should be fast).

**Cost control.** Default `ENABLE_LLM_GRADER=false`. The aggregator gracefully
omits grader columns when results are absent. Toggle on for benchmarking runs,
off for the regular CI eval.

### 3.5 Why parallel matters

Phases 4a → 4b → 5a → 5b → 6 → 7 are sequential (each consumes the prior
draft). Graders are read-only on already-written artifacts, so a 4a grader can
run while 4b is being generated. With seven graders averaging ~30 s each,
parallelism turns +210 s into approximately +30 s of added wall clock, gated by
the longest single grader call rather than the sum.

---

## 4. Fixture expansion

### Why two more

The current fixture exercises:

- `feature_classification: user_facing`
- A single seed Confluence URL (no supporting issues, no deep research topics)
- Source families: jira + confluence
- A concrete UI feature (Workstation plugin)

What is **not** exercised:

- The `non_user_facing` branch of `validateE2EMinimum`,
  `validatePhase4bCategoryLayering`, and `validateQualityDelta`.
- A different source-family combination (e.g., jira + github + figma).
- A feature shape that stresses checkpoint coverage (phase 5b),
  e.g., something with platform/migration/upgrade implications.

### Selection criteria for the new fixtures

Pick tickets that have **already been run end-to-end through the orchestrator**
(so `output/qa-plan-orchestrator/<KEY>/` exists with a complete phase-7 run).
Then ask:

1. **Fixture B — non_user_facing.** A backend, infra, or platform ticket whose
   `task.feature_classification` is `non_user_facing`. Ideally one with no
   journey-synthesis table requirement. This forces the validators down the
   non-user-facing branch and surfaces any regressions there.
   *Examples to ask the user about:* internal API change, build/CI tooling
   change, performance optimization with no UI surface.
2. **Fixture C — different code path.** A user_facing ticket but with a
   meaningfully different shape from BCIN-7289 — e.g., supporting issues
   present (so `supporting_issue_request_<id>.md` is generated and exercised
   in phase 1 spawn policy), deep research topics non-empty (exercising the
   tavily-first guard rail), or a different source-family mix (jira + figma,
   or jira + github when a PR is referenced).
   *Examples to ask the user about:* a feature with a prior-release supporting
   issue, a feature with explicit Figma design link, a feature with research
   topics in `task.deep_research_topics`.

**Action item for the user:** point me at 1-2 already-completed tickets that
fit those shapes. Then I run:

```sh
bash scripts/generate-fixture.sh <KEY-2>
bash scripts/generate-fixture.sh <KEY-3>
```

…and add them to `cases.json`:

```json
{
  "cases": [
    { "feature_id": "BCIN-7289", "knowledge_pack_key": "report-editor" },
    { "feature_id": "<KEY-2>",   "knowledge_pack_key": "<pack>" },
    { "feature_id": "<KEY-3>",   "knowledge_pack_key": "<pack>" }
  ]
}
```

Each fixture brings its own `evidence_manifest.json` with independent staleness
hashes — no coupling between fixtures.

---

## 5. Dashboard via `generate_review.py --static`

Reuse the skill-creator's reviewer instead of writing custom HTML. The
existing benchmark.json schema (Section "benchmark.json" in
`skills/skill-creator/references/schemas.md`) is a near-perfect fit; we extend
it with one additional top-level key `per_phase` that the viewer's per-phase
tab consumes.

### 5.1 Aggregator

New file: `benchmarks/qa-plan-v2/aggregate.mjs`. Reads:

- All `runDir/eval/<phase>.json` files produced by the per-phase hooks.
- All `runDir/eval/grader_<phase>.json` files (if present).
- The existing `result.score.validators` block from the harness.

Writes: `benchmarks/qa-plan-v2/runs/<timestamp>/benchmark.json` with this
shape (extending the standard schema):

```json
{
  "metadata": { ... existing fields ... },
  "runs": [ ... existing per-eval/per-config rows ... ],
  "run_summary": { ... existing aggregate stats ... },

  "per_phase": {
    "phases": ["phase3", "phase4a", "phase4b", "phase5a", "phase5b", "phase6", "phase7"],
    "cases":  ["BCIN-7289", "<KEY-2>", "<KEY-3>"],
    "matrix": {
      "BCIN-7289": {
        "phase3":  { "pass_rate": 1.0, "duration_ms": 18342, "tokens": 12450, "validators": [...], "llm_grade": {"scenario_concreteness": 4} },
        "phase4a": { ... },
        ...
      },
      "<KEY-2>": { ... }
    },
    "artifact_links": {
      "BCIN-7289": {
        "phase3":  ["context/coverage_ledger_BCIN-7289.md"],
        "phase4a": ["drafts/qa_plan_phase4a_r1.md"],
        ...
      }
    }
  }
}
```

### 5.2 Viewer extension

The skill-creator's `generate_review.py --static` reads `benchmark.json` and
writes a single self-contained HTML file. Two options for the per-phase tab:

1. **Patch upstream.** Add a `per_phase` tab renderer to `viewer.html` in the
   skill-creator. Pro: feature lands centrally for any skill. Con: requires
   coordinating a change in skill-creator.
2. **Post-process.** Generate the standard HTML, then inject a new tab via a
   small Node script `lib/injectPerPhaseTab.mjs` that parses the HTML, splices
   in a `<div id="per-phase">…</div>`, and re-saves. Pro: no upstream coupling.
   Con: brittle to viewer changes.

Recommend option 1 if the skill-creator is in our control; otherwise option 2.

The per-phase tab UI:

- **Heatmap.** Rows = phases, cols = cases, cell color = pass rate (0 = red,
  1 = green). Click cell to expand the phase's `validators[]` list.
- **Timing chart.** Bar chart of `duration_ms` per phase, stacked by case.
  Highlights which phase is the wall-clock bottleneck.
- **Token chart.** Same shape as timing, but for tokens. Empty bars when token
  data is unavailable.
- **Click-through.** Each cell links to the artifact files via
  `per_phase.artifact_links[case][phase]`. The viewer can either inline-render
  the markdown (preferred) or open the file in a new tab.
- **LLM grader column.** When `llm_grade` is present, render scores as 1-5
  pips with a hover tooltip showing the rationale and lowest_examples.

### 5.3 Generation command

```sh
# After eval run finishes:
python <skill-creator>/eval-viewer/generate_review.py \
  benchmarks/qa-plan-v2/runs/<timestamp>/ \
  --skill-name "qa-plan-orchestrator" \
  --benchmark benchmarks/qa-plan-v2/runs/<timestamp>/benchmark.json \
  --static benchmarks/qa-plan-v2/runs/<timestamp>/dashboard.html
```

Open `dashboard.html` directly in a browser. No server, no live deps.

---

## 6. Implementation roadmap

Order matters — each step is verifiable in isolation before the next lands.

### Step 1 — per-phase validator modules (no harness changes yet)

- Create `benchmarks/qa-plan-v2/perPhase/{phase3,phase4a,phase4b,phase5a,phase5b,phase6,phase7}.mjs`
  and `perPhase/index.mjs`.
- Each module is a pure async function `evaluate({ runDir, featureId, task, run })`
  returning the contract from §3.2. Uses `coverageLedger.mjs` and
  `qaPlanValidators.mjs` for shared structural logic — does not duplicate.
- Tests in `benchmarks/qa-plan-v2/perPhase/test/<phase>.test.mjs` using vitest
  against the existing BCIN-7289 fixture (`benchmarks/qa-plan-v2/fixtures/BCIN-7289/`)
  as a golden run dir. The fixture already has all the artifacts needed — no
  new fixture data required for this step.
- Acceptance: `npm test` passes, all 7 modules return `{ ok: true }` for
  BCIN-7289.

### Step 2 — wire hooks into `run-eval.mjs`

- Add `lib/perPhaseEval.mjs` with `evaluatePhase()` dispatcher.
- In `runCase()`, capture `t0`/`t1` around `runPhaseAsync()` and call
  `evaluatePhase()` after each phase. Store under
  `result.phases[phase].evaluation`. Persist to `runDir/eval/<phase>.json`.
- Existing harness behavior (final score, exit code) unchanged.
- Acceptance: `npm run eval -- --case BCIN-7289` produces the existing JSON
  report plus an `eval/` directory under the run dir with one JSON per phase.
  Existing `--validators-only` mode continues to work.

### Step 3 — token side-car (optional, can defer)

- In `scripts/lib/spawnAgents.mjs`, when the bridge surfaces token usage,
  write `<runDir>/eval/spawn_meta_<phase>.json`. Best-effort — never block
  on bridges that don't surface tokens.
- Per-phase modules read it if present, leave `tokens: null` otherwise.

### Step 4 — LLM grader subagents

- Create `benchmarks/qa-plan-v2/perPhase/graderPrompts/<phase>.md` (one per
  phase that has subjective dimensions).
- Add `lib/llmGrader.mjs` exporting `spawnLlmGrader(phaseId, ctx)` that
  returns a Promise resolving to `{scores, rationale, lowest_examples}`.
  Reuses `runSingleAgent` with `SPAWN_BRIDGE=orchestrator` and a 5-min
  timeout.
- Gate behind `ENABLE_LLM_GRADER=true` env var, default off. CI runs the
  cheap structural eval; benchmark runs flip the flag on.
- Acceptance: `ENABLE_LLM_GRADER=true npm run eval -- --case BCIN-7289`
  produces `eval/grader_<phase>.json` for each non-trivial phase. With the
  flag off, no grader runs and no behavior changes.

### Step 5 — fixture expansion

- Coordinate with user to pick KEY-2 (non_user_facing) and KEY-3
  (different code path). Confirm both have a completed
  `output/qa-plan-orchestrator/<KEY>/` directory.
- Run `bash scripts/generate-fixture.sh <KEY>` for each. Validate with
  `npm run eval -- --case <KEY> --dry-run`.
- Add to `cases.json` and update `.fixture-baseline.json` with new hashes.
- Acceptance: `npm run eval -- --dry-run` passes for all three cases.
  `npm run eval` (full live run) passes both end-to-end validators and the
  per-phase validators on all three cases.

### Step 6 — aggregator + dashboard

- Create `benchmarks/qa-plan-v2/aggregate.mjs` that reads all
  `runDir/eval/*.json` and emits the extended `benchmark.json`.
- Wire it into `npm run eval` as a final step (or a separate
  `npm run eval:dashboard` target if we want to keep the eval CLI's stdout
  contract clean).
- Generate the dashboard via `generate_review.py --static` (Section 5.3).
  Per-phase tab via either upstream patch or post-process injector.
- Acceptance: `dashboard.html` opens in a browser, the per-phase tab shows
  a 3×7 heatmap (3 cases × 7 phases) with click-through to artifacts and
  per-phase timing/token bars.

### Step 7 — CI integration

- `npm run eval` continues to be the merge gate. It produces the dashboard
  as a side artifact but exits non-zero only on the existing four
  end-to-end validator failures (so per-phase validators are observability
  first, gate second).
- Once per-phase validators stabilize across all three fixtures, promote
  selected ones (likely phase 3 + phase 4a + phase 4b) to gating status by
  failing the run on regressions.

---

## 7. Open questions for the user

Before Step 1, please confirm:

1. **Which two tickets for fixtures B and C?** Need keys + a sentence on what
   makes each one different from BCIN-7289. The prompt asks for one
   `non_user_facing` and one stressing a different code path — concrete
   suggestions are listed in §4.
2. **Token capture priority.** Skip token capture for v1 (Step 3 deferred), or
   wire the side-car now even if some bridges leave it null?
3. **LLM grader bridge.** Use the same `SPAWN_BRIDGE=orchestrator` flow as
   production phases (Claude Code dispatches the grader subagent), or run
   graders inline via the `claude` CLI for headless CI?
4. **Dashboard upstream patch vs post-process.** Are you OK landing a small
   change in `skills/skill-creator/eval-viewer/viewer.html` to add the
   per-phase tab natively, or should the per-phase tab be injected by a
   post-process script in this skill?

Once those are resolved, Steps 1-2 can land in a single PR (validator modules
+ harness hooks). Steps 3-7 layer on incrementally without disrupting the
existing eval contract.

---

## 8. Summary

- **Existing benchmark:** sound foundation (hash-pinned fixtures, real spawn
  protocol, two-tier execution) but blind to per-phase regressions, subjective
  quality, and cross-shape coverage.
- **Plan:** add per-phase validator modules behind a hook in `run-eval.mjs`,
  layer in parallel LLM graders for subjective dimensions, expand to three
  fixtures covering both classifications and divergent code paths, aggregate
  into a `benchmark.json` extension, render via the skill-creator's static
  viewer with a per-phase heatmap/timing/token tab.
- **Risk surface:** small. Every change is additive — the existing four
  validators remain the merge gate, the spawn protocol is untouched, and the
  fixture format is unchanged.
