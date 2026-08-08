# Golden Backtest Correctness Design

## Problem

The Golden Plan catalog currently treats every converted XMind attachment on a mirrored Confluence page as a root. BCDA-10101 and BCED-5432 each contain one XMind link in the page body but ten XMind attachments in page history, so unrelated feature plans enter their Golden bundles. The dashboard then displays attachment-root and terminal-node counts without defining those units. Candidate cases are also represented as passing even though no generated plan has been evaluated.

The plan-quality backtest additionally needs a reproducible comparison of generated QA plans against both human Golden plans and post-cutoff defects. Its inputs must preserve historical isolation while allowing manually captured Figma evidence to be evaluated later with explicit provenance.

## Chosen Design

### Source binding

For each mirrored page, parse attachment targets linked by the pinned page body and bind only XMind ingest records whose attachment title matches a linked target. Conversion status remains a separate eligibility gate. If the body links no eligible XMind, the page is skipped; the builder never falls back to every historical attachment.

The source manifest records both the bound roots and excluded XMind attachments with a reason. This makes contamination observable and prevents a future mirror or attachment-history change from silently broadening the source.

### Metric semantics

The Golden manifest and dashboard use explicit fields:

- `attachment_roots`: count of page-linked XMind attachments admitted to the forest.
- `terminal_nodes`: count of non-empty terminal XMindMark nodes projected as coverage obligations.

The UI labels those units directly. Legacy `roots` and `leaves` are not presented as QA scenario counts.

### Candidate evaluation state

Candidate Golden cases return `evaluation_status: not_evaluated`, `scored: false`, and `passed: null`. Summary counts separate evaluated, passed, failed, and not-evaluated cases. A Golden suite containing unscored candidates cannot satisfy the objective suite gate or qualify a promotion.

### Plan-quality backtest

Each case is pinned by a committed manifest under `skills/qa-plan-orchestrator/benchmarks/plan-quality/`.

The per-feature cutoff is the instant immediately before the earliest internal defect or issue creation timestamp returned by Jira. The exact Jira key, original timestamp, derived `as_of`, query/capture timestamp, and digest are recorded. Release dates and merge dates are never substitutes. QPO runs reuse the existing `--as-of` stamp and `backtest_cutoff_<KEY>` artifacts.

Later manually captured Figma frames are injected through QPO's hash-binding `--figma-frames-dir` contract. New local-frame manifests stamp the source run id and first ingestion timestamp. A committed provenance snapshot binds the source `run.json`, Figma metadata, frame manifest, and every frame byte before `cases.json` can mark the evidence captured. `--reuse-evidence-from` is not used because it also carries Jira and Confluence, which would confound a Figma-only delta. Figma is classified as later evaluation evidence; its capture timestamp does not alter the generation cutoff and it cannot be represented as evidence available before `as_of`.

Every trial runs deterministic exact checks first, then two semantic checks:

1. Generated QA plan versus Golden plan via `qa-plan-comparator`.
2. Generated QA plan versus the dedicated `defects-analysis` final report via `qa-gap-analyzer`.

Exact checks validate identity, hashes, cutoff isolation, parseability, Golden-obligation accounting, defect-key partitioning, evidence citations, and foreign-feature contamination. Reconciliation emits `covered_exact`, `covered_semantic`, `missing`, `needs_human_review`, or `invalid`. Any cutoff, digest, identity, or provenance failure is `invalid` and receives no score.

The report is preliminary: it retains exact and LLM evidence side by side and requires a human disposition before a case can become a trusted benchmark result.

## Alternatives Considered

Attachment-title feature-key matching was rejected because valid plans such as `qa_plan_final.xmind` contain no feature key. Selecting the newest XMind was rejected because page history ordering is not feature identity. Treating LLM judgment as the only comparator was rejected because identity, cutoff, and digest invariants are deterministic and must fail closed.

## Error Handling

- A linked attachment with no successful conversion makes the case ineligible with a specific disposition.
- An eligible attachment not linked by the page body is excluded and recorded; it is never silently admitted.
- An unresolved Jira tree, absent earliest internal issue timestamp, or mismatched cutoff artifact invalidates the backtest case.
- Missing or digest-mismatched committed Figma provenance invalidates only the Figma-evidence lane; legacy unstamped captures must be re-ingested at their real new ingestion time, never backdated.
- Missing defects-analysis final reports block the plan-vs-defects judgment.
- Missing generated plans are not evaluated; a missing optional Figma capture blocks only the shadow lane.
- LLM disagreement is preserved as `needs_human_review`, not forced into pass/fail.

## Verification

Unit tests reproduce the BCDA-10101 and BCED-5432 contamination and assert one bound attachment for each. Corpus regeneration must yield 1 attachment root / 176 terminal nodes for BCDA-10101 and 1 / 171 for BCED-5432. Dashboard API and browser tests verify the declared labels and candidate state. Backtest manifest validation verifies the four dedicated defects-analysis paths, exact cutoffs, Figma provenance fields, and preliminary review state.
