# Stage 4 — Eligible-Roster Proposal Accuracy and Shadow Evaluation Contract

> **Status:** Pending human research and approval. The former assignee-agreement/85%-person threshold plan is superseded.

**Goal:** Investigate historical customer defects, reconstruct Jira-derived processor truth, approve the final issue-eligible roster, and prove that eligible-only rankings become calibrated proposals only when both the confidence and statistical precision gates pass.

**Entry gate:** Stage 3 A1–A5 and E1 are green on the promoted commit.

## Binding Accuracy Program

Stage 4 must complete these activities in order. None may be inferred from a current display name or the sparse historical `QA Owner` field.

1. **Research historical customer defects.** Build a sanitized, reviewable corpus across the five approved projects using Jira fields, full comments, changelog, assignment transitions, closure/work events, domain/team signals, and similar prior cases. Preserve evidence references/hashes rather than raw customer text.
2. **Research raw processor evidence.** Extract assignment-command markers, assignee changelog, meaningful-work/closure windows, comments, conflicts, and as-of cutoffs without deciding roster eligibility or emitting a final `processedBy` label.
3. **Approve the roster.** Start from the exact 12-person candidate universe, resolve active Jira account IDs and mapping caveats, then have a human approve the final eligible subset and its restrictions. Active Jira membership alone is insufficient.
4. **Run the final Jira-derived `processedBy` reduction.** Only after the roster approval artifact is immutable, apply the versioned precedence and conflict policy below at an explicit as-of cutoff; append measurements rather than rewriting history.
5. **Freeze the evaluation dataset.** Human reviewers approve processor labels, conflicts/exclusions, domain labels, sanitized features, lifecycle generations, sampling, splits, and hashes before calibration or threshold measurement.
6. **Rank only eligible roster IDs.** Deterministic rules/model ranking may use only sanitized issue/domain/similar-case evidence and the issue-specific eligible subset. Non-roster output is invalid; the engine does not repair it to a nearby name.
7. **Calibrate and abstain.** Preserve raw ranking scores as scores, fit/version a confidence transform on frozen data, evaluate held-out cohorts, and accept only when the calibrated and statistical gates pass. Otherwise emit an enumerated abstention/human-review disposition.
8. **Measure and review.** Report accuracy, coverage, abstention, overrides, processor coverage, pending/conflicts, sample sizes, confidence bands, and version cohorts. A human reviews the roster, dataset, calibration, and failure slices before Stage 5 begins.

## Candidate Universe and Final Eligible Roster

The researched universe is exactly:

```text
yaolli, xuyin, pchen, sxiong, lizhu, shuanwang,
xuezhang, bxu, yatong, yihu, miyan, bizhu
```

The approved roster registry records a content-derived version, opaque Jira account ID, source/mapping evidence, `eligible` flag, effective interval, team/domain, manager restriction, availability restriction, reviewer, and approval timestamp. Its blocking human approval is `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json`, which binds the exact registry hash and reviewer `xuyin`. The issue selector/ranker sees only identities eligible for that issue under the active policy version. Empty, ambiguous, inactive, out-of-interval, restricted, or unapproved roster state fails closed. Jira account ID, never display name, determines equality.

## Historical `processedBy` Ground Truth

Jira is the single source of truth. Raw processor research records evidence without roster-dependent conclusions. After the final eligible-roster approval artifact exists and its hash matches the active registry, the final versioned reducer applies at an as-of cutoff:

1. the latest logically completed service assignment command whose normal or linked recovery marker, durable payload, roster-policy version, and observed Jira assignee agree;
2. otherwise, an eligible rostered QE assignee during meaningful work or closure;
3. ordinary QE-authored comments are supporting evidence only;
4. marker/payload/assignee disagreement, ineligible/non-roster identity, or two unsuperseded processors at equal precedence yields `processedBy: null`, `processor_conflict`, and human review.

Command ordering uses Jira assignee-changelog timestamp, then Jira history ID, then command ID. Each reduction appends issue key, lifecycle generation, account ID or `null`, reducer/roster versions, evidence references, precedence, as-of cutoff, timestamp, and disposition (`decided`, `pending`, `conflict`, or `ineligible`). Later Jira correction appends a new measurement.

## Frozen Human-Reviewed Dataset

The dataset manifest records source-policy and redaction versions, Jira as-of cutoff, included/excluded issue generations and reasons, immutable evidence hashes, reviewer/adjudication state, approved processor label or unresolved state, roster-policy version, domain/team labels, sampling/holdout method, dataset version/hash, and leakage checks. Training/calibration selection and held-out evaluation are reproducible. Historical backfill has a separate launch and budget; production counters are never consumed or borrowed.

Raw Jira descriptions/comments, customer names, ServiceNow case identifiers, credentials, headers, model reasoning, and display-name identity joins are prohibited. Review uses sanitized bounded evidence and Jira references.

## Ranking, Calibration, and Proposal States

- Deterministic domain/team rules run first and retain their versions and conflicts. Ranking then returns only eligible Jira account IDs with raw scores and evidence hashes. Raw scores are never labeled probabilities.
- The versioned confidence transform maps held-out raw evidence to `proposalConfidence`. Model provider, requested/observed model, reasoning, prompt hash, output schema, rules, roster, dataset, confidence transform, threshold, budget, reducer, and redaction versions form the immutable behavior cohort.
- `accepted` requires calibrated confidence `>= 0.90` **and** the accepted set's one-sided 95% lower precision bound `>= 0.85`.
- `human_review_required` covers deterministic conflict, below threshold, invalid structured output, non-roster output, missing evidence, provider/model mismatch, timeout, exhausted transient retry, and run/day/month budget exhaustion.
- `qe_poc_not_applicable_policy_exception` is reserved for escalated-plus-unscheduled overlap and is not an abstention.
- `pending` means the scheduled orchestrator has not produced a terminal outcome for the current fingerprint/bundle.

Only `accepted` has non-null `proposedQePOC`. A rejected ranking may show its calibrated value, for example `No proposal · 62% < 90% gate`. Every proposal-applicable material issue fingerprint produces exactly one immutable terminal decision per version bundle; identical fingerprint+bundle reuses it without a new model slot.

## Abstention and Execution Budgets

| Limit | Binding production contract |
|---|---|
| Approximate prompt ceiling | 12,000 tokens before dispatch |
| Structured response ceiling | 2,000 tokens |
| Attempts | One initial attempt plus at most one transient-failure retry per material issue fingerprint and version bundle |
| Timeout | 120 seconds per attempt; 250 seconds total per logical classification |
| Classification caps | 25 per run, 100 per Asia/Shanghai calendar day, 2,000 per Asia/Shanghai calendar month |
| Historical backfill/training | Separate explicit launch and counters; cannot consume or borrow production caps |

A logical classification reserves its run/day/month slot before dispatch. Its one retry has separate attempt/time/token/cost evidence but no second classification slot. Failed/abandoned reservations are reconciled to a durable decision or explicit terminal accounting failure, never silently returned. Boundary failure yields `human_review_required` with the exact reason.

## Correctness, Coverage, and Override Metrics

For one accepted origin proposal in a lifecycle generation:

```text
proposalCorrectness :=
  true   when processedBy is decided and account IDs match
  false  when processedBy is decided and account IDs differ
  null   when processedBy is pending, conflicted, or ineligible
```

Publish, with numerator, denominator, sample size, pending/conflict counts, and as-of cutoff:

- `proposalAccuracy = correct accepted / correctness-decided accepted`;
- `pendingCorrectnessCount`;
- `acceptedProposalCoverage = accepted / proposal-applicable terminal decisions`;
- `abstentionRate = human-review-required / proposal-applicable terminal decisions`;
- `overrideRate = completed commands changing an accepted proposal / completed commands with an accepted proposal`;
- `assignmentProcessorCoverage = completed logical assignment commands with decided processedBy / completed logical assignment commands`;
- empirical correctness and the one-sided 95% lower precision bound by calibrated confidence band.

A zero denominator is `null`, never 0%. Abstained, policy-exception, and human-selected/no-proposal cases do not enter correctness. Metrics are grouped by version bundle, provider/model, evaluation cohort, project, team, and confidence band; behaviorally different bundles are never pooled. Headline accuracy excludes incomplete runs.

## Reviewed Offline Improvement Loop

Stage 6 records immutable origin proposals, human selections/corrections, structured override reasons, Jira receipts, and latest Jira-derived outcomes. Stage 7 freezes review cutoffs and complete version cohorts. Only human-reviewed Stage 6/7 outcomes may enter a new offline dataset version used to propose deterministic-rule, prompt, ranking, confidence-transform, or threshold changes. Each change creates a new version bundle, repeats offline evaluation/calibration, and requires approval before rollout. Production never self-trains, changes rules/prompts automatically, or learns from unreviewed events.

## Real Five-Project Historical Research and Freeze Workflow

Checked-in historical-processor and frozen-evaluation fixtures are regression inputs only. They may test schemas, precedence, calibration math, and failure handling, but they cannot satisfy A1, A3, A4, E1, E2, the final Stage 4 gate, or Stage 5 entry. The blocking research/freeze workflow is read-only against Jira and writes only recursively sanitized evidence beneath this exact root:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/
├── corpus/corpus-manifest.json
├── processor/raw-pre-roster-processor-evidence.jsonl
├── adjudication/adjudication-manifest.json
├── frozen/frozen-evaluation-manifest.json
└── verification/result.json
```

Run the following literal commands in order from repository root:

```bash
bash skills/customer-defect-triage/scripts/run.sh research-owner-history --live --read-only --projects BCFR,BCED,BCDA,BCVE,BCIN --jira-as-of "$(jq -r '.jiraAsOf' /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json)" --source-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-1/eyeball/E1/reconciliation.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation"
bash skills/customer-defect-triage/scripts/run.sh review-owner-roster --candidate-universe skills/customer-defect-triage/config/qe-candidate-universe.json --roster-policy skills/customer-defect-triage/config/eligible-roster.json --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --approved-by xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json"
bash skills/customer-defect-triage/scripts/run.sh adjudicate-owner-ground-truth --read-only --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --reviewer xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json"
bash skills/customer-defect-triage/scripts/run.sh freeze-owner-evaluation --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --adjudication-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --reviewer xuyin --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json"
bash skills/customer-defect-triage/scripts/run.sh verify-real-owner-evaluation --expected-projects BCFR,BCED,BCDA,BCVE,BCIN --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --adjudication-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/verification"
```

The corpus manifest binds the exact five projects, Jira as-of cutoff inherited from the exact Stage 1 live reconciliation, exact candidate commit, source/redaction policies, issue/lifecycle-generation population, evidence hashes, and corpus hash. The raw ledger is append-only and records pre-roster evidence only. The roster approval binds all 12 candidate resolutions, the approved eligible subset and restrictions, reviewer, registry hash, roster version, and approval time. The adjudication manifest binds every included and excluded lifecycle generation, reason, reviewer, evidence hashes, disposition, and as-of cutoff. The frozen manifest binds those four upstream hashes, sampling/split/leakage decisions, reviewers, dataset version, and final content hash. Verification rejects raw Jira/customer text, missing lifecycle generations, post-cutoff evidence, pre-roster final reductions, unreviewed inclusion/exclusion, hash drift, fixture paths, and any Jira mutation attempt.

## Verification — Automated Checks (Blocking)

| Gate | Check | Literal command | Machine-checkable pass criterion | Evidence artifact |
|---|---|---|---|---|
| A1 | Real historical corpus, raw pre-roster evidence, roster binding, adjudication, and frozen-manifest verification | `bash skills/customer-defect-triage/scripts/run.sh verify-real-owner-evaluation --expected-projects BCFR,BCED,BCDA,BCVE,BCIN --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --adjudication-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/verification"` | Exit 0; `result.json.realFiveProjectCorpus === true`, `candidateUniverseCount === 12`, `rosterApproved === true`, `rosterHashMismatchCount === 0`, `preApprovalFinalReductionCount === 0`, `unreviewedGenerationCount === 0`, `hashMismatchCount === 0`, and `residualFindingCount === 0`. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/verification/result.json` |
| A2 | Eligible-only ranking, overlap state, decision reuse, and abstention | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/eligible-ranking.test.mjs skills/customer-defect-triage/scripts/test/proposal-decision.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A2/vitest.json" && bash skills/customer-defect-triage/scripts/run.sh verify-real-ranking-decisions --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --output "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A2/real-result.json"` | Exit 0; regression tests have zero failures and the real frozen decisions have no ranked ID outside the issue-eligible roster; non-roster output abstains; overlap is non-applicable; identical fingerprint+bundle reuses one decision. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A2/vitest.json`; `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A2/real-result.json` |
| A3 | Held-out calibration, threshold/lower-bound gate, and cohort isolation on the real frozen manifest | `bash skills/customer-defect-triage/scripts/run.sh evaluate-proposals --dataset-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --threshold 0.90 --minimum-lower-bound 0.85 --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3"` | Exit 0; input is the hash-verified real frozen manifest; `result.json.rawScoresPresentedAsProbabilities === false`, every accepted row has confidence `>=0.90`, accepted-set one-sided 95% lower precision bound `>=0.85`, and `crossCohortPoolCount === 0`. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3/result.json` |
| A4 | Real-dataset correctness, coverage, abstention, override, and processor metrics | `bash skills/customer-defect-triage/scripts/run.sh reconcile-proposal-metrics --evaluation "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3/result.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A4"` | Exit 0; input hashes match the real frozen manifest; `result.json.metricMismatchCount === 0`, `zeroDenominatorRenderedNull === true`, and pending/conflict/sample-size/as-of fields exist for every reported cohort. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A4/result.json` |
| A5 | Exact budget regression plus real backfill reservations, version bundles, and attempt evidence | `bash skills/customer-defect-triage/scripts/run.sh verify-proposal-budgets --boundary-fixture skills/customer-defect-triage/scripts/test/fixtures/proposal-budget-boundaries.json --evaluation "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3/result.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A5"` | Exit 0; fixture-only boundary cases pass as regression evidence; the real evaluation has isolated backfill counters, hash-bound version bundles, and `missingAttemptEvidenceCount === 0`; exact 12,000/2,000 token, 120/250-second, one-retry, 25/run, 100/day, and 2,000/month policies match the promoted bundle. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A5/result.json` |

## Verification — Eyeball Checks

| Gate | What to inspect | Literal generation/review command | Human pass criterion | Exact evidence artifact |
|---|---|---|---|---|
| E1 | Real raw processor research, final eligible roster, post-approval `processedBy`, and frozen adjudications | `bash skills/customer-defect-triage/scripts/run.sh review-owner-ground-truth --corpus-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/corpus/corpus-manifest.json" --processor-ledger "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/processor/raw-pre-roster-processor-evidence.jsonl" --roster-approval "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/approvals/final-eligible-roster.json" --adjudication-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/adjudication/adjudication-manifest.json" --frozen-evaluation-manifest "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json" --approved-by xuyin --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/eyeball/E1"` | Reviewer confirms exact Jira cutoff and five-project corpus, every lifecycle inclusion/exclusion, all 12 mappings/caveats, eligible subset/restrictions/roster version/hash, no final reduction predates approval, and evidence supports every decided processor. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/real-owner-evaluation/frozen/frozen-evaluation-manifest.json`; `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/eyeball/E1/ground-truth-review.md` |
| E2 | Calibration, lower-bound, abstention/failure slices, metrics, and rollout disposition | `bash skills/customer-defect-triage/scripts/run.sh render-proposal-evaluation --evaluation "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A3/result.json" --metrics "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/automated/A4/result.json" --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/eyeball/E2"` | Reviewer confirms raw/calibrated separation, `0.90` and `0.85` gates, denominators/sample sizes, abstentions, pending/conflicts, cohort isolation, and the recorded shadow disposition. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-4/eyeball/E2/proposal-evaluation.md` |

Stage 5 remains next and is blocked until A1–A5 and E1–E2 are green on the promoted Stage 4 commit.

The final Stage 4 gate must name the exact corpus, raw ledger, roster approval, adjudication manifest, frozen manifest, and verification result hashes. Its validator rejects fixture paths for those six required real inputs; fixture regression can never substitute for the historical research/freeze workflow.

## Coverage Map

| Decision | Stage 4 proof |
|---|---|
| #677 researched universe, approved roster, and Jira-derived processor | A1, A4, E1 |
| #679 explicit overlap non-applicability | A2, E2 |
| #680 proposal/confidence/processor/correctness separation | A3, A4, E1, E2 |
| #681 calibration threshold, lower bound, versioning, and exact budgets | A3, A5, E2 |
| #685 abstention, metrics, cohorts, and reviewed offline improvement | A2–A5, E1, E2 |
