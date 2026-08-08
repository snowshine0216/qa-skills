# Golden Backtest Correctness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent cross-feature Golden Plan contamination, make source metrics and evaluation state truthful, and add a cutoff-aware four-feature plan-quality backtest contract.

**Architecture:** Bind XMind sources to links in the pinned Confluence page body before building the hierarchy. Keep deterministic backtest invariants separate from semantic plan comparators, then reconcile both into a preliminary human-review report. Reuse QPO's existing cutoff and Figma evidence-reuse contracts instead of introducing parallel evidence paths.

**Tech Stack:** Node.js ESM, Vitest, JSON/Markdown benchmark artifacts, knowledge-dashboard HTML rendering, Playwright CLI, Jira/defects-analysis and qa-plan-gap-miner skills.

## Global Constraints

- TDD is mandatory: each behavior change starts with a failing test.
- Candidate Golden cases are never represented as passing or promotion-eligible.
- `as_of` comes from Jira immediately before the first internal issue creation timestamp; it is never inferred from release or merge dates.
- Later manually captured Figma evidence retains its source-run and digest provenance and is never backdated.
- Exact or provenance failures produce `invalid` with no score.

## Context

- `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/pilotBuilder.mjs` currently loads every converted/repaired XMind ingest record for a page.
- BCDA-10101 and BCED-5432 page bodies each link only `qa_plan_final.xmind`, while their mirrored page histories contain ten XMind attachments.
- `tools/knowledge-dashboard/static/renderGoldenPlans.js` currently displays undefined `roots` and `leaves` units.
- `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/goldenSuite.mjs` currently returns `passed: true` for unscored candidates.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Attachment identity | Pinned page-body link target | Feature key in filename or newest attachment | Medium: corpus bytes and all bundle digests change |
| Shape fields | `attachment_roots` and `terminal_nodes` | Keep ambiguous `roots` / `leaves` | Low before downstream consumers adopt v3 |
| Candidate result | `not_evaluated`, `passed: null` | Preserve synthetic pass | Medium: suite and dashboard read models change |
| Cutoff source | Earliest Jira internal-issue creation timestamp | Release or merge date | High: historical isolation and every score change |
| Figma timing | Later frames via hash-bound `--figma-frames-dir`, with source capture provenance | Reuse Jira/Confluence/Figma together or pretend available at cutoff | High: invalidates benchmark conclusions |
| Semantic comparison | Existing comparator and gap-analyzer roles | One generic judge | Medium: report schema and calibration change |

## Assumptions & open questions

The user approved the staged design by asking to continue. Internal issues mean defect/bug-class Jira issues associated with the feature scope returned by the dedicated defects-analysis run. A case with no such timestamp remains invalid until manually adjudicated; no date will be guessed.

## Out of scope

This work does not approve candidate Golden plans, publish Confluence pages, mutate Jira, or turn preliminary LLM judgments into automatic benchmark promotion.

## Stages

### Stage 1 — Bind Golden sources to the page body

**Milestone:** BCDA-10101 and BCED-5432 each build from only their page-linked `qa_plan_final.xmind`, with excluded historical attachments recorded.

**Branch:** `codex/golden-backtest-correctness-s1`

**Files touched:** `pilotBuilder.mjs`, `pilotScope.test.mjs`, regenerated Golden candidate bundles and manifest.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Contamination regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/pilotScope.test.mjs` | Exit 0; BCDA-10101=1/176 and BCED-5432=1/171 |
| A2 | Generated corpus matches builder | `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/build-pilot-corpus.mjs --release 26.08 --verify` | Exit 0 and 9 total roots |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | BCDA-10101 source manifest | Open its regenerated `source-manifest.json` | One admitted root; nine exclusions name foreign attachment titles and `not-linked-by-page-body` | `output/playwright/golden-BCDA-10101-detail.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Only linked XMind enters each forest | A1, A2 |
| Exclusions remain observable | A1, E1 |

### Stage 2 — Declare shape and evaluation truthfully

**Milestone:** The Golden dashboard defines source units and all candidate cases are visibly not evaluated and fail closed for scoring/promotion.

**Branch:** `codex/golden-backtest-correctness-s2`

**Files touched:** `goldenSuite.mjs`, `reportBuilder.mjs`, `renderGoldenPlans.js`, related Vitest/dashboard tests, regenerated manifest fields.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Candidate state contract | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test tools/knowledge-dashboard/test/server.test.mjs` | Exit 0; candidates use `passed: null` and `not_evaluated` |
| A2 | Dashboard source shape | `curl -fsS http://127.0.0.1:4319/api/golden-plans` | HTTP 200 with `attachment_roots` and `terminal_nodes` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Golden list and BCDA detail | `http://127.0.0.1:4319/#/golden` at desktop and mobile widths | Labels say XMind attachments and terminal nodes; no candidate is shown as passed; no overlap | `output/playwright/golden-source-shape-fixed.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Units are defined | A2, E1 |
| Candidates cannot masquerade as pass | A1, E1 |

### Stage 3 — Add cutoff-aware plan-quality backtest

**Milestone:** Four pinned cases can be regenerated and compared against Golden plans and dedicated defect reports, producing an auditable preliminary report for human review.

**Branch:** `codex/golden-backtest-correctness-s3`

**Files touched:** `benchmarks/plan-quality/README.md`, `cases.json`, validation/reconciliation modules and tests, preliminary report; dedicated outputs under `output/defects-analysis/<KEY>/`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Manifest and provenance contract | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test skills/qa-plan-orchestrator/scripts/test/uxEvidence/localFrameEvidence.test.mjs` | Exit 0 for all four cases, report binding, cutoff derivation, and Figma source provenance |
| A2 | Cutoff tree integrity | `node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs <KEY> --as-of <cases.json as_of>` for each case | Successful probes exclude the first defect; incomplete Jira trees are pinned as `invalid_cutoff_tree` and never generated |
| A3 | Dedicated defects reports | `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/build-analysis-fixtures.mjs && npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test` | Four committed reports and bounded analysis snapshots match their pinned digests |
| A4 | Repository regression | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Preliminary comparison report | Open `benchmarks/plan-quality/reports/preliminary.md` | Exact and LLM evidence are separate; disagreements and invalid cases are prominent; every conclusion links to pinned inputs | Same Markdown file |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Four cases are historically isolated | A1, A2 |
| Each case uses a dedicated defect analysis | A1, A3 |
| Exact and semantic comparisons reconcile deterministically | A1, E1 |
| Output is preliminary and human-reviewable | E1 |
