# Plan: Bind CDA investigation identity to the customer complaint

See the approved plan in this worktree's session plan file. This copy is the
repo-tracked authority for stages 4–6 of `codex/customer-defect-analysis-enhancement`.

## Context (required)

BCDA-11474 (now BCED-7243) posted an RCA that named
[mojojs#3337](https://github.com/mstr-kiai/mojojs/pull/3337) as the introducing
change. Mengyuan rejected the regression flag: Hilton’s case is an Iconic KPI
with Date trend whose information window **opens with no data**. The RCA
reproduced **BCDA-7633** instead (metric-only KPI, window never opens, same
`documentID=29326FC6470B8E46B61F13BAB91D5A07`).

The miss is **defect identity**: TSE reconstruction / sibling-ticket template
was treated as the customer defect. Current CDA gates attachment completeness
and causal-ledger shape but does not compare the in-house object or the
regression scenario to the original complaint.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Prevention mechanism | Structured identity artifacts plus fail-closed publish | Prose-only skill guidance | High if prose-only; the next run repeats the miss |
| Who fills the contract | Operator-authored `analysis/complaint-contract.json` | Auto-extract from screenshots | High |
| Nearby failure | `nearby-split`; cannot start RCA or `proven-regression` | Auto-open a sibling Jira key | Low |
| Sibling contamination | Snapshot named issue keys; shared documentID/steps marks `borrowed` | Official Jira links only | Medium: BCDA-11474 had zero issuelinks |
| Regression comparison target | `equivalenceMatrix.comparedTo === 'customer-complaint-contract'` | Compare against the operator fixture | Medium |
| Integration branch | Continue `codex/customer-defect-analysis-enhancement` as stages 4–6 | New branch | Low |

## Assumptions & open questions (required)

Assumptions: this is a CDA identity-gate change, not a product fix. Mechanical
gates prove consistency, not screenshot comprehension. v1 workspaces stay
publishable. Parent orchestrates; implementers write TDD slices.

Open questions: none.

## Out of scope (required)

Product Iconic KPI fix; posting the BCED-7243 correction; vision parsers;
changing `diagnosing-bugs` or triage; weakening existing causal gates.

## Stages

**Integration branch:** `codex/customer-defect-analysis-enhancement`

### Stage 4 — Customer-complaint contract and evidence-layer conflict

**Milestone:** v2 intake requires a customer-complaint contract, four evidence
layers, related-key snapshots, and borrowed-reconstruction fingerprinting.

**Branch:** `codex/customer-defect-analysis-enhancement-s4`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Complaint-contract schema fail-closed | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/complaint-contract.test.mjs` | Exit 0 |
| A2 | Related-key snapshots required | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/related-tickets.test.mjs` | Exit 0 |
| A3 | Borrowed reconstruction fingerprint | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/reconstruction-fingerprint.test.mjs` | Exit 0 |
| A4 | Evidence-layer conflicts preserved | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/evidence-layers.test.mjs` | Exit 0 |
| A5 | v2 publish requires the new intake artifacts | `npx vitest run skills/customer-defect-analysis/scripts/test/publish/workflow-preflight.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Hilton-vs-7633 intake projection | Staged fixture markdown from intake tests | Four labelled layers; borrowed BCDA-7633; symptom and slots conflicts | `output/customer-defect-analysis-evals/stage-4/evidence-layers.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Contract exists and is evidence-backed | A1, E1 |
| Named related tickets are snapshotted | A2 |
| Sibling-step/URL reuse cannot be called original | A3, E1 |
| Reconstruction vs customer conflict is recorded | A4, E1 |
| v2 publish requires the artifacts | A5 |

### Stage 5 — Fixture and symptom equivalence to the customer contract

**Milestone:** `reproduced-confirmed` and diagnosis-only RCA start only when
every load-bearing contract dimension matches.

**Branch:** `codex/customer-defect-analysis-enhancement-s5`

### Stage 6 — Regression and introducing-PR bound to the customer contract

**Milestone:** `proven-regression` / `introducing` require customer-contract
equivalence. Investigation-result phrase matches `ledger.changeStatus`. Evals
10 and 11 cover Hilton/7633 contamination and a true equivalent regression.

**Branch:** `codex/customer-defect-analysis-enhancement-s6`

## Immediate operator follow-up (not a code stage)

On BCED-7243: retract PR #3337; reproduce Iconic KPI + Date trend; keep
BCDA-7633 as a related-but-different ER.
