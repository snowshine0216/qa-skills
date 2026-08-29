# What did the BCIN-9016 plan and GitHub evidence actually omit?

Ticket: `.scratch/qpo-pr-suspicion-and-defect-refine/issues/04-what-bcin-9016-plan-and-github-evidence-omitted.md`
Branch: `research/qpo-bcin-9016-evidence-gap`
Authority: local run artifacts (primary checkout), plus the Phase-1 GitHub gatherer prompt that wrote those artifacts. Operator write-up is not a source.

Plan run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9016/runs/20260818T133723Z-32546e70/`
Browser run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9016/runs/20260819T054010Z-011416a8/` (present)

GitHub cutoff in this plan run (`context/evidence_state_BCIN-9016.json`): `sources.github.update_marker` `2026-08-18T13:55:39.888Z`. Promoted `qa_plan_final.md` header: `Plan Generated` `2026-08-19T05:37:00.000Z`, `Source Draft` `qa_plan_final.pre-browser-refactor.md`. No Jira live fetch: the local inventory is present.

## Verdict

The promoted plan **does** lock every executable scenario to Library grid **consumption** and **does not** execute `/edit` authoring, even though GitHub PR-1655 and the coverage spine named the report **editor** as a surface and pause as an editor footer branch. Pause scenarios then failed in the browser run as `UI_CONTROL_ABSENT` because consumption has no Pause control and the plan forbade `/edit`.

Incremental coverage is a **combined** “report filter or selector” scenario (plus a separate page-by). Filter and selector are not distinct transitions. The browser unit that claimed that combined title executed only a consumption **view-filter** (`Region=Central`); cells did not change; the stamp did not drop; the unit passed.

Happy-path / incremental oracles accept **any formatted date-and-time string** that is not a raw key and not HTML-escaped. Clock-source P0s name execution / cache / cube / snapshot clocks, but first-open, page-by, and filter-or-selector pass on format-and-presence.

`mstr-modules/react-report-editor` **PR 1676 is absent** from `github_traceability_BCIN-9016.md`, `github_diff_BCIN-9016.md`, and the raw-diff index. Listed change_ids are **PR-13466, PR-16537, PR-1655, PR-1663**. Defect-key **BCIN-9488 was searched and matched zero PRs** (stated as a fact, not a coverage hole). There is no `excluded-ledger.json` / catalog in this run.

**BCIN-9488 appears** in `jira_related_issues_BCIN-9016.md` and `phase1_key_inventory_BCIN-9016.json`. **BCIN-9707 does not.** Inventory `excluded_keys` is `[]`. Do not fetch Jira live to invent 9707.

This ticket does not repair BCIN-9016.

## Files present vs missing

Present in the plan run (paths under the plan-run root):

- `qa_plan_final.md`
- `qa_plan_final.pre-browser-refactor.md`
- `coverage_spine.json`
- `context/github_traceability_BCIN-9016.md`
- `context/github_diff_BCIN-9016.md`
- `context/github_raw_diff_BCIN-9016/index.md` and patches `PR-13466.patch`, `PR-16537.patch`, `PR-1655.patch`, `PR-1663.patch`
- `context/jira_related_issues_BCIN-9016.md`
- `context/phase1_key_inventory_BCIN-9016.json`
- `phase1_github_output.md` / `phase1_github_output.md.prompt.txt`
- `context/evidence_state_BCIN-9016.json`

Missing from this plan run (relevant to question 4):

- `context/github_raw_diff_BCIN-9016/PR-1676.patch` — not in the index
- frozen GitHub `catalog.json` / `search-ledger.json` / `excluded-ledger.json` — this capture is the Phase-1 markdown gatherer, not `frozenGithubCapture.mjs`

Browser run directory exists. Product GitHub filing was skipped (`github_issues_filed.json`: `"skipped": "user-declined"`).

---

## 1. Surface lock: Library consumption vs `/edit` authoring

**Shown: the promoted plan locks executable work to consumption and never names `/edit`.**

`qa_plan_final.md` header + scope lock:

> **Scope lock.** Every executable scenario applies only to a Library grid **report** in consumption. Do not open a dashboard, document, or BI Web chrome for these checks. Native Android/iOS apps are out of the browser harness; reports that live in the Android MobileManage folder are still opened in Library.

Operator changelog item 3 in the same file:

> 3. Locked `Applies to:` to `Library-Report/consumption` only.

Every Coverage Draft scenario in that file carries `Applies to: Library-Report/consumption`. There is no `Library-Report/authoring` line and no `/edit` string in `qa_plan_final.md`.

Out-of-scope stanza:

> The designed and executed surface is the Library report footer.

**Refuted as “authoring was in the promoted plan.”** It was not. Authoring **was** on the spine menu the drafter is supposed to select from.

`coverage_spine.json` `platform_matrix`:

```json
{
  "token": "Library-Report",
  "modes": ["authoring", "consumption"],
  "def": "Grid report opened in the Library web app",
  "provenance": "PR-1655 — Library report editor and consumption footer"
}
```

GitHub named the editor surface, not consumption-only.

`github_traceability_BCIN-9016.md` PR-1655 `surfaces` cell:

> Library report editor and consumption footer

`github_diff_BCIN-9016.md` PR-1655 platform bullet:

> **Platform:** Library report editor / consumption footer (`report-editor.tsx` imports `ReportFooter`; `consumption.scss` also loads footer styles). No mobile, Workstation, or BI Web client PRs matched.

Same file, pause as a **changed condition** on that footer:

> `report-footer.tsx` — if `executionTime` is truthy, format `moment.unix(executionTime).locale(i18n.language).format('L LTS')` and render `rowsColsStatusWithTime`; otherwise keep `rowsColsStatus` (rows/cols only). Pause mode still returns before this branch.

The promoted plan still has pause scenarios, all `Library-Report/consumption`:

> * <P1> [interruption] Pause a Library grid keeps the pause footer and hides Last Updated
>     - Applies to: Library-Report/consumption

**Browser run confirms the lock made pause unexecutable.** The test plan, not the product, forbade `/edit`.

`test_progress.md` scenario-02 step 4:

> Pause the grid in consumption — do not switch the URL to `/edit`.

`final_report.md`:

> Pause / Resume chrome (`span.single-icon-library-resume`, `.btn-wrapper`, `.report-toolbar`) is editor-only. Library consumption has Re-Execute (`[data-feature-id=navbar-reexecute]`) but no Pause, so hide-on-pause and leave-pause checks cannot run. Executors did not navigate to `/edit` to manufacture pause.

> 1. **[UI_CONTROL_ABSENT]** … Hide-Last-Updated-while-paused and leave-pause restore therefore cannot run without going to `/edit`, which this plan forbids. Affects scenario-02, scenario-03, scenario-16 (pause edge), scenario-23.

What the plan+GitHub pair omitted: an executable `Library-Report/authoring` (`/edit`) coordinate for the pause/footer branch GitHub already attributed to the report editor. Consumption lock is explicit; authoring coverage is the hole.

---

## 2. Combined “report filter or selector” vs distinct transitions

**Shown: one combined executable scenario, not filter vs selector as distinct transitions.**

Promoted plan fixture purpose (`qa_plan_final.md`):

> | RPT_LIB_FILTER | QA-BCIN7624-PromptCreation-Hierarchy-Report | … | Report filter / selector change after first open |

Single P1:

> * <P1> After the instance is open, a report filter or selector change still shows Last Updated
>     - Applies to: Library-Report/consumption
>     - Follow CS-1 on the filter grid. After the report is already open, change a report filter or selector.
>         - After the filter or selector change, the footer still shows Last Updated.

Page-by **is** a sibling P1 (“After the instance is open, page-by still shows Last Updated”). Filter is not split from selector. Manipulation and delta-refresh are not executable titles in the promoted plan.

Pre-browser draft still bundled those incremental paths into **one** scenario (`qa_plan_final.pre-browser-refactor.md`):

> * <P1> After the instance is open, page-by, selector, filter, or manipulation still shows Last Updated on the incremental document JSON path
>     - Follow CS-1. After `RPT_LIB_NORMAL` or `RPT_LIB_PAGED` is already open, perform each incremental action in turn: page-by, selector or filter change, manipulation, and an incremental refresh after the report is already open.

Spine `document-json-shape` / `partial JSON` (`coverage_spine.json`) is the same collapse:

> User case: after the instance is already open, incremental document JSON (page-by, selector or filter change, manipulation, or delta refresh) uses hSaveToPartialJSON.

Interaction rationale:

> Keep separate journeys: first-open full JSON (SaveToFullJSON) versus incremental partial JSON (hSaveToPartialJSON after page-by, selector, filter, or manipulation).

That is full JSON vs partial JSON, not filter vs selector vs page-by vs manipulation as four dimensions.

**Browser execution of the combined title used one transition: consumption view-filter.**

`test_progress.md` scenario-10 title + step 3:

> ### scenario-10 — After the instance is open, a report filter or selector change still shows Last Updated (P1)
> … change a report filter or selector in consumption: click the toolbar filter funnel `[class*=icon-tb_filter]` to open the Filter Data flyout … Do not use the report editor Data Explorer for this step.

`scenarios/scenario-10/result.json` observations:

> Step 3 opened Filter Data via `[class*=icon-tb_filter]`; flyout was empty ('Click + to create a new filter') even though authored filters stayed on the summary bar. Added VIEW FILTER Region in list Central …
> Cells stayed Central/USA/$2,580; bar gained VIEW FILTERS | Region (in list Central). Network PUT model/reports and POST .../manipulations 200.
> Step 4 after filter settle the same leaf footer was still '1 Rows, 1 Columns (Last Updated: 08/19/2026 6:42:13 PM)' … stamp did not drop.

`final_report.md` matrix row 10:

> scenario-10 — After the instance is open, a report filter or selector change still shows Last Updated | P1 | pass | 5/5 | View-filter Region=Central; stamp did not drop

Omitted: a distinct selector change (and the pre-browser “each in turn” manipulation / incremental-refresh arms). Combined title + view-filter substitute is what shipped into QBT.

---

## 3. Timestamp oracle that accepts any formatted date

**Shown for first-open, incremental, and most footer-presence checks. Partially stronger on named clock-source P0s.**

Happy-path oracle in `qa_plan_final.md`:

> Last Updated is a formatted date and time, not a raw string key, and not HTML-escaped punctuation.

CS-1 only forbids Figma annotations as oracles:

> Do not treat Figma green NEW overlay or example row/column counts as timestamp oracles

Truthy-footer P1:

> The footer uses the translated Last Updated template with row count, column count, and a locale date-and-time, not the rows-and-columns-only string.

Incremental P1s (page-by, filter-or-selector) only require that the footer **still shows** Last Updated after the action.

QBT copied that into a format regex. `test_progress.md` scenario-01 expected:

> Last Updated is a formatted date and time, not a raw string key, and not HTML-escaped punctuation.

scenario-01 step 6:

> Confirm the Last Updated value is a locale-formatted date and time (digits plus a date/time separator), not a raw string key … and not HTML-escaped punctuation such as `&amp;` or `&#x2F;`.

`final_report.md` scenario-01:

> Footer leaf `.report-footer__right` showed `4 Rows, 1 Columns (Last Updated: 08/19/2026 4:22:58 PM)`

scenario-10 after the view-filter: same stamp `08/19/2026 6:42:13 PM` as first open; pass criterion “stamp did not drop” plus `MM/DD/YYYY h:mm:ss AM/PM`. Any such formatted string satisfies those units.

**Not a total collapse of clock semantics.** Spine `last-update-timestamp-source` keeps three values (`cache generation time`, `execution time`, `cube update time`). Promoted P0s still say:

> Last Updated matches execution time for a normal report with no cache.
> Last Updated is cube update time for a subset report …
> The stamp matches the snapshot's saved result time, not a new live execution time taken at this open.

Browser scenario-05 recorded a wall-clock comparison (`Stamp 5:29:02 PM was 7s after navbar Re-execute`). scenario-07 **failed** because the stamp was a this-open clock and jumped on reopen, not cube publish time. Those P0s are not “any formatted date.” First-open / page-by / filter-or-selector / Android-folder / a11y oracles **are**.

Coverage brief still named locale `L LTS` (`coverage_brief.json` RISK on `moment.unix(executionTime)…format('L LTS')`). The promoted happy-path dropped `L LTS` to “formatted date and time.” GitHub PR-1655’s code oracle is `L LTS`; the executable first-open check does not require matching that pattern or a known Unix `executionTime`.

---

## 4. GitHub rows: is react-report-editor PR 1676 present?

**No.** Grep of `github_traceability_BCIN-9016.md`, `github_diff_BCIN-9016.md`, `github_raw_diff_BCIN-9016/index.md`, and all four patches: no `1676`.

### Which PRs are listed

`github_traceability_BCIN-9016.md` (four rows, all `source=pull_request`, `state=merged`):

| change_id | component (quoted) |
| --- | --- |
| PR-13466 | iServer document-instance JSON |
| PR-16537 | REACT_REPORT_EDITOR product string `rowsColsStatusWithTime` (id 417) |
| PR-1655 | Library report footer + doc-view `executionTime` store |
| PR-1663 | report footer timestamp interpolation |

`github_diff_BCIN-9016.md` matched-change table (repo + linked key):

| change_id | repository | linked key |
| --- | --- | --- |
| PR-13466 | mstr-kiai/server | BCFR-5297 |
| PR-16537 | mstr-kiai/productstrings | BCIN-985 (title); BCIN-9016 (commit + string metadata) |
| PR-1655 | mstr-modules/react-report-editor | BCIN-985 (title); BCIN-9016 (body + commits) |
| PR-1663 | mstr-modules/react-report-editor | BCIN-985 (title); BCIN-9016 (body + commit) |

React-report-editor numbers in this capture: **1655 and 1663 only**. URLs: `https://github.com/mstr-modules/react-report-editor/pull/1655` and `…/pull/1663`. Merge times in the same file: 1655 `2026-08-13T07:57:20Z`, 1663 `2026-08-18T01:08:46Z` (before GitHub `update_marker` `2026-08-18T13:55:39.888Z`).

Raw-diff index rows: `PR-13466.patch`, `PR-16537.patch`, `PR-1655.patch`, `PR-1663.patch`. No other `change_id`.

`phase1_github_output.md`:

> Exact-key search plus Jira comment harvest found **four merged product PRs**.

### Defect-key exclusion (this run’s gatherer, not a later catalog)

This run has no `excluded-ledger.json`. Exclusion is prose in `github_diff_BCIN-9016.md`.

Keys searched (table in that file):

| key | relation | searched | matches | source |
| --- | --- | --- | --- | --- |
| BCIN-9016 | feature | yes | 3 | jira_comment |
| BCIN-985 | child | yes | 3 | jira_comment |
| BCFR-5297 | child | yes | 1 | jira_comment |
| BCIN-9488 | linked_customer_defect | yes | 0 | linked_key_inventory |

> `BCIN-9488` was searched and matched nothing — that is a fact, not a coverage hole: the defect is still In Progress with no implementation PR.

> Excluded as non-product or non-exact: `xuyin_mstr/qa-skills` PRs that mention BCIN-9016 as a planner case; `mstr-kiai/mojojs#9978` (`BCIN-9345`, closed-unmerged substring hit on `BCIN-985`); unrelated public-repo and spam commit hits. Merge commits of retained PRs are not separate changes.

> No additional `repo#number`, commit URL, or PR URL appeared on `BCIN-9488` comments.

Phase-1 gatherer prompt (`phase1_github_output.md.prompt.txt`) required searching **every** inventory key, including linked defects:

> The search covers EVERY key in the set: the feature key, every child issue (stories as well as defects …) and every linked customer and internal defect.

Dispatch floor in that prompt: `"BCFR-5297", "BCIN-9016", "BCIN-9488", "BCIN-985"`. A PR keyed only to a later defect that is **not** in that set cannot earn a traceability row (“A PR mentioned in a comment thread but keyed to unrelated work is not this feature's change”).

Writer note (not run on this capture): current `partitionGithubSearchKeys` / `classifyGithubPullRequest` in `skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrEligibility.mjs` would put Defect rows in `retainedDefectKeys` and classify defect-only PRs `excluded_defect_key` with `generatorVisible: false`. `frozenGithubCapture.mjs` would instruct “Do not search retained Defect or Bug keys.” **This 2026-08-18 capture did search BCIN-9488** and recorded zero matches. There is still no byte in these artifacts that names PR 1676 as searched, included, or excluded.

---

## 5. BCIN-9488 vs BCIN-9707 in the linked-key inventory

**BCIN-9488: present. BCIN-9707: absent.** Local inventory is complete enough to state the gap; Jira was not fetched.

`context/jira_related_issues_BCIN-9016.md` `## Linked Key Inventory`:

| relation | key | type | status |
| --- | --- | --- | --- |
| parent | _none_ | _none_ | _none_ |
| child | BCIN-985 | Story | In Progress |
| child | BCFR-5297 | Story | Done |
| subtask | _none_ | _none_ | _none_ |
| linked_customer_defect | BCIN-9488 | Defect | In Progress |
| linked_internal_defect | _none_ | _none_ | _none_ |

> BCIN-9016 itself has no `fields.parent` and no `issuelinks`. Children were discovered with `parent = BCIN-9016`. BCIN-9488 is a parent-field child Defect … inventoried as `linked_customer_defect` … No `DE-*` internal defect and no subtask / grandchild was returned.

`context/phase1_key_inventory_BCIN-9016.json`:

```json
"exclude_defects": false,
"retained_keys": ["BCFR-5297", "BCIN-9016", "BCIN-9488", "BCIN-985"],
"excluded_keys": []
```

`phase1_jira_output.md` tree: BCIN-985, BCFR-5297, BCIN-9488 only.

Grep of the entire plan-run tree for `BCIN-9707` / `9707`: no hits. Grep of the entire browser-run tree: no hits. QPO and QBT `github_issues_filed.json` both `"filed": []`.

9488 **is** consumed by the plan (PROVISIONAL cache-hit / missing-field scenarios) and by GitHub prose as the open gap with zero PRs. 9707 is not a search key, not a plan scenario, not a GitHub `linked key`, and not a filed QBT product defect in these artifacts.

---

## Reconstructing the miss (artifacts only)

| Claim | Plan / GitHub bytes | What execution then did |
| --- | --- | --- |
| Consumption-only surface | Scope lock + every `Applies to: Library-Report/consumption`; changelog “Locked … consumption only” | Pause failed; `/edit` forbidden; editor-only Pause confirmed |
| Combined filter/selector | One P1 + fixture purpose “Report filter / selector change”; spine “selector or filter change” as one partial-JSON user case | scenario-10 passed on view-filter; no selector unit |
| Weak timestamp oracle | “formatted date and time, not a raw string key” on first-open / incremental | scenario-01/10/11 pass on any `Last Updated: MM/DD/YYYY h:mm:ss AM/PM` |
| Four feature PRs, no 1676 | Traceability + diff + raw index: 13466, 16537, 1655, 1663 | N/A in these runs |
| 9488 in inventory, 9707 not | Linked-key table + `retained_keys`; 9488 searched, 0 GitHub matches | QBT recorded 9488 omit as not reproduced; 9707 never named |

GitHub already told the planner the footer change lives in **report editor and consumption**, pause returns before the timestamp branch, and partial JSON is a **distinct** path from first open. The promoted plan kept consumption, combined the incremental UI actions, and scored first-open/incremental on format-and-presence. PR 1676 and key BCIN-9707 never entered the evidence set this generator could see.
