# Stage 5 preliminary report — Operator close only

Captured for /stage-done on 2026-08-17.

Fixture: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/replayReport.test.mjs`  
Campaign: `dynamic-template-v5-replay`  
Signal: journal `operator_closed` on `BCVE-6124/unified/1`; zero issued receipts.

Official table leads. Campaign-pooled Metrics are labeled diagnostic. BCVE has status `operator_closed` and no Case score (no 0 / 1.0 recall or unsupported). Similarity bar is `fail`. Cost bar omitted.

Digest: `7552b3cc8ef3027079f58d4c3eef73f252f7a83e1bcd3447c176e7f93c374599`

```markdown
# Plan-quality campaign report

## Official (per case)

| Case | Status | Golden recall | Unsupported rate | Similarity bar | Cost bar |
|---|---|---:|---:|---|---|
| BCVE-6124 | operator_closed | — | — | fail | — |
| BCFR-4963 | not_run | — | — | — | — |
| BCED-5432 | not_run | — | — | — | — |

## Metrics (diagnostic, not official)

| Metric | Value |
|---|---:|
| Golden recall | 0 |
| P0 recall | 0 |
| P1 recall | 0 |
| Post cutoff defect recall | 0 |
| Exact credit | 0 |
| Semantic credit | 0 |
| Unsupported rate | 0 |
| Contamination count | 0 |
| Judge disagreement | 0 |
| Trial variance | 0 |

## Exact evidence

| Check | Status | Artifacts |
|---|---|---|

## Semantic evidence

| Row | Reconciliation | Judge artifacts |
|---|---|---|

## Semantic archives


## Attempt ledger

| Case | Lane | Trial | Attempt | Role | Score eligible | Status |
|---|---|---:|---:|---|---|---|

Score denominator: 0; invalid and disagreement rows are excluded.

Report digest: 7552b3cc8ef3027079f58d4c3eef73f252f7a83e1bcd3447c176e7f93c374599
```
