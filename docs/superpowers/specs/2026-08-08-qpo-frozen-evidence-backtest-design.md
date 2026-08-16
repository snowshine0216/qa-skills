# QPO Frozen-Evidence Golden Backtest Design

**Status:** Approved for implementation planning
**Date:** 2026-08-08
**Cohort:** BCVE-6124, BCFR-4963, BCED-5432
**Supersedes for execution:** the four-case execution assumptions in `skills/qa-plan-orchestrator/benchmarks/plan-quality/cases.json`; the Golden source-correctness work and its evidence remain valid.

## Context

The Golden source-correctness work shipped a truthful benchmark contract, pinned Golden bundles, dedicated defect evidence, cutoff evidence, and preliminary status reporting. It did not ship an executable campaign runner, frozen-retrieval replay, exact evaluation pipeline, semantic archive workflow, or measured results.

This follow-up evaluates how `qa-plan-orchestrator` (QPO) performs across three features and identifies evidence-backed improvements. The backtest must execute the ordinary QPO workflow. The only substituted behavior is retrieval: live Jira, GitHub, design, Figma, general knowledge, capability, and cross-functional knowledge retrieval is replaced by a hash-bound frozen evidence bundle. All downstream QPO resolution, mapping, drafting, audit, review, refactor, validation, and promotion behavior remains authoritative and unchanged.

The user removed BCVE-6862 because it has no useful reference evidence. Current SE Design pages and Figma designs are retrospective evidence and therefore enter only a diagnostic design-shadow lane. The historical `as_of` filter applies only to Jira evidence, where it prevents already-reported internal issues from leaking into plan generation. GitHub PR discovery is derived from the cutoff-valid Jira allowlist: preparation searches retained non-defect Jira tickets, freezes eligible PR metadata and complete diffs, and excludes defect-fix PRs from generator-visible evidence. Phase 1 sibling-plan retrieval is already default-off in QPO and remains campaign-disabled; this campaign does not capture or replay sibling plans.

## Goals

1. Provide a repeatable command that prepares, validates, runs, resumes, and verifies the three-feature campaign.
2. Freeze every retrieval input to disk before generation, including ordinary wiki knowledge, Phase 3 deep research, bounded supplemental research, and XF knowledge when selected.
3. Run the normal QPO phase state machine after substituting the frozen retrieval provider.
4. Keep all QPO run artifacts in QPO's canonical run directories and bind them into an immutable campaign ledger.
5. Run exact checks before semantic judgments and preserve every judge result independently.
6. Stop at explicit checkpoints so preparation, each feature campaign, reconciliation, and enhancement analysis occur in separate agent sessions.
7. Measure baseline QPO performance before proposing or applying QPO enhancements.
8. Freeze an auditable ticket-to-PR catalog that proves every retained non-defect Jira key was searched and every included or excluded PR received a deterministic disposition.

## Non-Goals

- Do not rewrite QPO as a benchmark-specific generator.
- Do not skip coverage-spine resolution, coverage mapping, drafting, XF audit, review/refactor loops, quality refactor, validators, or final promotion.
- Do not make current SE Design or Figma evidence appear historically available.
- Do not apply `as_of` to non-Jira evidence.
- Do not auto-promote candidate Golden plans.
- Do not mutate Jira, Confluence, Figma, or the main-worktree reviewed knowledge base during campaign execution. Normal QPO knowledge mutation runs only inside a disposable per-trial workspace.
- Do not implement QPO quality fixes before the baseline campaign is frozen and reviewed.
- Do not opt in to Phase 1 sibling-plan retrieval or implement a frozen sibling-plan adapter for this campaign.

## Cohort and Lanes

| Feature | Primary lane | Diagnostic lane | Current design inputs |
|---|---|---|---|
| BCVE-6124 | `cutoff_clean` | `design_shadow` | SE Design + Figma |
| BCFR-4963 | `cutoff_clean` | `design_shadow` | SE Design only |
| BCED-5432 | `cutoff_clean` | `design_shadow` | SE Design + Figma |

### `cutoff_clean`

- Jira evidence is frozen after applying the case's exact `as_of` cutoff.
- Current SE Design and Figma evidence are absent.
- Frozen GitHub PR evidence, general knowledge, capability evidence, and XF knowledge may be present when the ordinary QPO retrieval rules selected them during preparation.
- BCVE-6124 receives the same frozen Google Maps reference pack as its shadow lane, so that pack is not an experimental variable.
- Three independent QPO trials are required per feature.

### `design_shadow`

- Uses the same Jira cutoff bundle and the same non-design frozen knowledge inputs as `cutoff_clean`.
- Adds a current, capture-time-labeled SE Design snapshot.
- Adds current, capture-time-labeled Figma frames for BCVE-6124 and BCED-5432.
- One diagnostic trial is required initially. If it changes any Golden-obligation disposition, changes any defect disposition, or produces semantic-judge disagreement, two additional shadow trials are required before treating the delta as stable.
- Shadow results never replace the primary score.

## Source Inputs

### SE Design pages

| Feature | URL | Lane |
|---|---|---|
| BCVE-6124 | `https://microstrategy.atlassian.net/wiki/spaces/EE/pages/5954437310/26.09+-+Google+Maps` | `design_shadow` only |
| BCFR-4963 | `https://microstrategy.atlassian.net/wiki/spaces/~609d3d028cbda700684acd9d/pages/6442582234` | `design_shadow` only |
| BCED-5432 | `https://microstrategy.atlassian.net/wiki/spaces/~5d53a99292705e0c1c5e7aca/pages/6456639687` | `design_shadow` only |

Each frozen page record must contain page ID, page version, title, capture timestamp, canonical URL, exported body path, body SHA-256, and attachment metadata. It must remain labeled current/retrospective even if the page body describes an older design.

### Figma captures

An authenticated in-app-browser capture completed at `2026-08-08T13:13:32+08:00` and was locally hash-verified, but its gitignored bytes are no longer present in this worktree. Stage 4 must recapture the same six BCVE-6124 views and two BCED-5432 views under:

```text
output/playwright/plan-quality/figma/
├── capture-manifest.json
├── BCVE-6124/
│   ├── overview.png
│   ├── popover.png
│   ├── library-main-view.png
│   ├── googlemaps-styles.png
│   ├── google-map.png
│   └── entry-point.png
└── BCED-5432/
    ├── overview.png
    └── design.png
```

The new capture manifest must record source URLs, observed page/frame names, Figma node IDs, file paths, and SHA-256 digests. Preparation must copy or ingest the recaptured bytes into the frozen campaign input root, regenerate a QPO schema-v2 local-frame manifest, and then build the existing hash-bound Figma provenance fixture. Input locking fails when any required recapture or digest is absent.

### GitHub pull requests

GitHub discovery starts only after the Jira cutoff catalog is complete and locked for a case. The catalog partitions Jira rows into:

- `retained_non_defect`: created at or before `as_of`, or otherwise retained by the existing cutoff contract, with an issue type other than Defect or Bug;
- `retained_defect`: cutoff-valid Defect/Bug tickets, retained in the Jira audit catalog but not used as GitHub discovery keys;
- `cutoff_excluded`: post-cutoff Jira tickets, never used as GitHub discovery keys; and
- `unresolved`: tickets whose eligibility cannot be proven; any unresolved row blocks the input lock.

Preparation performs QPO's ordinary exact-key and Jira-comment PR discovery for every `retained_non_defect` key. It records one search-ledger row per key even when no PR matches. Every candidate PR is then fetched and classified from its title, body, branch, commits, linked Jira comments, repository, state, and complete diff. PR creation or merge time is not a separate historical filter: GitHub eligibility inherits from the Jira allowlist.

A candidate PR is generator-visible only when it is reached through at least one `retained_non_defect` key and no associated Jira key resolves to issue type Defect or Bug. A PR is excluded in full when any discovery route, title/body/branch/commit reference, or Jira-comment link associates it with a Defect/Bug ticket. This conservative rule also resolves the mixed-key case: a PR that references both a retained feature/story/task key and any Defect/Bug key is excluded as a whole; partial diff quarantine is not allowed. Closed-unmerged PRs remain excluded under QPO's ordinary GitHub evidence rules. Open PRs may be cataloged with their real state but remain non-citable until merged, exactly as in ordinary QPO.

The frozen GitHub catalog must preserve:

- every Jira key searched, its cutoff disposition, issue type, query surface, result count, source URL, and capture timestamp;
- every candidate PR's repository, number, canonical URL, matched Jira keys, resolved issue types, state, head/base refs, commit IDs, disposition, and deterministic reason;
- full metadata and complete raw diff bytes for included PRs, with SHA-256 digests;
- an exclusion ledger for defect-fix, mixed-key, closed-unmerged, unrelated, and fetch-failed candidates; excluded PR content is quarantined outside generator workspaces, while identifiers and reasons remain evaluator/operator-visible; and
- a terminal completeness status that distinguishes `available`, `legitimately_empty`, and `unavailable`. Fetch/auth/search failures or untyped referenced Jira keys block `inputs.lock.json` rather than being treated as an empty result.

### Google Maps reference pack

Before locking BCVE-6124 inputs, collect a concise research pack using primary or official sources. At minimum, search for and freeze relevant Google Maps documentation covering rendering/API behavior, map styles, markers and clustering, interaction states, accessibility, localization, failure and quota behavior, browser/device constraints, and data/privacy considerations. Add relevant Strategy product documentation when available.

The pack must contain source URL, title, publisher, retrieval timestamp, bounded excerpt or factual summary, relevance note, and content digest. It must not contain Golden obligations, post-cutoff defect evidence, or benchmark judgments. The identical pack is supplied to both BCVE-6124 lanes through QPO's ordinary Phase 3 deep-research artifact contract: declared `deep_research_topics`, `deep_research_plan_<KEY>.md`, per-topic `deep_research_tavily_*_<KEY>.md` or recorded Confluence fallback, `deep_research_execution_<KEY>.json`, and `deep_research_synthesis_report_editor_<KEY>.md`.

## Frozen Retrieval Boundary

QPO's fourteen-step execution order remains intact:

```text
0 -> 0.5 -> 1 -> 2 -> 2.5 -> 3 -> 4a -> [4c] -> 4b -> 4.5 -> 5a -> 5b -> 6 -> 7
```

Frozen mode changes providers, not consumers or phase ordering.

| QPO location | Live behavior | Frozen-mode behavior |
|---|---|---|
| Phase 0 enrichment | Fetch Jira summary and Confluence title | Replay frozen enrichment values and terminal-state records |
| Phase 0 wiki retrieval | Reindex/promote catalog and retrieve relevant wiki articles | Run normal reindex/promotion against the trial-local clone of the frozen catalog; replay frozen query texts, selected articles, catalog digest, and `wiki_knowledge_<KEY>.md` |
| Phase 0.5 UX gate | Probe live Figma URL when supplied | Validate the frozen local-frame evidence and provenance; preserve the normal gate outcome |
| Phase 1 source families | Dispatch Jira, Confluence, GitHub, and Figma evidence agents | Materialize validated frozen Jira, eligible-PR-only GitHub, Confluence, and Figma outputs without dispatching retrieval agents; run the normal Phase 1 completeness/post-validation path |
| Phase 2 | Build artifact lookup | Run unchanged from the materialized context directory |
| Phase 2.5 capability evidence | Retrieve or synthesize capability evidence when required | Replay frozen capability inputs and provenance; run the normal resolver and gates |
| Phase 3 knowledge pack | Retrieve an active knowledge pack when configured | Replay the frozen pack; run normal coverage-ledger consumption/disposition gates |
| Phase 3 deep research | Perform Tavily-first research with recorded Confluence fallback | Replay the complete frozen deep-research plan, per-topic artifacts, execution record, fallback evidence, and synthesis; run the ordinary coverage mapper unchanged |
| Phases 4a/4b/5a/5b/6 supplemental research | Permit one bounded research pass when evidence is insufficient | Preserve the agent's decision point, but resolve requests only from the frozen supplemental-research reservoir; an unprepared topic halts as `FROZEN_EVIDENCE_GAP` instead of calling a live source |
| Phase 4.5 XF reservoir | Retrieve matching reviewed XF articles | Replay frozen keyword bag, selected projections, source articles, and reservoir status; run `qa-xf-auditor` unchanged |
| Phase 7 knowledge write-back | Collect/compile/inject knowledge after finalization | Run the normal hook unchanged against the isolated trial-local knowledge clone; archive its diff and terminal hook state, then discard the workspace so no output becomes visible to another trial |

### Frozen manifest

The new QPO option is proposed as:

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh <KEY> \
  --frozen-evidence-manifest <absolute-manifest-path> \
  --as-of <exact-jira-cutoff> \
  --run-id <campaign-owned-run-id> \
  --dry-run
```

`--frozen-evidence-manifest` is a QPO execution mode, not a second orchestrator. Without it, QPO behaves exactly as it does today. With it:

- the manifest feature key, lane, trial, and `as_of` must match the CLI request;
- every declared file digest is verified before Phase 0;
- live retrieval flags are rejected when they would conflict with the manifest; frozen mode specifically rejects both `--with-sibling-plans` and an inherited `FQPO_ENABLE_SIBLING_PLANS` value that would enable sibling retrieval;
- retrieval adapters fail closed if a required frozen artifact is absent;
- all normal QPO prompts, agents, validators, attempt ceilings, resume behavior, and phase transitions remain active;
- `task.json`, `run.json`, trace rows, and the final plan metadata record the frozen manifest digest and lane;
- post-finalization notifications remain disabled through `--dry-run`;
- normal Phase 0 catalog work and normal post-finalization knowledge injection operate inside the isolated trial workspace;
- the QPO run is not complete until the post-finalization knowledge hook reaches its ordinary terminal state;
- the campaign archives the trial-local knowledge diff before disposing of the workspace.

### Retrieval completeness and contamination gate

Preparation must enumerate every retrieval family the selected QPO configuration can invoke, including Phase 3 deep research and the bounded supplemental-research decision points in phases 4a, 4b, 5a, 5b, and 6. The campaign cannot lock while a family is `unknown`. Each family is `frozen`, `not_applicable` with a deterministic reason, or `invalid`. Sibling plans are absent from this campaign inventory because QPO's existing default-off configuration does not invoke that retrieval family.

Generation fails closed when:

- a frozen artifact digest drifts;
- a post-cutoff Jira row enters generator-visible evidence;
- a PR reached only through a defect, post-cutoff, or unresolved Jira key enters generator-visible evidence;
- a defect-fix or mixed defect/non-defect PR enters generator-visible evidence;
- an answer-set file or forbidden defect key is visible to the generator workspace;
- a generated citation does not resolve to the frozen evidence inventory;
- a new research artifact appears that is absent from the frozen manifest;
- a downstream phase attempts to refresh a frozen retrieval family;
- one trial's knowledge output becomes visible to a later trial.

### Per-trial generator isolation

Every measured trial runs from a fresh, disposable generator workspace created from the locked QPO commit and frozen starting knowledge snapshot. The workspace contains QPO code, named-agent profiles, the selected case/lane manifest, and only the generator-visible frozen inputs. It does not contain or mount:

- Golden reference plans, coverage obligations, or source hierarchies;
- dedicated defect reports, defect analysis fixtures, or post-cutoff Jira rows;
- semantic judge code inputs or outputs;
- preliminary/final benchmark reports;
- another lane, trial, attempt, or prior QPO output;
- the main worktree's mutable `output/` tree.

QPO writes only to a trial-local output root and trial-local knowledge clone. Measured QPO subagents start with `fork_turns: none` and receive only their ordinary manifest task so parent-session benchmark context is not inherited. A generator session is never reused for evaluation. After terminal QPO completion, the campaign exports the canonical run binding, dispatch receipts, trace, plan digest, and knowledge-workspace diff, then disposes of the generator workspace.

Evaluation runs later in a separate evaluator workspace and separate agent session. That workspace may read the exported generated plan plus the answer sets required for exact and semantic comparison; it cannot write back into the QPO run or generator workspace.

Filesystem absence/unmounted state is the primary answer-key control. Token/path scans remain defense-in-depth and cannot substitute for isolation.

## Evidence Preparation Boundary

Campaign preparation is distinct from measured execution. `prepare` invokes QPO-owned retrieval adapters, selectors, rankers, hydration/conversion logic, and artifact renderers through a capture entrypoint owned by `skills/qa-plan-orchestrator`. The benchmark owns only case/lane configuration, capture orchestration, hashing, the Jira-derived GitHub allowlist/exclusion ledger, and the immutable lock.

The benchmark must not duplicate Jira tree queries, GitHub exact-key/comment discovery, Confluence ranking, wiki retrieval ranking, capability acquisition, deep-research fallback choice, knowledge-pack selection, or XF projection. If QPO has no reusable boundary for a retrieval family, implementation first extracts the existing production behavior behind a pure/provider interface and proves the live path unchanged; the benchmark then calls that interface in capture mode. Frozen replay materializes the exact production-shaped outputs selected during capture. Sibling-plan selection is not extracted or invoked because the campaign leaves QPO's existing default-off behavior unchanged.

## QPO Workflow Preservation

The measured campaign runner may perform only these orchestration duties:

1. select a locked case/lane/trial;
2. invoke the ordinary `skills/qa-plan-orchestrator/scripts/run.sh` command;
3. relay `SPAWN_MANIFEST` requests using their named QPO roles;
4. write parent-attested Codex dispatch receipts;
5. re-enter QPO using its normal resume contract;
6. bind the completed canonical QPO run directory into the campaign ledger;
7. run evaluation only after QPO Phase 7 and its normal post-finalization knowledge hook are terminal.

It must not call phase internals directly, construct drafts, bypass review loops, synthesize missing phase artifacts, or mark QPO phases complete itself.

## Model Policy

The model policy must be applied and verified before any measured QPO trial.

| Responsibility | QPO role | Source alias | Codex model / effort |
|---|---|---|---|
| Campaign/QPO orchestrator | primary agent | n/a | `gpt-5.6-sol` |
| Phase 4a subcategory plan drafter | `qa-subcategory-drafter` | `sonnet` | `gpt-5.6-terra` / medium |
| Phase 4b top-category plan drafter | `qa-topcategory-drafter` | `sonnet` | `gpt-5.6-terra` / medium |
| Phase 5a/5b iterative draft refactor | `qa-refactor` | `sonnet` | `gpt-5.6-terra` / medium |
| Phase 5a/5b reviewer | `qa-reviewer` | `opus` | `gpt-5.6-sol` / high |
| Phase 6 final quality refactor | `qa-quality-refactor` | `opus` | `gpt-5.6-sol` / high |

This interprets the user's two refactor references as iterative `qa-refactor` on Terra and final `qa-quality-refactor` on Sol. Other named QPO roles retain their current declarations unless the user explicitly changes them.

The source change must be mirrored in `.github/agents/` and `.claude/agents/`, followed by `node scripts/generate-codex-agents.mjs`. The preparation gate checks the generated `.codex/agents/*.toml` files and requires every measured dispatch receipt to attest the expected model. A missing, mismatched, or unmeasurable model invalidates that trial.

The measured-session launcher must also write an orchestrator receipt before invoking QPO. The receipt records runtime, actual parent model, reasoning effort, campaign/case/lane/trial/attempt, QPO commit, and session start time. It must be attested by the native runtime or launcher rather than inferred from child profiles. If the runtime cannot prove `gpt-5.6-sol` for the parent session, the measured invocation stops before QPO Phase 0.

## Campaign CLI

The proposed operator surface is:

```bash
# Build/fetch/freeze inputs only; never generate a plan.
npm run eval:plan-quality -- prepare --campaign golden-backtest-v1

# Validate locked inputs, model profiles, cutoff trees, and firewalls.
npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only

# Run one explicitly selected feature/lane/trial through ordinary QPO.
npm run eval:plan-quality -- run --campaign golden-backtest-v1 \
  --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1

# Resume one explicit attempt; bare resume is invalid.
npm run eval:plan-quality -- resume --campaign golden-backtest-v1 \
  --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1

# Evaluate a completed trial; exact checks always precede judges.
npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 \
  --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1

# Reconcile only after the required trials/judges are complete.
npm run eval:plan-quality -- report --campaign golden-backtest-v1
```

There is deliberately no default command that starts every feature and every trial. Trial-scoped `run`, `resume`, `evaluate`, and `verify` require an explicit case, lane, trial, and attempt; ambiguous attempt selection is invalid. This is the session-boundary safety mechanism.

## Output Structure

QPO keeps ownership of its canonical artifacts:

```text
output/qa-plan-orchestrator/<KEY>/runs/<QPO_RUN_ID>/
├── task.json
├── run.json
├── trace.jsonl
├── context/
├── drafts/
├── qa_plan_final.md
└── ...ordinary QPO artifacts
```

The campaign owns mutable capture staging, bindings, evaluations, and reports
below the primary Git checkout's output root:

```text
/primary-checkout/output/plan-quality/golden-backtest-v1/
├── campaign-state.json
├── events.jsonl
├── leases/
├── workspaces/
│   └── <KEY>/<LANE>/trial-<N>/attempt-<A>/
│       ├── generator/    # disposable QPO code + frozen inputs; no answer sets
│       └── evaluator/    # separate post-generation comparison workspace
├── frozen-inputs/       # mutable live/provider staging; never consumed after publication
│   ├── BCVE-6124/
│   │   ├── shared/
│   │   │   ├── jira/
│   │   │   ├── github/
│   │   │   │   ├── search-ledger.json
│   │   │   │   ├── catalog.json
│   │   │   │   ├── included/
│   │   │   │   └── excluded-ledger.json
│   │   │   ├── wiki-knowledge/
│   │   │   ├── capability/
│   │   │   ├── knowledge-pack/
│   │   │   ├── deep-research/
│   │   │   ├── supplemental-research/
│   │   │   ├── xf-knowledge/
│   │   │   └── google-maps-research/
│   │   ├── cutoff_clean/frozen-evidence-manifest.json
│   │   └── design_shadow/
│   │       ├── se-design/
│   │       ├── figma/
│   │       └── frozen-evidence-manifest.json
│   ├── BCFR-4963/
│   └── BCED-5432/
├── trials/
│   └── <KEY>/<LANE>/trial-<N>/attempt-<A>/
│       ├── qpo-run-ref.json
│       ├── orchestrator-receipt.json
│       ├── dispatch-receipts/
│       ├── exact-checks.json
│       ├── exact-checks.md
│       ├── knowledge-workspace-diff/
│       └── status.json
├── semantic-judges/
│   └── <KEY>/<LANE>/trial-<N>/attempt-<A>/
│       ├── generated-vs-golden/run-1/
│       ├── generated-vs-golden/run-2/
│       ├── generated-vs-defects/run-1/
│       └── generated-vs-defects/run-2/
├── reconciliation/
│   └── <KEY>/<LANE>/trial-<N>/attempt-<A>.json
└── reports/
    ├── preliminary.md
    ├── preliminary.json
    ├── improvement-findings.md
    └── input-digest-ledger.json
```

Tracked benchmark configuration contains the durable contracts and the complete
sanitized frozen corpus:

```text
skills/qa-plan-orchestrator/benchmarks/plan-quality/
├── campaigns/golden-backtest-v1/
│   ├── campaign.json
│   ├── inputs.lock.json
│   ├── inputs.lock.json.receipt.json
│   ├── input-digest-ledger.json
│   ├── frozen-inputs/
│   │   ├── BCVE-6124/
│   │   ├── BCFR-4963/
│   │   └── BCED-5432/
│   ├── review/
│   └── README.md
├── fixtures/
├── results/
└── reports/
```

The campaign lock uses repository-relative coordinates into the tracked corpus
and binds every file plus the deterministic corpus-tree digest. Live/provider
capture bytes remain in primary-checkout staging; only the allowlisted,
redaction-scanned projection is published to Git. Every mutable or archived
trial artifact path includes both trial and attempt; a later attempt can never
reuse or overwrite an earlier attempt's workspace, receipts, exact checks,
judge archives, or reconciliation.

## Exact and Semantic Evaluation

Exact validation runs only after QPO Phase 7 and its normal post-finalization knowledge hook succeed. It checks feature identity, all input digests, cutoff isolation, Jira-key search completeness, GitHub PR dispositions, absence of defect-fix/mixed-key PRs, QPO plan grammar, Golden-obligation accounting, defect partitioning, exact coverage coordinates, foreign-feature contamination, Figma/SE provenance, frozen-knowledge lineage, QPO phase completeness, and both orchestrator/child dispatch-model receipts.

An exact invariant failure makes the trial invalid and prevents semantic dispatch.

For each exact-valid measured trial:

- run two independent generated-plan-versus-Golden judgments;
- run two independent generated-plan-versus-dedicated-defects judgments;
- require an absent canonical gap-miner directory before each invocation;
- archive the complete output after each invocation;
- bind normalized obligation/defect dispositions and output digests into reconciliation;
- keep disagreements outside score denominators until human disposition.

The report includes Golden recall, P0/P1 recall, post-cutoff defect recall, exact-versus-semantic credit, unsupported scenario rate, contamination count, judge disagreement, primary trial variance, and design-shadow delta by Golden obligation and generated scenario.

## README and Documentation Updates

Implementation must update documentation in the same stages as the related behavior:

1. `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`
   - replace the manual-only sequence with the new prepare/verify/run/resume/evaluate/report CLI;
   - define the three-case cohort and both lanes;
   - document frozen retrieval families, per-trial isolation, model policy, stop points, output tree, recovery behavior, and invalid/unscored states;
   - document the Jira-derived GitHub PR allowlist, whole-PR defect exclusion rule, exclusion ledger, and blocked unresolved state;
   - state that the campaign relies on QPO's existing default-off sibling setting and never passes `--with-sibling-plans`;
   - state that `run` requires explicit case/lane/trial and that no all-campaign single-session command exists.
2. `skills/qa-plan-orchestrator/SKILL.md`
   - document only QPO's generic `--frozen-evidence-manifest` execution contract, incompatibilities, provenance, and unchanged phase behavior;
   - do not duplicate benchmark operator details.
3. `skills/qa-plan-orchestrator/docs/BENCHMARKS.md` and the benchmark map
   - add the plan-quality campaign entry and link to its README.
4. Campaign-local `campaigns/golden-backtest-v1/README.md`
   - record exact case URLs, cutoffs, operator commands, checkpoint history, and current completion state.

## Staged Delivery and Stop Points

No stage may silently continue into the next. Each stop writes or refreshes a handoff under `docs/handoffs/` and ends the current agent session.

### Stage 1 — Model policy and documentation skeleton

**Milestone:** QPO draft/refactor roles resolve to the approved Terra/Sol matrix, Codex profiles are regenerated, and tests/README skeletons describe the intended CLI without enabling live execution.

**Stop `MODEL-POLICY-REVIEW`:** Verify mirrored declarations, generated TOML, model-resolution tests, and the role interpretation. Do not prepare evidence or run QPO.

### Stage 2 — Frozen evidence schema and retrieval adapters

**Milestone:** QPO accepts a validated frozen-evidence manifest, replays every campaign-invoked retrieval family through the ordinary phase consumers, rejects live refresh attempts, and behaves identically without the option.

This stage includes fully paginated Jira search/comment retrieval, a pure cutoff-valid non-defect Jira allowlist, QPO-owned GitHub PR discovery plus whole-PR defect filtering and audit ledgers, Phase 0 knowledge replay, Phase 1 Jira/GitHub/Confluence/Figma replay, capability/knowledge-pack replay, Phase 3 deep-research replay, bounded supplemental-research replay, XF reservoir replay, and isolated-workspace execution of normal Phase 0/Phase 7 knowledge mutations. It adds no sibling-plan code because the existing default-off path already supplies the required campaign behavior.

**Stop `FROZEN-MODE-CODE-REVIEW`:** Run fixture-based tests only. No live evidence preparation and no generated plan.

### Stage 3 — Campaign CLI, exact gates, semantic archive, and README completion

**Milestone:** The prepare/verify/run/resume/evaluate/report commands, immutable state, QPO run binding, exact checks, semantic archive contracts, output tree, and operator documentation are complete and fixture-tested.

**Stop `HARNESS-READY-REVIEW`:** Demonstrate CLI dry runs and deterministic fixtures. Do not retrieve live inputs or start a measured QPO run.

### Stage 4 — Freeze all three cases

**Milestone:** Jira cutoff trees are valid; every retained non-defect Jira ticket has an auditable GitHub PR search row; eligible non-defect PR metadata and diffs are frozen; defect-fix and mixed-key PRs are excluded with reasons; SE pages, Figma frames, Google Maps research, wiki knowledge, capability evidence, knowledge packs, Phase 3 deep research, bounded supplemental research, and XF knowledge are captured where applicable; every invoked family is frozen or deterministically not applicable; `inputs.lock.json` passes.

**Stop `INPUT-LOCK-APPROVAL`:** Human reviews the frozen-input inventory, Jira key partitions, GitHub search and PR exclusion ledgers, cutoffs, design-shadow labeling, excluded/answer-set paths, Google Maps sources, and all digests. No QPO generation before approval.

### Stage 5 — BCVE-6124 canary

**Milestone:** One `cutoff_clean` trial completes the full ordinary QPO workflow using frozen evidence, with valid phase trace, parent/child model receipts, exact checks, a terminal normal wiki hook, an archived trial-local knowledge diff, and zero live retrieval.

**Stop `CANARY-ACCEPTANCE`:** Human reviews the full QPO run and exact-check ledger. Do not run additional trials or judges before approval.

### Stage 6 — Complete BCVE-6124

**Milestone:** Three primary trials, the initial design shadow, required semantic archives, reconciliation, and a per-feature preliminary report are complete.

**Stop `BCVE-6124-REVIEW`:** Review recall, variance, shadow delta, judge disagreement, and any requirement for two more shadow trials.

### Stage 7 — Complete BCFR-4963

**Milestone:** BCFR-4963 primary and SE-design-shadow trials, judgments, reconciliation, and per-feature report are complete.

**Stop `BCFR-4963-REVIEW`:** Review results and refresh the handoff. Do not continue to BCED-5432 in the same session.

### Stage 8 — Complete BCED-5432

**Milestone:** BCED-5432 primary and SE/Figma-shadow trials, judgments, reconciliation, and per-feature report are complete.

**Stop `BCED-5432-REVIEW`:** Review results and refresh the handoff. Do not start cross-case synthesis in the same session.

### Stage 9 — Cross-case reconciliation and enhancement proposals

**Milestone:** The campaign report compares all three features, separates stable from uncertain findings, classifies QPO misses by pipeline responsibility, and proposes enhancements without modifying QPO.

Finding categories are retrieval inventory, coverage-spine resolution, coverage mapping, scenario drafting, XF application, review/refactor loss, quality-refactor loss, unsupported execution assumptions, over-generation, and contamination.

**Stop `BASELINE-FROZEN`:** Human approves the baseline report digest and chooses which enhancement proposals become a separate implementation campaign.

## Verification Strategy

- TDD is mandatory for every behavior change.
- Focused unit tests cover pure schema, state, model-policy, digest, cutoff, lane, and reconciliation logic.
- Subprocess tests prove CLI main guards, exit codes, resume behavior, and explicit case/lane/trial requirements.
- Integration tests run QPO with deterministic materialized subagent outputs and assert all fourteen phase rows remain present.
- Retrieval-adapter tests fail if live network boundaries are touched in frozen mode.
- GitHub catalog tests prove every retained non-defect Jira key has a search row; retained defect, cutoff-excluded, and unresolved keys cannot seed PR discovery; mixed-key PRs are wholly excluded; excluded raw PR content is absent from generator workspaces; and a fetch or issue-type resolution failure blocks input locking.
- Regression tests prove normal QPO runs are byte-for-byte unaffected when no frozen manifest is supplied.
- The model gate verifies `.github`, `.claude`, and generated `.codex` profiles plus parent-attested dispatch receipts.
- Each live execution stage verifies its exact QPO run, campaign binding, input digests, answer-key firewall, and output archive before completion is claimed.

## Failure and Resume Semantics

- Campaign state is append-only plus an atomically replaced projection.
- `resume` requires explicit campaign/case/lane/trial/attempt identity and the already-bound QPO run ID; a bare or ambiguous resume is rejected.
- Each active attempt owns an exclusive lease. Concurrent run/resume attempts for the same identity fail before invoking QPO.
- On restart, the campaign rebuilds its projection from `events.jsonl`, reconciles it idempotently with QPO `task.json`, `run.json`, trace rows, pending spawn manifests, and any pending post-finalization wiki hook, and reports drift instead of guessing which state wins.
- A trial is terminal only after the normal QPO Phase 7 promotion and post-finalization knowledge hook are terminal and the trial-local knowledge diff is archived.
- Completed trials are immutable; reruns receive a new trial attempt ID and never overwrite prior bytes.
- A QPO halt remains a QPO halt. The campaign records it and stops; it does not infer operator decisions for feature type, collapse confirmation, risk deferral, or execution gates.
- Invalid cutoff, input drift, retrieval refresh, model mismatch, answer-key exposure, phase incompleteness, or exact-check failure prevents judges and scoring.
- Missing optional Figma evidence affects only the design shadow.

## Decisions Likely to Change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Cohort | Three features; remove BCVE-6862 | Preserve four-case contract | Low before Stage 4 lock |
| Workflow boundary | Ordinary QPO workflow; frozen retrieval providers only | Benchmark-specific phase runner | High; changes validity model |
| Historical cutoff | Jira only | Cut off every evidence family | Medium; regenerate all input locks |
| Design evidence | Current retrospective `design_shadow` | Include in primary | High; invalidates primary interpretation |
| Knowledge inputs | Freeze wiki, capability, knowledge-pack, deep/supplemental research, and XF selections | Re-run retrieval per trial | High; loses trial comparability |
| GitHub discovery set | Search every cutoff-valid non-defect Jira ticket and persist zero-match rows | Search only the feature key | High; missing implementation PRs invalidates change-impact coverage |
| Defect-fix PR rule | Exclude the entire PR when any associated Jira key is Defect/Bug, including mixed-key PRs | Include the non-defect-linked PR or quarantine individual hunks | Medium before Stage 4; high after input lock |
| Google Maps pack | Identical in both BCVE-6124 lanes | Design shadow only | Low before Stage 4 |
| Draft model | Terra medium for 4a/4b and iterative refactor | Sol high everywhere | Low before measured calls; high afterward |
| Review/final model | Sol high | Terra | Low before measured calls; high afterward |
| Shadow trials | One, escalate to three on material delta/disagreement | Always three | Execution-cost only |
| Trial progression | Explicit case/lane/trial; no run-all default | One full-campaign command | Low code cost; high operational-risk change |
| QPO output | Keep canonical QPO run ownership, campaign stores bindings | Copy all QPO bytes into campaign tree | Medium storage and tooling cost |
| Trial isolation | Fresh generator workspace/session and isolated knowledge clone per trial | Shared worktree with path scans | High; shared state invalidates the benchmark |
| Knowledge write-back | Normal QPO hook inside disposable trial-local clone | Disable/quarantine through a special QPO branch | Medium; special branch violates workflow parity |

## Assumptions and Open Questions

- `qa-refactor` means the iterative Phase 5a/5b editor and uses Terra; `qa-quality-refactor` means the Phase 6 final refactor and remains Sol.
- Other QPO role models remain unchanged.
- The existing Golden attachment binding rule remains approved for these candidate bundles.
- Internal issues are associated Jira issues of type Defect or Bug, and `as_of` is one millisecond before the earliest internal issue creation time.
- Jira issue type matching for GitHub eligibility uses the resolved Jira type, case-insensitively, with Defect and Bug as excluded types; an unresolvable referenced key blocks the input lock rather than being guessed.
- A mixed-key PR is excluded in full even when its primary title or branch names a retained feature/story ticket.
- GitHub PR creation and merge timestamps are recorded for provenance but do not receive an independent `as_of` filter.
- Phase 1 sibling plans stay on QPO's existing default-disabled path; no sibling-specific schema, adapter, or campaign CLI behavior is added.
- Current SE Design pages are shadow-only even though `as_of` does not apply to them.
- The user will review every named stop before the next execution stage begins.

## Approval Gate

Approval of this design authorizes writing the detailed staged TDD implementation plan. It does not authorize running the measured benchmark. Live preparation and each feature execution remain separately gated by the stop points above.
