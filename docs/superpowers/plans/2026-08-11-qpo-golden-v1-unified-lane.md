# Plan: QPO golden-backtest-v1 unified frozen-evidence lane

## Context

The current `golden-backtest-v1` campaign splits each case between
`cutoff_clean` and `design_shadow` in
`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json:5-8`.
That split also appears in production design policy
(`scripts/lib/frozenEvidence/designEvidencePolicy.mjs:1-6`), report construction
(`benchmarks/plan-quality/lib/campaign/reportBuilder.mjs:21-31`), report discovery
(`benchmarks/plan-quality/lib/campaign/reportRepository.mjs:67-81`), and capture
validation. It is now retired.

The replacement is deliberately small: keep the existing campaign identity,
three-ticket cohort, public command sequence, receipts, locks, materializer,
QPO invocation, evaluator firewall, and report lifecycle. Replace the two lanes
with one lane named `unified`, require three measured trials per ticket, and
recapture one complete case-level package per ticket. The previously proposed
`golden-backtest-v2` campaign is removed rather than generalized.

The Jira-to-GitHub boundary already implements the required core rule. The
frozen Jira adapter partitions the tree at `as_of`, and
`scripts/lib/frozenEvidence/capture/githubProviderAdapter.mjs:29-38,79-90`
searches only cutoff-included Feature/Story/Task keys without independently
filtering PR timestamps. The change preserves that rule and makes its
Jira-derived search-key ledger the shared authority for both live and frozen
Phase 1. Current wiki/XF backtest filters
(`scripts/lib/phase0/wikiKnowledgeRetrieval.mjs:23-39` and
`scripts/lib/xfAudit/backtestReservoirFilter.mjs:1-31`) are outside the clarified
policy and must not remove otherwise selected frozen evidence.

The case-scoped `prepare` seam already accepts `--case`, `--capture-request`,
and `--capture-authorization` in
`benchmarks/plan-quality/lib/campaign/cliArgs.mjs:37-43`. It will remain the
front door and be made configuration-driven enough for a future cohort to
supply one validated request per case. This is not a campaign-engine rewrite.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Active campaign | Keep `golden-backtest-v1`; delete the unpopulated `golden-backtest-v2` skeleton and remove its support branches. | Create or retain a successor campaign. | Low now; high after new corpus approval. |
| Lane topology | Replace both retired lanes with one lane named `unified`. | Keep two execution lanes sharing one package. | Medium because lane identity is carried by locks, manifests, attempts, and reports. |
| Measured repetitions | Three measured trials for each of the existing three tickets. | Retain shadow-delta conditional repetition. | Medium after attempt receipts exist. |
| Canary accounting | Run one additional unscored canary as `BCVE-6124 / unified / trial 1 / attempt 1`; measured trial 1 uses attempt 2. No new CLI verb. | Count the canary as one of the three measured trials or add a canary command. | Low before execution; a new verb would be a needless workflow expansion. |
| Capture unit | One case-scoped validated request produces one unified package for one ticket. | One request per evidence family/lane as the operator-facing unit. | Low at the preparation boundary; internal family relay remains unchanged. |
| Source policy | Freeze Jira, Jira-bounded GitHub, Design/Confluence, Figma when declared, wiki, XF, and selected extra research in the same package. A declared unavailable Figma source is explicit N/A, not invented evidence. | Require a Figma URL for every ticket even when none is authorized. | Low before capture; high after an invalid package is approved. |
| Cutoff authority | Jira alone applies `as_of`; Jira emits the eligible GitHub search-key set; GitHub applies no PR timestamp cutoff. Other families are not cutoff-filtered. | Independently date-filter PR, wiki, XF, design, or research content. | Medium because several existing knowledge filters must be bypassed in frozen mode. |
| Future-cohort support | Validate cases and sources from the selected campaign/request data instead of requiring the historical three IDs in case-preparation code. Keep the existing CLI and tracked-reference model. | Introduce a new dynamic campaign engine or new CLI verbs. | Low for the chosen seam; high for a workflow rewrite. |
| Reference retention | Commit every supported frozen input, request/authorization receipt projection, manifest, lock, digest ledger, redaction report, and review index under the benchmark campaign. | Depend on mutable `output/` evidence. | High if deferred because a clean clone could not reproduce the run. |

## Assumptions & open questions

- Operator decisions received on 2026-08-11:
  - retire `cutoff_clean`, `design_shadow`, and all two-lane behavior;
  - keep and rerun `golden-backtest-v1`;
  - use one lane whose name may be chosen here (`unified`);
  - run three measured trials per ticket plus one additional canary;
  - make the smallest possible change and do not rewrite the workflow;
  - production code may continue to contain Jira keys, campaign IDs, and lane
    names where needed;
  - commit all supported reference artifacts;
  - expose one validated case-scoped capture request for future cohorts.
- The existing cohort remains exactly `BCVE-6124`, `BCFR-4963`, and
  `BCED-5432`; no fourth ticket is added to this rerun.
- Incidental mentions of post-cutoff defect keys in Design, Figma, wiki, XF, or
  extra-search evidence are accepted as a corner case and are not redacted.
- A retained Defect/Bug key is not a GitHub search key. GitHub receives only
  cutoff-included Feature/Story/Task keys emitted by Jira.
- No open question blocks plan review. Live capture remains separately blocked
  on operator authorization for each final request digest.

## Out of scope

- A new campaign framework, manifest schema generation system, or CLI verb.
- `golden-backtest-v2`, a `canonical` lane, or a one-ticket/one-trial campaign.
- Changing the three-ticket cohort, answer-set bytes, or defect expectations.
- PR timestamp filtering or content redaction in non-Jira evidence.
- Reusing or relabeling old two-lane receipts as unified evidence.
- Running live capture, the canary, or measured trials before their human gates.

## Stages

**Integration branch:** `codex/qpo-golden-v1-unified` — created after this plan
is approved. Stage branches are `codex/qpo-golden-v1-unified-s1` through
`codex/qpo-golden-v1-unified-s4`; each closes with `stage-done`.

### Stage 1 — Minimal unified-lane contract

**Milestone:** `golden-backtest-v1` has one `unified` lane with three required
trials, the two-lane and v2 branches are absent from active production paths,
and case-scoped preparation accepts any valid configured ticket through the
existing request/authorization seam.

**Branch:** `codex/qpo-golden-v1-unified-s1`

**Files touched:** existing campaign config/README; removal of
`campaigns/golden-backtest-v2/`; focused changes in `campaignConfig.mjs`,
`run-campaign.mjs`, `cliArgs.mjs`, `trustedCaptureContract.mjs`,
`designEvidencePolicy.mjs`, `designCapture.mjs`, `campaignCorpusContract.mjs`,
`reportBuilder.mjs`, `reportRepository.mjs`, and their existing focused tests.
Tests are written failing first. No unrelated orchestration phase changes.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Unified topology and case-scoped seam | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignConfig.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/cliArgs.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/casePreparation.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/campaignCaptureContracts.test.mjs` | Exit 0; a synthetic configured Jira key passes the same case-preparation seam. |
| A2 | Retired topology is absent | `! rg -n 'cutoff_clean|design_shadow' skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign skills/qa-plan-orchestrator/scripts/lib/frozenEvidence skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json` | Exit 0. |
| A3 | v2 is removed | `test ! -e skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v2` | Exit 0. |
| A4 | Exact active scope | `jq -e '.campaign_id == "golden-backtest-v1" and .cases == ["BCVE-6124","BCFR-4963","BCED-5432"] and (.lanes | keys) == ["unified"] and .lanes.unified.trials_required == 3 and (.lanes.unified | has("additional_trials_on_delta") | not)' skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json` | Exit 0. |
| A5 | Focused runtime/report compatibility | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepositoryDiscovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs` | Exit 0; reports contain no primary/shadow delta or conditional lane escalation. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Scope diff | Review the Stage 1 PR diff for campaign config and production modules. | Only lane unification, case-preparation validation, and obsolete two-lane/v2 removal; no phase or lifecycle redesign. | Stage 1 PR diff linked from the handoff. |
| E2 | Future-case example | Open the synthetic case-preparation test fixture/request. | An unrelated Jira key uses one request and the existing prepare seam without a production allowlist edit. | Focused test fixture path recorded in the Stage 1 handoff. |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| One unified lane and three trials | A1, A4, E1 |
| Two-lane/v2 logic retired | A2, A3, A5 |
| Future configured ticket uses the case seam | A1, E2 |
| No workflow rewrite | A5, E1 |

### Stage 2 — Unified capture, projection, and committed corpus

**Milestone:** Each of the three v1 tickets has one freshly captured, Git-
committed `unified` package whose Jira cutoff is authoritative, whose GitHub
search ledger equals Jira's eligible Feature/Story/Task key set, and whose
declared design/Figma/wiki/XF/extra-search evidence passes lock,
materialization, redaction, and clean-checkout verification.

**Branch:** `codex/qpo-golden-v1-unified-s2`

**Files touched:** minimal focused capture/projection changes in
`phase1KeyInventory.mjs`, `githubPrEligibility.mjs`,
`githubProviderAdapter.mjs`, `frozenGithubCapture.mjs`, frozen wiki/XF mode
gates, `laneLock.mjs`, and `campaignCorpusPublication.mjs`; committed artifacts
under `campaigns/golden-backtest-v1/{frozen-inputs,review,references}/` plus the
input lock, receipt projection, and digest ledger. Old two-lane corpus files are
removed from the active tracked tree; Git history remains their archive.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Jira-only cutoff and GitHub bounding | `npx vitest run skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/jiraProviderAdapter.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/githubProviderAdapter.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/qpoPhase1Projection.test.mjs` | Exit 0; excluded/post-cutoff and all Defect/Bug keys are absent from GitHub searches; PR timestamps are not filtered. |
| A2 | Complete unified families | `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/campaignCaptureWorker.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/knowledgeResearchCapture.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/manifestSchema.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCorpusPublication.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs` | Exit 0; every declared source has a frozen or explicit-N/A disposition and materializes without live fallback. |
| A3 | Portable corpus | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-frozen-corpus.mjs --campaign golden-backtest-v1` | Prints `FROZEN_CORPUS_VALID`; exactly 9 manifests are reported. |
| A4 | Public input gate | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` | Prints `INPUTS_VALID`; provider-call count is zero. |
| A5 | Clean-checkout replay | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/verify-clean-checkout.mjs --campaign golden-backtest-v1 --commit HEAD --receipt /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/verification/unified-clean-checkout.receipt.json` | Prints `CLEAN_CHECKOUT_INPUTS_VALID`; receipt reports zero live calls and no mutable-output dependency. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Three unified evidence indexes | Open each case section in the campaign review index. | Jira cutoff ledger, matching GitHub search-key ledger, Design/Confluence, declared Figma or explicit N/A, wiki, XF, and extra search are all dispositioned with digests. | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/README.md` |
| E2 | Committed reference completeness | Review the reference index and clean-checkout receipt. | Every supported artifact resolves to tracked repository bytes; no required source points only into `output/`. | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/references/README.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Jira is cutoff authority and bounds GitHub | A1, E1 |
| Unified source families are complete | A2, E1 |
| All supported references are Git-backed | A3, A5, E2 |
| Nine trial manifests are usable offline | A3, A4, A5 |

### Stage 3 — Additional canary attempt

**Milestone:** One unscored `BCVE-6124 / unified / trial 1 / attempt 1`
canary reaches `QPO_TRIAL_COMPLETE`, passes exact/scoped terminal verification,
and proves the unchanged public CLI/relay loop before any measured attempt.

**Branch:** `codex/qpo-golden-v1-unified-s3`

**Files touched:** mutable state only below the primary checkout's
`output/plan-quality/golden-backtest-v1/`, plus a Git-committed canary dossier
and refreshed handoff. No evaluator answer is opened and no production code is
changed.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Canary exact validity | `npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 1 --exact-only` | Prints `EXACT_VALID`; semantic evaluation is not started. |
| A2 | Canary terminal validity | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --case BCVE-6124 --lane unified --trial 1 --attempt 1` | Exit 0; fourteen terminal phase rows, terminal Phase 7 knowledge work, and `QPO_TRIAL_COMPLETE`. |
| A3 | Canary remains unscored | `npm run eval:plan-quality -- report --campaign golden-backtest-v1 --case BCVE-6124` | Report lists attempt 1 as canary/unscored and excludes it from score denominators. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Canary dossier | Open the committed dossier. | It binds unified input commit/tree, exact/scoped receipts, terminal phases, and explicitly authorizes or rejects measured rollout. | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/canary-acceptance.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| One additional canary completes | A1, A2, E1 |
| Canary does not consume a measured result | A3 |
| Public workflow remains unchanged | A1, A2 |

### Stage 4 — Nine measured trials and final report

**Milestone:** After human `CANARY-ACCEPTANCE`, three measured unified trials
for each v1 ticket complete exact-before-semantic evaluation and produce one
digest-bound campaign report with no two-lane metrics and no canary row in score
denominators.

**Branch:** `codex/qpo-golden-v1-unified-s4`

**Files touched:** mutable attempts/evaluations/reports below the primary
checkout's `output/plan-quality/golden-backtest-v1/`, plus committed acceptance
and report-reference artifacts. BCVE measured trial 1 uses attempt 2; every
other measured trial uses attempt 1.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Campaign completeness | `npm run eval:plan-quality -- verify --campaign golden-backtest-v1` | Exit 0; exactly three eligible measured trials per configured ticket. |
| A2 | Final evaluation/report | `npm run eval:plan-quality -- report --campaign golden-backtest-v1` | Exit 0; report and digest are issued, nine measured rows enter denominators, and the canary is visible but unscored. |
| A3 | No retired-lane output | `! find /Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1 -type d \( -name cutoff_clean -o -name design_shadow \) -print -quit | grep -q .` | Exit 0. |
| A4 | Repository gate | `npm test && git diff --check` | Exit 0, subject only to a separately documented and user-approved clean-HEAD baseline if an unrelated existing oracle reproduces unchanged. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final report | Open the committed report reference beside the issued mutable report. | All three tickets have three measured trials; no cutoff-vs-shadow comparison remains; invalid/unscored rows stay visible and outside denominators. | Final report path and digest recorded in the handoff. |
| E2 | Scope closure | Review the acceptance register. | One extra canary plus nine measured trials, no fourth ticket, no second lane, and no undeclared attempt. | `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/acceptance-register.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Three measured trials per ticket | A1, A2, E1 |
| One extra canary is excluded from scoring | A2, E2 |
| Retired lane behavior is absent | A2, A3, E1 |
| Repository and report are healthy | A4, E1 |
