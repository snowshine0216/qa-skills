# Jira evidence — <REDACTED_SEALED>

Fetched from Jira via the approved `jira-cli` route on 2026-08-18.

| Field | Value |
| --- | --- |
| Key | <REDACTED_SEALED> |
| Type | Feature |
| Status | Validation In Progress |
| Summary | Ability to see the <REDACTED_SEALED> on Library Grid Reports |
| Assignee | Wei (Irene) Jiang |
| Priority | High |
| Fix versions | 26.09 (release date 2026-09-18) |
| Components | None |
| Labels | 26.09_Doc_Plan, IServer_dependency, InternalUXReviewed_PendoEmbeddingReviewed, Library, Library_Report |
| Customer | Amica Mutual Insurance - CS0936271 |
| Due date | 2026-08-21 |

Jira URL: <ATLASSIAN_URL_1>

Parent chain: none (`fields.parent` is empty; `issue in linkedIssues(<REDACTED_SEALED>)` returned no rows). Hierarchy children attach through `parent = <REDACTED_SEALED>`.

## Full Description

In Web, the top right hand corner of a grid report shows you the last time the report updated.  In Library, it does not do this.  This feature will add the <REDACTED_SEALED> time stamp in the Library reports.

The Description field is a single paragraph. There is no Acceptance Criteria heading, no numbered requirement list, and no test-case list on the feature itself.

## Acceptance Criteria

| ac_id | ac_text | source |
| --- | --- | --- |
| AC1 | This feature will add the <REDACTED_SEALED> time stamp in the Library reports. | derived |

Tier 1 found no heading whose text contains "Acceptance Criteria", "AC", or a known localized equivalent. AC1 is the verb-led requirement sentence from the Description field (`source = derived`). Placement, cache-vs-execution semantics, and subset-report cube time are specified on child issues, not on this feature body.

## Child Issues

| key | type | summary | status | assignee | QA relevance |
| --- | --- | --- | --- | --- | --- |
| BCIN-985 | Story | To have the ability to see the <REDACTED_SEALED> on Library Grid Reports | In Progress | Wei (Irene) Jiang | Original Web–Library parity ER (Rally US622630 / Amica). Library grid reports must show a <REDACTED_SEALED>stamp. PO/UX comments locate it in the existing bottom status bar (row/column counts on the left, timestamp on the right) with no separate application control. |
| BCFR-5297 | Story | Return last execution time for Report in Library | Done | Yan Mao | Server data contract: return last execution/update time for Library reports. <REDACTED_SEALED> reference on the story: normal report uses cache generation time when cache is available, otherwise execution time; subset report uses cube update time. Server PR `mstr-kiai/server#13466` merged to m2021. |
| <REDACTED_SEALED> | Defect | Can't see timestamp in bottom for some report | In Progress | Zhongfang Zhou | Feature-test defect: some Library reports show no bottom timestamp. Instance data omitted `executionTime` on cache hit; server guidance is to use Cache Info time instead. Still open — cache-hit reports are a live gap. |

No subtasks were returned for <REDACTED_SEALED> or any child (`parent in (BCIN-985, BCFR-5297, <REDACTED_SEALED>)` empty).

## Linked Customer Defects

No Jira issue links (`issuelinks` / `linkedIssues(<REDACTED_SEALED>)`) of type "is caused by" or "relates to" were returned. The only customer-project defect in the tree is the parent-field child below.

### <REDACTED_SEALED> — Can't see timestamp in bottom for some report

- Affected behavior: Library grid report <REDACTED_SEALED>stamp in the bottom status bar.
- Reported symptoms: a specific Library report (lab URL recorded on the defect) shows no timestamp; <REDACTED_SEALED> for the same report does show <REDACTED_SEALED>. Found by new feature testing (Jira field). Assignee notes the instance payload did not return `executionTime`.
- Server reply (Yan Mao, 2026-08-18): if an existing cache is hit, execution time is not returned; use the time in Cache Info.
- Expected resolution (still In Progress): cache-hit reports still display a timestamp, using Cache Info / cache generation time consistent with the BCFR-5297 <REDACTED_SEALED> rule.

## Linked Internal Defects

No linked internal defect (`DE-*`) was returned by `parent = <REDACTED_SEALED>`, `issue in linkedIssues(<REDACTED_SEALED>)`, or a DE-project search of those same clauses.

## Comments — <REDACTED_SEALED>

1. 2026-08-12 — svc-corp-jira-reader: new PR `mstr-kiai/productstrings#16537` (branch `next`) by zzhou_mstr.
2. 2026-08-12 — svc-corp-jira-reader: new PR `mstr-modules/react-report-editor#1655` (branch `m2021`) by zzhou_mstr.
3. 2026-08-16 — svc-corp-jira-reader: new PR `mstr-modules/react-report-editor#1663` (branch `m2021`) by zzhou_mstr.

## Linked Issue Comment Harvest

- BCIN-985 (15 comments): Rally-migrated Amica parity thread. Timestamp belongs in the report bottom bar, right side, next to row/column counts; PO stated no separate application control. Later comments re-ask for late-2026 / 26.09 tracking. Integration comments record merges of productstrings `#16537` and react-report-editor `#1655` / `#1663`.
- BCFR-5297 (1 comment): integration records server PR `mstr-kiai/server#13466` merged to m2021 by tchen_mstr. Story description is the <REDACTED_SEALED> cache/execution/cube-time reference.
- <REDACTED_SEALED> (2 comments): Zhongfang Zhou reports missing `executionTime` in instance data; Yan Mao replies that cache hits omit execution time and Cache Info should be used. Jira AI next-step field: Zhongfang Zhou to confirm Cache Info supplies the needed time. Status remains In Progress.
