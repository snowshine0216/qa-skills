# Plan: run-trace PILOT fixes — remove the frictions, then re-backtest

**Source:** [`docs/handoffs/2026-07-28-run-trace-pilot.md`](../docs/handoffs/2026-07-28-run-trace-pilot.md)
**Parent plan:** [`plans/2026-07-26-run-trace-observability.md`](2026-07-26-run-trace-observability.md) (revision 3)
**Branch:** `claude/run-trace-pilot-fixes-3b97cf` (worktree `qa-plan-orchestrator-impl-b9c548`)
**Predecessors:** S0–S6, S10, PILOT — all merged. This plan is everything between PILOT and S7.

---

## Context (required)

The instrumented BCIN-8194 re-run (2026-07-27, 2 h 45 min, 12 dispatches, ~2.58 M subagent
tokens) delivered all four required pilot outputs but never finalized. It parked mid-phase-5a on a
structurally unsatisfiable loop, and on the way there it surfaced eight further defects and four
operator frictions. The parent plan's next step is BACKTEST — five features at one known version —
and every friction below would be paid **five more times** and would contaminate the zero-point
cohort. So they land first.

### What the pilot proved, grounded

| Finding | Evidence | Where |
|---|---|---|
| Bridge auto-detect silently spawns a nested Claude CLI | `SPAWN_BRIDGE` unset → `detectBridge()` → `claude` | [lib/spawn-bridge.mjs:16](../lib/spawn-bridge.mjs) |
| Null `confluence_page_title` came from `no_seed_url`, not the fetcher | trace `phase0::1 confluence_page_title [skipped]` | [confluenceTitleEnrichment.mjs:88](../skills/qa-plan-orchestrator/scripts/lib/phase0/confluenceTitleEnrichment.mjs) |
| Both phase-0 enrichments failed → `wiki_query_texts: ["BCIN-8194"]` | run_report metrics | [wikiKnowledgeRetrieval.mjs:107](../skills/qa-plan-orchestrator/scripts/lib/phase0/wikiKnowledgeRetrieval.mjs) |
| Phase 5a rejected twice with 22 violations no 5a round can clear | `phase5a_attempts` 2/5, byte-identical round 2 | [riskTraceabilityGate.mjs](../skills/qa-plan-orchestrator/scripts/lib/postValidate/riskTraceabilityGate.mjs) |
| Risk coordinates outside `platform_matrix` are undeclarable by construction | 4 risks vs `coordinate_universe.evidence_named` | [phase3RiskGate.mjs:44](../skills/qa-plan-orchestrator/scripts/lib/postValidate/phase3RiskGate.mjs) |
| A compliant spine is recorded as non-compliant, permanently | `source_accounting` read, citations not | [spineCompletenessContract.mjs:73](../skills/qa-plan-orchestrator/scripts/lib/spine/spineCompletenessContract.mjs) |
| Every rejected round produces a false `missing_declared_artifact` | `.rejected-<ts>` rename, no re-declaration | [validationRunner.mjs:68](../skills/qa-plan-orchestrator/scripts/lib/postValidate/validationRunner.mjs) · [completenessChecks.mjs:50](../lib/run-trace/completenessChecks.mjs) |
| `flags: []` never records `--feature-type` | `FLAGS_WITH_VALUES` skips flag **and** value | [repoFacts.mjs:38](../lib/run-trace/repoFacts.mjs) |
| One archive call site is uninstrumented | two-arg call | [runSpawnPhase.mjs:186](../skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs) |
| `jira_feature_summary` reason has no outcome code | bare prose → groups under `null` | [wikiKnowledgeRetrieval.mjs:107](../skills/qa-plan-orchestrator/scripts/lib/phase0/wikiKnowledgeRetrieval.mjs) |
| Phase-7 `qa-wiki-compiler` never observed end to end | run stopped at 5a | [wikiInjectionHook.mjs:91](../skills/qa-plan-orchestrator/scripts/lib/final/wikiInjectionHook.mjs) |
| The run retrieved its own prior output as prior knowledge | 1 article, `source: qa-plan-orchestrator/BCIN-8194` | [knowledgeInjector.mjs](../skills/strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs) |

### Blast radius, measured

- `SPAWN_BRIDGE` appears in **~390 lines across 8 non-test modules + ~230 test lines**. Of the
  assigned values: 214 `orchestrator`, 15 `stub`, 6 `claude`, 4 `api`, plus a handful of
  custom-binary paths. Removing everything but orchestrator deletes 4 branches and turns 214 test
  setup lines into no-ops.
- Non-test importers of `lib/spawn-bridge.mjs`: `lib/spawn-from-manifest.mjs`,
  `qa-plan-orchestrator/{spawnAgents, phase0/knowledgeRefresh, spawn/maxAttemptsGuardrail}`,
  `strategy-knowledge/compile/articleCompiler`, `rca/run.mjs`, `explain-defect/run.mjs`,
  `rca-orchestrator/lib/generate-rcas.mjs`.
- `rca` and `explain-defect` already carry an `if (bridge === 'orchestrator')` manifest branch.
  `rca-orchestrator/generate-rcas.mjs:28` calls bare `callBridge` and has **no** manifest branch —
  the one piece of net-new work in item A1.
- Exit codes 0–6 are all spoken for ([finalizeAndValidateSpine.mjs:134](../skills/qa-plan-orchestrator/scripts/lib/spine/finalizeAndValidateSpine.mjs)
  documents 6 explicitly). The new design halt takes **7**.

---

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Bridge cleanup reach | **Repo-wide.** `detectBridge` / `resolveBridge` / `callBridge` deleted from `lib/spawn-bridge.mjs`; orchestrator is the only dispatch anywhere | Scope to qa-plan-orchestrator; leave `callBridge` alive for 3 skills | High. Re-introducing an inline bridge means re-adding a branch to every dispatch site. Mitigated by keeping the manifest shape unchanged — a future inline runner consumes the same manifests |
| Design-link decision store | **New per-feature shard** `references/design-map/<KEY>.json`, same fail-closed atomic pattern as `parityMapStore` | Extend the parity shard (one store per feature) | Medium. Two shards means two reads; merging later is a schema-version bump on a fail-closed validator, which is exactly why they start separate |
| Design halt placement | **Phase 0, before `retrieveWikiKnowledge`** — zero LLM tokens burned before the ask | Phase 1, where the confluence family would dispatch | Low. Moving it later costs a wiki retrieval per halt |
| Evidence reuse set | **jira + confluence + figma only.** GitHub re-fetched every run | Also reuse github; or a per-family CLI flag | Low. The flag parses a family list already; widening the default set is one constant |
| Reuse granularity | **Whole-run source:** `--reuse-evidence-from <run-id\|latest>` copies that run's context artifacts for those three families | Per-artifact cherry-pick | Low |
| Rejected-round artifacts | **Archival re-declares the moved path.** `archiveFailedRoundOutputs` emits a relocation record; the gate filters on it | Teach `completenessChecks.mjs` the `.rejected-<ts>` convention | Medium. The gate stays generic either way, but a relocation record is a new trace field other readers may come to depend on |
| Phase-7 compile skip predicate | **Article exists for `(source, key)` AND no collected raw file is newer than it** | Skip on mere existence; or content-hash equality | Medium. A too-eager skip strands new lessons; escape hatch `--force-wiki-compile` bounds the damage |
| Unsatisfiable-risk detection point | **Phase 3** (where risks are minted), not phase 5a (where they deadlock) | Keep detection at 5a and widen the remedy text | Low. Phase 3 is one ~250 K round; 5a is up to five |

---

## Assumptions & open questions (required)

### Assumptions

1. `SPAWN_BRIDGE=orchestrator` is the only production dispatch path, per CLAUDE.md. Tests keep
   `TEST_SPAWN_OUTPUT_MODE=materialize` as the non-AI seam — that is a *different* env var and is
   explicitly retained.
2. The design-link answer is durable per feature, like the ADR 0025 feature decision. A feature
   whose design doc arrives later is corrected by re-running with `--confluence-url`, which
   overwrites the shard — same grammar as `--feature-type`.
3. `--no-design` is an operator decision, so it is signed the same way `deferred_coverage[]` is:
   the shard records **who** decided and **when**. No agent may write it.
4. The backtest's five features are the parent plan's candidates (`BCIN-8171`, `BCIN-8038`,
   `BCVE-8234`, `BCED-4819`, `BCIN-8337`). Three of them have prior runs whose jira/design/figma
   artifacts are reusable; the other two will pay full fetch cost on their first pass.
5. Token estimation stays estimated. The fix is a *badge*, not a better estimator — subagent
   `## Usage` blocks report zeros and nothing in-process can see the subagent's real context.

### Open questions (non-blocking — defaults stated, correct at review)

- **Q1.** Should `--no-design` also suppress the `Design Document` row in the final plan header, or
  render it as `— (design ingestion skipped by <who> on <date>)`? *Default: render the disclosure.*
  Silence is what this whole plan is removing.
- **Q2.** For B1, should an unsatisfiable-risk phase-3 failure be **blocking** or a **warning that
  auto-writes the remedy file**? *Default: blocking.* A warning reproduces the 5a deadlock one
  phase earlier and cheaper, which is better than today but still burns rounds.
- **Q3.** `rca-orchestrator` gains a manifest emitter (A1). It has no current test coverage for
  dispatch. *Default: add a subprocess smoke test alongside the emitter*, per CLAUDE.md's
  main-guard rule.

---

## Steps

Ordered. Part A must land before the backtest re-run; Part B items marked **(pre-backtest)** must
too, because the backtest cohort is collected once and cannot be re-stamped afterwards.

### Part A — the four frictions

#### A1 — Delete the bridge selector; orchestrator is the only dispatch *(decision 1)*

**Files:** `lib/spawn-bridge.mjs`, `lib/spawn-from-manifest.mjs`,
`skills/qa-plan-orchestrator/scripts/lib/{spawnAgents.mjs, phase0/knowledgeRefresh.mjs, spawn/maxAttemptsGuardrail.mjs}`,
`skills/qa-plan-orchestrator/scripts/run.sh` (usage text),
`skills/strategy-knowledge/scripts/lib/compile/{knowledgeInjector.mjs, articleCompiler.mjs}`,
`skills/rca/scripts/run.mjs`, `skills/explain-defect/scripts/run.mjs`,
`skills/rca-orchestrator/scripts/lib/generate-rcas.mjs`, `CLAUDE.md`, affected `SKILL.md` files,
plus the test sweep.

1. **Test first:** add `lib/tests/noBridgeSelector.test.mjs` — a repo-wide scan asserting zero
   production reads of the bridge env var and zero references to the deleted exports. The scan file
   excludes itself; per the forbidden-machinery lesson it names the ADR/CLAUDE.md rule it enforces,
   and does not leave prohibition comments scattered in production files.
2. `lib/spawn-bridge.mjs`: delete `detectBridge`, `resolveBridge`, `callBridge`, `runManifest`,
   `KNOWN_BRIDGES`, `cmdExists`, and the CLI main guard. Keep `parseVerdictResponse` only if a
   surviving consumer imports it (verify by grep; delete otherwise and move it to its consumer).
3. `lib/spawn-from-manifest.mjs`: the `callBridge` loop becomes a hard, named failure that prints
   the manifest path — a manifest that reaches this code needs an agent, not a subprocess.
   `TEST_SPAWN_OUTPUT_MODE=materialize` and the empty-requests path are untouched.
4. `spawnAgents.mjs`: drop the three `resolveBridge()` guards; the orchestrator branch becomes
   unconditional. Delete `runOneAgent` / `runAgentsSequentially`. Delete
   `requireOrchestratorBridge` and its call sites (phases 5a/5b) — the condition is now a tautology.
5. `knowledgeRefresh.mjs:49` and `maxAttemptsGuardrail.mjs:42`: drop the bridge condition.
6. `knowledgeInjector.mjs`: the orchestrator emit path becomes unconditional; delete the legacy
   in-process compile branch. `articleCompiler.mjs`: delete `compile()`'s `callBridge` default,
   keep `compileFromLlmOutput`.
7. `rca/run.mjs`, `explain-defect/run.mjs`: always take the existing orchestrator branch; delete
   the `detectBridge` fallback.
8. `rca-orchestrator/generate-rcas.mjs`: **net-new** — emit a spawn manifest and return pending,
   matching the `rca` skill's shape. Add its subprocess smoke test (Q3).
9. Sweep tests: delete the 214 now-inert `orchestrator` setup lines, and delete or convert the
   `stub` / `claude` / `api` / custom-binary cases that exercised removed paths.
10. Docs: `run.sh` usage loses the `SPAWN_BRIDGE` line; CLAUDE.md's "Spawn Bridge" section is
    rewritten to state that dispatch is orchestrator-only and `SUBAGENT_RUNTIME` remains the
    copilot/claude selector.

**Verify:** `npm test` green; `node lib/tests/noBridgeSelector.test.mjs` fails when a read is
re-introduced (prove by temporarily re-adding one); `bash skills/qa-plan-orchestrator/scripts/run.sh --help`
no longer advertises the variable.

#### A2 — Design link: stop and ask once *(decision 2)*

**Files:** new `skills/qa-plan-orchestrator/scripts/lib/design/{designMapStore.mjs, designSeedHalt.mjs, designShardSchema.mjs}`,
`scripts/lib/phase0/runPhase0.mjs`, `scripts/run.sh`, `scripts/lib/final/finalPlanHeader.mjs`,
new `references/design-map/` (git-tracked, `.gitkeep`), tests.

1. **Test first:** shard read/write round-trip, fail-closed on corruption, halt-text snapshot,
   phase-0 branch table (seed supplied / shard says ingest / shard says skipped / nothing).
2. `designMapStore.mjs` mirrors `parityMapStore.mjs` exactly — `FQPO_DESIGN_MAP_DIR` override,
   `writeJsonAtomic`, `FEATURE_KEY_RE` filename validation, ENOENT is the only tolerated fault.
   Entry: `{ seed_confluence_url, design_ingestion: "ingest" | "skipped", decided_by, decided_at }`.
3. `designSeedHalt.mjs` renders `HALT_DESIGN_LINK_UNCONFIRMED` in the
   `HALT_*` / `PHASE` / `FEATURE` / `REASON` / `NEXT_ACTION` shape of `routingHalt.mjs`. `NEXT_ACTION`
   offers exactly two remedies: `--confluence-url <url>` or `--no-design`, and states that the answer
   persists to `references/design-map/<KEY>.json` and is asked once ever.
4. `runPhase0.mjs`: resolve the decision immediately after `prepareTaskForPhase0` and **before**
   `refreshAndPromoteKnowledge` / `retrieveWikiKnowledge`. Precedence, highest first: the
   `--confluence-url` declaration → the persisted shard → halt with **exit 7**. Only a complete
   answer is persisted. `applySeedConfluenceUrl` keeps its current validation and is called by the
   declaration path.
5. `run.sh`: new `--no-design` flag → `FQPO_DESIGN_INGESTION=skipped`; `--confluence-url` unchanged.
   `--help` documents both, with the same "asked once ever" wording `--feature-type` uses.
6. Record the outcome as a traced step `design_ingestion` with an S4-convention outcome code
   (`seeded:` / `operator_skipped:` / `shard_ingest:`), so a skip is machine-readable rather than an
   absence.
7. `finalPlanHeader.mjs`: when ingestion was skipped, render the `Design Document` row as the
   disclosure rather than omitting it (Q1 default).

**Verify:** run BCIN-8194 with no `--confluence-url` and no shard → exits 7, prints the halt, and
`git status` is clean apart from nothing (the halt writes no shard). Re-run with `--no-design` →
shard written, phase 0 proceeds, trace carries `design_ingestion [skipped] operator_skipped: …`.
Third run with neither flag → no halt (shard answers), and the halt code path is never entered.

#### A3 — Backtest evidence carry-forward *(decision 3)*

**Files:** new `scripts/lib/evidence/reuseEvidence.mjs` + `evidenceReuseManifest.mjs`,
`scripts/lib/phase0/runPhase0.mjs`, `scripts/lib/promptDrafting/phase1RequestBuilders.mjs`,
`scripts/run.sh`, `lib/run-trace/provenance.mjs`, tests.

1. **Test first:** the copy set is exactly the three families' artifacts; sibling/wiki/github/derived
   artifacts are **never** copied; a missing source run is a named error, not a silent no-op; the
   reuse manifest round-trips into `run.json`.
2. New flag `--reuse-evidence-from <run-id|latest>`. Resolves against
   `output/qa-plan-orchestrator/<KEY>/runs/`, refuses a source run that is the current run, and
   refuses a source that predates the instrumentation floor (`fingerprint: unknown`).
3. Copy set, by family — nothing else:
   - jira → `jira_issue_<KEY>.md`, `jira_related_issues_<KEY>.md`, `supporting_issue_summary_<KEY>.md`,
     `supporting_issue_relation_map_<KEY>.md` (last two only when present)
   - confluence → `confluence_design_<KEY>.md`, `design_contracts_<KEY>.md`
   - figma → `figma_metadata_<KEY>.md`
   Plus the matching `phase1_<family>_output.md` so the family's phase-1 leg is genuinely complete.
4. **Explicitly re-fetched every run:** `sibling_plans_<KEY>/` and `wiki_knowledge_<KEY>.md`
   (retrieval is under test), and `github_diff_*` / `github_traceability_*` (PRs land between runs
   and the phase-3 risk gate keys off the traceability change ids).
5. `buildPhase1Agents` filters out families whose artifacts were carried forward, so the phase-1
   manifest contains only the families that must actually run. (Today `runSourceFamilyAgents`
   short-circuits only when **every** agent is precomputed, so filtering is the correct hook.)
6. Provenance: stamp `evidence_reused_from: <run-id>` and a per-file manifest into `run.json`, and
   surface it in `run_report.json`. A backtest row that reused evidence must be legible as such —
   otherwise its 9 dispatches are compared against another run's 12 with no marker.

**Verify:** run BCIN-8194 with `--reuse-evidence-from <pilot-run-id>` → the phase-1 manifest names
`github` only; the three families' context artifacts are byte-identical to the source run
(`sha256sum` both sides); `sibling_plans_<KEY>/` and `wiki_knowledge_<KEY>.md` are freshly written
with a new mtime; `run_report.json` carries `evidence_reused_from`.

#### A4 — Phase-7 wiki compile becomes conditional *(decision 4)*

**Files:** `skills/strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs`,
`skills/qa-plan-orchestrator/scripts/lib/final/wikiInjectionHook.mjs`, `scripts/run.sh`, tests.

1. **Test first:** article present + no newer raw file → skipped with a reason; article present +
   a newer raw file → compiles; no article → compiles; `--force-wiki-compile` always compiles.
2. In `injectKnowledge`, after collection and before building the compile manifest: look up an
   existing catalog article for `(source, runKey)`. Skip when one exists and no collected raw file
   is newer than it. Return `{ compiled: false, skipped: true, reason, articlePath }` — a *third*
   terminal shape beside `compiled` and `pending`.
3. `handleWikiInjectionResult` gains the `skipped` branch: log
   `[wiki] Compile skipped: <slug> already covers <source>/<key> (no raw file newer than <ts>)` and
   record a traced step with the leading outcome code `article_already_current:`. The log states
   *which* article and *why*, per decision 4.
4. `--force-wiki-compile` → `FQPO_FORCE_WIKI_COMPILE=true` bypasses the check.
5. Phase-0's `refreshAndPromoteKnowledge` also dispatches `qa-wiki-compiler`, for a different job
   (merging pending drafts). Leave its behaviour alone but label its log lines so the two are never
   confused in a transcript.

**Verify:** finalize BCIN-8194 once → article compiled, `knowledge/raw/qa-plan-orchestrator/BCIN-8194/`
created (this also closes the pilot's unverified phase-7 watch item). Finalize again with no new raw
files → `[wiki] Compile skipped: …` and **no** `SPAWN_MANIFEST` line. Touch one raw file, finalize
again → compiles.

### Part B — the remaining pilot findings *(decision 5)*

#### B1 — The unsatisfiable phase-5a loop **(the headline)**

**Files:** `scripts/lib/postValidate/phase3RiskGate.mjs`, `scripts/lib/risk/riskLedgerValidation.mjs`,
new `scripts/lib/risk/unsatisfiableCoordinates.mjs`, `scripts/lib/postValidate/validationRunner.mjs`,
`scripts/run.sh`, tests.

Three parts, because the honest fix is not uniform — RISK-1/2/22 are real coordinates missing from
the spine, RISK-20 is a coordinate the spine is *correct* to withhold.

1. **Detect at phase 3, not phase 5a.** Extend the phase-3 risk gate: a risk whose `coordinates[]`
   are all outside `platform_matrix` ∪ the declarable vocabulary is **unsatisfiable** — no scenario
   can ever declare it, because `validateVocabulary` restricts `Applies to:` to `platform_matrix`.
   Fail phase 3 with a named error (Q2 default: blocking). One ~250 K round instead of five.
2. **Emit the remedy as data.** Write `context/unsatisfiable_risk_coordinates_<KEY>.json`: one row
   per risk with its coordinate, its priority, and the two legal remedies — add the coordinate to
   the spine's `platform_matrix`, or defer it with an approved `deferred_coverage[]` entry.
3. **Capture the operator signature explicitly.** New verb
   `--defer-risk <RISK_ID> --reason <text> --approved-by <name> --approval-role <role>` writes the
   `deferred_coverage[]` entry into `coverage_ledger_<KEY>.json`. **No agent may write these
   fields.** This is what makes RISK-20's escape hatch usable without fabricating a signature.
4. **Stop the burn.** In `validationRunner.mjs`, when round *N*'s violation set is byte-identical to
   round *N−1*'s, halt immediately with `HALT_VALIDATION_UNSATISFIABLE` naming the repeated
   violations, instead of consuming the remaining attempts. General, cheap, and exactly what the
   pilot proved is missing — the loop burned round 2 to re-derive round 1's 22 violations verbatim.

**Verify:** replay the pilot's `coverage_spine.json` + `coverage_ledger_BCIN-8194.json` as a fixture
→ phase 3 now fails naming all four risks and writes the remedy file. Add the three coordinates to
the spine and `--defer-risk` the fourth → phase 3 passes and phase 5a's risk-traceability check
reports 0 violations. Feed two identical violation sets → `HALT_VALIDATION_UNSATISFIABLE` on round 2,
attempts stop at 2.

#### B2 — Teach the spine resolver the contracts it violated

**Files:** `scripts/lib/spine/spineResolverPromptBlocks.mjs`,
`.claude/agents/qa-spine-resolver.agent.md`, `.github/agents/qa-spine-resolver.agent.md`, tests.

Three dispatches (≈485 K tokens) were spent on pure schema ignorance. Add to the resolver prompt:

1. The two **resolvable** evidence-ref forms, verbatim from `buildFrozenEvidenceResolver`: a change
   id present in `github_traceability_<KEY>.md` (or a `CT<n>` id from `design_contracts_<KEY>.md`),
   or an `artifact.md#fragment` whose fragment is a literal substring of a real context file. State
   plainly that free-text citations (`BCIN-8194:AC2`, a bare sibling key) never resolve.
2. The legal `EXECUTION_ROUTES`, **imported from
   [`execution/fixtureFeasibilityContract.mjs:18`](../skills/qa-plan-orchestrator/scripts/lib/execution/fixtureFeasibilityContract.mjs)**
   rather than retyped, so the prompt cannot drift from the validator. (`android_native` /
   `ios_native` are not routes.)
3. That taxonomy coverage is **exact/normalized string equality** against
   `references/interrogation-taxonomy.md`, not token overlap — the resolver's first spine was
   rejected for reasoning that its dimensions "already overlap those axes".

Mirror the same three points into both `.agent.md` copies.

**Verify:** a unit test asserts the rendered prompt contains every `EXECUTION_ROUTES` member and
neither illegal route; a second asserts the prompt names both evidence-ref forms. Confirmed for real
by the backtest's spine dispatch count (expect 1, not 3).

#### B3 — `SIBLING_EVIDENCE_NOT_CITED` false negative

**Files:** `scripts/lib/spine/spineCompletenessContract.mjs`, `scripts/lib/spine/siblingSpineGate.mjs`,
`scripts/lib/runPhase2_5.mjs`, tests.

`validateSiblingConsumption` reads only `source_accounting`, never the citation strings — so the
pilot's spine, carrying 5 valid sibling tokens, was recorded as non-compliant *and the false reason
was stamped permanently into the artifact*.

1. Widen the pure signature to take the citation tokens extracted from the finalized spine's
   `dimensions[].source` / `interactions[].source` (reuse `validateSiblingProvenance`'s existing
   token extraction — do not write a second parser). No violation when ≥1 token resolves against
   the manifest.
2. **Repair the accounting.** When tokens resolve but `source_accounting.sibling_plans.outcome` is
   `empty`, the I/O caller rewrites the entry to `used` with the cited tokens. A downstream consumer
   trusting `source_accounting` must not be told no sibling evidence was used when five citations
   say otherwise.

**Verify:** fixture from the pilot's promoted spine → no violation, and the persisted
`source_accounting.sibling_plans.outcome` reads `used` with the five tokens. A spine with selected
artifacts and zero tokens still violates.

#### B4 — Rejected-round archival re-declares its artifact

**Files:** `scripts/lib/postValidate/validationRunner.mjs`, `lib/run-trace/completenessChecks.mjs`,
`lib/run-trace/writer.mjs` (record shape), tests.

1. On a successful rename, `archiveFailedRoundOutputs` appends an `io` record for the original path
   carrying `relocated_to: <target>`, plus a `present: true` record for the archived path.
2. `traceEvidence` collects relocated paths and excludes them from `declaredOut`, so
   `artifactViolations` no longer fires. The gate stays generic — it learns "this path moved", not
   one skill's filename convention.

**Verify:** the pilot's own trace, replayed through the reducer, drops from 2 violations to 0 —
and a genuinely deleted declared output still violates (negative control, same test file).

#### B5 — `jira_feature_summary` outcome-code prefix *(pre-backtest)*

**Files:** `scripts/lib/phase0/wikiKnowledgeRetrieval.mjs`, `lib/run-trace/metrics/`, tests.

1. Prefix all three branches per S4's convention: `already_present:`, `no_summary:`, and a
   `fetch_threw:` code on the catch.
2. Add a metric `steps_without_outcome_code` to the reducer so a future bare-prose reason is
   *counted*, not silently grouped under `null`. This is what stops the class of defect, not just
   the instance.

**Verify:** re-reduce the pilot trace → `steps_by_path` groups the jira step under `no_summary`;
`steps_without_outcome_code` is 0 on a fixed trace and 1 on the pilot's original trace.

#### B6 — Instrument the second archive call site

**File:** `scripts/lib/spawn/runSpawnPhase.mjs:186`. Pass `{ runDir, phaseId }`. One line.

**Verify:** a test forcing a rename failure on the poisoned-cache path records an
`archive_rejected_round` step; today it records nothing.

#### B7 — Provenance the backtest cannot be re-stamped for *(pre-backtest)*

**Files:** `lib/run-trace/{repoFacts.mjs, provenance.mjs, stampProvenance.mjs, report.mjs}`,
`scripts/lib/featureRouting/decisionContext.mjs`, tests.

1. `collectFlags` currently skips a value-bearing flag **and** its value, so `--feature-type` leaves
   no trace at all. Record the flag **name**, drop only the value.
2. Stamp `feature_type`, `legacy_reference`, `capability_applicability`, `routing_source` into
   `run.json` at the point the decision resolves ([decisionContext.mjs:55](../skills/qa-plan-orchestrator/scripts/lib/featureRouting/decisionContext.mjs)),
   and surface them in `run_report.json`'s provenance block. The facts exist in `task.json` and in
   the parity shard, but `run_report.json` builds provenance from `run.json` alone — and S7 compares
   *reports*. Without this the backtest cohort cannot distinguish a parity-port run from a
   new-surface one, which is the cohort's entire stratification axis.

**Verify:** a run invoked with `--feature-type "parity of X"` records `flags: ["--feature-type"]`
and a `feature_type: "parity-port"` provenance field in **both** `run.json` and `run_report.json`.

#### B8 — Token badge at the metric level *(pre-backtest)*

**Files:** `lib/run-trace/metrics/`, `lib/run-trace/report.mjs`, tests.

Per-record `token_source: estimated` already exists and is honest; the aggregate does not carry it,
so `llm_tokens_total` reads as measured. The pilot's aggregate under-reports by **17.8×**
(144,646 vs ~2,579,769). Add `llm_tokens_source: "estimated" | "reported" | "mixed"` beside the
total, so no consumer — including S7 and a future S9 — can render the number without the badge.

**Verify:** the pilot's report yields `llm_tokens_source: "estimated"`; a synthetic trace with one
reported record yields `"mixed"`.

### Part C — ship, re-backtest, then S7–S9 *(decision 6)*

1. `npm test` green in the worktree; full suite, not a subset. Cross-check reds against the four
   files known red at HEAD before claiming a regression.
2. Commit + push + PR from `claude/run-trace-pilot-fixes-3b97cf`. Commit this plan file too — plans
   linked from a handoff must not strand in a worktree.
3. **Merge.**
4. **BACKTEST round 2 — the friction gate.** Re-run BCIN-8194 end to end from the merged main, with
   `--reuse-evidence-from <pilot-run-id>`. It must reach phase 7 and finalize. Pass criteria, each
   read rather than assumed:
   - no bridge env var anywhere in the invocation, and dispatch still lands on subagents;
   - the design halt either does not fire (shard answers) or fires exactly once with a usable remedy;
   - jira/design/figma dispatches: **0**. GitHub: 1;
   - phase 5a converges, or halts with `HALT_VALIDATION_UNSATISFIABLE` rather than burning to the cap;
   - phase 7 produces `knowledge/raw/qa-plan-orchestrator/BCIN-8194/` on the first finalize, and
     logs a skip with its reason on the second;
   - completeness gate reports **0** `missing_declared_artifact` across the rejected rounds;
   - `run_report.json` carries `feature_type`, `flags: ["--feature-type", …]`,
     `llm_tokens_source`, and `evidence_reused_from`.
5. Only then: the stratified-5 BACKTEST, and S7 → re-decide S9 → S8 only if an `lib/eval-harness`
   consumer exists first. The pilot's Decision 11 stands unchanged.

---

## Verification (required)

| Item | Exact check |
|---|---|
| A1 | `npm test`; `node lib/tests/noBridgeSelector.test.mjs` (must fail on a re-introduced read — proven, not assumed); `run.sh --help` no longer names the variable |
| A2 | Three-run sequence: bare → exit 7 + halt text + **no shard written**; `--no-design` → shard + traced `operator_skipped:`; bare again → no halt |
| A3 | `sha256sum` the three families' artifacts on both sides (identical); `sibling_plans_*` + `wiki_knowledge_*` mtimes are new; phase-1 manifest names `github` only |
| A4 | Finalize → article + `knowledge/raw/…/BCIN-8194/`; finalize again → `[wiki] Compile skipped: <slug> …` and no `SPAWN_MANIFEST`; touch a raw file → compiles |
| B1 | Pilot spine+ledger fixture → phase 3 fails naming 4 risks + writes the remedy file; after spine edit + `--defer-risk` → 0 violations; identical violation sets → halt on round 2 |
| B2 | Rendered prompt contains every `EXECUTION_ROUTES` member and neither illegal route; names both evidence-ref forms; backtest spine dispatch count = 1 |
| B3 | Pilot spine fixture → no violation **and** persisted `source_accounting.sibling_plans.outcome == "used"`; zero-token spine still violates |
| B4 | Pilot trace replayed → 2 → 0 violations; deleted declared output still violates (negative control) |
| B5 | `steps_by_path` groups jira under `no_summary`; `steps_without_outcome_code` 0 on fixed / 1 on original |
| B6 | Forced rename failure on the poisoned-cache path records `archive_rejected_round` |
| B7 | `flags: ["--feature-type"]` + `feature_type` present in `run.json` **and** `run_report.json` |
| B8 | Pilot report → `llm_tokens_source: "estimated"`; synthetic mixed trace → `"mixed"` |
| C | The backtest round-2 pass list above, every line read from the artifact, not inferred |

---

## Out of scope (required)

- **S7, S8, S9.** Staged behind the backtest re-run, per decision 6 and the pilot's Decision 11.
  B7 and B8 land now only because they stamp data the backtest cohort cannot be given retroactively.
- **A better token estimator.** The subagent `## Usage` blocks report zeros; nothing in-process can
  see a subagent's real context. B8 badges the number; it does not fix it.
- **Retrieval self-citation (finding #8).** A4 reduces churn — a feature stops recompiling its own
  article every run — but the retrieval-side fix belongs to the S11 eval case, which now has an
  evidenced example (the BCIN-8194 article's absolute claim about the email privilege, which a
  second orthogonal gate falsifies).
- **The stratified-5 backtest itself.** This plan produces its preconditions and one gating re-run.
- **`SUBAGENT_RUNTIME`.** Still the copilot-vs-claude selector; untouched by A1.
- **Same-shard write concurrency** for the new design-map store, matching `parityMapStore`'s
  documented deferral. A parallel batch runner writing one feature's shard concurrently is the
  trigger to add a lock, in that store.

---

## Implementation record (2026-07-28)

All of Part A and Part B landed on `claude/run-trace-pilot-fixes-3b97cf` across five
commits. Part C's gating backtest is the remaining work and is **not** done — see
below.

| Item | Commit | Note |
|---|---|---|
| A1 bridge selector deleted | `632ec547` | Repo-wide, as decided. `lib/spawn-bridge.mjs` removed outright — nothing survived once every dispatch site became unconditional |
| A2 design-link halt | `c7f8761a` | Exit 7, `references/design-map/<KEY>.json`, verified end to end through `runPhase.mjs` |
| A3 evidence carry-forward + B5/B7/B8 | `32247b09` | jira/confluence/figma only; github and both retrieval lanes stay live |
| A4 conditional wiki compile + B1 | `cbe2e971` | Phase-3 detection, `--defer-risk`, `HALT_VALIDATION_UNSATISFIABLE` |
| B2/B3/B4 + B6 | `84fe649e` | Resolver schema contract, sibling-citation repair, relocation records |

**Full suite:** 13,450 passing, 4 failing — the same 4 tests in the same 3 files
that were red at `HEAD` before this work, confirmed by running `HEAD` in a detached
worktree and diffing the failing test names. The isolation, bats and cleanup gates
are green.

### Three things the plan did not anticipate

1. **`lib/spawn-bridge.mjs` had nothing left to keep.** The plan assumed
   `parseVerdictResponse` would survive; it had no production consumer, so the
   module was deleted rather than hollowed out.
2. **`rca-orchestrator` gained more than an emitter.** Replacing the shell's inline
   `jq` manifest with `generate-rcas.mjs` also fixed `--reuse` being silently
   ignored on the orchestrator path — an operator asking to reuse yesterday's RCAs
   regenerated all of them.
3. **The eval CLI's standalone-invocation guard had to be retired, not ported.** It
   existed to prevent serial execution through the inline fallback. With no
   fallback there is nothing to prevent, and keeping the guard would have meant
   keeping the selector alive purely to be checked. Its removal also un-broke
   `--help`, which the guard swallowed (a divergence its own test documented).

### Two bugs the verification caught that the tests as first written did not

Both were found by replaying real pilot data rather than by a unit test, and both
would have shipped:

1. **The wiki-compile digest included the pipeline's own scratch files.** The emit
   path writes `spawn_manifest_compile.json` into the very directory it just
   digested, so the next pass's digest always differed and the skip gate would
   never have fired once. Fixed in `compileSkipContract.mjs`; the exclusion list
   lives beside the digest because that is where the reason lives.
2. **Risk deferrals did not resolve through `id_migrations`.** `reconcileRiskVectorIds`
   recomputes semantic ids every phase-3 round, so a signed approval was silently
   ignored the moment a risk was renamed — re-halting the run the operator had just
   unblocked. Every other consumer of `deferred_coverage` already migrated; this
   one did not.

### Still open — Part C

The gating BCIN-8194 re-run has NOT been executed. It needs a supervised session
against merged `main` and roughly 4–5 h of pipeline time, and its pass criteria are
listed under Part C above. S7 remains staged behind it.
