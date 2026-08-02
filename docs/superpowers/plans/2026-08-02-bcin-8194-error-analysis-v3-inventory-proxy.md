# Plan: BCIN-8194 error-analysis contract, inventory reuse, proxy fallback, and pilot

## Context

The approved scope is the `qa-browser-test` error-analysis run for BCIN-8194:

- Feature: `BCIN-8194`
- Historical run: `20260801T081000Z-f3033c81`
- Feedback store:
  `/Users/xuyin/Documents/Repository/qa-skills/output/.annotations/qa-browser-test/BCIN-8194/20260801T081000Z-f3033c81.jsonl`
- Historical run directory:
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/20260801T081000Z-f3033c81`
- Implementation worktree:
  `/Users/xuyin/.codex/worktrees/e543/qa-skills`
- Integration branch:
  `codex/bcin-8194-error-analysis-v3`

All code changes, tests, and pilot commands must be made from the implementation worktree.
Do not edit code in `/Users/xuyin/Documents/Repository/qa-skills`.

The feedback JSONL contains ten append-only records that fold into six current annotations:

1. Explain the physical source, producer, consumer, activation condition, and effect of absent
   dependency-classification inputs and outputs.
2. Show the complete canonical `objects_to_create/` store, including metadata and every shard.
3. Show each agent's model, prompt, spawn manifest, output, lifecycle, and timing.
4. Show each stage's explicit start and end timestamps.
5. Render PNG artifacts as images.
6. Show each annotation's physical JSONL storage path and latest line number.

The historical run's `coverage_execution_manifest.json` declares
`coverage_contract_version: 3`. The current dashboard nevertheless declares legacy v2 artifacts
as missing, including `objects_to_create.json`, `test_progress.md`, and
`test_progress/manifest.json`, while failing to attribute existing canonical shards to Stage 2.

The principal causes are:

- `skills/qa-browser-test/scripts/lib/trace/stageDeclaredOutputs.mjs:11` declares legacy and
  canonical alternatives at the same time.
- The canonical metadata and shard files are written but not all recorded as observed Stage 2
  outputs.
- `skills/qa-browser-test/scripts/lib/object-provisioning/inventoryQuery.mjs:12` treats inventory
  matches as advisory and silently degrades every read failure to no matches.
- LLM completion records can replace the measured model value with a raw string, which the
  dashboard view model does not render.
- Stage timing reduction relies on cost lifecycle events even when historical trace lifecycle
  records contain the only usable start/end evidence.
- `tools/run-dashboard/server.mjs:521` drops the annotation store path returned by the I/O layer.
- The artifact endpoint serves PNG bytes generically and the client reads every artifact as text.
- Browser bootstrap maps proxy environment variables but does not guarantee that the first
  `playwright-cli open` applies proxy and TLS launch settings through a Playwright config.

The committed environment inventory currently exists for `tec-l-1183620`, with six category
files and 261 objects. Its user inventory contains distinct BCIN-8194 login-capable users,
including full-privilege and specialized subscription-role users. There is no committed
`tec-l-118320` inventory in this checkout; the implementation must work for it automatically
when that environment gains an inventory store.

Stage 6 is already parallel by default: `QA_BROWSER_LANES` defaults to five and
`QA_BROWSER_PARALLEL=false` forces serial execution. Parallel execution is safe only when every
effective lane has a distinct, compatible account and can see the fixtures assigned to it.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Version authority | One explicit `execution_contract.version` (`2` or `3`) drives the dashboard API and every version-sensitive widget | Let each widget infer a version from filenames | High: inference will drift and recreate mixed views |
| Invalid version evidence | Display a red `INVALID/MIXED CONTRACT` state and stop version-sensitive rendering | Guess whichever version has more artifacts | Medium: guessing hides corrupt trace data |
| Artifact applicability | Show only artifacts active for the declared version; inactive alternatives are omitted or `not applicable`, never `missing` | Continue listing every historical alternative | Medium |
| Historical compatibility | Normalize old records at read time without rewriting finalized run files | Backfill historical runs | High: backfill mutates evidence |
| Annotation location | Add absolute JSONL `storage_path` and latest physical `storage_line` to each folded annotation | Display one path only at page level | Low |
| Inventory reuse | Deterministically lock compatible inventory matches before the classifier; the LLM may decide only ambiguous matches | Continue advisory prompt-only reuse | High |
| Inventory failure | Missing store permits creation; a present but unreadable or digest-invalid store fails loudly | Silently create everything | Medium |
| Lane users | Select distinct capability-compatible users from the environment inventory by default | Require operators to hand-map every lane account | High |
| Unsafe parallelism | Loud serial fallback or block when users are missing, duplicated, incompatible, or fixture-invisible | Quietly share one user across parallel lanes | High: causes cross-lane contamination |
| Proxy activation | First run a direct `curl` probe with proxy inheritance disabled; use the configured proxy only after direct failure | Always use proxy when configured | Medium |
| Proxy configuration | CLI `--browser-proxy` overrides `QA_BROWSER_PROXY_SERVER`; no proxy IP is hard-coded | Read only inherited `HTTP_PROXY`/`HTTPS_PROXY` | Medium |
| Proxy evidence | Dashboard shows configured versus actually used proxy, sanitized server, probes, config path/digest, and reached origin | Log proxy choice only to console | Medium |
| PNG behavior | Serve an allow-listed `image/png` response and render it in a safe inline image viewer | Download-only or text preview | Low |

## Assumptions & open questions

All previously open questions are resolved:

1. Each annotation must show its absolute JSONL physical path and latest line number.
2. Inventory reuse applies only to compatible, verified objects and users.
3. Proxy use is configurable and conditional on a failed direct Library-host probe.
4. The finalized historical run is read-only.
5. The mandatory pilot uses `tec-l-1183620`; all code changes occur only in the implementation
   worktree.

Additional binding interpretation:

- The dashboard must explicitly display `Execution contract: v2` or `Execution contract: v3`.
  The displayed version is not decorative; it dictates artifact applicability throughout the
  dashboard.
- The pilot must start and be driven through finalization. Merely generating a run directory is
  insufficient.
- The pilot must attempt the default parallel path without setting `QA_BROWSER_LANES=1` or
  disabling parallel execution.
- A pilot counts as parallel only when at least two runnable P0 units are dispatched concurrently
  on distinct inventory-selected accounts. A serial fallback is evidence to diagnose, not a
  successful parallel pilot.
- Passwords and proxy credentials must never appear in run artifacts, trace records, dashboard
  responses, screenshots, or committed plan/test fixtures.

## Out of scope

- Scanning or creating a new `tec-l-118320` inventory store.
- Rewriting or backfilling the finalized historical run.
- Fixing BCIN-8194 product behavior.
- Executing mobile scenarios that the operator previously excluded from the pilot.
- Removing or rotating pre-existing environment credentials as part of this workstream.
- Adding unrestricted filesystem browsing to the dashboard.
- Merging the final integration branch into the repository base branch.

## Stages

**Integration branch:** `codex/bcin-8194-error-analysis-v3` — its existing worktree at
`/Users/xuyin/.codex/worktrees/e543/qa-skills` survives every stage. Stage branches are
`codex/bcin-8194-error-analysis-v3-s1` through `-s4` and merge only into the integration branch.

### Stage 1 — Contract-aware trace truth

**Milestone:** A run has one explicit v2/v3 execution contract, only active artifacts are
expected, every canonical shard is attributed to its producer, and historical agent/timing data
remain readable without modifying the run.

**Branch:** `codex/bcin-8194-error-analysis-v3-s1`

**Files touched:**

- `skills/qa-browser-test/scripts/lib/trace/stageDeclaredOutputs.mjs`
- `skills/qa-browser-test/scripts/lib/trace/stageDeclaredIo.mjs`
- `skills/qa-browser-test/scripts/lib/trace/observedIo.mjs`
- `skills/qa-browser-test/scripts/lib/trace/stageLegendNotes.mjs`
- `skills/qa-browser-test/scripts/lib/trace/stageTrace.mjs`
- Canonical object-promotion call sites under
  `skills/qa-browser-test/scripts/lib/object-provisioning/`
- `lib/run-trace/llm.mjs`
- `lib/run-trace/stageRollup.mjs`
- Associated tests under `skills/qa-browser-test/scripts/test/trace/` and
  `lib/run-trace/tests/`

Implementation slices, each completed red-green-refactor:

1. Add a public contract resolver returning version, source, validity, and artifact layout.
2. Make declared stage I/O depend on that contract; inactive version alternatives become
   `not applicable` rather than absent.
3. Add structured missing-artifact causality: producer, consumer/caller, source type, activation
   condition, absence reason, and impact.
4. Record the canonical manifest, metadata, every shard, and derived aggregate as observed outputs
   at the actual promotion boundary.
5. Normalize both measurement-shaped and historical raw-string LLM model values.
6. Add trace lifecycle start/end fallback when the cost lifecycle lacks a timestamp.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | v2 and v3 select mutually exclusive active artifacts | `npx vitest run skills/qa-browser-test/scripts/test/trace/stageDeclaredIo.test.mjs` | Exit 0; mixed-contract fixtures are rejected |
| A2 | Every canonical object-store file is attributed to Stage 2/5 at the actual write boundary | `npx vitest run skills/qa-browser-test/scripts/test/trace/observedIo.test.mjs` | Exit 0; manifest, metadata, shards, and derived aggregate asserted |
| A3 | Old and new agent model shapes fold to one renderable measurement | `npx vitest run lib/run-trace/tests/llm.test.mjs skills/qa-browser-test/scripts/test/trace/llmTrace.test.mjs` | Exit 0 |
| A4 | Stage start and end use lifecycle fallback without inventing time | `npx vitest run lib/run-trace/tests/stageRollup.test.mjs` | Exit 0 |

**Verification — eyeball:** none — this stage changes the trace/data contract and is fully
covered through public reducer interfaces.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| One explicit v2/v3 contract | A1 |
| No inactive-version false missing artifacts | A1 |
| Every canonical shard attributed | A2 |
| Historical agent models readable | A3 |
| Historical timing readable without mutation | A4 |

### Stage 2 — Inventory-first objects and parallel lane users

**Milestone:** A user-provided environment reuses compatible committed objects and users by
default, manifests every reuse decision, and dispatches parallel lanes only on distinct compatible
inventory accounts.

**Branch:** `codex/bcin-8194-error-analysis-v3-s2`

**Files touched:**

- `skills/qa-browser-test/scripts/lib/object-provisioning/inventoryQuery.mjs`
- `skills/qa-browser-test/scripts/lib/object-provisioning/inventorySeedBlock.mjs`
- `skills/qa-browser-test/scripts/lib/object-provisioning/seedAwarePrompt.mjs`
- `skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierBuilder.mjs`
- New focused inventory reuse decision/repository modules under
  `skills/qa-browser-test/scripts/lib/object-provisioning/`
- `skills/qa-browser-test/scripts/lib/browser-session/laneAuth.mjs`
- `skills/qa-browser-test/scripts/lib/browser-session/lanePreflight.mjs`
- New focused inventory lane-selection module under
  `skills/qa-browser-test/scripts/lib/browser-session/`
- Scenario batch selection/assignment call sites
- Associated tests

Implementation slices:

1. Resolve the environment ID and inventory store state as `absent`, `valid`, or `invalid`.
2. Write `context/inventory_reuse_manifest.json` containing the absolute store path, metadata
   digest, candidates, selected/rejected decisions, capability evidence, and fallback/create
   decision.
3. Lock deterministic compatible objects into the canonical object manifest as
   `created: true, reused_from_inventory: true`; prevent Stage 5 creator dispatch for them.
4. Fail loudly for a present invalid store; continue normal creation only when the store is absent.
5. Select a capability-aware pool of distinct login-capable users from the same environment
   inventory, driven by frozen P0 unit prerequisites.
6. Write redacted `context/lane_account_selection.json` with selected usernames/object IDs,
   source path/digest, capabilities, unit assignments, effective lane count, and fallback reason.
7. Keep the default five-lane ceiling. Use `min(5, runnable units, compatible distinct users)`;
   require at least two for a real parallel batch.
8. Preserve loud serial fallback/block behavior for missing, duplicate, incompatible, or
   fixture-invisible users. Never copy a password into a run artifact.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Deterministic compatible objects are reused and incompatible objects remain createable | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/inventoryQuery.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/inventoryReuseManifest.test.mjs` | Exit 0 |
| A2 | Reused objects produce no Stage 5 creator request | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/inventoryReuseDispatch.test.mjs` | Exit 0; creator count for reused IDs is zero |
| A3 | Inventory users are matched by unit capability and are pairwise distinct | `npx vitest run skills/qa-browser-test/scripts/test/browser-session/inventoryLaneSelection.test.mjs` | Exit 0 |
| A4 | Default lane count remains five and unsafe accounts force an attributed fallback/block | `npx vitest run skills/qa-browser-test/scripts/test/browser-session/laneAuth.test.mjs skills/qa-browser-test/scripts/test/browser-session/lanePreflight.test.mjs` | Exit 0 |

**Verification — eyeball:** none — Stage 3 renders the manifests produced here.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Compatible objects reused by default | A1 |
| Reused objects skip creation | A2 |
| Distinct compatible users selected from inventory | A3 |
| Parallel safety and loud fallback preserved | A4 |

### Stage 3 — Conditional proxy launch and complete dashboard

**Milestone:** Direct connectivity is attempted first, proxy fallback is configurable and applied
to the real browser launch only when required, and the dashboard explicitly dictates v2/v3 while
showing proxy, inventory, annotations, agents, timings, shards, and PNGs.

**Branch:** `codex/bcin-8194-error-analysis-v3-s3`

**Files touched:**

- `skills/qa-browser-test/scripts/run.sh` and its focused CLI parser modules
- New browser connectivity/config modules under
  `skills/qa-browser-test/scripts/lib/browser-session/`
- `skills/qa-browser-test/scripts/lib/browser-session/sessionBootstrap.mjs`
- `skills/qa-browser-test/scripts/lib/browser-session/sessionPreflight.mjs`
- `skills/qa-browser-test/scripts/lib/browser-session/ensureLanesAuthed.mjs`
- `lib/run-trace/annotationsIo.mjs`
- `lib/run-trace/dashboard/viewModel.mjs`
- `tools/run-dashboard/server.mjs`
- `tools/run-dashboard/static/dashboard.html`
- Associated tests

Implementation slices:

1. Add configurable `--browser-proxy <url>` with precedence over
   `QA_BROWSER_PROXY_SERVER`; retain neither as a hard-coded default.
2. Probe the Library URL directly with proxy inheritance disabled using bounded `curl` timeouts.
3. Only after direct failure, probe through the configured proxy. Block before Stage 5/6 when
   neither route reaches the host.
4. Generate `context/playwright.config.json`. Include `launchOptions.proxy` only when the proxy
   probe wins; always include Chrome channel, TLS handling, and the approved viewport.
5. Apply the exact run-local config to every first `playwright-cli open` in bootstrap, session
   preflight, and lane authentication.
6. Write `context/browser_preflight.json` with direct/proxy probe results, sanitized configured
   and used proxy, config path/digest, requested/reached origin, result, and error.
7. Add authoritative dashboard API `execution_contract` and prominent
   `Execution contract: v2|v3`. Every version-sensitive widget consumes that field.
8. Render `INVALID/MIXED CONTRACT` when evidence conflicts; never guess.
9. Add browser connectivity, object sourcing, and lane-selection panels. Show a proxy only when
   actually used, while distinguishing configured-but-unused state.
10. Add annotation `storage_path` and `storage_line` to global/run/phase/artifact views.
11. Add explicit stage start/end/duration/source and one agent-call table with model/reason,
    prompt, manifest, output, lifecycle, and timing.
12. Render all canonical shards under the producing stage.
13. Serve PNG with `image/png`, preserve binary integrity/confinement, render through `<img>`, and
    revoke client object URLs.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Direct success omits proxy; direct failure selects configured proxy; total failure blocks | `npx vitest run skills/qa-browser-test/scripts/test/browser-session/browserLaunchConfig.test.mjs skills/qa-browser-test/scripts/test/sessionPreflight.test.mjs` | Exit 0 |
| A2 | Bootstrap and lane auth use the same run-local config on first open | `npx vitest run skills/qa-browser-test/scripts/test/browser-session/sessionBootstrap.test.mjs skills/qa-browser-test/scripts/test/browser-session/ensureLanesAuthed.test.mjs` | Exit 0 |
| A3 | Annotation physical path/line reaches the API and UI | `npx vitest run lib/run-trace/tests/annotationsIo.test.mjs tools/run-dashboard/tests/annotationPopover.test.mjs` | Exit 0 |
| A4 | Version, proxy, inventory, lanes, agents, timestamps, and shards render from one view model | `npx vitest run lib/run-trace/tests/dashboardViewModel.test.mjs tools/run-dashboard/tests/dashboardPage.test.mjs tools/run-dashboard/tests/phaseCardRender.test.mjs` | Exit 0 |
| A5 | PNG MIME, bytes, size cap, and path confinement remain safe | `npx vitest run tools/run-dashboard/tests/server.test.mjs tools/run-dashboard/tests/pngViewer.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Historical v3 dashboard | Open BCIN-8194 run `20260801T081000Z-f3033c81` in the local dashboard | Header explicitly says v3; no inactive v2 artifacts are missing; every canonical shard is visible | `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/historical-contract.png` |
| E2 | Annotation popover | Open each current annotation from the historical run | Full absolute JSONL path and latest line are visible/copyable without layout clipping | `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/annotations.png` |
| E3 | Agent and stage evidence | Expand Stage 2 and another agent-backed stage | Start/end and model/prompt/manifest/output are legible and correctly grouped | `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/agents-timing.png` |
| E4 | PNG viewer | Open a PNG artifact from a run | Image renders, filename/path/hash remain visible, and no binary text appears | `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/png-viewer.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Conditional configurable proxy applied to real launch | A1, A2 |
| Dashboard dictates v2/v3 | A4, E1 |
| Proxy and connectivity visible | A4 |
| Annotation locations visible | A3, E2 |
| Agents/timings/shards complete | A4, E1, E3 |
| PNG safely viewable | A5, E4 |

### Stage 4 — Mandatory parallel BCIN-8194 pilot and final regression

**Milestone:** The historical run remains readable and a fresh finalized BCIN-8194 P0 pilot
proves real inventory reuse, conditional proxy fallback, distinct-user parallel execution, and the
complete dashboard experience.

**Branch:** `codex/bcin-8194-error-analysis-v3-s4`

**Files touched:**

- A reusable acceptance verifier under `skills/qa-browser-test/scripts/`
- Focused verifier tests
- Verification artifacts under
  `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/`
- The plan/handoff if actual pilot evidence requires clarification

Pilot procedure:

1. Run every repository and scope-specific automated gate from the implementation worktree.
2. Export the configured fallback proxy as
   `QA_BROWSER_PROXY_SERVER=http://10.23.37.244:8888`.
3. Do not set `QA_BROWSER_LANES=1` and do not disable `QA_BROWSER_PARALLEL`.
4. Start the pilot from the worktree:

   ```bash
   QA_LIBRARY_DEFAULT_URL=https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/auth/ui/loginPage \
   QA_BROWSER_PROXY_SERVER=http://10.23.37.244:8888 \
   bash skills/qa-browser-test/scripts/run.sh \
     --qa-plan /Users/xuyin/Documents/Repository/qa-skills/output/verification/qa-browser-test/BCIN-8194/pilot-input/qa_plan_final.md \
     --run-id BCIN-8194 \
     --scenario priority:P0 \
     --skip-confirm
   ```

   `QA_LIBRARY_DEFAULT_USER` and `QA_LIBRARY_DEFAULT_PASS` must already be supplied through the
   approved runtime secret channel. Inventory-selected lane credentials are resolved only at the
   runtime I/O boundary and never serialized.
5. Drive every emitted object/scenario manifest and resume cycle until the run is finalized.
6. Require `spawn_manifest_exec_batch.json` to report `parallel: true`, `lane_auth.json` to report
   `mode: parallel`, and at least two runnable P0 units to be assigned to distinct inventory users.
7. If safe parallel preconditions are not met, stop acceptance, preserve the attributed fallback
   evidence, fix the cause, and start a new pilot. Do not accept a serial run as proof.
8. Start the local error-analysis dashboard, inspect the historical and fresh runs, and capture all
   eyeball evidence before requesting confirmation.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Trace and dashboard suites | `npx vitest run lib/run-trace/tests/ tools/run-dashboard/tests/` | Exit 0 |
| A2 | QA-browser-test regression ratchet | `npm run ratchet:qbt` | Exit 0 |
| A3 | Trace regression ratchet | `npm run ratchet:trace` | Exit 0 |
| A4 | Full repository suite | `npm test` | Exit 0 |
| A5 | Fresh pilot acceptance contract | `node skills/qa-browser-test/scripts/verifyErrorAnalysisRun.mjs --feature BCIN-8194 --latest-finalized` | Exit 0; zero failed assertions |

The acceptance verifier must assert:

- The historical and fresh runs explicitly resolve to v3.
- No inactive v2 artifact appears as missing.
- Every canonical object-store shard is stage-attributed.
- All six current annotations expose the exact JSONL path and latest physical line.
- Every agent call has a model or explicit unmeasurable reason plus prompt/manifest/output.
- Every stage has start/end or an explicit historical absence reason.
- The fresh run records direct probe failure and proxy fallback success when that is the measured
  network state; if direct access succeeds, it records direct mode and does not claim proxy use.
- Browser preflight reached the expected Library origin.
- The inventory store path/digest and reused objects/users are manifested.
- No creator dispatch exists for a reused object.
- Effective execution is parallel, uses at least two distinct inventory-selected accounts, and
  has no silent account reuse.
- PNG endpoints and the inline viewer preserve MIME and bytes.
- The historical run files have not changed.

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Fresh pilot contract/connectivity | Open the fresh finalized BCIN-8194 run | Explicit v3, measured direct/proxy decision, reached origin, and no mixed artifacts | `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/fresh-contract-connectivity.png` |
| E2 | Fresh inventory reuse | Open Object sourcing and Lane accounts | Reused objects/users show inventory path/digest and capability evidence; no secret values | `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/fresh-inventory-reuse.png` |
| E3 | Fresh parallel execution | Open execution batch/lane details | Parallel mode, at least two distinct users, unit-to-lane mapping, no fallback | `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/fresh-parallel-lanes.png` |
| E4 | Historical/fresh comparison | Compare both run pages at 1680x1050 | Same version vocabulary and complete trace presentation; historical run remains read-only | `output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/historical-fresh-comparison.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Historical run remains compatible and unchanged | A5, E4 |
| Fresh run finalizes with truthful v3/proxy evidence | A5, E1 |
| Real inventory reuse is manifested | A5, E2 |
| Real distinct-user parallel execution occurs | A5, E3 |
| Complete dashboard experience is manually verified | E1, E2, E3, E4 |

## Final delivery gate

After all four stages close:

1. Run the full automated gates again in the same turn.
2. Use the repository's requesting-code-review workflow.
3. Open the final integration-to-base pull request; do not merge it without explicit user
   instruction.
4. Preserve the integration worktree and refresh the tracked handoff with pilot run ID, dashboard
   URL, verification commands, evidence paths, and any remaining limitations.
