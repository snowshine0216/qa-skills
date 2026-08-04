# S5 XMind-Only Pilot Rescope — Review Preview

**Source snapshot:** `knowledge/inventory/releases/26.08.json` and its linked artifact index in the current checkout.

**Purpose:** Preview the deterministic scope that Stage 2 will use to regenerate the active golden pilot. This document does not approve candidates and does not modify the active benchmark corpus.

## Proposed active candidates

One candidate is generated per feature page. All converted XMind attachments for that page form one ordered source forest.

| Feature | Page ID | XMind roots | Bullet nodes | Terminal leaves | Initial glossary matches |
|---|---:|---:|---:|---:|---|
| BCVE-6124 | 6252429596 | 1 | 327 | 212 | none |
| BCED-1804 | 6458900620 | 2 | 612 | 325 | ICS ×2; NA ×1 |
| BCVE-5671 | 6480166913 | 3 | 803 | 350 | none |
| BCVE-8235 | 6493077686 | 2 | 461 | 236 | NA ×1 |
| BCFR-4963 | 6505070715 | 1 | 202 | 118 | DDA ×3; DA ×2; NDE ×1; ICS ×5; NA ×1 |
| BCVE-6862 | 6527090811 | 1 | 53 | 29 | none |
| BCED-5432 | 6534529248 | 10 | 2,835 | 1,411 | DDA ×1; DA ×2; NDE ×2; ICS ×1; NA ×1 |
| BCDA-10101 | 6534594648 | 10 | 2,772 | 1,416 | DDA ×1; DA ×2; NDE ×2; ICS ×1; NA ×1 |

Total proposed scope: eight feature candidates, 30 XMind roots, 8,065 parsed bullet nodes, and 4,097 terminal leaves. The v2 forest adds 30 explicit attachment-root wrapper nodes, for 8,095 hierarchy nodes in the regenerated representation. These counts are recomputed during regeneration and digest-bound; they are not production constants.

## Explicit skips

These release pages have no XMind source and therefore receive `golden_status: skipped` with `skip_reason: no-xmind-source`:

| Feature | Page ID |
|---|---:|
| BCFR-3565 | 6437175684 |
| BCDA-8903 | 6452708442 |
| BCDA-1142 | 6459228488 |
| BCIN-8038 | 6506250359 |
| BCIN-8171 | 6516146372 |
| BCIN-6827 | 6520274978 |
| BCIN-8324 | 6526501095 |
| BCIN-8194 | 6526501306 |
| BCIN-8337 | 6534103062 |

Page bodies remain eligible to generate domain, operational, or XF knowledge proposals. The skip applies only to golden-dataset generation.

## Initial company glossary

| Abbreviation | Expansion | Matching contract |
|---|---|---|
| DDA | Direct Data Access | exact token, case-insensitive |
| DA | Derived Attribute | exact token, case-insensitive |
| NDE | New derived element | exact token, case-insensitive |
| ICS | In canvas selector | exact token, case-insensitive |
| NA | normal attribute | exact token, case-insensitive |
| PS | Panel Stack | exact token, case-insensitive |

Expansion is one-pass and longest-match-first. The displayed normalized label retains the source token, for example `dda (Direct Data Access)`. Raw XMind text remains unchanged.

## Hierarchy decision

Use a dual representation:

1. `source-hierarchy.json` preserves every attachment root, internal node, sibling order, raw label, expanded label, and source lineage for human review.
2. `coverage-obligations.json` derives terminal leaves with full ancestor paths for deterministic omission-sensitive scoring.
3. Multiple leaf obligations may map to one scenario in the current QA-plan template. The evaluator groups by scenario and scores its full obligation set.

This is compatible with the existing `qa-plan-orchestrator` backtest seam because the loader and golden suite already consume `coverage-obligations.json` plus `reference-plan.md`. The hierarchy is additive. A hierarchy-only replacement would not be compatible because it would remove the current leaf-disposition admission gate and change recall denominators.

## Former pilot migration

The current active pilot contains one XMind source, two QA-plan Markdown sources, and two Confluence-page sources as approved cases, plus three non-XMind candidates. Stage 2 will:

- Remove all eight former cases from the active `26.08` pilot manifest through a digest-bound migration record.
- Mark non-XMind sources as skipped with their prior status retained in migration history.
- Retain the older XMind case as a legacy, outside-current-release regression fixture rather than counting it as an active pilot candidate.
- Generate all eight new XMind-backed release cases as unscored candidates for dashboard review.

## Reviewer checkpoints

- Confirm one feature-level bundle is preferable to one case per XMind attachment.
- Confirm the six initial expansions and their capitalization.
- Confirm internal hierarchy nodes require `group`, `mapped`, or `excluded` disposition.
- Confirm non-XMind sources remain useful for knowledge generation but are permanently skipped for golden admission.
- Review the two very large candidates before admission: BCED-5432 and BCDA-10101 each project more than 1,400 terminal leaves and will require many-to-one scenario grouping rather than one scenario per leaf.
