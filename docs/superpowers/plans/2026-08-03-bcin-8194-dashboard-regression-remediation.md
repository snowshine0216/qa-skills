# Plan: BCIN-8194 dashboard regression remediation and clean rerun

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:executing-plans` to execute this plan stage by stage. Use TDD for every behavior change and `stage-done` at each stage boundary. The `qa-plan-orchestrator` skill governs the fresh run and its spawn-manifest loop.

**Goal:** Split the run dashboard into maintainable domains, make every Markdown artifact reliably open, show wall time and explicit input/output token accounting at phase and agent-call level, supply Phase 7 manual-gate accountability as an explicit fresh-run input, and prove all August 3 annotations resolved with a new normal-lane BCIN-8194 dry run.

**Architecture:** Replace the 2,563-line monolithic page with browser-native domain modules and domain CSS, then treat the complete allow-listed shell/module/style graph and server as one runtime by pinning all asset bytes when the process starts. Make Markdown negotiation backward-compatible so a stale process degrades to a readable Raw view instead of parsing Markdown as JSON. Project phase wall-time/token aggregates and per-call token components in the pure dashboard view model. Add a validated `--execution-gate-assignments-file` ingestion boundary before Phase 0 so required owner/evidence-schema data is present from the start of a run rather than patched into its output at Phase 7. Detailed frontend design: `docs/superpowers/specs/2026-08-03-bcin-8194-dashboard-regression-remediation-design.md`.

**Tech stack:** Bash CLI, Node.js 25+ ECMAScript modules, `node:http`, JSDOM, `markdown-it` 14.1.0, Vitest, Bats, Playwright CLI for live-browser evidence, append-only run trace/report artifacts.

## Global constraints

- Work on integration branch `codex/bcin-8194-dashboard-regression-remediation`; stage branches are `-s1` through `-s3`.
- Preserve the annotated run `output/qa-plan-orchestrator/BCIN-8194/runs/20260803T051337Z-9839a5ca` and its annotation JSONL as immutable evidence.
- TDD is mandatory: reproduce each defect at the real failing seam, observe the red test, then implement the minimum repair.
- Do not infer or fabricate runtime model identity, timing provenance, token usage, gate ownership, or evidence claims.
- Do not write the manual-gate assignment directly into a newly minted run directory. It must enter through the explicit CLI input and be validated before Phase 0.
- Keep the dashboard's no-`innerHTML` invariant, raw-Markdown HTML disabled, unsafe URL schemes rejected, artifact path confinement intact, and annotation history append-only.
- Keep every new JavaScript module under 200 lines and every function under 50 lines; keep pure validation/display transforms separate from filesystem, HTTP, and DOM effects.
- Keep `dashboard.html` as a semantic shell with no inline application JavaScript or CSS. Use browser-native ECMAScript modules; do not add a bundler, framework, or generated frontend build artifact.
- Define phase wall time as earliest attempt open through latest attempt close only when every attempt has complete, parseable, non-negative timestamps. One invalid/incomplete attempt makes the whole phase unmeasured; zero attempts is exactly `0s`.
- Define every displayed token total as input + output only. Cache read/creation remain separate. A per-call total is numeric only when both components are known; phase lower bounds sum every known component and count each partial/unmeasured call once.
- The exit rerun is `--dry-run`, normal/non-exhaustive, sibling discovery disabled by default, and uses the supplied local PNG frames. It must not notify Feishu or Teams.
- The rerun must finish under the normal `FQPO_PHASE_MAX_ATTEMPTS=5`; do not use the previous `FQPO_PHASE_MAX_ATTEMPTS=0` escape.

## Context

The new annotation ledger is `/Users/xuyin/Documents/Repository/qa-skills/output/.annotations/qa-plan-orchestrator/BCIN-8194/20260803T051337Z-9839a5ca.jsonl`:

- Lines 1, 2, 6, and 7 report that Markdown artifacts fail with `Unexpected token '#', "# Wiki Kno"... is not valid JSON` and the same failure for `# Runtime`.
- Lines 3–5 report `8s · unavailable` in the attempt header.
- Lines 8–9 report `source unknown` in Phase 1's model column and ask whether Tokens means input or input + output.
- Line 10 reports Phase 7 refusing promotion because 14 manual-gated campaigns had no owner or typed evidence schema.

The handoff at `docs/handoffs/2026-08-03-bcin-8194-annotation-remediation.md` says Stage 5 passed unit/repository gates, but it also records that every dashboard eyeball gate E1–E3 remained uncaptured. That allowed the server/client interaction regression to escape despite 17,046 passing Vitest tests.

Root-cause evidence:

- `tools/run-dashboard/server.mjs:640-652` rereads `static/dashboard.html` on every page request, while `startServer` at lines 687–706 keeps the imported route/view-model code in memory for the lifetime of the Node process.
- The Markdown change added a client-side `view=rendered` request and unconditional `rendered.json()` at `tools/run-dashboard/static/dashboard.html:2306-2340` plus a server-side JSON branch at `tools/run-dashboard/server.mjs:457-459`.
- A dashboard process started before that server branch landed could therefore serve the newly updated HTML from disk while still running the old route in memory. The old route ignored `view=rendered` and returned raw `# Markdown`; the new client parsed those bytes as JSON, reproducing the exact annotation.
- The same stale server omitted the newly added `model_source` projection, so the new page rendered `source unknown`. A missing timing-source field was likewise presented as bare `unavailable`, even when duration remained measurable.
- Restarting the current server and opening the same archived `context/wiki_knowledge_BCIN-8194.md` succeeds in a live browser with Rendered/Raw controls. Current API output also reports Phase 0 `timing_source: "cost"` and all four Phase 1 calls as `model_source: "dispatch_receipt"`; the archived receipts attest `gpt-5.6-terra`.
- Prior tests covered the two Markdown halves independently: `server.test.mjs` asserted the rendered endpoint's JSON, while `phaseCardRender.test.mjs` injected an already-correct `{ kind, raw, html }` payload directly. No test called `openArtifact` through both fetch/decode/render boundaries, and no test simulated a server process surviving a page-file update.
- `context/execution_gate_assignments_BCIN-8194.json` was created manually at 17:55, after the Phase 7 failure, and the valid contract was written at 18:03. `executionContractEmission.mjs:166` only reads that optional run-local file at promotion time; `run.sh` has no supported input flag for it. The schema gate was correct, but the workflow discovered a required external prerequisite late and forced an output-directory patch.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Dashboard structure | Full domain split into a semantic shell, core modules, view modules, and domain CSS; no bundler | Extract only the Markdown viewer | Medium; broad file move, but pure module interfaces and contract tests constrain it |
| Dashboard process coherency | Read and pin the complete explicit dashboard asset allow-list once in `startServer`; use deterministic revision-scoped asset URLs and reject cross-revision requests | Pin only `dashboard.html` | Low after the split; isolated to asset loading and route tests |
| Markdown wire flow | One `view=rendered` request returns `{ kind, raw, html }` plus the artifact SHA; content type is checked before JSON decoding | Keep the current raw fetch followed by a second rendered fetch | Medium; client and endpoint tests change together, while the raw endpoint remains backward compatible |
| Stale-server behavior | Open a safe Raw view with a visible “restart dashboard for rendered Markdown” warning when `view=rendered` returns `text/plain`; never throw a JSON syntax error | Hard-fail with a restart instruction | Low |
| Markdown detection | Use the physical artifact `path` extension, not the display `name`/label | Keep label-based detection | Low; fixes title-labelled Markdown links as well as artifact-table rows |
| Timing provenance copy | Render `cost`, `trace`, and `cost+trace_fallback` as explicit phrases; missing source with a known duration becomes only “source not recorded” unless a revision mismatch was positively detected | Always prescribe a dashboard restart | Low |
| Phase headline metrics | Immediately after disposition, show elapsed wall time and phase input + output tokens; preserve partial/unmeasured states | Keep metrics only in expanded details | Low; additive view-model fields and one header component |
| Agent-call token presentation | Show `Input tokens`, `Output tokens`, `Input + output tokens`, `Cache read tokens`, `Cache creation tokens`, and a dedicated `Token source` column | Keep one ambiguous `Tokens` column | Low; stored usage already has the components |
| Manual-gate input | Add `--execution-gate-assignments-file <path>`, validate it, and atomically ingest it before Phase 0 | Continue manually placing a file in `context/` before Phase 7 | Medium; CLI/docs/tests and run initialization move together |
| BCIN-8194 gate accountability | Reuse the already recorded `xuyin@microstrategy.com` route assignments and typed schemas as the explicit input to this rerun | Ask for new owners/schemas | High if wrong because the owner is accountable for execution evidence; plan approval explicitly confirms reuse |

## Assumptions & open questions

- Approval of this plan confirms that `xuyin@microstrategy.com` remains the accountable owner for the API, Workstation-native, mobile, and general manual gates in the new BCIN-8194 run, and that the typed schemas in the August 3 assignment artifact may be reused as input. If that is not intended, execution pauses before Stage 2.
- The authoritative request remains `/Users/xuyin/Documents/Repository/qa-skills/output/.requests/BCIN-8194-eyeball.md`.
- The authoritative UX input remains the 12 PNGs under `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260717T011413Z-6d796d22/context/figma_frames`.
- “Everything fixed” covers all four current annotation IDs plus preservation of the 13/13 prior annotation exit checks.
- “Token cost” means option 1 selected by the operator: token counts, not currency. The headline uses input + output; the Agent Calls table exposes input, output, their sum, and both cache categories explicitly.
- No other open question blocks implementation.

## Out of scope

- Rewriting or retracting the annotation ledger.
- Removing the execution-contract manual-gate requirement or auto-inventing owners.
- Browser-executing the generated QA plan.
- Merging to `main` is authorized for this remediation; each stage still requires its reviewed PR and passing gates before merge.
- Changing model tiers, notification policy, sibling-plan defaults, or the product behavior described by BCIN-8194.

## Stages

**Integration branch:** `codex/bcin-8194-dashboard-regression-remediation`

### Stage 1 — Domain-split coherent dashboard, truthful metrics, and end-to-end Markdown viewer

**Milestone:** The monolithic dashboard is replaced by focused domain modules/styles; one dashboard process never mixes asset or server versions; every present `.md` artifact opens without JSON-decoding failure; and every phase headline plus Agent Calls row states wall-time/token semantics explicitly.

**Branch:** `codex/bcin-8194-dashboard-regression-remediation-s1`

**Files touched:** `tools/run-dashboard/server.mjs`, `tools/run-dashboard/dashboardAssets.mjs` (new), `tools/run-dashboard/static/dashboard.html`, new focused files under `tools/run-dashboard/static/{core,views,styles}/`, `tools/run-dashboard/static/app.mjs` (new), `lib/run-trace/dashboard/viewModel.mjs`, `lib/run-trace/tests/dashboardViewModel.test.mjs`, focused tests under `tools/run-dashboard/tests/`, and `tools/run-dashboard/README.md`.

#### Task 1.1 — Lock the real regression seam red

- [ ] Add a `phaseCardRender.test.mjs` case that invokes `openArtifact` through an actual artifact anchor, with the rendered request returning `200 text/plain` and `# Wiki Knowledge...`; assert the promise does not reject, L3 opens, raw bytes are readable, and a restart warning is visible. Run it and record the current `Unexpected token '# ... is not valid JSON` failure.
- [ ] Add a server test that starts with temporary shell/module/style assets containing marker A, changes all three on disk to marker B after `startServer`, and expects subsequent requests from that process to keep returning marker A. Run it and record the current mixed-version behavior.
- [ ] Add a happy-path `openArtifact` test that uses the real response sequence instead of injecting the final viewer payload and asserts Rendered is selected, Raw toggles correctly, and the SHA shown is the rendered response's artifact SHA.
- [ ] Add view-model red cases proving phase wall time is earliest-open to latest-close rather than summed attempt duration, and proving partial token usage cannot become an exact total or zero.
- [ ] Add wall-time twins for missing open, missing close, malformed timestamp, close-before-open, mixed complete/incomplete attempts, an open attempt, and zero attempts. Every incomplete/malformed twin must make the whole phase unmeasured.
- [ ] Add token twins where input only, output only, neither, and both are measured; assert per-call totals require both components and phase lower bounds sum individually known components without double-counting partial calls.
- [ ] Add DOM red cases for the phase headline position and all six explicit Agent Calls accounting/provenance columns.

#### Task 1.2 — Split the dashboard by domain

- [ ] Reduce `dashboard.html` to the semantic shell, stylesheet links, mount points, and one `<script type="module" src="...">`; leave no inline application JavaScript or CSS.
- [ ] Extract side-effect-free primitives into `core/dom.mjs` and `core/format.mjs`; isolate fetch/response negotiation in `core/api.mjs`, navigation in `core/navigation.mjs`, and immutable state transitions in `core/state.mjs`.
- [ ] Extract L0 feature board, L1 run timeline, L2 phase ledger/run record/attempt detail/agent calls, L3 artifact viewer, and annotations into focused `views/*.mjs` modules. `app.mjs` composes them and owns boot only.
- [ ] Split styles by base/shell/ledger/tables/viewer/annotations domains. Preserve the existing visual behavior; this stage is structural remediation, not a redesign.
- [ ] Keep every new JavaScript module below 200 lines and every function below 50 lines. Add a boundary test that rejects inline app code, missing imports/assets, circular domain dependencies, and oversized new JavaScript modules.
- [ ] Import extracted pure modules directly in Vitest instead of evaluating copied fragments from the old inline script.

#### Task 1.3 — Pin the full asset graph and make Markdown negotiation backward compatible

- [ ] Add an explicit immutable asset manifest mapping each shell/module/style URL to a repository path and content type. Compute the revision as SHA-256 over the sorted route/content-type/byte tuples, including the shell template before placeholder substitution; inject `/assets/<revision>/...` URLs into the served shell.
- [ ] `startServer` reads the full allow-list before listening and serves only those startup bytes with the shared revision, `cache-control: no-store`, and `x-content-type-options: nosniff`. The app sends its expected revision on API requests; a server restarted between shell/subresource/API requests returns `409 dashboard_revision_mismatch` and a reload instruction instead of mixing runtimes.
- [ ] Return 404 for unknown assets and traversal-shaped paths; never turn the new static route into general filesystem serving.
- [ ] Change `GET /api/artifact?...&view=rendered` to return `{ kind: "markdown", raw, html }`, `application/json`, `x-artifact-sha256`, `cache-control: no-store`, and `nosniff`. Preserve the existing raw artifact endpoint for old clients.
- [ ] Change `openArtifact` to detect Markdown from `artifact.path`, request the rendered representation once, inspect `content-type` before parsing, and fall back to `{ kind: "markdown-raw", raw, restartRequired: true }` when an older server returns text.
- [ ] Keep `DOMParser` + `document.importNode`; do not introduce `innerHTML`. Render the fallback warning and Raw bytes with `textContent`.

#### Task 1.4 — Project and display wall time, provenance, and explicit token accounting

- [ ] Extend `llmRow` without collapsing usage: expose `tokens_input`, `tokens_output`, `tokens_total`, `tokens_cache_read`, and `tokens_cache_creation`, plus measurement reason and token source. `tokens_total` must equal input + output and exclude both cache fields.
- [ ] Add a pure phase aggregate with `wall_time_ms`, `wall_time_reason`, input/output/total/cache components, fully-measured/partially-measured/unmeasured-call counts, and the affected attempt/call IDs. Any invalid/incomplete attempt invalidates the entire wall interval; zero attempts is exact zero.
- [ ] Sum every individually known input/output component into the phase lower bound. A call is fully measured only when both are known; partial/unmeasured calls enter `unmeasured_call_count` exactly once. A per-call `tokens_total` is numeric only when both components are known.
- [ ] Render phase metrics immediately after `phase.disposition_label`: `closed · wall 2m 14s · 18.6k input + output tokens`. Use `0 input + output tokens` only when the phase has zero agent calls; otherwise preserve `unmeasured` or `at least ... · N calls unmeasured`.
- [ ] Replace the Agent Calls `Tokens` column with explicit `Input tokens`, `Output tokens`, `Input + output tokens`, `Cache read tokens`, `Cache creation tokens`, and `Token source` columns. Explain that the sum excludes cache usage.
- [ ] Add pure display helpers in `core/format.mjs` for timing and model-source labels. A known duration with no source says only `source not recorded`; `cost`, `trace`, and `cost+trace_fallback` receive explicit human-readable labels. A restart instruction is reserved for a positively detected revision mismatch or rendered-Markdown compatibility fallback.
- [ ] Map `dispatch_receipt` to `receipt-attested`; preserve honest unknown-runtime states and their reason text.
- [ ] Add DOM assertions for Phase 0's headline metric placement/timing source, Phase 1 `gpt-5.6-terra receipt-attested`, no `source unknown`, correct exact/lower-bound/unmeasured phase token copy, and all six explicit Agent Calls accounting/provenance headers/values.
- [ ] Test response negotiation for `application/json; charset=utf-8`, `text/plain; charset=utf-8`, non-2xx responses, and malformed JSON carrying a JSON content type; every failure reaches a specific viewer error/fallback rather than a raw syntax exception.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Startup-pinned asset graph, revision mismatch, live artifact endpoint, and security headers | `npx vitest run tools/run-dashboard/tests/server.test.mjs tools/run-dashboard/tests/dashboardAssets.test.mjs` | Exit 0; shell/module/style bytes stay on one deterministic revision; restart mismatch returns 409; allow-list/content-type/traversal tests and `{kind,raw,html}` endpoint cases pass |
| A2 | Full client fetch/decode/render seam and module boundaries | `npx vitest run tools/run-dashboard/tests/phaseCardRender.test.mjs tools/run-dashboard/tests/markdownRenderer.test.mjs tools/run-dashboard/tests/dashboardPage.test.mjs tools/run-dashboard/tests/dashboardModules.test.mjs` | Exit 0; no Markdown bytes are JSON-decoded without JSON content type; no inline app code, missing asset, circular domain import, or oversized JavaScript module |
| A3 | View-model accounting and dashboard-focused regression set | `npx vitest run tools/run-dashboard/tests/*.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs lib/run-trace/tests/dispatchReceipt.test.mjs` | Exit 0; wall time and token completeness/cache-exclusion cases pass |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Archived BCIN-8194 Markdown, phase headlines, and Agent Calls | Start `node tools/run-dashboard/server.mjs --port 0 --main-root /Users/xuyin/Documents/Repository/qa-skills`, open run `20260803T051337Z-9839a5ca`, open `context/wiki_knowledge_BCIN-8194.md` and `context/runtime_setup_BCIN-8194.md`, then expand P0/P1 | Markdown headings render; Raw shows `#` bytes; no failure banner; each row shows wall time and input + output tokens immediately after disposition; Phase 1 models are receipt-attested; Agent Calls exposes input/output/sum/cache columns | `output/verification/bcin-8194-dashboard-regression-remediation/s1/dashboard-markdown-phase-metrics-and-agent-calls.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Shell/module/style/server versions cannot split within one process | A1 |
| Dashboard domains are maintainable, importable, and bounded | A2 |
| Current and stale-server Markdown flows never JSON-parse raw Markdown | A1, A2, E1 |
| Rendered/Raw controls remain safe and usable | A2, E1 |
| Phase wall time and input + output totals are correctly placed and honest about partial data | A2, A3, E1 |
| Agent-call input, output, sum, cache categories, and token source are explicit | A2, A3, E1 |

### Stage 2 — First-class manual-gate assignment input

**Milestone:** A fresh run can accept, validate, hash, and copy manual-gate assignments before Phase 0; invalid or changed assignments fail before evidence collection, and Phase 7 consumes only the canonical validated run copy.

**Branch:** `codex/bcin-8194-dashboard-regression-remediation-s2`

**Files touched:** `skills/qa-plan-orchestrator/scripts/run.sh`, `skills/qa-plan-orchestrator/scripts/lib/execution/executionGateAssignmentsInput.mjs` (new), `skills/qa-plan-orchestrator/scripts/lib/execution/executionContractEmission.mjs`, `skills/qa-plan-orchestrator/scripts/test/execution/executionGateAssignmentsInput.test.mjs` (new), `skills/qa-plan-orchestrator/scripts/test/execution/executionContractEmission.parity.test.mjs`, `skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs`, `skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs`, `tests/bash/run-sh-help-no-nvm.bats`, `tests/bash/orchestrator-paths.bats`, `skills/qa-plan-orchestrator/SKILL.md`.

#### Task 2.1 — Add red CLI and validation cases

- [ ] Add Bats cases for missing flag value, unreadable path, malformed JSON, and a valid readable file; assert all bad input exits 1 before any phase starts.
- [ ] Add pure Vitest cases for an empty owner, missing/non-typed evidence schema, wrong scope, duplicate `schema_id`/`route_id`, and valid `api`, `manual`, `mobile`, and `workstation_native_editor` assignments.
- [ ] Add idempotency cases: resume without repeating the flag reuses the canonical copy; repeating the same digest succeeds; a different digest refuses rather than silently changing accountability.

#### Task 2.2 — Implement the ingestion boundary

- [ ] Parse `--execution-gate-assignments-file <path>` in `run.sh`, export a dedicated environment variable, and add it to help/SKILL/CLI parity.
- [ ] Implement `validateExecutionGateAssignmentsDocument(document)` as a pure transform using the existing typed evidence-schema validator and uniqueness rules.
- [ ] Implement `ingestExecutionGateAssignments({ sourcePath, runDir, featureId })` at the I/O edge: resolve/read without mutating the source, validate, compute SHA-256, and atomically write `context/execution_gate_assignments_<KEY>.json` plus input provenance that records basename/digest but not an arbitrary operator absolute path.
- [ ] Run ingestion immediately after the run directory is resolved and before Phase 0. Phase 7 continues reading only the canonical context path.
- [ ] Immediately after resolution, print one machine-readable `RUN_DIR: <absolute-path>` line before Phase 0. Add a Bats assertion so external orchestration can bind all resumes and verification to the minted run rather than `latest`.
- [ ] Make error copy name the CLI remedy and distinguish `missing`, `unreadable`, `invalid JSON`, `schema invalid`, and `digest changed`.

#### Task 2.3 — Lock the BCIN-8194 Phase 7 path

- [ ] Add a promotion test whose plan yields API/mobile/Workstation/manual campaigns and whose ingested assignments produce a valid schema-v3 contract with a unique gate per campaign.
- [ ] Add the negative twin proving the same plan refuses before promotion when the canonical file is absent; retain the fail-closed schema behavior.
- [ ] Update documentation so “asks who closes the gate up front” matches the executable CLI path and no longer instructs operators to patch a run directory.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Assignment parser, schema validation, and idempotent copy | `npx vitest run skills/qa-plan-orchestrator/scripts/test/execution/executionGateAssignmentsInput.test.mjs skills/qa-plan-orchestrator/scripts/test/execution/executionContractEmission.parity.test.mjs skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs` | Exit 0 |
| A2 | CLI/help/run-path signal behavior | `npx bats tests/bash/run-sh-help-no-nvm.bats tests/bash/orchestrator-paths.bats` | Exit 0; the exact resolved run path is emitted once before Phase 0 |
| A3 | CLI and SKILL documentation parity | `npx vitest run skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | CLI help and preflight failure copy | Run `bash skills/qa-plan-orchestrator/scripts/run.sh --help` and the focused Bats fixture's invalid-input invocation | The flag is self-explanatory; invalid ownership/schema fails before “Phase 0”; the remedy never tells the operator to edit `output/` manually | `output/verification/bcin-8194-dashboard-regression-remediation/s2/manual-gate-input.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Required accountability enters through a supported input | A1, A2, A3, E1 |
| Invalid or changed accountability fails early | A1, A2, E1 |
| Phase 7 still fails closed and accepts a complete BCIN-8194 contract | A1 |

### Stage 3 — Repository gate and fresh BCIN-8194 exit run

**Milestone:** The repository gates pass, and a brand-new normal-lane BCIN-8194 dry run completes without the annotated Phase 7 error; its durable data and live dashboard satisfy every prior and current annotation-specific assertion.

**Branch:** `codex/bcin-8194-dashboard-regression-remediation-s3`

**Pull request:** [#641](https://github.com/xuyin_mstr/qa-skills/pull/641) — reviewed and authorized for merge to `main` after required checks.

**Files touched:** the BCIN exit-verifier modules and fixtures; refine transaction, disposition-rendering, prompt-path, dependency-classification, collapse-lineage, and execution-projection modules with focused tests; the BCIN-8194 collapse map and generated knowledge articles; release/plan/handoff documentation; and generated gitignored `output/verification/bcin-8194-dashboard-regression-remediation/s3/` evidence.

#### Task 3.1 — Extend the exit verifier before spending the rerun

- [x] Add frozen-fixture red cases for: a measured duration with no timing source, a receipt-backed call that projects no model source, any Phase 7 error matching the manual-gate owner/schema failure, and an invalid/missing required manual gate in `qa_execution_contract.json`.
- [x] Extend `verifyBcin8194AnnotationExit.mjs` so the old 13 checks remain and the new checks require: finalized/pass/0 violations, no Phase 7 assignment-schema failure anywhere in the trace/report, a valid typed gate for every gated campaign, complete receipt-backed Phase 1 models, and explicit timing provenance.
- [x] Keep dashboard interaction assertions in dashboard tests; the run verifier checks durable inputs/outputs, not DOM internals.

#### Task 3.2 — Run repository gates

- [x] Run focused Stage 1 and Stage 2 suites again.
- [x] Run `npm run ratchet:trace`, `npm run ratchet:qpo`, `npm run eval:wiki-retrieval`, `npm run eval:sibling-retrieval`, and `npm run eval:execution-contract-shadow`.
- [x] Run `npm test` and require zero failures. Run `npm run test:bash:cleanup` and require 13/13 cleanup checks.

#### Task 3.3 — Execute a clean normal-lane run

- [x] Invoke exactly:

```bash
QA_SKILLS_MAIN_ROOT=/Users/xuyin/Documents/Repository/qa-skills \
  bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 \
  --dry-run \
  --request-file /Users/xuyin/Documents/Repository/qa-skills/output/.requests/BCIN-8194-eyeball.md \
  --figma-frames-dir /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260717T011413Z-6d796d22/context/figma_frames \
  --execution-gate-assignments-file /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260803T051337Z-9839a5ca/context/execution_gate_assignments_BCIN-8194.json
```

- [x] Capture the first invocation's emitted `RUN_DIR:` value verbatim in `output/verification/bcin-8194-dashboard-regression-remediation/s3/fresh-run-path.txt`. Assert its parent is `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs`, its basename differs from `20260803T051337Z-9839a5ca`, and it did not exist before this invocation.
- [x] Follow every `SPAWN_MANIFEST:` through the `qa-plan-orchestrator` native Codex dispatch contract, write each response to its exact output file, and resume until finalization. Do not use `FQPO_PHASE_MAX_ATTEMPTS=0`, hand-edit run artifacts, enable sibling discovery, or bypass a new halt.
- [x] Every resume uses the captured run basename explicitly with `--resume --run-id <captured-run-id>` and the same `QA_SKILLS_MAIN_ROOT`; no Stage 3 check reads or resolves the mutable `latest` pointer.
- [x] Record any genuine operator halt rather than converting it into a pass. The rejected candidates and their exact failed checks are retained below; the authoritative run used the default five-attempt ceiling and reached at most attempt 3.

#### Task 3.4 — Prove the archived and fresh UI flows

- [x] Run the extended exit verifier against the new run directory; all 19 checks pass.
- [x] Start a new dashboard process on `--port 0` from the integration branch. Playwright opened every Markdown row in the archived and fresh runs: 70/70 and 60/60 present artifacts rendered with zero unexpected failures or browser errors; 15 and 5 declared-missing rows returned the expected 404 state.
- [x] Capture representative fresh-run screenshots for Markdown, phase headline wall-time/token metrics, Phase 1 model source and explicit Agent Calls token columns, and the Phase 7 contract/manual-gate state.
- [x] Restart the dashboard once and repeat both complete Markdown inventories; the same 70/70 and 60/60 present-artifact results passed after restart.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Extended annotation exit fixture | `npx vitest run skills/qa-plan-orchestrator/scripts/test/verification/verifyBcin8194AnnotationExit.test.mjs` | Exit 0 |
| A2 | Trace/QPO ratchets and offline retrieval/contract evaluations | `npm run ratchet:trace && npm run ratchet:qpo && npm run eval:wiki-retrieval && npm run eval:sibling-retrieval && npm run eval:execution-contract-shadow` | Exit 0 for all five commands |
| A3 | Full repository gate | `npm test` | Exit 0; zero Vitest/Bats failures |
| A4 | Cleanup gate | `npm run test:bash:cleanup` | Exit 0; 13/13 checks pass |
| A5 | Fresh run annotation verifier | `BCIN_RERUN_DIR="$(sed -n '1p' output/verification/bcin-8194-dashboard-regression-remediation/s3/fresh-run-path.txt)"; node skills/qa-plan-orchestrator/scripts/verifyBcin8194AnnotationExit.mjs "${BCIN_RERUN_DIR}"` | Exit 0; every legacy and round-2 check prints PASS for the captured run path |
| A6 | Fresh execution contract | `BCIN_RERUN_DIR="$(sed -n '1p' output/verification/bcin-8194-dashboard-regression-remediation/s3/fresh-run-path.txt)"; node --input-type=module -e 'import {readFile} from "node:fs/promises"; import {validateExecutionContract} from "./skills/qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs"; const c=JSON.parse(await readFile(process.argv[1],"utf8")); const r=validateExecutionContract(c); if(!r.ok) throw new Error(r.failures.join("; "))' "${BCIN_RERUN_DIR}/qa_execution_contract.json"` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Archived and fresh Markdown corpora | Archived run → Artifacts, then captured fresh run → Artifacts; two independent automated Playwright inventories/click sweeps plus representative screenshots | Each JSON inventory has one result per exact present `.md` path; every row passes; Rendered/Raw works; no JSON error or unchanged-screen failure | `output/verification/bcin-8194-dashboard-regression-remediation/s3/archived-all-markdown-open.json`, `s3/fresh-all-markdown-open.json`, `s3/archived-markdown-viewer.png`, and `s3/fresh-markdown-viewer.png` |
| E2 | Phase timing/model/token provenance | Fresh run → inspect every phase headline, then expand P0 and P1 | Every phase shows wall time plus input + output tokens immediately after disposition; P0 names its timing source; each Phase 1 call shows its receipt-attested model; Agent Calls identifies input, output, sum, cache read, and cache creation | `output/verification/bcin-8194-dashboard-regression-remediation/s3/phase-headline-walltime-and-tokens.png`, `s3/phase-headlines-and-agent-call-tokens.png`, and `s3/headline-and-agent-call-evidence.json` |
| E3 | Phase 7 gate state | Fresh run → P7 and open `qa_execution_contract.json` | No owner/schema promotion error; every non-browser campaign has an owner and typed evidence schema; run finalizes pass/0 violations | `output/verification/bcin-8194-dashboard-regression-remediation/s3/phase7-manual-gates.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Repository remains green | A1–A4 |
| Fresh run completes without the Phase 7 assignment failure | A5, A6, E3 |
| All legacy and current annotations are covered | A5, E1–E3 |
| Every present Markdown artifact opens in the live dashboard | E1 |
| Phase wall time and token totals plus per-call token components are truthful and explicit | A5, E2 |
| Classifier failure recovery is bounded across process resumes | production-path malformed-staging regression, QPO ratchet, independent SHIP review |

### Stage 3 completion evidence — 2026-08-05

- Authoritative run `20260804T150842Z-d00df121` remains finalized `pass` with zero violations; the exit verifier passed 19/19 after the final upstream merge and retry hardening.
- The repository gate passed 1,513 Vitest files / 17,717 tests, 12 intentional skips; 151 Bats with two expected skips; 12-suite isolation; and cleanup 13/13.
- Dashboard verification passed 11 focused files / 245 tests plus the Chromium PNG compatibility test. The four live Markdown sweeps remain archived 70 served + 15 expected missing and fresh 60 served + 5 expected missing, before and after restart, with zero unexpected failures or browser errors.
- Both architecture ratchets and all three offline evaluations passed. Wiki retrieval scored Recall@5, Precision@5, and NDCG@5 of 1.00 for BCIN-8194, BCIN-8038, and BCIN-8729 with zero selected hard negatives.
- A final review found that malformed real classifier staging could bypass the retry marker across resumes. The new production-path test proved the failure first; the emitter now cleans malformed staging, persists feedback, dispatches exactly one retry, and fails closed on later resumes. The follow-up review returned SHIP with no Critical or Important findings.

### Rejected Stage 3 candidate — 2026-08-04

- Run `20260804T070954Z-978e2c00` is retained as diagnostic evidence only. It passed the original 18 checks and UI replay, but independent pre-merge review found `FQPO_PHASE_MAX_ATTEMPTS=8` in its invocation trace and a Phase 5a fresh-spawn attempt 7, violating this plan's mandatory ceiling of five.
- The verifier now has a blocking `attempt-ceiling` check. A replacement fresh run with an absent/default or explicit value of 5 and no attempt above 5 is required before Stage 3 can close.

### Stage 3 closure evidence — 2026-08-05

- Rejected replacement `20260804T121337Z-20db7926`: 15/19 exit checks passed. It lost `raw_user_request_text` when Phase 0 spawned before its normal state save, so the request hash, required wiki selection, Phase 1 receipt projection, and Admin REST/I-Server feature coverage did not all survive resume.
- Authoritative run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121`. It finalized `pass` with zero report violations, a schema-v3 execution contract containing 36 campaigns for 53 scenarios, valid manual gates, default attempt ceiling 5, and maximum fresh-spawn attempt 3.
- Exit verifier: 19/19 passed, including 4/4 receipt-backed Phase 1 models, 15/15 truthful phase invocations, 120/120 reconciled material trace rows, Admin REST and I-Server coverage, and zero surviving Phase 7 owner/schema errors.
- Why the previous verification missed the critical Markdown defect: server endpoint and client rendering were tested separately; no browser test exercised fetch → content-type negotiation → decode → L3 rendering, no sweep opened every Markdown artifact, and no restart/stale-process scenario verified that shell and server code stayed on one revision.
- Enhancements: the dashboard now pins the full asset graph, safely falls back to Raw Markdown on an older text response, detects Markdown by physical path, and has complete archived/fresh pre- and post-restart corpus sweeps. Phase 0 now persists request/routing before any halt or spawn, Phase 6 rejects domain labels used as executable routes, Phase 7 exposes malformed classifier output precisely, and the verifier independently checks attempt ceilings.
- UI evidence: archived 85 Markdown rows (70 served, 15 expected missing), fresh 65 rows (60 served, 5 expected missing), both repeated after restart with zero failures and zero browser errors. All 14 phase headlines satisfy disposition → walltime → input+output order; the agent table exposes Input, Output, Input+output, Cache read, Cache creation, and Token source columns.
- Repository evidence: both ratchets; wiki, sibling, and execution-contract evaluations; 1,513 Vitest files / 17,714 tests; 151 Bats tests; isolation gate; cleanup 13/13; Chromium PNG compatibility; and 391 focused dashboard tests all pass.
