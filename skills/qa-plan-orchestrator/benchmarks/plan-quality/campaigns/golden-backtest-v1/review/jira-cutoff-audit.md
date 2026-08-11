# Jira cutoff and internal-defect audit

The raw Jira catalogs remain audit-only evidence. Ordinary QPO trial manifests
receive the native feature/related-issue projections, never the raw catalogs.
The projection excludes every related issue whose type is `Defect` or `Bug`
case-insensitively. Across all 18 frozen manifests, zero audit-only,
`generator_visible: false`, or `audit/` rows are present.

| Case | As-of cutoff | Audit catalog rows | Included by time partition | Excluded after cutoff | Generator related rows | Generator Defect/Bug rows |
|---|---|---:|---:|---:|---:|---:|
| BCVE-6124 | `2026-06-26T03:46:01.689Z` | 224 | 116 | 108 | 60 | 0 |
| BCFR-4963 | `2026-07-14T08:00:51.486Z` | 20 | 8 | 12 | 8 | 0 |
| BCED-5432 | `2026-07-10T02:23:11.442Z` | 29 | 11 | 18 | 11 | 0 |

Each source partition records every included/excluded key and reason. The root
feature is retained even if a general filter would otherwise remove it. The
same cutoff partition is used in `cutoff_clean` and `design_shadow`; the lane
difference is design evidence, not a different Jira snapshot.

Review the full ledgers at each lane's `source/jira_catalog.json` and the
generator projections at `source/qpo-phase1/jira_issue_<case>.md` plus
`jira_related_issues_<case>.md`.
