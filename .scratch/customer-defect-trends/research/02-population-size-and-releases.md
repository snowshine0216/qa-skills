# How large is the full Customer Defect population, and which Defect Release values exist?

Ticket: `.scratch/customer-defect-trends/issues/02-population-size-and-releases.md`  
Type: research  
Looked up: 2026-09-04T03:03:04Z against live Jira Cloud (as-of of the field-only `/search/jql` census)

Sanitize: counts and Defect Release *names* only. No summaries, customers, comments, or ServiceNow ids. No issue keys (release names are not semantically ambiguous; see Limits).

## Methods

Population JQL (ticket, no status filter, no Unscheduled/Escalated membership filter):

```jql
issuetype = Defect
AND cf[10355] IS NOT EMPTY
AND project IN (BCFR, BCED, BCDA, BCVE, BCIN)
```

Triage open In Triage *query* (Done excluded, Escalated-or-Unscheduled clause), from `buildOpenScopeJql` in `skills/customer-defect-triage/scripts/lib/jira-source.mjs` with committed `skills/customer-defect-triage/config/jira-source.json` (five-project sealed scope, not live-seven). Same predicate as `docs/design/customer-defect-triage/stage-1-data-fidelity.md` broad query. Quoted `cf[…]` vs unquoted `cf[…]` returned the same count.

```jql
issuetype = "Defect"
AND statusCategory != Done
AND "cf[10355]" IS NOT EMPTY
AND project IN (BCFR, BCED, BCDA, BCVE, BCIN)
AND ("cf[10126]" = "Yes" OR "cf[10422]" = "Unscheduled" OR "cf[10422]" IS EMPTY)
```

Commands (credentials via `getJiraConfig` / `loadDotenv` in `lib/env.mjs`; HTTP via `jiraRequest` in `lib/jira/client.mjs`). `search-jira.sh` was not used: it lists issues through `jira` CLI (summary columns) and has no approximate-count path.

1. `POST /rest/api/3/search/approximate-count` with `{"jql": …}` for each split below.
2. `POST /rest/api/3/search/jql` with `fields: ["created","status","customfield_10422","customfield_10126"]`, `maxResults: 100`, follow `nextPageToken` until absent (10 pages, 936 issues). Aggregated in-process; descriptions/comments/customers not requested.
3. Created span: same population JQL `ORDER BY created ASC, key ASC` and `ORDER BY created DESC, key DESC`, `maxResults: 1`, field `created` only.
4. `GET /rest/api/3/project/{BCFR|BCED|BCDA|BCVE|BCIN}/version` to confirm that a Defect Release *name* is a per-project Version Picker value (same name, distinct ids).

Field ids: Affected Customers `cf[10355]` / `customfield_10355`; Executive Escalation `cf[10126]` / `customfield_10126`; Defect Release `cf[10422]` / `customfield_10422`.

At this population, every split counted both ways matched 1:1 between approximate-count and the 936-issue pagination. Counts below are that exact census. Jira still documents approximate-count as an estimate API.

## Population totals and splits

**Total keys: 936.**

### statusCategory (open vs Done)

| statusCategory | `statusCategory.key` | Count | Share of 936 |
|---|---|---:|---:|
| Done | `done` | 847 | 90.5% |
| open (`statusCategory != Done`) | — | 89 | 9.5% |
| — To Do | `new` | 52 | 5.6% |
| — In Progress | `indeterminate` | 37 | 4.0% |
| **Total** | | **936** | **100%** |

Open + Done = 52 + 37 + 847 = 936. No other statusCategory values. Status *names* inside open: To Do 52, In Progress 34, Ready For Validation 3 (those 3 are `indeterminate` / In Progress).

### Executive Escalation (`cf[10126]`)

| Value | Count | Share of 936 |
|---|---:|---:|
| Yes | 112 | 12.0% |
| not Yes | 824 | 88.0% |
| — empty (`cf[10126] IS EMPTY`) | 824 | 88.0% |
| — non-empty and not Yes | 0 | 0% |
| **Total** | **936** | **100%** |

Yes + empty = 112 + 824 = 936. The field has no other stored values in this population (no `"No"`).

### Defect Release (`cf[10422]`) name

Release is a single Version object or `null` (924 objects, 12 null). Counts are by **name**. The same name exists as a distinct version id in each of the five projects; JQL `cf[10422] = "<name>"` matches all of them and equalled the pagination count for every top name checked.

**Buckets requested by the ticket** (Unscheduled, empty, ten most common named trains). Tenth place is a tie (25.06 and 26.02 both 27), so eleven named rows are listed.

| Defect Release name | Count | Share of 936 |
|---|---:|---:|
| Unscheduled | 31 | 3.3% |
| (empty) | 12 | 1.3% |
| Never | 242 | 25.9% |
| Urgent Research | 99 | 10.6% |
| 26.07 | 43 | 4.6% |
| 26.09 | 37 | 4.0% |
| 25.12 | 36 | 3.8% |
| 26.04 | 35 | 3.7% |
| 25.09 | 32 | 3.4% |
| 26.08 | 30 | 3.2% |
| 26.06 | 29 | 3.1% |
| 25.06 | 27 | 2.9% |
| 26.02 | 27 | 2.9% |
| other named trains (23 names) | 256 | 27.4% |
| **Total** | **936** | **100%** |

Unscheduled + empty + named = 31 + 12 + 893 = 936.

All 34 named trains (excluding Unscheduled and empty):

| Defect Release name | Count |
|---|---:|
| Never | 242 |
| Urgent Research | 99 |
| 26.07 | 43 |
| 26.09 | 37 |
| 25.12 | 36 |
| 26.04 | 35 |
| 25.09 | 32 |
| 26.08 | 30 |
| 26.06 | 29 |
| 25.06 | 27 |
| 26.02 | 27 |
| 26.01 | 26 |
| 25.07 | 25 |
| 26.03 | 25 |
| 26.05 | 21 |
| 25.08 | 20 |
| Patch | 19 |
| 25.10 | 17 |
| 25.03 | 16 |
| 25.11 | 16 |
| 26.10 | 16 |
| 23.12 (11.3.12) | 10 |
| Roadmap | 10 |
| 25.05 | 8 |
| 24.12 | 6 |
| 26.12 | 5 |
| 25.04 | 4 |
| 24.06 | 3 |
| 23.03 (11.3.9) | 2 |
| 24.03 | 2 |
| 27-H1 | 2 |
| 25.02 | 1 |
| 25.06.01 | 1 |
| 25.12.01 | 1 |
| **Named subtotal** | **893** |

Each of the five projects has 51 catalog versions. Names used in this population also exist in the catalog on all five projects.

## Comparison to triage open query

| Corpus | JQL extras beyond the population clause | Count |
|---|---|---:|
| Full Customer Defect population (this ticket) | none | 936 |
| Open Customer Defects (statusCategory only) | `statusCategory != Done` | 89 |
| Customer Defect Triage open In Triage *query* | `statusCategory != Done` AND (`cf[10126] = "Yes"` OR `cf[10422] = "Unscheduled"` OR `cf[10422] IS EMPTY`) | 27 |

Width (counts only):

- Full population vs triage open query: 936 / 27 = **34.7×**.
- Open Customer Defects vs triage open query: 89 / 27 = **3.3×**.
- Done (847) is excluded from the triage query by `statusCategory != Done`.
- Of the 89 open Customer Defects, 62 are a named train and not Escalated Yes, so they fail the Escalated-or-Unscheduled clause.

Triage-query 27 as a split of the 89 open issues (approximate-count, sums to 27 after overlap): Escalated Yes 5 (4 of those also have a named train; 1 is Unscheduled); Unscheduled 23; empty Defect Release 0. 5 + 23 − 1 overlap = 27.

This 27 is the **JQL candidate set**, not the post-filter In Triage membership. Stage 1 still applies `supportOnly` on comments for the unscheduled branch; that membership is a subset of 27 and was not counted here.

## Created-date span

From `ORDER BY created ASC` / `DESC`, `maxResults: 1`, field `created` only (same dates as the 936-issue pagination min/max):

| Bound | `created` |
|---|---|
| Earliest | 2025-07-21T23:02:21.812-0400 |
| Latest | 2026-09-03T17:41:57.246-0400 |

Rough span: **2025 Q3 through 2026 Q3** (no issues with `created < 2025-01-01`).

Created counts by calendar year / quarter (approximate-count; 487 + 449 = 936; quarters sum to the years):

| Period | Count |
|---|---:|
| 2025 | 487 |
| 2025 Q3 (`created >= 2025-07-01 AND created < 2025-10-01`) | 354 |
| 2025 Q4 | 133 |
| 2026 | 449 |
| 2026 Q1 | 147 |
| 2026 Q2 | 156 |
| 2026 Q3 (`created >= 2026-07-01 AND created < 2026-10-01`, as-of lookup) | 146 |

## Limits / approximations

- Snapshot is live Jira at 2026-09-04T03:03:04Z. Counts will move as issues are created, closed, or have fields edited.
- `POST /rest/api/3/search/approximate-count` is an estimate API. At N=936 it matched exact `/search/jql` pagination on every split counted both ways, including the eleven named trains in the top table.
- Defect Release names are per-project version ids. Aggregation is by name, as JQL equality is by name. No two *different* train labels share one display name in this population.
- Pagination requested only `created`, `status`, `customfield_10422`, `customfield_10126`. No descriptions, comments, Affected Customers text, or ServiceNow fields were downloaded.
- Triage comparison is the **open-scope JQL**, not comment-proven `in triage` membership.
- Five-project sealed scope only (`BCFR, BCED, BCDA, BCVE, BCIN`). Live-seven (`+ BCSA, QAC`) and `Urgent Research` as an extra unscheduled-branch name were not counted.
- No time-window or dashboard-policy recommendation.
