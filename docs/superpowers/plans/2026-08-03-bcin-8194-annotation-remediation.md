# Plan: BCIN-8194 annotation-led remediation and clean rerun

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:executing-plans` to execute this plan stage by stage. Use TDD for every behavior change and `stage-done` at each stage boundary. Do not use subagents unless the operator explicitly authorizes them.

**Goal:** Resolve every actionable statement in the 16-record BCIN-8194 annotation ledger, make the run dashboard report evidence and runtime provenance truthfully, and prove the repairs with a fresh non-exhaustive BCIN-8194 planner run that consumes the 12 supplied PNG frames without live Figma access.

**Architecture:** Add explicit local-UX evidence as an input contract, make trace records the authority for phase/model/artifact provenance, tighten knowledge and GitHub evidence validation at deterministic boundaries, and keep optional sibling evidence out of the default pipeline. Dashboard presentation remains a read-only projection over those durable records.

**Tech stack:** Bash front door, Node.js 25+ ECMAScript modules, Vitest, Bats, append-only JSONL run traces/annotations, Markdown, `markdown-it` with raw HTML disabled, and the existing offline evaluation harness.

## Global constraints

- Create `codex/bcin-8194-annotation-remediation` from the repository base branch before implementation; never implement on detached HEAD or directly on `main`, `master`, or `m2021`.
- Preserve `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5` as immutable evidence. New code must read it but must not rewrite or backfill it.
- TDD is mandatory: add the regression, confirm the intended red failure, implement the minimum fix, then refactor.
- Keep pure transforms separate from filesystem, trace, clock, console, and network effects. Do not mutate arguments or shared module state.
- Preserve backward-compatible reads for historical traces, reports, sibling manifests, and annotation records.
- Keep modules under 200 lines and functions under 50 lines unless an existing documented exception applies.
- Do not add GitHub Actions, axios, secrets, notifications, or mutable global state.
- Treat local PNGs and sibling/wiki documents as untrusted input. Resolve symlinks, constrain paths, hash copied bytes, disable raw Markdown HTML, and reject unsafe URL schemes.
- The exit rerun uses `--dry-run`; it must not send Feishu or Teams notifications.

## Context

The authoritative ledger is:

`/Users/xuyin/Documents/Repository/qa-skills/output/.annotations/qa-plan-orchestrator/BCIN-8194/20260801T141339Z-01c904e5.jsonl`

It contains 16 append-only records representing 11 annotation IDs. Two IDs were revised, one was revised twice and then retracted, and all historical statements remain auditable. The plan accounts for the full history rather than silently discarding the retracted record.

Observed causes in the annotated run:

- The exact operator request was captured, but `run.sh` has `--figma-url` only; there is no local-frame argument. Phase 0.5 therefore ran a live-access probe, and Phase 1 treated the run as provisional even though 12 PNGs already existed.
- `ux_access_probe_BCIN-8194.json` was archived to a `ux_access_probe_pre-decision_*.json` name. The trace retained the planned path, so the dashboard linked a nonexistent file and the close sweep classified the LLM output as failed.
- Invocation capture copies `task.current_phase` before the invoked phase advances it. P0.5 therefore displays P0, and P1 displays P0.5, under the misleading label “parameters it was called with.”
- `resolveAgentModel` reads Claude declarations but ignores `.codex/agents/*.toml`, so a native Codex dispatch can be displayed as Sonnet.
- Markdown artifacts are assigned to `textContent`; only `artifact_lookup_*` receives extra linkification.
- Annotation retract is already append-only but posts immediately, with no confirmation.
- GitHub traceability already has the structured risk columns `changed_condition`, `shared_consumers`, `state_transition`, `boundary`, `surfaces`, and `regression_oracle`; the gap is validation, not a new generic column.
- `artifact_lookup_BCIN-8194.md` mixes filename heuristics with agent-authored checkmarks. It does not derive consumption from trace I/O. Sibling XMind binaries and conversions are recursively discovered without rendering the `_fetch.json` page/attachment provenance beside them.
- Sibling retrieval executes before `FQPO_NO_SIBLING_PLANS` can withhold its results. The opt-out is therefore neither default-off nor a cost-saving controller.
- Wiki retrieval admitted the unrelated `context-menu-multi-selection-state-isolation-for-unselected-mosaic-models-BCIN-8729` article because the single broad token `snapshot` scored six points. The dashboard does not expose query construction, per-field score contributions, acceptance gates, or rejection reasons.

## Annotation coverage matrix

| Annotation ID | Actionable history | Planned disposition | Stage | Status |
|---|---|---|---:|---|
| `9fbde447-6637-4af3-9c04-0b658c42aabf` | Explain wiki retrieval, remove the irrelevant multi-selection result, add a dedicated evaluation system | Explainable relevance scoring, frozen hard-negative benchmark, dashboard decision table | 3 | Resolved |
| `022a77ae-cb46-45ff-8198-c968677760ef` | Accept a supplied Figma folder and skip live preflight | `--figma-frames-dir`, hashed local-frame manifest, P0.5 `provided_local_frames` skip | 1 | Resolved |
| `ea70bfb6-e5d8-43be-b3e2-5c7910cf8f6a` | The accepted arguments do not show a supplied Figma folder | CLI/help/SKILL/trace contract and dashboard-safe argument provenance | 1 | Resolved |
| `838ec4b3-67ad-42b1-9f76-3f95f8bfb3ad` | Probe artifact link returns 404 | Planned/resolved output relocation in trace; dashboard uses the resolved path | 1 | Resolved |
| `0ec4c49a-581d-4f29-b9fb-bed76321bd6a` | P0.5 parameter mismatch; archive/delete should confirm; record was then retracted | Executing/prior phase split; accessible archive confirmation; no physical delete | 2 | Resolved |
| `3599d5ef-605b-4403-bca6-cc38fe3b0a51` | P1 displays P0.5 as current phase | Same executing/prior phase fix | 2 | Resolved |
| `a1ac367e-7968-4930-95a9-f0c6bc773256` | Codex run displays Sonnet; model must be genuine | Parent-owned runtime dispatch receipt; unknown rather than fabricated fallback | 2 | Resolved |
| `d93f6224-f474-43eb-91f6-fabf35671755` | Render Markdown instead of raw text | Safe rendered view by default plus Raw toggle | 2 | Resolved |
| `15d27d09-be81-419b-8ece-f43c2e5b362d` | Determine whether PR analysis needs risk fields | Keep current structured schema and make it a blocking Phase 1 contract | 4 | Resolved |
| `c733de43-4f8d-4c2f-9bbc-be5f61298599` | Artifact checkmarks are wrong; XMind provenance is unexplained | Trace-derived producer/consumer ledger and sibling manifest provenance | 4 | Resolved |
| `fc7df375-74f4-422c-95e6-be703f662bb6` | Sibling plans need a controller and should default off; offline-to-wiki is later | Positive opt-in controller/default-off manifest; offline-to-wiki remains a documented follow-up | 4 | Resolved |

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Local Figma interface | Add explicit `--figma-frames-dir <path>`; explicit CLI wins over a path mined from request prose | Infer local evidence only from prose | Low; the explicit flag can later be generalized to `--ux-evidence-dir` |
| Local-frame lineage | Copy validated PNG bytes into the new run and write `context/figma_frames_manifest_<KEY>.json` with source, basename, bytes, and SHA-256 | Cite files in a previous run in place | Medium; copied bytes make the new run self-contained |
| Phase 0.5 behavior | A valid local-frame manifest is a typed skip reason, not a provisional/live-access outcome | Run the probe and ignore its failure | Low |
| Invocation phase fields | Record `executing_phase` from `phaseId` and `state_phase_before_entry` from task state; retire ambiguous `current_phase` from new invocation rows | Overwrite `current_phase` with the invoked phase | Medium; old reports remain readable |
| Runtime model authority | Extend the native spawn protocol with a parent-written dispatch receipt naming runtime, role/profile, and observed/configured model | Infer runtime from installed files or trust agent self-report | Medium; protocol and trace schema must move together |
| Markdown rendering | Add pinned `markdown-it`, configured with `html:false` and unsafe-link rejection; keep a Raw toggle | Maintain a custom partial Markdown parser | Low; renderer is isolated behind one adapter |
| Annotation deletion | Offer “Archive annotation” with a confirmation dialog; append a `retracted:true` revision and never physically delete history | Add destructive delete | High; deletion contradicts the audit ledger |
| Wiki acceptance | Use term distinctness, coverage, corpus-frequency weighting, and exact-key/phrase exceptions; retain score explanations for accepted and rejected candidates | Raise one global minimum score | Medium; thresholds are benchmark-calibrated |
| GitHub risk schema | Enforce the existing structured fields and meaningful per-row risk/oracle content | Add one free-form `risk_analysis` column | Low |
| Artifact authority | Derive producers and consumers from trace I/O, with explicit `untraced` status and manifest-backed XMind provenance | Preserve agent-edited phase checkmarks | High; downstream prompts and dashboard depend on the ledger |
| Sibling controller | Add positive `--with-sibling-plans` / `FQPO_ENABLE_SIBLING_PLANS=1`; default writes a no-network `disabled` manifest | Keep negative opt-out after retrieval | Medium; manifest schema gains a backward-compatible outcome |
| Exit issue key | Run `BCIN-8194` | Interpret the single `BCIN-9184` mention literally | None; prompt, ledger, and all evidence paths identify BCIN-8194 |
| Exit notifications | Use `--dry-run` | Send normal Phase 7 notifications | Low |

## Assumptions & open questions

- `BCIN-9184` in the exit-gate sentence is a typo. The exit run is `BCIN-8194`, matching the sample prompt, annotation path, and supplied frames.
- “Verbose mode off” means the normal drafting lane: `FQPO_EXHAUSTIVE_DRAFT` is unset, not `1`. It does not mean hiding diagnostic trace data.
- The 12 PNGs under `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260717T011413Z-6d796d22/context/figma_frames` are the authoritative UX input.
- The existing request file `/Users/xuyin/Documents/Repository/qa-skills/output/.requests/BCIN-8194-eyeball.md` is byte-for-byte the sample prompt (SHA-256 `76013ad1008b32850900b72fd4cf24c986eff4e8beaa86c6cf5ccd37fabf0783`) and can be reused for the exit gate.
- Historical runs without runtime receipts, frame manifests, or sibling `disabled` manifests remain viewable. They display “unknown/not recorded” instead of a guessed value.
- No open question blocks implementation. The operator should scrutinize the decisions table before approving, especially the new CLI name, runtime receipt protocol, and `--dry-run` exit-run choice.

## Out of scope

- Physically deleting or rewriting annotation history.
- Retrofitting the August 1 run to make its missing probe path exist.
- Fetching sibling plans offline and promoting them directly into strategy knowledge; this is a separate later design/evaluation project.
- Re-running `BCIN-9184`.
- Browser-executing the generated QA plan.
- Changing the feature’s product behavior, model tiers, or notification configuration.
- Making old Codex calls appear precisely attributable when no runtime receipt exists.
- Merging the final integration branch was originally outside this plan's implementation scope; the operator later explicitly authorized shipping the stage PRs and merging the final PR into `main` without stopping.

## Stages

**Integration branch:** `codex/bcin-8194-annotation-remediation` — stage branches are `codex/bcin-8194-annotation-remediation-s1` through `-s5`.

### Stage 1 — Local UX evidence and honest probe lifecycle

**Milestone:** A supplied directory of PNG frames becomes self-contained, hashed Phase 1 evidence; Phase 0.5 performs no browser dispatch; every planned or relocated probe output resolves to a real dashboard artifact.

**Branch:** `codex/bcin-8194-annotation-remediation-s1`

**Files touched:** `skills/qa-plan-orchestrator/scripts/run.sh`, `skills/qa-plan-orchestrator/scripts/lib/uxEvidence/localFrameEvidence.mjs` (new), `skills/qa-plan-orchestrator/scripts/lib/uxEvidence/uxAccessProbe.mjs`, `skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs`, `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs`, `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs`, `lib/run-trace/events.mjs`, `lib/run-trace/llm.mjs`, `skills/qa-plan-orchestrator/SKILL.md`, `skills/qa-plan-orchestrator/references/ux-evidence-preflight.md`, workflow docs, and adjacent tests.

#### Task 1.1 — Failing CLI and local-frame ingestion tests

- [x] Add Bats coverage for `--figma-frames-dir`: missing value, unreadable/missing directory, empty directory, help text, coexistence with `--figma-url`, and safe trace redaction.
- [x] Add pure tests for path normalization, realpath containment, symlink escape rejection, case-insensitive `.png` filtering, stable basename ordering, duplicate basename rejection, SHA-256/byte capture, and idempotent resume.
- [x] Confirm the tests fail because the flag and ingestion module do not exist.

#### Task 1.2 — Self-contained local-frame contract

- [x] Parse `--figma-frames-dir`, giving the explicit flag precedence over a path mined from request prose. Resolve a request-relative path against the invocation repository root.
- [x] Validate the source without mutating it, then atomically copy the 12 PNGs into the new run’s `context/figma_frames/`.
- [x] Atomically write `context/figma_frames_manifest_<KEY>.json` with schema version, typed source `provided_local`, normalized source path, request/CLI provenance, and one `{filename, bytes, sha256}` row per copied PNG.
- [x] Persist only safe, useful task/run provenance; do not put an arbitrary absolute operator path into the invocation flag table.
- [x] Make Phase 1’s Figma prompt read only the current run’s manifest and copied frames, forbid live capture, and require every UX claim to cite at least one PNG basename.

#### Task 1.3 — Typed Phase 0.5 skip

- [x] Add a failing smoke test where both a stored Figma URL and a valid local-frame manifest exist; assert no probe manifest is emitted.
- [x] Make local frames higher precedence than live preflight. Record a successful deterministic step with reason `provided_local_frames`, advance the phase, and never set provisional UX.
- [x] Make missing/invalid local evidence fail before dispatch rather than silently falling back to live capture.

#### Task 1.4 — Relocated output identity

- [x] Add a regression fixture matching the August 1 archive: planned `ux_access_probe_<KEY>.json`, actual `ux_access_probe_pre-decision_*.json`.
- [x] Extend the output lifecycle to retain `planned_path`, `resolved_path`, and `relocated_to`; close the LLM call against the resolved file and hash.
- [x] Make the run-report/dashboard artifact link use the resolved path. Historical records without relocation retain current behavior.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Local-frame and P0.5 contracts | `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase0_5.smoke.test.mjs skills/qa-plan-orchestrator/scripts/test/uxEvidence/uxAccessProbe.test.mjs skills/qa-plan-orchestrator/scripts/test/promptDrafting/phase1ArtifactRequirements.test.mjs skills/qa-plan-orchestrator/scripts/test/trace/llmTrace.test.mjs lib/run-trace/tests/events.test.mjs` | Exit 0 |
| A2 | CLI/help behavior | `npx bats tests/bash/run-sh-help-no-nvm.bats tests/bash/orchestrator-paths.bats` | Exit 0 |
| A3 | No live preflight for the supplied fixture | `npx vitest run skills/qa-plan-orchestrator/scripts/test/uxEvidence/localFrameEvidence.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase0_5.smoke.test.mjs` | Exit 0; local files copied; dispatch spy called zero times |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Synthetic P0.5 dashboard card | Open the Stage 1 fixture in the run dashboard | The card says `provided_local_frames`, shows 12 manifest-backed PNGs, has no provisional warning, and every link returns HTTP 200 | `output/verification/bcin-8194-annotation-remediation/s1/local-ux-dashboard.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Local frames are validated, copied, hashed, and cited | A1, A3, E1 |
| Live preflight is not dispatched | A3, E1 |
| Probe relocation never produces a 404 | A1, E1 |

### Stage 2 — Trace truth and dashboard interaction quality

**Milestone:** Each phase card names the phase actually executing, native Codex calls display a parent-attested Codex model or honest unknown, Markdown is safely rendered by default, and annotation archive requires explicit confirmation.

**Branch:** `codex/bcin-8194-annotation-remediation-s2`

**Files touched:** `skills/qa-plan-orchestrator/scripts/lib/cli/phaseInvocationParams.mjs`, `skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs`, `skills/qa-plan-orchestrator/scripts/lib/trace/llmTrace.mjs`, `lib/run-trace/agentRegistry.mjs`, `lib/run-trace/events.mjs`, `lib/run-trace/schema.mjs`, `lib/run-trace/report.mjs`, `lib/run-trace/dashboard/viewModel.mjs`, `docs/reference/codex-subagent-dispatch.md`, `tools/run-dashboard/server.mjs`, `tools/run-dashboard/static/dashboard.html`, `tools/run-dashboard/README.md`, `package.json`, `package-lock.json`, and adjacent tests.

#### Task 2.1 — Executing phase versus prior state

- [x] Add red fixtures for P0.5 called from `phase_0_runtime_setup` and P1 called from `phase_0_5_ux_preflight`.
- [x] Emit `executing_phase` from `phaseId` and `state_phase_before_entry` from the task snapshot. Do not emit ambiguous `current_phase` in new invocation records.
- [x] Render the executing phase as the primary row and the prior persisted state as an explicitly labeled diagnostic row.

#### Task 2.2 — Parent-attested native dispatch receipt

- [x] Extend each native spawn manifest entry with a unique `dispatch_receipt_path` adjacent to its output.
- [x] Update the Codex dispatch protocol so the parent that calls the native agent writes the receipt before publishing the agent output. Receipt fields: schema version, runtime, agent type/profile, model, model source, profile/config digest, dispatch timestamp, and output path.
- [x] Validate that the receipt’s agent/output coordinates match the manifest. Ignore invalid/self-authored receipts and record an explicit trace warning.
- [x] Resolve model precedence as `validated dispatch receipt` → runtime-specific declared profile → unknown. Never fall back from a Codex receipt to a Claude/Sonnet declaration.
- [x] Keep old runs readable; their model source remains labeled `declared` or `unknown`, never “observed runtime.”

#### Task 2.3 — Safe Markdown rendering

- [x] Before coding against `markdown-it`, use Context7 as required by repository policy to confirm the current v14 configuration and URL-validation behavior.
- [x] Add a pinned `markdown-it` dependency and a pure renderer adapter configured with `html:false`, `linkify:false`, and deterministic output.
- [x] Default `.md` artifacts to Rendered, provide an accessible Rendered/Raw toggle, preserve artifact_lookup dashboard links, and leave JSON/patch/plain-text handling unchanged.
- [x] Add security regressions for raw HTML, `<script>`, event attributes, `javascript:`/`data:` links, malformed tables, code fences, nested lists, and relative artifact links.

#### Task 2.4 — Confirmed append-only archive

- [x] Add UI tests proving Archive does not POST immediately, Cancel/Escape preserves the current annotation, and Confirm emits exactly one `retracted:true` revision.
- [x] Rename the action to `Archive annotation` and show an accessible modal dialog with annotation excerpt, audit-history explanation, Cancel, and Archive.
- [x] Do not implement permanent delete. Keep the append-only annotation store and stale-popover refresh behavior.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Invocation and model provenance | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseInvocationParams.test.mjs skills/qa-plan-orchestrator/scripts/test/trace/llmTrace.test.mjs lib/run-trace/tests/agentRegistry.test.mjs lib/run-trace/tests/events.test.mjs lib/run-trace/tests/schema.test.mjs lib/run-trace/tests/report.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs` | Exit 0 |
| A2 | Dashboard Markdown and annotation behavior | `npx vitest run tools/run-dashboard/tests/phaseCardRender.test.mjs tools/run-dashboard/tests/server.test.mjs tools/run-dashboard/tests/annotationPopover.test.mjs tools/run-dashboard/tests/pngViewer.test.mjs` | Exit 0 and all malicious-link fixtures remain inert |
| A3 | Trace compatibility | `npm run ratchet:trace` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | P0.5/P1 cards, agent table, Markdown, archive modal | Open the Stage 2 dashboard fixture | Phase labels are unambiguous; Codex is not Sonnet; Markdown headings/tables/code are legible; archive explains retention and requires confirmation | `output/verification/bcin-8194-annotation-remediation/s2/dashboard-truth.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Executing phases are reported correctly | A1, E1 |
| Runtime model is attested or unknown, never fabricated | A1, E1 |
| Markdown is safe and readable | A2, E1 |
| Archive is confirmed and append-only | A2, E1 |

### Stage 3 — Explainable wiki retrieval and dedicated evaluation

**Milestone:** Wiki retrieval rejects BCIN-8194’s multi-selection hard negative while retaining the required subscription/parity articles, every decision is explainable in run data and the dashboard, and a frozen offline suite enforces the relevance bar.

**Branch:** `codex/bcin-8194-annotation-remediation-s3`

**Files touched:** `skills/strategy-knowledge/scripts/lib/retrieval/wikiScore.mjs`, `skills/strategy-knowledge/scripts/lib/retrieval/wikiRetrieval.mjs`, new `skills/strategy-knowledge/benchmarks/wiki-retrieval/*`, `skills/strategy-knowledge/scripts/test/retrieval/*`, `skills/qa-plan-orchestrator/scripts/lib/phase0/wikiKnowledgeRetrieval.mjs`, `lib/run-trace/report.mjs`, `lib/run-trace/dashboard/viewModel.mjs`, `tools/run-dashboard/static/dashboard.html`, `package.json`, `skills/qa-plan-orchestrator/docs/BENCHMARKS.md`, and `skills/qa-plan-orchestrator/docs/benchmark-map.html`.

#### Task 3.1 — Frozen judgments before algorithm changes

- [x] Create a committed multi-feature corpus with labeled required, acceptable, and hard-negative articles. Include the exact BCIN-8194 multi-selection slug and the low-value collapse/filter siblings.
- [x] Record query sources separately: feature key, Jira summary, Confluence title, operator request topics, and explicit keywords.
- [x] Add a red evaluation asserting BCIN-8194 required-article Recall@5 = 1.00, Precision@5 ≥ 0.80, NDCG@5 ≥ 0.90, and hard-negative false positives = 0.

#### Task 3.2 — Explainable acceptance gate

- [x] Extend scoring to return per-term/per-field contributions, document frequency, weighted score, distinct matched terms, coverage ratio, exact-key/phrase bonuses, same-feature adjustments, acceptance gate, and rejection reason.
- [x] For multi-term queries, require coherent multi-term coverage unless an exact Jira key or exact phrase qualifies the candidate. Down-weight high-frequency generic terms such as `snapshot` and `option` through corpus-derived IDF rather than a hand-maintained blacklist.
- [x] Keep one-term queries functional through explicit exact/rare-term rules; do not solve BCIN-8194 by globally requiring two terms.
- [x] Preserve deterministic ordering with a documented tie-breaker.

#### Task 3.3 — Run/report/dashboard explanation

- [x] Persist the full retrieval decision rows, not only selected slug/score pairs, in `run.json` and the reduced report.
- [x] Add a Phase 0 dashboard section showing query-source chips and selected/rejected tables with score contributions, gate, adjustment, and reason.
- [x] Link selected rows to `context/wiki_knowledge_<KEY>.md`; render rejected rows without pretending they were consumed.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Existing retrieval compatibility | `npx vitest run skills/strategy-knowledge/scripts/test/retrieval/ skills/qa-plan-orchestrator/scripts/test/phase0/wikiRetrievalMatches.test.mjs` | Exit 0 |
| A2 | Dedicated relevance benchmark | `npm run eval:wiki-retrieval` | Exit 0; BCIN-8194 Recall@5 1.00, Precision@5 ≥ 0.80, NDCG@5 ≥ 0.90, hard-negative false positives 0 |
| A3 | Dashboard explanation | `npx vitest run lib/run-trace/tests/dashboardViewModel.test.mjs tools/run-dashboard/tests/phaseCardRender.test.mjs` | Exit 0; selected and rejected explanations are present |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Phase 0 retrieval explanation | Open the frozen BCIN-8194 eval fixture in the dashboard | A reviewer can tell why each article was selected/rejected; the multi-selection article is visibly rejected for insufficient coherent overlap | `output/verification/bcin-8194-annotation-remediation/s3/wiki-retrieval.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Required articles remain retrievable | A2 |
| Multi-selection hard negative is rejected | A2, E1 |
| Retrieval decisions are explainable | A3, E1 |

### Stage 4 — Evidence risk/provenance and sibling default-off policy

**Milestone:** GitHub rows carry validated risk oracles, artifact producer/consumer claims come from trace I/O, every sibling XMind shows its page/attachment/conversion lineage, and a default run performs no sibling network retrieval.

**Branch:** `codex/bcin-8194-annotation-remediation-s4`

**Files touched:** `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase1.mjs`, new focused GitHub traceability validator module, `skills/qa-plan-orchestrator/scripts/lib/artifact/artifactLookup.mjs`, `skills/qa-plan-orchestrator/scripts/lib/artifact/artifactMetadataRules.mjs`, new trace-led artifact projection module, phase lifecycle refresh hook, `skills/qa-plan-orchestrator/scripts/lib/sibling/retrieve.mjs`, `skills/qa-plan-orchestrator/scripts/lib/sibling/manifest.mjs`, `skills/qa-plan-orchestrator/scripts/lib/spawn/siblingBackfill.mjs`, `skills/qa-plan-orchestrator/scripts/lib/spine/spineResolverPromptBlocks.mjs`, `skills/qa-plan-orchestrator/scripts/run.sh`, `skills/qa-plan-orchestrator/SKILL.md`, and adjacent tests.

#### Task 4.1 — Make the existing GitHub risk schema blocking

- [x] Add red tests for missing/reordered required headers, combined change IDs, invalid state/source values, blank `regression_oracle`, duplicate copied descriptions, and merged rows with no meaningful risk-shape field.
- [x] Parse the Markdown table deterministically and require the exact documented columns.
- [x] Require every merged row to carry a concrete `regression_oracle` and at least one diff-grounded risk field among `changed_condition`, `shared_consumers`, `state_transition`, `boundary`, or `surfaces`; allow `—` only where the diff genuinely lacks that shape.
- [x] Keep Phase 3’s existing mapping from these structured columns to risk vectors; do not add `risk_analysis` prose.

#### Task 4.2 — Replace checkmarks with trace-derived lineage

- [x] Add a fixture where only Phase 5a claims to have read everything but trace I/O shows different producers/consumers; confirm the current lookup is wrong.
- [x] Build each row from material files plus trace `io` records. Columns: artifact, kind/family, produced by, consumed by, declared status, request requirement, and provenance. A heuristic-only row must say `untraced`, not invent a phase.
- [x] Refresh the lookup after each completed phase through one lifecycle hook so later and final views are current. Exclude the lookup’s own self-read/write from consumption claims.
- [x] Remove agent-editable phase checkmarks from prompts and docs as an authority; retain explicit “required by policy” separately from “actually consumed.”

#### Task 4.3 — Render XMind provenance

- [x] Join sibling artifact rows to `_fetch.json` by `artifact_id` and display source page ID/title, attachment ID/version/original filename, binary hash, converted Markdown hash, source token, and generation digest.
- [x] Visually distinguish retained source binary, derived Markdown, sibling page body, and Phase 7 final-plan XMind so unrelated provenance chains cannot be confused.
- [x] Fail closed on an XMind file under `sibling_plans_*` that is absent from the generation manifest.

#### Task 4.4 — Positive opt-in, default-off sibling lane

- [x] Add `--with-sibling-plans` and `FQPO_ENABLE_SIBLING_PLANS=1`; default is disabled. Treat simultaneous positive and legacy negative flags as a usage error.
- [x] Before resolving Confluence dependencies, write a schema-v3 `_fetch.json` with `outcome:"disabled"`, empty selections/artifacts, and `mode_source:default|cli|env`. Make this no-network path reusable only while the mode remains disabled.
- [x] When enabled, preserve the existing retrieval/ranking/provenance semantics and `npm run eval:sibling-retrieval` baseline.
- [x] Deprecate `FQPO_NO_SIBLING_PLANS` for one release with a clear warning; do not silently invert it.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | GitHub risk contract | `npx vitest run skills/qa-plan-orchestrator/scripts/test/postValidate/postValidatePhase1.test.mjs skills/qa-plan-orchestrator/scripts/test/context/traceabilityChangeState.test.mjs skills/qa-plan-orchestrator/scripts/test/context/traceabilityRowContract.test.mjs` | Exit 0 |
| A2 | Trace-derived artifact/XMind lineage | `npx vitest run skills/qa-plan-orchestrator/scripts/test/artifact/artifactLookup.materialOutputs.test.mjs skills/qa-plan-orchestrator/scripts/test/artifact/artifactMetadataRules.test.mjs` | Exit 0; no consumption checkmark lacks an I/O record; unmanifested sibling XMind is rejected |
| A3 | Sibling default-off and enabled compatibility | `npx vitest run skills/qa-plan-orchestrator/scripts/test/spawn/siblingBackfill.test.mjs skills/qa-plan-orchestrator/scripts/test/spine/spineResolverPromptBlocks.test.mjs && npm run eval:sibling-retrieval` | Exit 0; default dependency/network spies called zero times; enabled benchmark remains green |
| A4 | CLI policy | `npx bats tests/bash/run-sh-help-no-nvm.bats tests/bash/orchestrator-paths.bats` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Artifact lookup and sibling lineage | Open the Stage 4 dashboard fixture | Producer/consumer rows agree with trace; XMind rows name page/attachment/generation; no unexplained phase ticks remain | `output/verification/bcin-8194-annotation-remediation/s4/artifact-provenance.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| GitHub risk/oracle rows are structurally valid | A1 |
| Artifact consumption comes from trace | A2, E1 |
| XMind origin/conversion is visible | A2, E1 |
| Default run makes no sibling call | A3, A4 |

### Stage 5 — Documentation, full regression, and BCIN-8194 exit rerun

**Milestone:** Repository gates pass and one fresh normal-lane BCIN-8194 dry run satisfies every annotation-specific and feature-coverage assertion using only the supplied local PNGs.

**Branch:** `codex/bcin-8194-annotation-remediation-s5`

**Files touched:** `skills/qa-plan-orchestrator/SKILL.md`, `skills/qa-plan-orchestrator/references/ux-evidence-preflight.md`, `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`, `skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html`, `skills/qa-plan-orchestrator/docs/BENCHMARKS.md`, `skills/qa-plan-orchestrator/docs/benchmark-map.html`, `tools/run-dashboard/README.md`, `drafts/inbox.md` for operator-supplied durable facts, and verification-only ignored output.

#### Task 5.1 — Contract and skill validation

- [x] Update CLI, phase lifecycle, dashboard, sibling, GitHub risk, and wiki-eval documentation in lockstep with behavior.
- [x] Capture the durable operator facts—local frames bypass live Figma, sibling plans default off, and UX claims cite PNG basenames—in `drafts/inbox.md` as reviewable drafts, not promoted knowledge.
- [x] Run the skill’s validation/self-tests plus the repository size/purity/fixture gates. Any new unexpected red blocks completion; documented unrelated known reds remain explicitly classified.

#### Task 5.2 — Fresh exit run

- [x] From the integration worktree, verify no unfinalized BCIN-8194 run conflicts with a fresh start.
- [x] Run exactly the normal lane: no `FQPO_EXHAUSTIVE_DRAFT=1`, no `--allow-provisional-ux`, no `--figma-url`, no sibling opt-in, and no live Figma capture.
- [x] Use this command, substituting no issue key or evidence path:

  ```bash
  env -u FQPO_EXHAUSTIVE_DRAFT \
      -u FQPO_ENABLE_SIBLING_PLANS \
      -u FQPO_FORCE_SIBLING_FETCH \
    bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 \
      --request-file /Users/xuyin/Documents/Repository/qa-skills/output/.requests/BCIN-8194-eyeball.md \
      --figma-frames-dir /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260717T011413Z-6d796d22/context/figma_frames \
      --dry-run
  ```

- [x] Follow every emitted native manifest using the new dispatch-receipt protocol and resume the same fresh run until it either finalizes or reaches an honest unrelated product/evidence gate. A defect in any remediated area fails the exit gate.

#### Task 5.3 — Machine-checkable exit assertions

- [x] Add/run `skills/qa-plan-orchestrator/scripts/verifyBcin8194AnnotationExit.mjs <fresh-run-dir>` (pure checks plus filesystem reads at the edge) and require all of these:
  - request hash equals `76013ad1008b32850900b72fd4cf24c986eff4e8beaa86c6cf5ccd37fabf0783`;
  - drafting mode is normal/non-exhaustive;
  - local-frame manifest contains exactly 12 PNG rows whose current-run bytes and hashes match;
  - P0.5 reason is `provided_local_frames`, with zero UX probe dispatches and no provisional marker;
  - every UX claim in Figma metadata/design contracts cites one or more manifest PNG basenames;
  - every dashboard/report artifact link resolves to an existing hashed file; no LLM call points only to a relocated-away path;
  - each phase invocation’s `executing_phase` matches its phase card, with prior state separately labeled;
  - every native Codex LLM call has a valid Codex receipt/model or explicit unknown; none is mislabeled Sonnet;
  - wiki decisions reject the multi-selection hard negative and retain the required subscription/parity knowledge;
  - GitHub traceability satisfies the structured risk/oracle contract and Phase 3 resolves every cited merged change;
  - artifact producers/consumers reconcile with trace I/O; sibling outcome is `disabled`; no sibling XMind was fetched;
  - final plan directly covers suppressed-email/still-deliver-snapshot, privilege combinations where the toggle is absent, five-client localization/privilege differences, mobile server-version gates, admin REST, and I-Server delivery;
  - final Markdown/dashboard rendering has no unsafe active content.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Full repository suite | `npm test` | Exit 0 |
| A2 | QA-plan module/function ratchet | `npm run ratchet:qpo` | Exit 0 |
| A3 | Trace schema/compatibility ratchet | `npm run ratchet:trace` | Exit 0 |
| A4 | Deterministic retrieval suites | `npm run eval:wiki-retrieval && npm run eval:sibling-retrieval` | Both exit 0 and meet their committed metric thresholds |
| A5 | Fresh-run annotation exit verifier | `node skills/qa-plan-orchestrator/scripts/verifyBcin8194AnnotationExit.mjs "$FRESH_RUN_DIR"` | Exit 0 and reports 0 failed assertions |
| A6 | Frame citation count | `node skills/qa-plan-orchestrator/scripts/verifyBcin8194AnnotationExit.mjs "$FRESH_RUN_DIR" --check ux-citations` | Exit 0; every UX claim has at least one manifest PNG basename |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Fresh run across all completed phase cards | Open `http://localhost:4317/#qa-plan-orchestrator/BCIN-8194/<fresh-run-id>` | Wiki decisions, local UX skip, real models, phase params, Markdown, artifacts, and sibling-disabled state are understandable without terminal context; no link 404s | `output/verification/bcin-8194-annotation-remediation/s5/fresh-run-dashboard.png` |
| E2 | Final QA plan quality | Open the fresh run’s `qa_plan_final.md` in Rendered mode | Email-off still delivers a snapshot; toggle absence is tested for privilege combinations; client localization/privilege/version differences and REST/I-Server layers are explicit; UX claims cite PNG filenames | `output/verification/bcin-8194-annotation-remediation/s5/final-plan.png` |
| E3 | Archive confirmation | Open one synthetic annotation in the verification fixture and choose Archive | No state changes before confirmation; dialog explains retained history; Cancel preserves it; Confirm archives it once | `output/verification/bcin-8194-annotation-remediation/s5/archive-confirmation.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Repository and skill gates pass | A1, A2, A3, A4 |
| All annotation repairs hold in a fresh run | A5, E1, E3 |
| Local UX evidence is complete and cited | A5, A6, E2 |
| Requested feature risks are present in the final plan | A5, E2 |

## Completion rule

The work is complete only when Stages 1–5 have each been closed with `stage-done`, all 11 annotation IDs are marked resolved in the plan’s coverage matrix, and the fresh-run verifier passes. The operator explicitly authorized approval-dependent visual gates to be recorded and bypassed, so uncaptured E1–E3 evidence is documented as a human halt rather than represented as passed. A failure unrelated to these fixes may stop finalization honestly, but it does not waive any annotation-specific exit assertion. The later sibling-offline-to-wiki enhancement remains explicitly unimplemented.

## Stage 5 closure evidence

- Fresh run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260803T051337Z-9839a5ca` (`finalized`, report reducer `pass`, 0 violations).
- A1: `npm test` passed — 1,411 Vitest files / 17,046 tests, 138 Bats tests / 0 failures, and cleanup 13/13.
- A2/A3: QPO ratchet passed; trace ratchet passed with 29 trace calls across 15 modules.
- A4: wiki retrieval achieved 1.00 Recall@5, Precision@5, and NDCG@5 with 0 hard negatives across all frozen cases; sibling retrieval met every committed threshold.
- A5: annotation exit verifier passed 13/13 assertions.
- A6: UX-citation verifier passed 21/21 claims.
- E1–E3: uncaptured and not passed; the human-gate record is `/Users/xuyin/Documents/Repository/qa-skills/output/verification/bcin-8194-annotation-remediation/s5/human-gates-and-halts.md`.
