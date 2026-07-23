# qa-browser-test Friction Fixes — Master Roadmap

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement the four checklist plans referenced below, in order. This roadmap is the approved contract of record; the checklists carry the task-by-task TDD steps.

**Goal:** Remove the eight execution-friction defect classes observed in the BCIN-8194 qa-browser-test run (A1–A8) and close the two upstream qa-plan-orchestrator fixture-authoring gaps that caused them (B1–B2), on top of the landed run-dir sharding architecture (ADR 0027, v0.15.47.x).

**Architecture:** The frozen `coverage_execution_manifest.json` becomes the single identity authority for browser units; `task.scenarios` degrades to a mutable status projection. Execution moves to a prepared→dispatched→committed batch lifecycle with one shared eligibility predicate for serial and parallel lanes, credential-isolated lane auth, and per-attempt scratch isolation. Object readiness becomes component-granular with structured live-verification evidence. Upstream, a shared fixture-capability grammar in `lib/` lets the orchestrator bind axis/layout ACs to capable fixtures deterministically and lint vacuous assertions before a plan ever reaches the browser.

**Tech Stack:** Node.js 22+ ESM, Vitest, Bash CLI (`skills/qa-browser-test/scripts/run.sh`), existing sharded progress/object repositories (`progressRepository.mjs`, `objectsRepository.mjs`), `lib/json-io.mjs` atomic primitives, `lib/canonical-json.mjs`.

## Status

- Design: **approved** (this document restores the lost approved contract verbatim in substance; do not restart brainstorming).
- Baseline: main @ `d95e21a6` — includes run-dir sharding (PR #394 / 51eaea27), reconciliation-from-results (v0.15.47.2).

## Execution Order

| # | Checklist | Scope | Plan document |
|---|-----------|-------|---------------|
| 1 | Manifest/progress correctness | A1, A2, A3 | `2026-07-23-qa-browser-test-manifest-progress-correctness.md` |
| 2 | Object trust & component readiness | A4 | `2026-07-23-qa-browser-test-object-component-readiness.md` |
| 3 | Orchestration ergonomics | A5, A6, A7, A8 | `2026-07-23-qa-browser-test-batch-orchestration-ergonomics.md` |
| 4 | Upstream fixture compatibility & vacuity gates | B1, B2 | `2026-07-23-qa-plan-orchestrator-fixture-capability-gates.md` |

Each checklist is independently mergeable and lands with strict red-green-refactor TDD; every independently green task is committed on its own.

## Approved Contract (binding)

### A1 — Manifest identity authority

- For coverage-contract v2, `coverage_execution_manifest.json` owns the complete ordered browser-unit ID set.
- `task.scenarios` is a mutable status projection keyed by manifest IDs.
- At freeze time, seed one pending task entry per browser unit.
- Reconciliation diagnoses missing, extra, and duplicate IDs — not only count mismatches.
- Materialize missing entries as pending; quarantine extras and reject them on mutating paths.
- All denominators come from manifest browser units.
- Real-data regression: manifest=244 and stale task projection=190 must report the exact missing IDs.

### A2 — Fail-closed contract and shared eligibility

- The true-v1 branch must not infer authoring/consumption dependencies.
- `scenario-NN--<surface>--<mode>` is v2 identity.
- A v2 progress marker or v2-shaped ID without a valid frozen manifest fails before mutation.
- Serial and parallel execution use the same eligibility predicate: typed dependencies, setup blocking, filters, terminal state, retry exhaustion.
- When pending units remain but none are eligible, persist each as blocked with an exact machine-readable reason before completing the stage.
- `prep-batch` must not bypass the eligibility predicate.

### A3 — Versioned tagged checks

- Add manifest schema versioning; missing `manifest_schema_version` means legacy schema v1.
- New checks are a tagged union: `check_kind: "iteration"` (`dimension`, `value`) | `check_kind: "acceptance"` (`action`, `expected`).
- Zero-iteration scenarios: one required acceptance check per expected-bearing source step per browser unit. Setup-only steps with empty expected results remain setup instructions.
- Acceptance check IDs are content-addressed over kind, unit, action, and expected text — never `<unit-id>--ac`.
- Explicit `acceptance_fixture_bindings`, optionally surface-scoped. Never infer fixture identity from Common Setup prose.
- Update builder, validator, renderer, check results, reports, resume/carry-forward, and scheduler.
- Acceptance checks never enter dimension/value failure-expansion logic.
- Preserve old frozen manifests with a genuine legacy builder/validator path; re-derive legacy shape before hash comparison; never rewrite the frozen file.

### A4 — Verified component-level object readiness

- Structured live verification replaces any boolean caveat: component identity, verified field, observed value, verification timestamp, status, evidence reference.
- Component statuses are authoritative; top-level `created|partial|failed` is derived.
- A partial object with a ready component may unblock consumers of that component while failed siblings remain retryable.
- Scenario/object requirements may name component IDs and capabilities.
- Cached IDs, row counts, column IDs, or presence claims without structured live evidence are advisory only.
- Validate component-aware results before canonical commit; preserve legacy result readability through an explicit advisory adapter.
- Update manifest reconciliation, eligibility, repro/final/audit reporting, and component-scoped retry behavior.

### A5/A7 — Batch preparation, dispatch, and commit

- `prep-batch`: deterministic, idempotent, appends no start/spawn events, spends no attempts; validates manifest membership and current eligibility; reuses the same prepared generation until dispatch.
- Prepared batch contents: frozen manifest content hash; ordered request IDs and generations; lane assignments; verbatim `buildScenarioPrompt` bodies; per-prompt SHA-256; output and scratch paths; canonical batch hash. Written atomically.
- `dispatch-batch`: the attempt-spending boundary immediately before launch; revalidates manifest hash, prompt hashes, paths, eligibility, lane auth; appends start/spawn events only for validated launch-ready requests; repeated calls never duplicate events.
- `commit-batch`: best-effort; validates the request set first, then commits every unit independently; never rolls back successful commits; per-unit outcomes `committed | already_committed | missing_result | invalid_result | stale_generation`; exit nonzero if any unit did not commit; retry-safe.

### A6 — Secure automatic lane auth

- Parallel execution requires complete, distinct `QA_LANE_<k>_USER/PASS` pairs, loaded only through the environment/config boundary; never persisted or logged.
- Missing or duplicate lane accounts → loud fallback to one serial lane; never parallel on a shared account.
- `ensure-lanes-authed`: direct serialized I/O with structured per-lane results; verify final app origin after authentication; redact credentials from diagnostics.
- `dispatch-batch` invokes lane auth/liveness automatically before charging attempts; the standalone verb remains for diagnosis.

### A8 — Filesystem scratch isolation

- Every attempt owns `scenarios/<id>/attempts/<generation>/scratch/`.
- `attemptScratchDir` created during preparation; exposed as `QA_BROWSER_SCRATCH_DIR` and `TMPDIR`.
- New `skills/qa-browser-test/templates/exec_briefing.md` injected through `buildScenarioPrompt`.
- Helper scripts and intermediate files must live inside the attempt scratch directory; unit-prefixed filenames are defense-in-depth only.

### B1/B2 — Upstream deterministic fixture and vacuity gates

- Shared capability grammar under `lib/`, consumed by both qa-plan-orchestrator and qa-browser-test.
- Plan annotations: `Fixture: FX_Name`; `Provides fixture capabilities: column-axis; axis-cardinality=2; attribute-on-column-axis`; `Requires fixture capabilities: column-axis; axis-cardinality>=2`.
- Metadata annotations never become executable setup/action steps.
- Deterministic Phase 5a and Phase 6 fixture-compatibility validation; axis/layout/structure ACs bind to fixtures declaring the required capabilities.
- Bounded deterministic vacuity lint: reorder/move-before/move-after/swap assertions fail when every bound fixture explicitly has axis cardinality below 2; unknown cardinality remains reviewer fallback.
- Update Phase 4 authoring prompts and Phase 5 reviewer rubric; add focused synthetic regression fixtures.
- Do not mutate the existing BCIN-8337 benchmark golden or its benchmark version. Historical BCIN-8337 AC 15/28/30/63 corrections, scenario-16 rewording, and re-execution remain out of scope.

## Compatibility Gate (every affected phase)

- Work only on a temporary copy of the frozen BCIN-8194 fixture/run (`output/qa-browser-test/BCIN-8194/` in the main checkout; never mutate the original run directory).
- Frozen manifest bytes and `content_hash` remain unchanged.
- Resume does not report schema staleness.
- Completed statuses and journals preserved; completed units not redispatched; status totals stable.

## Repository Constraints (inherited, binding)

- TDD mandatory; functional/immutable design; no shared mutable state; modules < 200 lines; functions < 50 lines.
- Use existing `lib/` infrastructure and post-sharding progress/object seams; native `fetch`; no GitHub Actions; never commit secrets; preserve unrelated user changes.
- Before every commit: `npm test && git diff --check` both exit 0; stage only the files named by the task.

## Verification (before declaring completion)

- Focused Vitest/subprocess suites after every task; end-to-end coverage for old/new manifest schemas, serial/parallel eligibility parity, component-scoped readiness, batch idempotency, lane fallback, scratch isolation.
- Frozen BCIN-8194 compatibility suite; `npm test`; corresponding Bash tests where they exist.
- `git diff` + `git diff --check` inspection; superpowers:verification-before-completion.
- Report commits, tests, remaining risks, and deviations from this contract.
