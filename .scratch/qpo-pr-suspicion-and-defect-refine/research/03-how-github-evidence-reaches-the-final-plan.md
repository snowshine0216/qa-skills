# How GitHub evidence reaches `qa_plan_final.md` on each generator

Ticket: `.scratch/qpo-pr-suspicion-and-defect-refine/issues/03-how-github-evidence-reaches-the-final-plan.md`

Terms follow `CONTEXT.md` / this map: **Dynamic-template-v5** (`simplified`), **Current QPO pipeline** (`comprehensive`), **GitHub change impact**. This note does not propose a plan section.

Primary sources are prompts and gates under `skills/qa-plan-orchestrator/`.

## Verdict

Phase 1 GitHub gathering is shared. Consumption is not.

1. **4a does not list GitHub artifacts as primary inputs.** The Phase 4a prompt's "primary coverage inputs" list is Confluence, design contracts, Jira, deep research, the coverage ledger, wiki, and knowledge pack. `github_diff_*` / `github_traceability_*` / `github_raw_diff_*` are absent. **v5-analyze does list GitHub family files as frozen inputs**, by enumerating every snapshot path (typically `sources/context/github_diff_<KEY>.md`; also `github_traceability_*` and `github_raw_diff_*` when those files exist). It does not name them as a separate "primary" list beyond the snapshot index, and it does not require `change_id` rows.

2. **Current QPO Phase 3 is the `change_id` → `risk_vectors[]` / `change_dispositions[]` gate.** Live `github_traceability_<KEY>.md` change rows make `risk_vectors[]` mandatory; every `change_id` must map to a risk or an evidence-backed `no_qa_impact` disposition. **Dynamic-template-v5 has no equivalent.** `simplified` never runs Phase 3. v5-analyze requires one `source_families` row with `id: 'github'` and non-empty `source_refs` on each risk; it never parses `change_id`, never writes `change_dispositions[]`, and never blocks on an unmapped PR.

3. **The promoted `qa_plan_final.md` is not required to show a GitHub metadata header, a per-`change_id` risk table, or a scenario↔PR map.** Current QPO requires `- Risk refs: risk_<8hex>` on scenarios that claim ledger risks (5a/6 gate), plus the Phase 7 header (Feature ID / Jira / Design / Figma / … — no GitHub row). Dynamic-template-v5 requires a **Source Traceability Audit** family row `| github |` and inline `RISK-###` IDs from the coverage brief, not `PR-…` cells.

4. **`github_diff_<KEY>.md` is prose.** Raw patches live under `context/github_raw_diff_<KEY>/`. 4a/3/5a/6 prompts do not list those patches. v5-analyze/draft can read them only if they were copied into the snapshot. A missing patch is a **non-blocking** Phase 1 step, not a halt.

A `change_id`, diff shape, or GitHub fallback becomes QE-visible in `qa_plan_final.md` on Current QPO only after Phase 3 mints a risk vector and 4a/5a/6 copy that risk's precondition / transition / oracle into a scenario. On Dynamic-template-v5 it becomes visible only if v5-analyze cites it in `risks[]` / `source_refs` and v5-draft keeps the `RISK-###` id and the `github` family row. There is no mechanical "missing-test" field in either GitHub artifact.

## Shared Phase 1 (gathering only)

Both generator sequences run Phase 1 before they diverge.

- Current QPO: `0 → 0.5 → 1 → 2 → 2.5 → 3 → 4a → … → 7`. Source: `skills/qa-plan-orchestrator/SKILL.md` "Current QPO pipeline (`comprehensive`)"; `scripts/lib/workflowState/phaseOrder.mjs` `PHASE_ORDER_COMPREHENSIVE`.
- Dynamic-template-v5: `0 → 0.5 → 1 → 2 → 2.5 → v5-analyze → v5-draft → (v5-review) → (v5-refactor) → 4.5 → 5b → 7`. Phases 3, 4a, 4c, 4b, 5a, and 6 do not run. Source: `SKILL.md` "Dynamic-template-v5 (`simplified`)"; `phaseOrder.mjs` `PHASE_ORDER_SIMPLIFIED`; `scripts/test/workflowState/phaseOrderContract.test.mjs` `'simplified arm is 0…2.5 + four v5 + 4.5 + 5b + 7 and never 3/4a/4c/4b/5a/6'`.

Phase 1 GitHub prompt (`scripts/lib/promptDrafting/phase1GithubRequirements.mjs` `buildGithubPhase1ArtifactRequirements`) orders **four** artifacts:

| # | Artifact | What it is |
|---|---|---|
| 1 | `context/github_diff_<KEY>.md` | Prose diff summary. First line `Evidence-Status: available \| legitimately_empty \| pre_implementation \| unavailable`. Inspect each matched diff for changed conditions, count thresholds, state restoration, feature flags, platform branches, and shared-package consumers. |
| 2 | `context/github_raw_diff_<KEY>/` + `index.md` | Actual patches. Comment in the same file: "`github_diff_<KEY>.md` is PROSE — the 45 KB file in the pilot run contained no hunks at all". |
| 3 | `context/github_traceability_<KEY>.md` | One row per change: `change_id \| source \| state \| component \| changed_condition \| shared_consumers \| state_transition \| boundary \| surfaces \| regression_oracle`. |
| 4 | (via Phase 1 post-validate) | `context/evidence_state_<KEY>.json` reconciled from the `Evidence-Status` marker. Source: `scripts/lib/cli/phase1EvidenceOutputs.mjs`; `scripts/lib/risk/evidenceStateArtifactIO.mjs`. |

Spawn-history completeness (`scripts/lib/context/contextEvidenceCompletenessContract.mjs`) requires **`github_diff_` and `github_traceability_`**. It does **not** require `github_raw_diff_`. Spawn-recorded paths (`scripts/lib/promptDrafting/sourceFamilyPolicy.mjs` `getSourceFamilyArtifactPaths('github')`) are those two markdown files only.

`--reuse-evidence-from` never carries GitHub forward: GitHub change impact "moves between runs and feeds the phase-3 risk gate's change ids". Source: `SKILL.md` `--reuse-evidence-from`; `scripts/lib/evidence/evidenceReuseContract.mjs` `NEVER_REUSED_ARTIFACTS`.

Phase 1 row gates that later consumption depends on (`scripts/lib/postValidate/postValidatePhase1.mjs` `validateGithubTraceabilityRows`): one `change_id` per cell; `state` is `merged` or `open`; closed-unmerged gets no row; two rows identical except `change_id` are rejected. An `open` row is "reportable but is NOT evidence" (`phase1GithubRequirements.mjs`).

There is **no** `missing-test` column, marker, or inspection bullet in the Phase 1 GitHub prompt or traceability schema.

## 1. Does 4a / v5-analyze list GitHub artifacts as primary inputs?

### Current QPO Phase 4a — no

The 4a prompt opens (`scripts/lib/phaseDescriptions/phase4aEvidenceSections.mjs` `buildEvidenceIntroSection`):

> Read the following source evidence artifacts completely before drafting — these are your primary coverage inputs:

Listed paths: `confluence_design_`, `design_contracts_`, `jira_issue_`, `jira_related_issues_`, `deep_research_*`, `coverage_ledger_<KEY>.md` ("the floor"), `wiki_knowledge_` (UNTRUSTED; "never let it override Jira/Confluence/GitHub evidence"), knowledge-pack files. **No `github_diff_`, `github_traceability_`, or `github_raw_diff_`.**

`references/phase4a-contract.md` "Required Inputs" matches that omission: artifact lookup, coverage ledger, optional knowledge pack / supporting issues / deep-research synthesis. No GitHub files.

GitHub reaches 4a only **through the ledger**: "derive scenarios from the ledger's `risk_vectors[]`" (`buildCoverageMandateSection`). Wiki is told not to override "GitHub evidence"; that is a precedence sentence, not an input path.

4a post-validate does not run `buildRiskTraceabilityChecks` (no `risk_vectors` / `Risk refs` match under `scripts/lib/postValidate/*Phase4*`). The 4a "P0/P1 direct risk coverage is MANDATORY" line is prompt text; the mechanical gate is Phase 5a/6.

### Dynamic-template-v5 analyze — yes, as snapshot files, not as named `change_id` inputs

v5-analyze prompt (`benchmarks/dynamic-template-v5/lib/prompts.mjs` `buildAnalyzePrompt`):

- "Use every listed source family. Do not retrieve new evidence and do not read outside this snapshot."
- Enumerates `- <family>: sources/<path>` for every `snapshot.files` entry.
- JSON contract requires one `SourceFamily` per `requiredFamilies` with `disposition: 'used'` and non-empty `source_refs`. Live production always includes `'github'` (`scripts/lib/generator/requestedSnapshotFamilies.mjs`: `if (id === 'jira' || id === 'github') return true`).

Snapshot matcher (`benchmarks/ablation-v4/lib/sourceSnapshot.mjs` `FAMILY_MATCHERS`): `^context/github_(diff|traceability|raw_diff)_`. **One matching file satisfies the family** (`requireFamilies`). Live prepare tests write only `github_diff_<KEY>.md` (`scripts/test/generator/liveSnapshotPrepare.test.mjs`; `benchmarks/dynamic-template-v5/test/prompts.test.mjs` fixture path is `context/github_diff_BCIN-8194.md`). `github_traceability_*` and raw patches are copied **if present**, not required at prepare.

v5-analyze does **not** mention `change_id`, `risk_vectors[]`, `change_dispositions[]`, or the traceability column set. `validateCoverageBrief` (`benchmarks/dynamic-template-v5/lib/analysisContract.mjs`) checks family presence and `source_refs.length > 0`, not PR ids.

v5-draft re-lists the same snapshot files plus `coverage_brief.json` (`buildDraftPrompt`).

## 2. Phase 3 `change_id` → `risk_vectors[]` / `change_dispositions[]` gate; v5 equivalent

### Current QPO — blocking at Phase 3

Prompt (`scripts/lib/phaseDescriptions/phase3.mjs` `RISK VECTORS (BLOCKING)`):

- Derive risks from GitHub changed conditions in `context/github_traceability_${featureId}.md`; those columns "map directly onto risk fields".
- `## Change Impact Inventory`: one row per GitHub traceability change row; columns `change_id | origin | component | shared_consumers | mapped_risk_ids | disposition`.
- "EVERY GitHub change row MUST end up with either at least one mapped risk id, or a non-risk disposition recorded in JSON `change_dispositions[]` as `{ "change_id": "…", "disposition": "no_qa_impact", "evidence_refs": ["<context artifact>#<fragment>"] }`".
- JSON `risk_vectors[]` rows carry `change_ids: ["PR-1234"]`, `oracle`, `transitions`, `boundaries`, `coordinates`.
- Every `change_ids` entry "resolves to a `change_id` in the GitHub traceability table".

Gate (`scripts/lib/postValidate/phase3RiskGate.mjs` `assertPhase3RiskVectors`; alignment `scripts/lib/risk/riskLedgerValidation.mjs` `validateChangeDispositions`):

- No `risk_vectors[]` **and** ≥1 traceability change row → throw: "every change needs a mapped risk or an evidence-backed non-risk disposition".
- No `risk_vectors[]` **and** zero change rows → inert (return).
- With `risk_vectors[]`: Markdown must contain `## Change Impact Inventory` and `## Risk Interaction Matrix`; every `change_id` is mapped or `no_qa_impact` with resolvable `evidence_refs`; unresolvable `change_ids` fail; P0/P1 rows need precondition → transition → observable oracle.

Tests: `scripts/test/postValidate/postValidatePhase3.test.mjs` `'halts when github traceability has change rows but the ledger JSON has no risk_vectors[]'`. Contract pointer: `references/phase3-contract.md` "Change Impact Inventory / Risk Interaction Matrix (Task 3 risk-vector contract)".

After Phase 3, Current QPO still does not put `change_id` on the plan. 4a/5a/6 consume **`risk_<8hex>`**:

- 4a: `- Risk refs: risk_7e3f2a1c; …` (`phase4aScenarioSections.mjs`).
- 5a: `## Risk Traceability Audit` in **`review_notes_<KEY>.md`**, not the plan (`phase5a.mjs`; `references/review-rubric-phase5a.md`).
- 5a/6 gate (`scripts/lib/postValidate/riskTraceabilityGate.mjs`): P0/P1 must be `direct` via `- Risk refs:` plus structural match on preconditions / transitions / oracle kind (`scripts/lib/risk/riskTraceabilityContract.mjs`). Writes `context/risk_traceability_<KEY>.json` (`risk_id`, `scenario_titles`, `coverage`, `reason`). Phase 6 also requires each claimed risk's `transitions[]` "verbatim as an action step" (`phase6.mjs`).

`change_id` can also shrink scenarios at Phase 2.5 (shared): collapse evidence must resolve to a **merged** id in `github_traceability_<KEY>.md` (`scripts/lib/spine/spineResolverPromptBlocks.mjs` `resolverSchemaContractBlock`; `scripts/lib/postValidate/fixtureFeasibilityGate.mjs` `mergedChangeIds`). An `open` PR cannot prove collapse. That is a spine effect, not a plan table.

### Dynamic-template-v5 — no equivalent

`PHASE_ORDER_SIMPLIFIED` has no `phase_3_coverage_mapping`. Generator lib never writes `coverage_ledger_<KEY>.json`.

v5-analyze contract (`analysisContract.mjs`): `Risk { id: 'RISK-###', … source_refs: string[] }`. No `change_ids`. No `change_dispositions[]`. A github family with `source_refs: ['github:artifact']` and zero PR ids is valid (`benchmarks/dynamic-template-v5/test/fixtures.mjs` `coverageBrief`).

v5-draft gate (`planContract.mjs` `traceabilityGaps`): missing `^|\s*github\s*|` → `missing source traceability: github`; missing brief `RISK-###` substring → `missing analysis risk: <id>`. Neither check reads `github_traceability_*`.

## 3. What the promoted plan is required to show for GitHub

Phase 7 prepends the same deterministic header on both generators (`scripts/lib/final/finalPlanHeader.mjs` `buildFinalPlanHeader`; `SKILL.md` "Metadata Header"): Feature ID, Jira, Target Release, Feature Summary, Design Document, Frozen Evidence (backtest only), UX / Figma, Plan Generated, Source Draft. **No GitHub / PR / change-impact row.** Empty fields are omitted.

### Current QPO `qa_plan_final.md`

Required GitHub-related **plan** surface:

- Scenario first-leaf `- Risk refs: risk_<8hex>` when the ledger has `risk_vectors[]` (`phase4aScenarioSections.mjs`; preserved verbatim through 4b per `references/phase4b-contract.md`; gated at 5a/6).
- Verification leaf whose observable kind matches the risk `oracle` (often copied from traceability `regression_oracle` at Phase 3).
- Action step equal to `transitions[]` text (Phase 6 prompt).

Not required in the promoted plan:

- Per-`change_id` table (`## Change Impact Inventory` lives in `context/coverage_ledger_<KEY>.md`).
- `## Risk Interaction Matrix` (same ledger).
- `## Risk Traceability Audit` (`context/review_notes_<KEY>.md`).
- Literal `PR-…` / `change_id` strings.

Phase 7 extra, **not** in the markdown plan:

- `qa_execution_contract.json` sidecar when `risk_vectors[]` exist (`SKILL.md` "Execution Contract Sidecar"; `scripts/lib/execution/executionContractEmission.mjs`). Carries `risk_refs` (semantic ids), not GitHub tables.
- Promotion **refusal** when Jira names implementation changes and GitHub status is `unavailable` (`isFinalizationBlockedByGithubEvidence` in `scripts/lib/risk/evidenceStateContract.mjs`; `assertGithubEvidenceUsable` in `executionContractEmission.mjs`). `legitimately_empty` does not block. **`prepareExecutionContract` returns `null` immediately when `isSimplifiedGenerator(task)`**, so this refusal **does not run** on Dynamic-template-v5.

### Dynamic-template-v5 `qa_plan_final.md`

v5-draft writes `qa_plan_final.md` as the agent output, then `aliasV5Draft` copies it to `drafts/qa_plan_phase4b_r1.md` and **deletes** the root copy so Phase 7 can promote later (`scripts/lib/generator/aliasV5Draft.mjs`). Phase 7 then prepends `buildFinalPlanHeader` (`scripts/test/generator/simplifiedConsume.test.mjs`: headered `# Feature QA Plan — <KEY>` plus v5 body `Feature QA Plan (<KEY>)` and `Coverage Lens Dispositions`; **no sidecar**).

Required GitHub-related **plan** surface (`benchmarks/dynamic-template-v5/templates/qa-plan-coverage-boilerplate.md`; `planContract.mjs`):

- `## Source Traceability Audit` row whose first cell matches `github` (`| github | used | … |` in `test/fixtures.mjs` `validPlan`). Boilerplate prose says "GitHub/PR"; the gate matches family id `github`.
- Every brief `RISK-###` id as a substring (fixture: HTML comment `<!-- RISK-001; lens:…; source:jira:AC2 -->`).
- `## Coverage Lens Dispositions` table (lenses, not PRs).
- Canonical layer `Regression / Known Risks` as a heading; content is not required to cite a `change_id`.

Not required: metadata GitHub row, per-PR risk table, `- Risk refs: risk_<8hex>`, `change_dispositions[]`.

Phase 4.5 / 5b (shared after v5) do not mention GitHub artifacts (`scripts/lib/xfAudit/` has no `github` hits; `phase5b.mjs` reads the draft plus review/checkpoint notes). Simplified 5b skips Phase 5a notes (`scripts/lib/generator/simplifiedSkip.mjs` `phase5bPrerequisiteFiles`).

## 4. Raw patches downstream vs prose `github_diff_`

Phase 1 states the split (`phase1GithubRequirements.mjs` `githubRawDiffRequirement`): "The diff summary above is PROSE. Nothing downstream can re-read a hunk from prose". Patches: `github_raw_diff_<KEY>/<change_id>.patch` (or `.partNN.patch`). Index maps `change_id` ↔ file ↔ traceability row.

Declared Phase 1 GitHub outputs (`phase1EvidenceOutputs.mjs`): `github_diff_`, `github_raw_diff_<KEY>/index.md`, `github_traceability_`, `evidence_state_`. **`.patch` files are `declared: false`** (`scripts/lib/evidence/rawDiffLedger.mjs` header). `reconcileRawDiffIndex` failures are recorded as step `github_raw_diff_capture` **status `failed`**, then Phase 1 still prints `PHASE_1_COMPLETE` (`postValidatePhase1.mjs` `recordRawDiffEvidence`: "Non-blocking on purpose").

Who can read hunks later:

| Consumer | Reads `github_diff_` prose? | Reads `.patch` hunks? |
|---|---|---|
| Phase 3 prompt | No (names `github_traceability_` columns) | No |
| Phase 4a "primary coverage inputs" | No | No |
| Phase 5a "read every intermediate context artifact" | Possible if the agent opens `context/` | Possible same way; not named |
| Phase 2.5 / 5a fixture gate | No; merged `change_id` tokens from traceability | No |
| v5 snapshot / analyze / draft | Yes if file exists | Yes **if** `github_raw_diff_*` files exist on disk at prepare; live tests do not require them |
| Phase 7 header | No | No |
| Completeness / spawn_history | `github_diff_` required | Not required |

So downstream planning **gates** consume the prose summary (Evidence-Status) and the traceability table (`change_id` + shape columns + `regression_oracle`). Raw patches are capture/dashboard evidence. A run can finish Phase 1, mint risks, and promote a plan with **no readable hunk**.

## How a field becomes (or fails to become) a scenario / risk / oracle / QE note

### `change_id`

**Current QPO.** Traceability row → Phase 3 inventory row + `risk_vectors[].change_ids` or `change_dispositions[]`. Failure: unmapped id blocks Phase 3. Success still does **not** print `PR-…` on `qa_plan_final.md`. QE sees the scenario that claims `risk_<8hex>` (5a/6), whose steps/oracle were copied from that risk. Failure at 5a/6: P0/P1 not `direct` blocks; P2/P3 needs `deferred_coverage[]`. 4a can omit `- Risk refs:` without a 4a halt.

**Dynamic-template-v5.** `change_id` is not a v5-analyze input field. If analyze never puts the PR into `risks[].source_refs` / `statement`, draft/review/refactor never see it. Family row `| github |` can pass with a generic `source_refs` token.

### Diff shape (`changed_condition`, `shared_consumers`, `state_transition`, `boundary`, flags, platforms)

**Current QPO.** Phase 1 inspects those shapes in the prose diff, then **re-encodes** them as traceability cells. Phase 3 maps cells onto risk `kind` / `transitions` / `boundaries` / `shared-dependency` / `platform`. 4a is told to reuse the risk's wording so 5a/6 can match. Shapes that stay only in `github_diff_` prose, never in a traceability cell or risk row, have **no gate** into the plan.

**Dynamic-template-v5.** Shapes reach the plan only if the analyze agent writes them into `coverage_brief.json` `risks[]`. No column-to-field mapper.

### Missing-test

Neither `github_diff_*` nor `github_traceability_*` defines a missing-test field. Phase 1 does not instruct the GitHub agent to record missing tests. No later prompt or gate in this skill turns "no test in the PR" into a scenario, risk, oracle, or plan note.

### Fallback (`Evidence-Status`, empty search, open PR, `no_qa_impact`, raw-diff miss)

| Fallback | Current QPO | Dynamic-template-v5 |
|---|---|---|
| `Evidence-Status: legitimately_empty` + `_no matching changes found_` | Phase 3 inert if no change rows (no forced `risk_vectors[]`). Plan need not mention GitHub. | Snapshot still needs some github family file (empty prose counts). Analyze still emits `source_families` `github` `used`. Plan still needs `\| github \|`. |
| `unavailable` | Phase 7 refuses promotion **if** Jira names implementation changes, on `comprehensive` only. Not a plan note. | Phase 7 skip: `prepareExecutionContract` returns null for `simplified`. Analyze may still `used` the unavailable prose file. |
| `pre_implementation` | `--refine` retries (`shouldRetryEvidenceOnRefine`). Not a required plan banner. | Same gather; no Phase 3 mint. |
| `open` PR | Row allowed; **cannot** resolve as collapse/finalization evidence (`mergedChangeIds`; Phase 1 "NOT evidence"). | No `merged` parser. Open vs merged is whatever analyze writes. |
| `change_dispositions[]` `no_qa_impact` | Satisfies Phase 3 **without** a scenario. QE does not see a PR row on the plan. | No such object. |
| Raw-diff index/patch miss | Failed step; Phase 1 completes; 4a never asked to read hunks. | Snapshot may omit patches; analyze not required to cite hunks. |
| Runs with no `risk_vectors[]` | 5a/6 risk gates inert; Phase 7 writes no sidecar; plan has no `- Risk refs:` obligation. | Default `simplified` path: Phase 3 never ran, so this is the normal case. |

## End-to-end (facts only)

**Shared:** Phase 1 writes prose `github_diff_`, table `github_traceability_`, optional patches, `Evidence-Status`. Phase 2.5 may cite a **merged** `change_id` as collapse evidence.

**Current QPO only:** Phase 3 converts each `change_id` into a risk or a non-risk disposition (blocking). 4a drafts from `risk_vectors[]` without opening GitHub files. 5a/6 force P0/P1 risks onto scenarios via `- Risk refs:` and oracle/transition match. Phase 7 headers the draft with **no GitHub field**, emits the execution-contract sidecar from those risks, and can refuse if GitHub is `unavailable` while Jira names PRs.

**Dynamic-template-v5 only:** After 2.5, `prepareLiveSnapshot` freezes matcher-visible github files (diff alone is enough). v5-analyze must disposition family `github` and may invent `RISK-###` with free `source_refs`. v5-draft must keep those ids and a `| github |` audit row. Phase 7 headers that body and **does not** run the GitHub-unavailable refusal or the sidecar.

A GitHub finding that never leaves `github_diff_` prose, never becomes a traceability `change_id`, and (on v5) never becomes a brief `RISK-###` / `source_refs` entry, does not appear in `qa_plan_final.md` on either generator.
