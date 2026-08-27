# Plan: Generic qa-wdio-author v2

## Context

`qa-wdio-author` is currently a successful proving-run implementation for one
BCED-5250 tracer, not a general WDIO author. The BCIN-9122 request exposed the
gap before any WDIO files were changed: the `bind` halt demanded item-description
roles even though the requested target was the existing SQL View spec
`ReportEditor_sqlView_1.spec.js` / `TC81200_1`.

The hard-coding is distributed across the complete pipeline:

| Area | Current source | Hard-coded behavior to remove |
|---|---|---|
| CLI/environment | `scripts/lib/cli/parseArgs.mjs:3-7,70-78`; `scripts/lib/cli/envMap.mjs:1-6` | Only `u6btx` and `pq2sm`; no arbitrary validated Library URL |
| Run identity | `scripts/lib/pipeline/runState.mjs:13-43` | `task.run_id` / `run.run_id` are the feature, not the minted run id; user roles are fixed to eligible/ineligible |
| Pipeline order | `scripts/lib/pipeline/stagePipeline.mjs:6-23`; `scripts/lib/pipeline/driveStages.mjs:70-117` | `bind` precedes the plan that would know whether bindings are needed; no discovery/analysis stage |
| Binding | `scripts/lib/bind/validateBindMap.mjs:1-24,49-123` | Fixed `homeDashboard`, `homeReport`, `folderDocument`, `folderReport`, and `folderPath` schema |
| Scenario selection | `scripts/lib/plan/tracerTcs.mjs:1-55`; `scripts/lib/plan/renderAutomationPlan.mjs:48-68` | Five fixed BCED cases and spec names |
| Machine plan | `scripts/lib/plan/renderAutomationPlan.mjs:141-168`; `scripts/lib/author/writeScriptFiles.mjs:31-47` | Markdown table is parsed as machine input; fixed XML/object/user renderers are always run |
| Paths/completion | `scripts/lib/author/paths.mjs:4-25`; `scripts/lib/author/confirmAuthor.mjs:17-44` | One config, two specs, two page objects, one API helper, and one item-description marker |
| Worktree | `scripts/lib/author/ensureWorktree.mjs:1-13,88-114`; `scripts/lib/plan/authoringTargets.mjs:11-28` | Absolute machine paths, `origin/m2021`, and one branch |
| Local green | `scripts/lib/local-run/buildLocalRunCommand.mjs:4-21`; `scripts/lib/local-run/evaluateLocalGreen.mjs:1-31` | One XML and five BCED prefixes |
| Pull request | `scripts/lib/pr/prConstants.mjs:1-7`; `scripts/lib/pr/openPullRequest.mjs:8-27` | One base, head, title, body, and repository |
| CI | `scripts/lib/ci/ciConstants.mjs:1-10`; `scripts/lib/ci/mustMatch.mjs:1-28`; `scripts/lib/ci/evaluateCiGreen.mjs:15-39` | One ConfigFile/base/head identity and one Jenkins script path |
| Active docs | `SKILL.md`; `references/*.md` | The skill contract and halt guidance describe the BCED tracer as if it were the general workflow |
| Trace/accounting | `scripts/lib/pipeline/stageLifecycle.mjs:24-89`; `scripts/lib/author/buildAuthorManifest.mjs:14-30` | Stage/step rows exist, but author LLM dispatch/completion, prompt, usage, token provenance, I/O, invocation, and gate rows are absent |
| Dashboard | `tools/run-dashboard/skillRegistry.mjs:103-111`; `lib/run-trace/dashboard/viewModel.mjs:1264-1311` | One static pipeline is assigned to all runs; token UI is ready but this skill supplies no LLM rows; USD is shown only if a metric exists, but no cost metric exists |

The existing SQL View suite proves why binding and file generation must be
contract-driven. `TC81200_1` already lives in
`tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js`
and is selected by
`tests/wdio/specs/regression/config/reportEditor/reportSqlView.config.xml`; it uses
the repository's existing report constants and needs no tracer bind map.

Target data flow:

```text
request + QA plan + configured WDIO checkout + env/users
                         |
                         v
             analyze (repository-aware LLM)
                         |
                         v
         automation_contract.draft.json
                         |
             deterministic validation
                         |
             +-----------+------------+
             |                        |
             v                        v
 automation_contract.json     automation_plan.md
 (machine authority)          (human projection + digest)
             |                        |
             +-----------approval-----+
                         |
       optional dynamic bind -> author -> local -> PR -> CI
                         |
             trace + usage + reports -> dashboard
```

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Machine authority | A versioned, schema-validated `ledger/automation_contract.json`; `automation_plan.md` is rendered from it and approval attests the canonical contract digest | Continue parsing a Markdown table | High if postponed: every downstream stage would retain prose coupling and feature-specific parsers |
| Repository analysis | Add an `analyze` stage that dispatches a repository-aware `qa-wdio-planner` and validates its JSON result | Deterministic keyword search only, or let the author implement without a reviewed plan | Medium: arbitrary prose/new specs need semantic mapping; author-first loses the approval boundary |
| Pipeline profile | Introduce `generic-v2`: `init -> inputs -> analyze -> plan -> bind -> author -> local_run -> pr -> ci_job -> ci_run -> finalize`; keep a legacy-v1 profile for historical runs | Mutate the existing ten-row profile in place | Medium: old dashboards would gain false `not_run` rows and lose their original meaning |
| Binding | Contract declares zero or more typed binding requirements; `bind` closes as not-applicable when empty | Always demand one universal bind map | Medium: existing specs such as `TC81200_1` would remain blocked by irrelevant data |
| Environment | Accept either `--env-url <https Library URL>` or an alias from a data file; URL wins only when no first-wins value exists | Keep an enum in source code | Low after the new CLI lands, high if aliases continue leaking into tests/docs |
| Users | Preserve `--automation-user` as the primary user and add repeatable `--user role=username`; store usernames/roles only | Fixed eligible/ineligible fields | Medium: privilege and multi-user suites otherwise force new flags and state fields per feature |
| Credentials | Blank password remains the default; nonblank credentials are referenced by `--password-env role=ENV_VAR`, never passed as CLI values or persisted | Add `--password` | High/security-sensitive: traces and process lists are durable leak surfaces |
| Author completion | Contract-declared outputs plus generic WDIO invariants and a name-only diff allowlist | Feature-specific file and marker checks | Medium: marker checks recreate the same hard-coding under different names |
| Branch/PR/CI identity | Derive head from feature + approved suite slug; read repository/base/CI defaults from skill configuration with CLI overrides; derive ConfigFile and selected cases from the contract | Keep constants in JavaScript | Low once all consumers take the contract; high while any hidden constant remains |
| Accounting | Record every planner/author dispatch and completion in `trace.jsonl`; exact usage sidecars win, otherwise estimate prompt/output and label it; USD is shown only from a versioned matching rate authority and is explicitly estimated/unavailable | Display zero or an unlabeled partial total | Medium: dashboard trust is hard to recover after publishing confident wrong totals |
| Existing runs | Historical v1 runs remain readable; unfinalized v1 runs are explicitly superseded and a new v2 run is minted | In-place state migration | Low: only one known BCIN-9122 pre-author run is affected; in-place migration risks mixing schemas |
| CI gate | Keep local green, PR creation, one CI trigger, and CI green as required v2 gates | Make CI optional by default | Medium: it changes the established definition of completion and should be a separate policy decision |

## Assumptions & open questions

- “Arbitrary spec” means an existing or new Library WDIO regression spec in the
  configured `web-dossier` checkout. Other test frameworks and repositories are
  not part of this migration.
- A request may identify a TC (`TC81200_1`), a spec path, a config path, or prose.
  The analysis stage must resolve all four shapes.
- The QA plan and verbatim request remain required evidence. A caller may add
  exact `--spec` / `--tc` hints, but hints do not bypass contract validation or
  plan approval.
- The skill continues to create no test objects and no users. Bindings are
  supplied only when the approved contract proves they are required.
- The approved contract may refactor existing specs or add new specs. It must
  declare every permitted path before the author stage.
- Approval of this plan approves the choices in the decision table. There are no
  remaining implementation-blocking questions; change any decision above before
  approving if a different policy is desired.

## Out of scope

- Automatically creating, publishing, sharing, or deleting MicroStrategy objects
  or users.
- Automatically merging either the qa-skills integration PR or the web-dossier PR.
- Rewriting historical BCED-5250 evidence, ADRs, or finalized run artifacts.
- Guessing or reporting exact billed dollars when runtime usage/model/rate
  authority is incomplete.
- Generalizing Jenkins itself, adding GitHub Actions, or supporting non-WDIO test
  frameworks.
- Broad refactors of the shared run-trace/dashboard beyond the fields needed to
  represent honest qa-wdio-author v2 calls and costs.

---

## Stages

**Integration branch:** `codex/qa-wdio-author-generic-v2` — create from `main` at
implementation start. Stage branches are
`codex/qa-wdio-author-generic-v2-s1` … `-s6`; close each with `stage-done`.

### Stage 1 — Versioned contract, CLI, and pipeline skeleton

**Milestone:** Two different feature requests can mint `generic-v2` runs with
arbitrary validated Library URLs/users, correct minted run identity, and eleven
dashboard-reserved stages, while legacy-v1 runs retain their original ten rows.

**Branch:** `codex/qa-wdio-author-generic-v2-s1`

**Files touched:**

- `skills/qa-wdio-author/scripts/lib/cli/*`
- `skills/qa-wdio-author/scripts/lib/contract/{schema,validate,paths}.mjs`
- `skills/qa-wdio-author/scripts/lib/pipeline/{runState,stagePipeline,runDriver}.mjs`
- `skills/qa-wdio-author/config/{defaults,environments}.json`
- `skills/qa-wdio-author/scripts/test/{cli,contract,pipeline}/*`
- `skills/qa-wdio-author/scripts/test/policy/hardcodePolicy.test.mjs`
- `tools/run-dashboard/skillRegistry.mjs`
- `tools/run-dashboard/tests/skillRegistry.test.mjs`

Implementation:

1. Write failing tests for arbitrary `--env-url`, alias resolution from data,
   repeatable role users, password environment references, first-wins behavior,
   minted run ids, and v1/v2 profile selection.
2. Add `contract_schema_version` and `workflow.profile` to new `run.json`; set the
   real minted id in `run.json`, `task.json`, and every trace record.
3. Replace code-owned environment/repository defaults with validated data loaded
   at the input seam. Derive the head as `codex/<feature-lower>-<suite-slug>` only
   after the approved contract supplies the slug.
4. Add the v2 stage list and `pipelineForRun` registry selection. Legacy runs
   lacking a profile resolve to legacy-v1.
5. Add `--supersede-run <id>` for explicitly closing pre-author v1 runs; it writes
   provenance linking the old and new runs and never edits authored repositories.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | CLI, contract shell, identity, and profile behavior | `npx vitest run skills/qa-wdio-author/scripts/test/cli skills/qa-wdio-author/scripts/test/contract skills/qa-wdio-author/scripts/test/pipeline tools/run-dashboard/tests/skillRegistry.test.mjs` | Exit 0 |
| A2 | No production enum/path regression | `npx vitest run skills/qa-wdio-author/scripts/test/policy/hardcodePolicy.test.mjs` | Exit 0; active runtime and references contain no BCED-5250, ItemInfo_Description, itemInfoDescription, or fixed tracer-role literals |
| A3 | Legacy dashboard profile remains stable | `npx vitest run tools/run-dashboard/tests/qaWdioAuthorProfiles.test.mjs` | Exit 0; legacy fixture has 10 original rows and v2 fixture has 11 new rows |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | v2 stage legend | Open `skills/qa-wdio-author/references/stage-legend.md` | Eleven generic stages in order; no feature, spec, TC, environment hostname, user, or branch literal | `docs/evidence/qa-wdio-author-generic-v2/s1/stage-legend.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Arbitrary validated environment/users | A1 |
| Correct run identity | A1 |
| v1 and v2 dashboard rows remain truthful | A3, E1 |
| Production hard-coding removed from the skeleton | A2 |

### Stage 2 — Repository analysis, approved contract, and dynamic bindings

**Milestone:** Given a QA plan plus a request naming either `TC81200_1`, an exact
spec path, or prose, the skill produces a validated generic automation contract
and digest-bound human plan; bind requirements are derived from that contract and
are skipped cleanly when the target reuses existing constants.

**Branch:** `codex/qa-wdio-author-generic-v2-s2`

**Files touched:**

- `skills/qa-wdio-author/scripts/lib/analyze/*`
- `skills/qa-wdio-author/scripts/lib/contract/*`
- `skills/qa-wdio-author/scripts/lib/plan/*`
- `skills/qa-wdio-author/scripts/lib/bind/*`
- `skills/qa-wdio-author/scripts/lib/halt/*`
- `skills/qa-wdio-author/references/{planner-task,automation-contract,halt}.md`
- `.github/agents/qa-wdio-planner.agent.md`
- `.claude/agents/qa-wdio-planner.agent.md`
- `.codex/agents/qa-wdio-planner.toml`
- mirrored tests under `scripts/test/{analyze,contract,plan,bind,halt}/`

Implementation:

1. Define a strict contract containing repository/base/head, mode
   (`refactor|create`), suite slug, config path, selected cases, spec paths,
   declared file changes, user roles, binding requirements, local command
   identity, PR metadata, and CI identity. Paths must be repository-relative and
   confined to `tests/wdio/` unless an approved declared output says otherwise.
2. Dispatch `qa-wdio-planner` with prompt/output/dispatch-receipt sidecars. It
   reads the verbatim request, QA plan, repository conventions, matching TCs,
   config XML, specs, constants, and page objects. It writes
   `context/source_inventory.json` and `ledger/automation_contract.draft.json`.
3. Validate the draft deterministically. On failure, persist exact validator
   feedback and allow a bounded second planner attempt; after the ceiling, halt
   with `analysis-unconfirmed` instead of guessing.
4. Promote a valid draft atomically to `ledger/automation_contract.json`, render
   `work/automation_plan.md`, and bind `--approve-plan` to the canonical contract
   digest. Downstream code reads JSON only.
5. Generate `ledger/bind_requirements.json`. When empty, close `bind` with an
   explicit `not_applicable` step. When non-empty, generate the exact skeleton and
   validate only the declared typed keys; reject credentials and extra keys.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Analysis and contract validation across three request shapes | `npx vitest run skills/qa-wdio-author/scripts/test/analyze skills/qa-wdio-author/scripts/test/contract` | Exit 0; TC, path, and prose fixtures resolve without feature literals |
| A2 | Digest-bound projection | `npx vitest run skills/qa-wdio-author/scripts/test/plan` | Exit 0; JSON mutation invalidates approval and Markdown-only mutation cannot change machine execution |
| A3 | Optional/dynamic binds | `npx vitest run skills/qa-wdio-author/scripts/test/bind skills/qa-wdio-author/scripts/test/halt` | Exit 0; SQL View fixture closes bind with no map; a synthetic object-dependent fixture emits and validates only its declared roles |
| A4 | Agent definition/layout gates | `npx vitest run lib/tests/agentDefinitions.test.mjs skills/qa-wdio-author/scripts/test/docs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCIN-9122 approved-plan candidate | Open the captured `automation_plan.md` fixture generated from the real QA plan and TC81200_1 checkout snapshot | Names the existing SQL View spec/config and `TC81200_1`; environment is pq2sm URL; primary user is tqmsuser; bindings say none; no item-description content | `docs/evidence/qa-wdio-author-generic-v2/s2/bcin-9122-automation-plan.md` |
| E2 | Dynamic bind halt | Open the synthetic object-dependent `halt_bind.md` | Skeleton contains only contract-declared roles and shapes; no fixed Home/Folder checklist or credentials | `docs/evidence/qa-wdio-author-generic-v2/s2/dynamic-halt-bind.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| TC/path/prose requests resolve | A1, E1 |
| Contract and approval cannot drift | A2 |
| Existing-constant specs need no bind | A3, E1 |
| Required binds are schema-driven | A3, E2 |

### Stage 3 — Contract-driven authoring and completion

**Milestone:** After approval, the skill can refactor an existing spec or create a
new spec in a run-owned worktree, and closes `author` only when every approved
output and generic WDIO invariant is satisfied with no undeclared diff.

**Branch:** `codex/qa-wdio-author-generic-v2-s3`

**Files touched:**

- `skills/qa-wdio-author/scripts/lib/author/*`
- `skills/qa-wdio-author/references/implementer-task.md`
- `skills/qa-wdio-author/scripts/test/author/*`
- `skills/qa-wdio-author/scripts/test/fixtures/web-dossier/*`

Implementation:

1. Make worktree root, base, head, repository slug, and output paths inputs from
   the approved contract/config. Remove absolute user paths and fixed branches.
2. Replace tracer file writers with narrowly reusable helpers: config XML update,
   optional binding-module generation, and no-op for artifacts the existing suite
   already owns. The implementer owns semantic spec/page-object refactoring.
3. Render one generic implementer task from the contract, QA-plan evidence,
   source inventory, repository rules, and exact permitted paths. Require TDD and
   forbid edits outside the declared path set.
4. Validate completion through: receipt present; approved paths exist; every
   selected TC appears in its declared spec and config; config spec basenames
   resolve uniquely; targeted lint/tests pass; name-only diff is a subset of the
   approved allowlist. Marker strings are not part of the interface.
5. Persist prompt, manifest, receipt, diff, validation, and changed-path evidence
   in `work/`; keep secrets out of all artifacts.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Refactor-existing path | `npx vitest run skills/qa-wdio-author/scripts/test/author/refactorExisting.test.mjs` | Exit 0; TC81200_1 fixture modifies the existing spec/config only and requires no generated objects/users module |
| A2 | Create-new path | `npx vitest run skills/qa-wdio-author/scripts/test/author/createNew.test.mjs` | Exit 0; synthetic suite creates only contract-declared files and config entries |
| A3 | Generic close gate | `npx vitest run skills/qa-wdio-author/scripts/test/author/completionGate.test.mjs skills/qa-wdio-author/scripts/test/author/worktree.test.mjs` | Exit 0; missing TC/config/receipt, wrong branch, or undeclared diff stays open/fails; valid output closes |
| A4 | Credential exposure | `npx vitest run lib/tests/credentialExposure.test.mjs skills/qa-wdio-author/scripts/test/author/credentialExposure.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCIN author manifest | Open the generated manifest and prompt sidecar | Task names BCIN-9122, TC81200_1, real SQL View paths, approved behavior, and tqmsuser role; no BCED/item-description instructions | `docs/evidence/qa-wdio-author-generic-v2/s3/spawn_manifest_author.json` |
| E2 | Diff boundary | Open the name-only diff and validation report | Every changed path is declared by the approved contract; no qa-skills output path or unrelated WDIO file | `docs/evidence/qa-wdio-author-generic-v2/s3/author-validation.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Existing specs can be refactored | A1, E1 |
| New specs can be created | A2 |
| Completion is generic and allowlisted | A3, E2 |
| Worktree and artifacts are credential-safe | A3, A4 |

### Stage 4 — Dynamic local, PR, and CI gates

**Milestone:** Local execution, PR metadata, Jenkins must-match, trigger identity,
and CI green are derived solely from the approved contract and resolved inputs for
two suites with different config/spec/TC/base/head values.

**Branch:** `codex/qa-wdio-author-generic-v2-s4`

**Files touched:**

- `skills/qa-wdio-author/scripts/lib/local-run/*`
- `skills/qa-wdio-author/scripts/lib/pr/*`
- `skills/qa-wdio-author/scripts/lib/ci/*`
- `skills/qa-wdio-author/scripts/lib/finalize/*`
- `skills/qa-wdio-author/references/{local-green,ci-green}.md`
- mirrored tests under `scripts/test/{local-run,pr,ci,finalize}/`

Implementation:

1. Build the local command from contract `config_path`, resolved URL, primary
   username, and password environment reference. Preserve `HEADLESS=1`, the
   regression script, empty/default Spectre behavior, and the 64 MiB buffer.
2. Derive green prefixes from `selected_cases[]`. Require exit 0 and one positive
   mark per case; fail on missing, excluded, pending, or skipped cases.
3. Derive PR repo/base/head/title/body from approved metadata. Reuse an existing
   head PR, never assign or merge, and record the exact PR identity.
4. Parameterize Jenkins must-match and completed-build identity with the contract
   config basename, stored base, triggered head, empty `tcList`, and configured
   script path. Preserve one-trigger/crash-window behavior and queue-URL identity.
5. Finalize only after dynamic CI green and generate the root run report plus the
   durable record.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Two dynamic local suites | `npx vitest run skills/qa-wdio-author/scripts/test/local-run` | Exit 0; SQL View and synthetic suites use different config/case sets and both evaluate correctly |
| A2 | Dynamic PR identity | `npx vitest run skills/qa-wdio-author/scripts/test/pr` | Exit 0; title/base/head/repo come from each contract and no assignee/merge call occurs |
| A3 | Dynamic Jenkins identity and one trigger | `npx vitest run skills/jenkins/scripts/test skills/qa-wdio-author/scripts/test/ci` | Exit 0; must-match and completed ParametersAction use each contract; resume never posts twice |
| A4 | Finalization order | `npx vitest run skills/qa-wdio-author/scripts/test/finalize` | Exit 0; no local/CI red run finalizes; dynamic green does |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | SQL View local command | Open the BCIN command receipt | Uses `reportEditor/reportSqlView.config.xml`, pq2sm URL, tqmsuser, and no literal password; contains no ItemInfo config or BCED prefix | `docs/evidence/qa-wdio-author-generic-v2/s4/local-run-command.txt` |
| E2 | PR/CI identity | Open captured PR and CI validation JSON | Feature-derived head/title; configured base; SQL View ConfigFile; empty tcList; one queue URL/build identity | `docs/evidence/qa-wdio-author-generic-v2/s4/execution-identity.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Local command and green set are contract-driven | A1, E1 |
| PR identity is contract-driven | A2, E2 |
| CI validation and trigger are contract-driven | A3, E2 |
| Finalization remains gated | A4 |

### Stage 5 — Complete trace, token/cost accounting, and dashboard truth

**Milestone:** Halted, planner-paused, author-paused, failed, and finalized v2 runs
show the correct eleven-stage ledger, invocation/I/O/gate/LLM records, model and
receipt provenance, wall time, token source/total, and honest USD status in the run
dashboard; no dispatch is double-counted across resume.

**Branch:** `codex/qa-wdio-author-generic-v2-s5`

**Files touched:**

- `skills/qa-wdio-author/scripts/lib/trace/*`
- `skills/qa-wdio-author/scripts/lib/pipeline/{stageLifecycle,costChannel}.mjs`
- `skills/qa-wdio-author/scripts/lib/{analyze,author}/*`
- `lib/run-trace/metrics/{llmMetrics,costMetrics}.mjs`
- `lib/run-trace/dashboard/{accounting,viewModel}.mjs`
- `tools/run-dashboard/static/views/{phase-row,run-banners}.mjs`
- `tools/run-dashboard/tests/*qaWdioAuthor*`
- `output/playwright/qa-wdio-author-generic-v2/` evidence only

Implementation:

1. Adapt the shared LLM dispatch/completion protocol used by QPO: stable call id,
   prompt sidecar, parent-attested dispatch receipt, model/runtime resolution,
   exact usage sidecar when the runtime provides it, and labeled estimation
   otherwise. Instrument both `analyze` and `author`.
2. Record sanitized invocation rows at stage open; declared/present I/O rows for
   every contract artifact; gate rows for contract validation, plan approval,
   author completion, local green, PR identity, CI must-match, CI green, and
   finalize completeness.
3. Make stage open/close/fail/halt/resume idempotent. A halt keeps one cost attempt
   open; resume does not append a duplicate open. Store error/reason in task stage
   state and trace.
4. Keep `cost_events.jsonl` as the independent lifecycle oracle and `trace.jsonl`
   as detailed evidence. Generate `run_report.json` from both without modifying
   either input.
5. Add a versioned rate-authority format. Compute USD only when model, rates, and
   token data match; label `exact`, `estimated`, `partial`, or `unavailable` and
   never coerce unknown to zero. Extend the dashboard headline and per-call view
   to show token and cost source beside the value.
6. Add browser tests and Playwright screenshots for representative halted,
   paused, failed, and finalized desktop/mobile run details.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | LLM dispatch/completion and usage provenance | `npx vitest run skills/qa-wdio-author/scripts/test/trace lib/run-trace/tests/llm.test.mjs lib/run-trace/tests/dispatchReceipt.test.mjs` | Exit 0; each call folds once; exact/estimated/unavailable states remain distinct |
| A2 | Stage/attempt and completeness truth | `npx vitest run skills/qa-wdio-author/scripts/test/pipeline lib/run-trace/tests/reportIo.test.mjs lib/run-trace/tests/completeness.test.mjs` | Exit 0; no duplicate opens; missing completion/output is reported |
| A3 | Dashboard model/accounting | `npx vitest run tools/run-dashboard/tests/qaWdioAuthorV2.test.mjs tools/run-dashboard/tests/dashboardPage.test.mjs tools/run-dashboard/tests/skillRegistry.test.mjs` | Exit 0; five lifecycle fixtures show correct rows, tokens, source, cost status, and errors |
| A4 | Real browser rendering | `npx playwright test tools/run-dashboard/tests/qaWdioAuthorV2.browser.test.mjs --workers=1` | Exit 0 on desktop and mobile projects; screenshots written under `output/playwright/qa-wdio-author-generic-v2/` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Paused run detail | Open the captured desktop screenshot | `analyze` or `author` is in progress with one LLM call; later stages are not-run; prompt/output/receipt state is visible; token status is unmeasured until completion | `output/playwright/qa-wdio-author-generic-v2/paused-desktop.png` |
| E2 | Finalized run detail | Open desktop and mobile screenshots | Eleven rows; two folded LLM calls; total tokens and source agree with call rows; USD is labeled estimated/exact or visibly unavailable; no horizontal clipping | `output/playwright/qa-wdio-author-generic-v2/finalized-desktop.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All lifecycle states render truthfully | A2, A3, E1, E2 |
| LLM/model/receipt provenance is complete | A1, E1 |
| Tokens and costs are honest and not double-counted | A1, A3, E2 |
| Desktop/mobile dashboard presentation works | A4, E2 |

### Stage 6 — Skill rewrite, regression evals, and BCIN-9122 proving handoff

**Milestone:** The active skill contains no tracer-specific instructions, passes
repository gates and old-vs-v2 skill evaluations, and produces a BCIN-9122 plan
for the real SQL View spec with pq2sm/tqmsuser and no irrelevant bind halt.

**Branch:** `codex/qa-wdio-author-generic-v2-s6`

**Files touched:**

- `skills/qa-wdio-author/SKILL.md`
- `skills/qa-wdio-author/references/*`
- `skills/qa-wdio-author/docs/archive/bced-5250/*`
- `skills/qa-wdio-author/evals/evals.json`
- `docs/adr/0036-qa-wdio-author-contract-v2.md`
- `docs/handoffs/2026-08-26-qa-wdio-author-generic-v2.md`
- `docs/evidence/qa-wdio-author-generic-v2/s6/*`

Implementation:

1. Rewrite `SKILL.md` around the generic contract, new halt taxonomy, dispatch
   receipts, resume loop, and telemetry. Disclose CI/operator references by
   branch; move BCED-only proving notes to archive and keep historical ADRs intact.
2. Add a hard-code policy gate over active runtime/docs. Examples may use neutral
   synthetic features; real BCIN/BCED cases live only in tests/evals/evidence.
3. Snapshot the old skill and evaluate old vs v2 on: BCIN-9122 existing SQL View
   refactor (`TC81200_1`, no binds); a new object-dependent suite (dynamic binds);
   and a different existing suite with a custom environment URL/user/config.
   Grade contract validity, path fidelity, no irrelevant halts, trace completeness,
   token provenance, and credential safety; generate the skill-creator review.
4. Supersede run `20260826T014221Z-de286737` and mint a new v2 BCIN-9122 run from
   the existing request/QA plan. Stop at `plan-unconfirmed` for operator review;
   implementation, local run, PR, and CI continue only after approval.
5. Run the complete repository gate, refresh the handoff, and use `ship` only
   after the user accepts the evals and BCIN plan.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Full skill and dashboard suite | `npx vitest run skills/qa-wdio-author/scripts/test tools/run-dashboard/tests/skillRegistry.test.mjs tools/run-dashboard/tests/qaWdioAuthorV2.test.mjs lib/run-trace/tests` | Exit 0 |
| A2 | Active hard-code policy | `npx vitest run skills/qa-wdio-author/scripts/test/policy/hardcodePolicy.test.mjs` | Exit 0; no feature-, suite-, spec-, TC-, host-, user-, or head-branch literal in active runtime/docs; infrastructure defaults and optional environment aliases exist only in validated config data |
| A3 | Repository quality gate | `npm test` | Exit 0 |
| A4 | Skill evaluation aggregation | `cd /Users/xuyin/.agents/skills/skill-creator && python -m scripts.aggregate_benchmark /Users/xuyin/Documents/Repository/qa-skills/skills/qa-wdio-author-workspace/iteration-1 --skill-name qa-wdio-author` | Exit 0; `benchmark.json` and `benchmark.md` generated with all assertions graded |
| A5 | Static human review | `python /Users/xuyin/.agents/skills/skill-creator/eval-viewer/generate_review.py /Users/xuyin/Documents/Repository/qa-skills/skills/qa-wdio-author-workspace/iteration-1 --skill-name qa-wdio-author --benchmark /Users/xuyin/Documents/Repository/qa-skills/skills/qa-wdio-author-workspace/iteration-1/benchmark.json --static /Users/xuyin/Documents/Repository/qa-skills/skills/qa-wdio-author-workspace/iteration-1/review.html` | Exit 0; review.html exists |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Old-vs-v2 eval review | Open `skills/qa-wdio-author-workspace/iteration-1/review.html` | v2 handles all three unrelated suites; old baseline exposes its tracer coupling; no v2 output invents paths or bindings | `skills/qa-wdio-author-workspace/iteration-1/review.html` |
| E2 | Real BCIN-9122 halt plan | Open the new run's `work/automation_plan.md` and dashboard screenshot | Plan targets TC81200_1 and existing SQL View files, pq2sm, tqmsuser, no bindings; dashboard shows init/inputs/analyze complete, plan halted, the planner call folded once with token/cost provenance, and author/later stages not-run | `docs/evidence/qa-wdio-author-generic-v2/s6/bcin-9122-plan-and-dashboard.md` |
| E3 | Active skill contract | Open `skills/qa-wdio-author/SKILL.md` and linked active references | Concise generic workflow with completion criteria and branches; BCED proving details exist only in archive/history | `docs/evidence/qa-wdio-author-generic-v2/s6/skill-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Active skill has no tracer-specific behavior | A2, E3 |
| Generalization is measured against the old skill | A4, A5, E1 |
| BCIN-9122 reaches the correct approval halt | E2 |
| Repository remains green | A1, A3 |

## Implementation rules across every stage

- Parent remains the orchestrator. Each approved stage is assigned to an
  `implementer` subagent with explicit file ownership; the implementer writes a
  failing test before production code and does not revert other work.
- Production leaves and tests remain mirrored under the existing domain
  subtrees. New flat `scripts/lib` or `scripts/test` collections are forbidden.
- Every stage closes through `stage-done`, including automated and eyeball
  evidence, before the next stage begins.
- No stage edits the Documents `web-dossier` checkout directly. All authored
  WDIO changes occur in the skill-managed, run-owned worktree.
- Secrets are referenced at the boundary and never written to arguments,
  manifests, task/run state, traces, receipts, reports, screenshots, or PR text.
- Protected branches are never auto-merged.
