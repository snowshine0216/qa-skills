# Plan: QPO GitHub change-impact findings and Automation suggestions

**Status:** Plan approved 2026-08-28. Stage 1 is authorized. Later stages stay behind their stage boundaries.

Canonical map: `.scratch/qpo-pr-suspicion-and-defect-refine/map.md`. Spec tickets 01–20 are resolved. Scratch index: `.scratch/qpo-pr-suspicion-and-defect-refine/plan.md`.

Use `CONTEXT.md` terms: [[Generator-visible]], [[GitHub change impact]], [[Change-impact finding]], [[Change-impact findings]], [[Operator extra key]], [[Automation suggestions]], [[Unit-coverage suggestion]], [[E2e-coverage suggestion]], [[Refine]], [[Production generator substitution]], [[Generator token]]. Do not say “Automation section,” “suspicious part,” “dynamic workflow,” or “legacy.”

Parent stays orchestrator. Each authorized stage is one `implementer` slice (TDD). On Grok the child inherits this session’s model and thinking effort.

## Context (required)

Live `qa-plan-orchestrator` already defaults to Dynamic-template-v5 (`simplified`). Stamp lives in `decideGeneratorStamp` (`skills/qa-plan-orchestrator/scripts/lib/generator/generatorEnv.mjs:70-91`): first-entry stamps CLI else env else `simplified`; a present stamp is kept; an unstamped in-flight run is refused until `--generator comprehensive` once (`unstampedError` at `generatorEnv.mjs:60-67`). `SKILL.md:124` and `run.sh:90-96` still document that recovery line. Golden-backtest-v1 already pins `--generator comprehensive` plus `PLAN_QUALITY_ORCHESTRATOR_RECEIPT` (`benchmarks/plan-quality/lib/campaign/qpoInvocation.mjs:36-38`). Ticket 05/17: refuse **new live** `comprehensive`; keep leftover stamps; infer `simplified` only for unstamped shared-prefix `--resume` and unstamped finalized `--refine`.

Live Phase 1 GitHub already searches `inventory.retained_keys` (Feature/Story/Task **and** in-tree Defect/Bug) (`phase1RequestBuilders.mjs:119-122`, `phase1GithubRequirements.mjs:27`) and records `merged` **and** `open` rows (`phase1GithubRequirements.mjs:103-105`); closed-unmerged gets no row. Frozen catalog still uses `partitionGithubSearchKeys` + `classifyGithubPullRequest` (`githubPrEligibility.mjs:22-81`, `githubPrCatalog.mjs:29-37`) which set `excluded_defect_key` / `excluded_mixed_defect_key` / `open_non_citable`. Ticket 06: do **not** port that classifier onto live. Live [[Generator-visible]] is the recorded `github_traceability_*` table.

`--refine` currently retries only nonterminal evidence (`evidenceRedispatchPolicy.mjs:14-24`, `shouldRetryEvidenceOnRefine` at `evidenceStateContract.mjs:69-72`). `freshUpdateMarkers` is unwired (comment at `evidenceRedispatchPolicy.mjs:6-11`). Redispatch **archives then dispatches** (`redispatchStaleSourceEvidence.mjs:26-36, 63-73`) — a failed look holes `context/`. Ticket 07: live simplified Refine re-dispatches **Jira then GitHub every invocation**, fail-closed, frozen-bound recaptures neither.

There is no `--extra-key`. Phase 1 “extraKeys” today are supporting/explicit seeds (`phase1KeyInventory.mjs:12-25, 90-94`), not operator identity. Ticket 11: add-only [[Operator extra key]] stamp, membership bypass, frozen-bound refuse.

v5 generate wraps recorded `dispatchNext` / `completeAction` (`v5SpawnTranslate.mjs:9-22`). Recorded `validateDynamicPlan` (`benchmarks/dynamic-template-v5/lib/planContract.mjs:67-79`) does not require `## Change-impact findings` or `## Automation suggestions`. Recorded boilerplate SHA is pinned (`benchmarks/dynamic-template-v5/README.md:10`); do not retune that template. Phase 7 header is `finalPlanHeader.mjs:41-86`. Feishu complete card is `qaPlanFeishuCardBuilder.mjs:73-132` (green header, Coverage, then pending-review). `--refine` does not notify.

Refine `supersede` **removes** the old block (`applyRefineBlocks.mjs:102-112`, `findScenarioBlock` throws `REFINE_APPLY_AMBIGUOUS_TITLE` on duplicate titles at `scenarioBlockEngine.mjs:50-56`). Ticket 09 Q12: same-title `supersede` replaces the body and keeps the title.

`qa-wdio-author` infers `selected_cases` from the whole QA plan (`planner-task.md:11-14`, `spawnPlanner.mjs:47-59`, `classifyRequest.mjs:4-11`). Privilege-hide stays independent (`privilegeHide.mjs:81-87`). `PLAN_DIGEST` is the contract JSON (`renderAutomationPlan.mjs:1-2`). There is no mechanical extract of `### E2e-coverage suggestions`.

Motivating miss (example only): BCIN-9016 simplified plan omitted editor `/edit`, pause fallback, stamp oracle tokens, and never saw PR 1676 / BCIN-9707. Approved looks: `.scratch/qpo-pr-suspicion-and-defect-refine/prototypes/18-change-impact-findings-bcin-9016.md` and `prototypes/20-automation-suggestions-bcin-9016.md`.

Working tree still has **unrelated** tracked deletions (`.superpowers/sdd/…`, `output/verification/…`). Do not stage them.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Live [[Generator-visible]] | Parse recorded `github_traceability_*` rows with `state` ∈ `{open, merged}`. Never call `classifyGithubPullRequest` on live rows. Frozen catalog unchanged. | One unparameterized classifier for live and frozen. | High: re-hides in-tree defect PRs and open rows the planner must surface. |
| CIF / Automation tables | **Derived by script** after draft (and on every live Refine). Planner authors covering `* <P#>` scenarios (and phrases unit `cases` / e2e `transition` / `fixture_role`). Script mints atoms, writes the tables, scores `status` / `covers` / `reason`. | LLM writes the eight- and nine-column tables. | High after the first promoted plan: column drift, invented kinds, `qa-wdio-author` parse failures. |
| Live v5 contract | Additive live wrapper (`scripts/lib/generator/livePlanContract.mjs`) called from the live wrap after `completeAction`. Recorded `validateDynamicPlan` and boilerplate SHA **unchanged**. | Add required headings to recorded `planContract.mjs` / boilerplate. | High: recorded v5 trials and template SHA pin break. |
| Mint brief into v5 | Live wrap prepends a mint-brief file to the recorded prompt after `dispatchNext` returns `prompt_path` (`v5SpawnTranslate.mjs:10-17`). Do not edit recorded `prompts.mjs`. | Teach recorded analyze/draft prompts. | High: recorded harness drift. |
| First-entry `comprehensive` | Legal iff CLI `--generator comprehensive` **and** `PLAN_QUALITY_ORCHESTRATOR_RECEIPT` is a non-empty string. Env-only refuse. Frozen-manifest alone is not the door. Token stays parseable. | Parse-time usage error of the word `comprehensive`. | High: stamped keep and golden-backtest pin both break. |
| Unstamped leftover | `decideGeneratorStamp` takes `verb: 'generate' \| 'resume' \| 'refine'`. Shared-prefix `--resume` infers `simplified`; later-phase `--resume` refuses (new run); unstamped finalized `--refine` infers `simplified`. | Keep “never infer simplified” / `--generator comprehensive` once. | Medium: contradicts ticket 17; operators cannot recover unstamped trees. |
| Extra-key stamp | `task.operator_extra_keys: string[]` add-only, uppercase, deduped. Provenance `operator_extra`. Not `supporting_issue_keys`. | Reuse `supporting_issue_keys` / `--request-file`. | Medium: supporting-issue summaries and request mining would fire for keys that are inventory-only. |
| Refine recapture | Live simplified: always re-dispatch Jira then GitHub (even `available` / `legitimately_empty`). Snapshot-copy previous artifacts; on failed look restore and halt; never archive-then-hole; never classify a failed look as empty. Frozen-bound: recapture neither; new `--extra-key` refuse. | Keep nonterminal-only retry. | High: late PRs (PR 1676 class) stay invisible after first `available`. |
| Same-title `supersede` | When `disposition === 'supersede'` and `target_title` equals tag-stripped `scenario_title`, replace that block’s body in place. Do not throw `REFINE_APPLY_AMBIGUOUS_TITLE` for that pair. Other duplicate titles still throw. | Delete-and-rename (today). | High after first unbound-oracle Refine: Journey Synthesis Table chain refs break (`assembleRefinedPlan.mjs:76`). |
| Domain homes | `scripts/lib/changeImpact/` (traceability parse, CIF mint, table parse/render/score). `scripts/lib/automationSuggestions/` (unit path mint, e2e mint, table parse/render). Tests mirror under `scripts/test/<domain>/`. | Stuff into `evidence/` or `generator/`. | Medium: skill-layout forbids flat `scripts/lib/` dumps; CIF and Automation are distinct vehicles. |
| Feishu warn source | Parse the **promoted** `## Change-impact findings` table. Unparseable → fail Feishu send (`notification_pending`), never omit-and-send. `--refine` does not notify. | Re-mint from GitHub at notify time. | Medium: card can disagree with the plan the operator just got. |
| wdio consume | Mechanical extract of `### E2e-coverage suggestions` under the wdio run `context/` **before** `qa-wdio-planner` spawns. Planner case source is the extract. Missing/unparseable/zero Library `skip: —` → `inputs-unconfirmed`. | Whole-plan fallback / leftover comprehensive dual-path. | High: `selected_cases` drift; ticket 16 fail-closed. |

## Assumptions & open questions (required)

Assumptions (do not re-grill):

- Tickets 01–20 plus the map Destination / Out of scope are the contract.
- Ship on `simplified` only. No Current QPO Phase 3 / 4a / 5a / 6 insertion. Stamped `comprehensive` resume/refine keeps Current QPO with no CIF / Automation insertion.
- QPO does not ingest `defects-analysis`. QPO does not write WDIO or product unit tests. `qa-browser-test` still executes `* <P#>` leaves only.
- Parent orchestrator; TDD; modules ≤ 200 lines; functions small; no secrets; do not commit the unrelated deletions.
- Durable output stays under the primary checkout `output/` tree. Tests use temp dirs / committed fixtures (prototype markdown + synthetic traceability tables), not live `output/qa-plan-orchestrator/BCIN-9016/`.
- Map fog stays fog: simplified volume rail; retracting an Operator extra key; Refine re-send of the Phase 7 warn block; CIF → XF later.

Open questions that **do not** block implementation:

- Warn-set drift on a successful `--refine` (ticket 19 left this as map fog; Stage 6 does not notify on Refine).
- Bind-map / Automation-environment object IDs stay a `qa-wdio-author` bind halt (ticket 16).

No implementation-blocking questions remain. The Decisions table is what to scrutinise.

## Out of scope (required)

- Product fixes in `react-report-editor` / `web-dossier`.
- QPO ingest of `defects-analysis`; rewriting that skill; timestamped DA run ids.
- Rewriting `qa-plan-gap-miner` or treating XF drafts as this-feature plan edits.
- Changing the `qa-browser-test` oracle engine.
- QPO writing WDIO, XML, or product unit tests; reading product test bodies.
- Non-Library WDIO authoring.
- Linking BCIN-9707 to BCIN-9016 as the destination.
- Weakening `--as-of` / `--exclude-defects` in general (named extra-key bypass is the only exception).
- Deleting Current QPO; retuning golden-backtest-v1 off `--generator comprehensive`; retuning the recorded v5 matcher / boilerplate SHA.
- Execution-contract sidecar as the consume path for these findings.
- Volume rail, extra-key retraction, Refine re-notify.

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine` — this worktree. Stage branches are `wayfinder/qpo-pr-suspicion-and-defect-refine-s1` … `-s8`. Each is PR’d into the integration branch and closed with `/stage-done`. Do not PR the integration branch to `m2021` until the operator asks. Do not mix unrelated tracked deletions into any stage commit.

### Stage 1 — Refuse new comprehensive; leftover stamp policy

**Milestone:** A first-entry live run cannot stamp `comprehensive` unless CLI `--generator comprehensive` and non-empty `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`; env-only `FQPO_GENERATOR=comprehensive` is refuse; `comprehensive` remains a parseable token; stamped `comprehensive` omit-keep still works without the receipt; unstamped shared-prefix `--resume` infers `simplified`; unstamped later-phase `--resume` refuses; unstamped finalized `--refine` infers `simplified`; `--help` / `SKILL.md` / README no longer say “pass `--generator comprehensive` once.”

**Branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine-s1`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/lib/generator/generatorEnv.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/generator/applyGeneratorStamp.mjs`
- `skills/qa-plan-orchestrator/scripts/test/generator/generatorEnv.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/generator/applyGeneratorStamp.test.mjs`
- `skills/qa-plan-orchestrator/scripts/run.sh` (pipeline + refine; pass verb into apply)
- `skills/qa-plan-orchestrator/scripts/lib/refine/loadRefineRoundState.mjs` (pass `verb: 'refine'`)
- `skills/qa-plan-orchestrator/SKILL.md`, `README.md`
- `skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs` (will fail until help/SKILL agree)
- `skills/qa-plan-orchestrator/scripts/test/generator/runShGeneratorFlag.test.mjs` as needed

Do not change `qpoInvocation.mjs` pin. Do not add `generator` to `defaultTask`. Do not insert CIF / Automation yet.

**Implementation notes**

- Extend `decideGeneratorStamp({ task, env, verb })`. `verb` is `generate` \| `resume` \| `refine`. `applyGeneratorStamp.mjs` CLI gains a third arg; `run.sh:587` passes `generate` or `resume`; refine load passes `refine`.
- Shared-prefix gates (ticket 17): `phase_0_runtime_setup`, `phase_0_5_ux_preflight`, `phase_1_evidence_gathering`, `phase_2_artifact_index`, `phase_2_5_coverage_spine` (`phasePipeline.mjs:20-24`). First-entry remains `!task.current_phase`.
- Receipt check: `String(env.PLAN_QUALITY_ORCHESTRATOR_RECEIPT \|\| '').trim() !== ''`. Do not require the path to exist at stamp time (forge hole accepted).
- Existing tests that expect first-entry env comprehensive to stamp (`generatorEnv.test.mjs:54-59`) must flip to refuse. Add cases for receipt+CLI, unstamped prefix infer, unstamped later-phase refuse, unstamped refine infer, stamped comprehensive omit-keep without receipt.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Stamp rules | `npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/generatorEnv.test.mjs skills/qa-plan-orchestrator/scripts/test/generator/applyGeneratorStamp.test.mjs` | Exit 0 |
| A2 | Help / SKILL parity | `npx vitest run skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs` | Exit 0; `--help` and SKILL Arguments do not contain `pass --generator comprehensive once` |
| A3 | Golden-backtest pin untouched | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs` | Exit 0; command still includes `--generator comprehensive` and receipt env |
| A4 | Size gate | `wc -l skills/qa-plan-orchestrator/scripts/lib/generator/generatorEnv.mjs skills/qa-plan-orchestrator/scripts/lib/generator/applyGeneratorStamp.mjs` | Each file ≤ 200 lines |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Operator recovery prose | `bash skills/qa-plan-orchestrator/scripts/run.sh --help` plus SKILL Arguments / README generator bullets | Tokens still `simplified` \| `comprehensive`; new live comprehensive needs CLI + campaign receipt; unstamped prefix resume / finalized refine infer `simplified`; later-phase unstamped resume = new run; no “once” recovery line | `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s1-generator-docs.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| First-entry comprehensive requires CLI + non-empty receipt; env-only refuses | A1 |
| Token stays parseable; stamped comprehensive omit-keep does not need receipt | A1 |
| Unstamped shared-prefix resume infers `simplified`; later-phase resume refuses | A1 |
| Unstamped finalized refine infers `simplified` | A1 |
| Docs dropped the old recovery line | A2, E1 |
| Golden-backtest-v1 pin unchanged | A3 |

### Stage 2 — Operator extra key and live generator-visible

**Milestone:** `--extra-key` on generate and `--refine` unions well-formed Jira keys onto `task.operator_extra_keys` (add-only); those keys join the live Phase 1 inventory with provenance `operator_extra` and bypass `--as-of` / `--exclude-defects` / tree / Jira 404; frozen-bound generate or refine with a new extra key refuses; plan header shows `Operator extra keys \| KEY, KEY` when the stamp is non-empty; live [[Generator-visible]] is parsed `github_traceability_*` `open`\|`merged` rows and does not use `classifyGithubPullRequest`; frozen catalog tests still exclude defect-only, mixed, and open.

**Branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine-s2`

**Files touched:**
- `skills/qa-plan-orchestrator/scripts/run.sh` (pipeline + refine parsers + `usage()`)
- New `scripts/lib/evidence/operatorExtraKeys.mjs` (pure parse/union) + `scripts/test/evidence/operatorExtraKeys.test.mjs`
- `scripts/lib/evidence/phase1KeyInventory.mjs` (seed provenance `operator_extra`; live membership bypass for those keys)
- `scripts/test/evidence/phase1KeyInventory.test.mjs`
- `scripts/lib/final/finalPlanHeader.mjs` + header tests
- Frozen refuse at stamp apply / refine load (binding from `frozenEvidence/runtime.mjs:76-82`)
- `scripts/lib/changeImpact/githubTraceability.mjs` (pure parse of the Phase 1 table; `generatorVisible` = recorded `open`\|`merged`) + tests
- `scripts/test/evidence/githubPrEligibility.test.mjs` (unchanged frozen assertions still pass)
- `SKILL.md`, `cliOptionParity.test.mjs`

**Implementation notes**

- Parse: repeatable `--extra-key` and comma-separated on one occurrence; trim; uppercase; dedupe. Key shape: `^[A-Z][A-Z0-9]+-\d+$` (same family as `evalFixtureIssueFilter.mjs:14`). Flag with no value, empty token, PR number, path, or query → usage error for the **whole** invocation; stamp unchanged.
- Operator-only in docs: no agent may pass the flag (same voice as `--no-design` / `--defer-risk`).
- Inventory: extra keys always in `retained_keys` on a live run even when Jira omitted them (`missingSeeds` must not gap-fail an `operator_extra` key; Jira 404 is not a failed look). Backtest cutoff still applies to **tree** members.
- Do not search out-of-tree automatically. Extra keys are operator identity, not a second hop.
- Do not change `githubPrEligibility.mjs` frozen semantics.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Extra-key parse / union / usage errors | `npx vitest run skills/qa-plan-orchestrator/scripts/test/evidence/operatorExtraKeys.test.mjs` | Exit 0 |
| A2 | Inventory provenance + membership bypass + frozen refuse | `npx vitest run skills/qa-plan-orchestrator/scripts/test/evidence/phase1KeyInventory.test.mjs` | Exit 0 |
| A3 | Live traceability parse vs frozen classifier | `npx vitest run skills/qa-plan-orchestrator/scripts/test/changeImpact/githubTraceability.test.mjs skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs` | Exit 0; frozen still `generatorVisible: false` for defect-only / mixed / open |
| A4 | Header + CLI parity | `npx vitest run skills/qa-plan-orchestrator/scripts/test/final/finalPlanHeader.test.mjs skills/qa-plan-orchestrator/scripts/test/skillGovernance/cliOptionParity.test.mjs` | Exit 0; `--extra-key` in `--help` and SKILL |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Flag and header prose | `--help` plus a fixture header dump from `buildFinalPlanHeader` with `operator_extra_keys: ['BCIN-9707']` | Repeatable + comma-separated documented; header line `Operator extra keys \| BCIN-9707`; omitted when stamp empty; frozen-bound refuse mentioned | `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s2-extra-key-docs.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| `--extra-key` parse, multi-key union, malformed fails whole invocation | A1, A4 |
| Add-only stamp; live inventory bypass; not `supporting_issue_keys` | A2 |
| Frozen-bound new extra key refuses | A2 |
| Plan header lists extra keys | A4, E1 |
| Live visibility is recorded open/merged rows; frozen firewall unchanged | A3 |

### Stage 3 — Live Refine re-dispatches Jira then GitHub, fail-closed

**Milestone:** Every live `simplified` `--refine` re-dispatches Jira then GitHub even when status is `available` or `legitimately_empty`; GitHub still runs when Jira bytes are unchanged; a failed look restores previous `context/` artifacts and halts with no new `qa_plan_final.md` and never classifies the look as `legitimately_empty`; frozen-bound Refine recaptures neither; mixing live GitHub or a new extra key into a frozen-bound refine refuses.

**Branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine-s3`

**Files touched:**
- `scripts/lib/refine/evidenceRedispatchPolicy.mjs`
- `scripts/lib/refine/redispatchStaleSourceEvidence.mjs`
- `scripts/lib/refine.mjs` (ordering already before no-op gate at `refine.mjs:88-94`; keep that)
- New tests under `scripts/test/refine/`
- Frozen-bound short-circuit (read `task.frozen_evidence`)

Do not yet derive CIF / Automation tables. Do not change Confluence/Figma Refine paths. `--as-of` / `--exclude-defects` stay on the inventory refresh (extra keys still bypass via Stage 2).

**Implementation notes**

- Live simplified policy: families `jira` then `github` always selected, independent of `shouldRetryEvidenceOnRefine`. Other families keep today’s nonterminal-only retry.
- Fail-closed: **copy** (not rename) existing artifacts to `*_pre-refine_<ts>` at run-dir root **and leave `context/` in place**. Dispatch. If the new look is `unavailable` or the dispatch throws after resume: restore the snapshot into `context/`, halt Refine, no dispositions. Incomplete raw-diff parts stay non-blocking (same as Phase 1).
- Do not start GitHub until Jira inventory refresh succeeded (or extra-key-only inventory is already stamped). A Jira look failure does not leave a half-refreshed key set.
- Identical bytes after both looks still `REFINE_NOOP`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Policy: live always jira then github; frozen neither | `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine/evidenceRedispatchPolicy.test.mjs` | Exit 0 |
| A2 | Fail-closed restore; no empty classification on failure | `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine/redispatchStaleSourceEvidence.test.mjs` | Exit 0; on injected failure, `context/github_traceability_*.md` bytes equal pre-call snapshot |
| A3 | Frozen-bound extra-key still refuse (Stage 2 pin) | `npx vitest run skills/qa-plan-orchestrator/scripts/test/evidence/phase1KeyInventory.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | SKILL `--refine` bullet | `SKILL.md` Arguments `--refine` plus refine `usage()` | States Jira then GitHub every live invocation; fail-closed; frozen-bound recaptures neither | `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s3-refine-docs.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Live Refine always re-dispatches Jira then GitHub, including `available` | A1 |
| GitHub still runs when Jira unchanged | A1 |
| Failed look restores artifacts, halts, never `legitimately_empty` | A2 |
| Frozen-bound recaptures neither; extra-key mix-in refuses | A1, A3, E1 |

### Stage 4 — Change-impact findings on generate

**Milestone:** A `simplified` v5 draft always carries `## Change-impact findings` after Source Traceability Audit (empty-state sentence or the eight-column table); atoms mint only from citeable non-empty `github_traceability_*` cells (four kinds); merged+unmet is `blocking_gap`, open+unmet is `warn`; covering `* <P#>` scenarios exist for non-`oos` atoms; live extra validators do not change recorded `validateDynamicPlan`; the approved BCIN-9016 stub columns/titles are reproducible from a fixture.

**Branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine-s4`

**Files touched:**
- New `scripts/lib/changeImpact/` — `mintFindings.mjs`, `renderFindings.mjs`, `parseFindings.mjs`, `scoreFindings.mjs` (split to stay ≤200 lines)
- `scripts/test/changeImpact/*.test.mjs` plus fixtures cloned from prototype 18 + a synthetic traceability table
- `scripts/lib/generator/livePlanContract.mjs` (extra `blocking_gap`s)
- `scripts/lib/generator/v5SpawnTranslate.mjs` (prepend mint brief; after complete, derive-and-insert table)
- `scripts/lib/generator/runPhaseV5Generate.mjs` only if the complete hook must sit there
- `scripts/test/generator/v5Wrap.test.mjs` (extend)
- Do **not** edit `benchmarks/dynamic-template-v5/lib/planContract.mjs` or the pinned boilerplate file

**Implementation notes**

Mint (ticket 08), table grain/columns/status (ticket 09), look (ticket 18):

- Kinds: `named-coordinate-drop` ← `surfaces`; `collapsed-transition` ← `state_transition`; `unbound-oracle` ← `regression_oracle`; `unexercised-fallback` ← `changed_condition` / `boundary`. Empty `—` does not mint. Filter vs selector is **not** collapsed-transition on a PR-1655-shaped `state_transition` (store-copy / omitted-field).
- Row identity `(change_id, kind, subject)`. Open cannot `block`. `oos` only for named-coordinate drop with an Out of Scope leaf that names that coordinate and an allowed reason.
- Post-transform always writes the heading. Zero atoms → `No Change-impact findings minted` (no dash row).
- Missing heading / merged+unmet / `or-combined` / `stand-in-oracle` / invented spine token → live `blocking_gap`.
- Prompt brief lists minted atoms so the drafter writes covering scenarios. Script fills `covers` by matching verbatim titles after `* <P#> `.
- Stamped `comprehensive` runs never take this path (no v5 wrap).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Mint + render + parse + score | `npx vitest run skills/qa-plan-orchestrator/scripts/test/changeImpact` | Exit 0 |
| A2 | Live extra contract; recorded planContract unchanged | `npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/livePlanContract.test.mjs skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/planContract.test.mjs` | Exit 0; recorded file SHA of `planContract.mjs` unchanged vs stage base |
| A3 | v5 wrap inserts derived table | `npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/v5Wrap.test.mjs` | Exit 0; output contains `## Change-impact findings` |
| A4 | Prototype column set | Fixture assert against `prototypes/18-change-impact-findings-bcin-9016.md` header row | Exact eight columns in order |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Derived section vs approved stub | Render fixture mint of BCIN-9016-shaped traceability through `renderFindings` and diff against prototype 18 table header + row kinds | Eight columns; mixed `covered` / `block` / `oos` allowed; unbound-oracle subject `executionTime / L LTS`; iServer `unsupported-execution-unit`; no `* <P#>` under the heading | `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s4-cif-look.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Four kinds mint from citeable cells only; empty `—` does not | A1 |
| Always-present heading; empty-state sentence; eight columns | A1, A4, E1 |
| Merged unmet `block`; open unmet `warn`; justified OOS named-coordinate only | A1 |
| Recorded v5 planContract / boilerplate SHA unchanged | A2 |
| Live wrap derives the table on generate | A3 |

### Stage 5 — Same-title supersede and Refine-derived CIF table

**Milestone:** Live `simplified` `--refine` replaces `## Change-impact findings` from the current generator-visible GitHub (drop rows when mint is gone, do not auto-delete scenarios); `supersede` with `target_title === scenario_title` replaces the scenario body in place without `REFINE_APPLY_AMBIGUOUS_TITLE`; other duplicate titles still throw; frozen-bound Refine does not rebuild from a new search.

**Branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine-s5`

**Files touched:**
- `scripts/lib/scenarioOps/scenarioBlockEngine.mjs` / `applyRefineBlocks.mjs` / `applyRefine.mjs`
- `scripts/test/scenarioOps/scenarioBlockEngine.test.mjs`, `scripts/test/refine/applyRefine.test.mjs`
- New `scripts/lib/refine/deriveChangeImpact.mjs` + tests
- `assembleRefinedPlan.mjs` (derive table after apply, before validators)

**Implementation notes**

- Same-title supersede is the unbound-oracle strengthen-in-place vehicle (ticket 09 Q12). Journey Synthesis Table still hard-fails if a **renamed** title is referenced (`assembleRefinedPlan.mjs:76`); in-place keep-title avoids that.
- Derive after dispositions apply so `covers` pointers resolve against the new bodies.
- Unstamped finalized Refine that Stage 1 inferred as `simplified` **inserts** the heading if missing (ticket 17 Q8).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Same-title supersede keeps title; other dupes still throw | `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine/applyRefine.test.mjs skills/qa-plan-orchestrator/scripts/test/scenarioOps/scenarioBlockEngine.test.mjs` | Exit 0 |
| A2 | Derive: mint gone drops row, does not delete scenario; new mint adds row | `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine/deriveChangeImpact.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Before/after markdown of same-title supersede | Fixture in A1 dumped to evidence | Title line identical; nested expected now carries `executionTime` / `L LTS` tokens | `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s5-same-title-supersede.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Same-title supersede replaces body, keeps title | A1, E1 |
| Duplicate titles still throw when not that pair | A1 |
| Live Refine derives CIF; mint gone drops row only | A2 |
| Frozen-bound does not rebuild from a new search | A2 (frozen fixture no recapture) |

### Stage 6 — Open-PR warn on the Phase 7 complete card

**Milestone:** Phase 7 Feishu (and Teams when `NOTIFY_TEAMS=true`) lists every promoted-table `status: warn` atom as `change_id · kind · subject` in a dedicated ⚠️ after Coverage and before pending-review; green `QA Plan Complete` stays; zero warn omits the element; unparseable CIF table fails the Feishu send (`notification_pending`) and does not send a quiet green card; `--refine` still does not notify; stamped-comprehensive leftovers omit the element.

**Branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine-s6`

**Files touched:**
- `scripts/lib/notify/qaPlanFeishuCardBuilder.mjs`
- `scripts/lib/notify/buildQaPlanFeishuCard.mjs` (parse plan, pass warn atoms)
- `scripts/lib/notify/buildQaPlanCard.mjs` (same list)
- `scripts/lib/final/phase7Finalization.mjs` (`sendPhase7Notifications` already sets `notification_pending` on Feishu throw at `phase7Finalization.mjs:130-142`)
- `scripts/test/notify/*.test.mjs`

**Implementation notes**

- Parse only. Do not re-mint. `block` never appears (Phase 7 did not promote). `covered` + `state: open` silent.
- Copy from ticket 19: `⚠️ **Change-impact findings**: {n} unmet on open PRs. See ## Change-impact findings.` plus bullets. `{n}` is the count; do not inflect; no `+K more`.
- Comprehensive stamp: omit (no CIF insertion).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Feishu warn element placement and copy | `npx vitest run skills/qa-plan-orchestrator/scripts/test/notify/qaPlanFeishuCardBuilder.test.mjs skills/qa-plan-orchestrator/scripts/test/notify/buildQaPlanFeishuCard.test.mjs` | Exit 0 |
| A2 | Unparseable table fails send; Teams same list | `npx vitest run skills/qa-plan-orchestrator/scripts/test/notify/notify.pendingReview.test.mjs` (extend or sibling) | Exit 0; throw path writes `notification_pending` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Card JSON fixture | Dump `buildQaPlanFeishuCard` with two `warn` atoms | Green header; ⚠️ after Coverage, before pending-review; bullets `PR-9999 · named-coordinate-drop · Library-Report/authoring`; no Automation copy | `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s6-feishu-warn.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every `status: warn` atom listed; covered-open and block omitted | A1, E1 |
| Zero warn omits the element | A1 |
| Unparseable table fails Feishu send, no quiet green card | A2 |
| Teams parity when enabled; Refine does not notify | A2 |

### Stage 7 — Automation suggestions on generate and live Refine

**Milestone:** A `simplified` plan always ends with `## Automation suggestions` after Journey Synthesis Table, with both `###` tables (unit then e2e) or the empty-state sentences; unit rows mint from generator-visible implementation-source patches with zero unit-test paths and a non-empty GitHub shape cell; e2e Library `skip: —` rows follow ticket 15 uniqueness and merge rules; missing headings / malformed cells are live `blocking_gap`; missing product tests / missing WDIO are not; live Refine derives both tables; `qa-browser-test` still cannot see suggestion rows as `* <P#>`.

**Branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine-s7`

**Files touched:**
- New `scripts/lib/automationSuggestions/` — `unitTestPaths.mjs`, `mintUnitRows.mjs`, `mintE2eRows.mjs`, `renderAutomationSuggestions.mjs`, `parseAutomationSuggestions.mjs`
- `scripts/test/automationSuggestions/*.test.mjs` plus prototype 20 fixtures
- Live planContract extra gaps; v5 wrap post-transform; Refine derive (sibling to Stage 5 derive)
- Inspect `github_raw_diff_*` `diff --git` paths (`rawDiffLedger.mjs` / patch files)

**Implementation notes**

- Unit mint (ticket 14): implementation-source extensions; types-only allowed (`function: —`); string catalogs do not mint; any unit-test path silences **all** unit rows for that `change_id`; WDIO/Playwright/e2e paths do not count; CIF OOS does not waive the unit reminder; `cases` / `sentinel` grounded in `changed_condition` / `boundary` / `regression_oracle` (planner-phrased, script-validated).
- E2e mint (ticket 15): Library-authorable first segment `Library`; skip rows for GitHub-named non-Library; justified Library CIF OOS **drops** the Library row; global consumption lock cannot suppress `authoring`; merge Library identity `(surface, mode, transition, oracle, sentinel)` with merged `change_id`; skip grain `(change_id, surface)`; `skip: —` means will author.
- Never `* <P#>`. Never `REQUIRED_LAYERS`. `qa-wdio-author` consume is Stage 8.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Unit mint / suppress / columns | `npx vitest run skills/qa-plan-orchestrator/scripts/test/automationSuggestions` | Exit 0 |
| A2 | E2e mint / skip / merge / OOS drop | same command | Exit 0 |
| A3 | Live wrap + Refine derive insert both `###` | `npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/v5Wrap.test.mjs skills/qa-plan-orchestrator/scripts/test/refine/deriveAutomationSuggestions.test.mjs` | Exit 0 |
| A4 | Prototype header rows | Fixture vs `prototypes/20-automation-suggestions-bcin-9016.md` | Seven unit columns then nine e2e columns in order |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Derived section vs approved stub | Render BCIN-9016-shaped fixture | Placement after JST; unit then e2e; `skip: —` on Library rows; iServer skip names the coordinate; `fixture_role` is `normal-grid` / `filter-grid` / `selector-grid`; oracle tokens `executionTime / L LTS`; no GUIDs | `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s7-automation-look.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Always-present parent `##` and both `###`; empty-state sentences | A3, E1 |
| Unit mint = production path + zero unit-test paths + shape cell; never `blocking_gap` on missing tests | A1 |
| E2e Library 1:1 grain; skip rows; CIF Library OOS drops e2e | A2 |
| Malformed cells `blocking_gap`; live Refine derives | A1, A2, A3 |
| Look matches prototype 20 | A4, E1 |

### Stage 8 — qa-wdio-author consumes E2e-coverage suggestions

**Milestone:** `qa-wdio-author` extracts `### E2e-coverage suggestions` before planner spawn; missing/unparseable/zero Library `skip: —` is `inputs-unconfirmed`; each Library row becomes one `selected_cases` row in table order with frozen `purpose` / `objects`; 1:1 disagreement is `analysis-unconfirmed`; skip rows become Automation-plan Skips bullets and are not digest-attested; privilege-hide detector unchanged; leftover comprehensive plans are not a silent fallback.

**Branch:** `wayfinder/qpo-pr-suspicion-and-defect-refine-s8`

**Files touched:**
- New `skills/qa-wdio-author/scripts/lib/inputs/e2eSuggestions.mjs` + tests/fixtures (including prototype 20 table)
- `scripts/lib/inputs/confirmInputs.mjs` (extract after `--qa-plan` stamp, before planner)
- `scripts/lib/halt/inputsHalt.mjs` (zero-Library copy)
- `scripts/lib/analyze/fillPlannerTask.mjs` + `references/planner-task.md` (case source = extract)
- `scripts/lib/analyze/promoteDraft.mjs` (1:1 check)
- `scripts/lib/plan/renderAutomationPlan.mjs` (Skips bullets)
- `SKILL.md` consume contract
- Existing `scripts/test/inputs/`, `analyze/`, `plan/` tests

**Implementation notes**

- Purpose grammar (byte-equal): `{surface} [{mode}]: {transition}. Oracle: {oracle}. Sentinel: {sentinel}.` including `—`. One space after `]`, after `Oracle:`, after `Sentinel:`.
- `objects`: `[]` when `fixture_role` is `—`, else `[fixture_role]`.
- Missing unit `###` does **not** halt consume.
- Operator request cannot slice the Library set.
- First-wins `--qa-plan` unchanged: cannot swap a heading-bearing plan onto `--resume` of a run that stamped a different path.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Parse / freeze / 1:1 / halt | `npx vitest run skills/qa-wdio-author/scripts/test/inputs skills/qa-wdio-author/scripts/test/analyze/driveAnalyze.test.mjs skills/qa-wdio-author/scripts/test/analyze/promoteDraft.test.mjs` | Exit 0 |
| A2 | Skips bullets not in digest | `npx vitest run skills/qa-wdio-author/scripts/test/plan/renderAutomationPlan.test.mjs skills/qa-wdio-author/scripts/test/plan/planDigest.test.mjs` | Exit 0 |
| A3 | Privilege-hide unchanged | `npx vitest run skills/qa-wdio-author/scripts/test/inputs/privilegeHide.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Extract vs prototype 20 consume preview | Run extract on prototype 20 table fixture | Six Library `purpose` strings match ticket 20 consume freeze preview; one Skips bullet for PR-13466 iServer; `objects` are named roles | `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s8-wdio-extract.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Missing/unparseable/zero Library → `inputs-unconfirmed` before planner | A1 |
| Library `skip: —` strict 1:1 frozen purpose/objects | A1, E1 |
| 1:1 disagreement → `analysis-unconfirmed` | A1 |
| Skip bullets on Automation plan; not `PLAN_DIGEST` | A2, E1 |
| Privilege-hide detector unchanged | A3 |

---

After Stage 8 closes, refresh `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md` and open the integration-branch PR only when the operator asks. Stage implementers must not commit the unrelated `.superpowers/sdd` / `output/verification` deletions.
