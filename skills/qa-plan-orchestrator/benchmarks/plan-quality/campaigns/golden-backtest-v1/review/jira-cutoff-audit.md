# Jira cutoff audit

Jira is the sole `as_of` authority. The projection applies that cutoff when it
selects related issues; GitHub PR timestamps and design, Figma, wiki, XF, and
extra-search timestamps are retained as source metadata and are not independent
filters. Defect/Bug rows remain audit-only and never become GitHub search keys.

| Case | Authoritative `as_of` | Eligible search keys | Jira output digest |
|---|---:|---:|---|
| BCVE-6124 | `2026-06-26T03:46:01.689Z` | 60 | `95d74b62a63d5a5df476fe3962b7ee25e0a6431e22279d10c481fd52056f299d` |
| BCFR-4963 | `2026-07-14T08:00:51.486Z` | 8 | `c8814e6fc026278227ae6afe0dbb8b30f1ff84df14eb0cea1de0a0804fd3ca10` |
| BCED-5432 | `2026-07-10T02:23:11.442Z` | 11 | `c14170aa3233fb00794310204e1301c5b6121878979132cb6327bdbb90ca2a73` |

The exact issue catalogs are tracked at
`frozen-inputs/<case>/unified/source/jira_catalog.json`; the generator receives
only the redacted native Phase 1 Markdown projections.
