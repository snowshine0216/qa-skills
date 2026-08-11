# GitHub search and diff ledger

GitHub search is frozen identically in both lanes. The raw provider envelope is
audit-only; QPO receives the summary, traceability, raw-diff index, and one
repository-qualified patch per included pull request.

| Case | Searched Jira keys | Zero-result rows | Included merged PRs | Excluded candidates | Exclusion policy |
|---|---:|---:|---:|---:|---|
| BCVE-6124 | 60 | 18 | 106 | 20 | 10 unresolved-key-type, 8 mixed-defect-key, 2 closed-unmerged |
| BCFR-4963 | 8 | 6 | 4 | 0 | No excluded candidates |
| BCED-5432 | 11 | 8 | 12 | 2 | 2 closed-unmerged |

Zero results are explicit complete rows, not missing retrieval. Included rows
bind repository, PR number, metadata fetch status, and full raw-diff fetch
status. Excluded rows preserve the candidate identifier and disposition for
audit without making the bytes generator-visible.

For detailed review, open each lane's
`source/github_eligible_capture.json`,
`source/qpo-phase1/github_traceability_<case>.md`, and
`source/qpo-phase1/github_raw_diff_<case>/index.md`. The patch directory holds
the complete included PR inventory.
