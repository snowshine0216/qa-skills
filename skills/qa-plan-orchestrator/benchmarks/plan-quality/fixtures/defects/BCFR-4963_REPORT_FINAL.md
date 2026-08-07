# QA Risk & Defect Analysis Report: BCFR-4963

## 1. Report Header

**Feature Title:** Not provided

**Feature Key:** BCFR-4963
**Release Version:** Not provided
**Report Date:** 2026-08-07
**Report Type:** Feature defect analysis

## 2. Executive Summary

BCFR-4963 covers DDA/incremental rendering with dynamic filters, including derived-unit resolution, page and chapter switching, contextual linking, filter chains, undo/reset, and partial-result generation.

| Priority | Total | Resolved | Open |
|----------|------:|---------:|-----:|
| Highest | 2 | 2 | 0 |
| High | 9 | 9 | 0 |
| **Total** | **11** | **11** | **0** |

All reported defects are Done, but the former Highest failures BCFR-5705 and BCFR-5719 show that dynamic-filter resolution and page switching can produce incorrect elements or entirely blank results; BCFR-5742 and BCFR-5759 additionally identify initialization and relation-generation failure modes.

**Release Readiness:** **CONDITIONAL**. There are no open defects in the supplied data, but release confidence depends on targeted regression of four HIGH-risk server changes and end-to-end confirmation of the resolved defect scenarios.

## 3. Defect Breakdown by Status

| Status | Count |
|--------|------:|
| Done | 11 |

## 4. Risk Analysis by Functional Area

| Functional Area | Total | Open | High-Priority Open |
|-----------------|------:|-----:|-------------------:|
| Dynamic filter element resolution and dependency chains | 3 | 0 | 0 |
| Page/chapter switching and incremental recalculation | 3 | 0 | 0 |
| Incremental target rendering and view-status execution | 2 | 0 | 0 |
| Filter manipulation, undo, and reset | 2 | 0 | 0 |
| Contextual linking into dynamic dashboards | 1 | 0 | 0 |
| **Total** | **11** | **0** | **0** |

Area mapping:

- Dynamic filter element resolution and dependency chains: BCFR-5621, BCFR-5705, BCFR-5800.
- Page/chapter switching and incremental recalculation: BCFR-5641, BCFR-5645, BCFR-5766.
- Incremental target rendering and view-status execution: BCFR-5719, BCFR-5742.
- Filter manipulation, undo, and reset: BCFR-5759, BCFR-5794.
- Contextual linking into dynamic dashboards: BCFR-5707.

## 5. Defect Analysis by Priority

| Priority | Total | Open | Blocking keys |
|----------|------:|-----:|---------------|
| Highest | 2 | 0 | None |
| High | 9 | 0 | None |
| **Total** | **11** | **0** | **None** |

No supplied defect is open. The absence of blocking keys reflects the provided Done statuses; it does not replace regression validation of the former Highest defects BCFR-5705 and BCFR-5719.

## 6. Code Change Analysis

### Repository: mstr-kiai/server

| PR | Title | Risk | QA-relevant synthesis |
|----|-------|------|-----------------------|
| #13044 | BCFR-5641; only add status for nodes with views | HIGH | Restricts async status reservation to nodes that own views, expands incremental derived-unit population through transitive dependencies, and changes parallel-access gating. QA must detect missing node execution, stale derived data, and concurrency differences across feature-flag combinations. |
| #13065 | BCFR-5645; clean after last evaluation | MEDIUM | Introduces post-evaluation cleanup of view status and dynamic add/remove collections. The key risk is timing: premature cleanup loses pending updates, while omitted cleanup contaminates a later evaluation. |
| #13103 | BCFR-5705; DA logic refine | HIGH | Changes necessary-node caching and traversal for derived units, includes unit-condition parents, adds dependent units, and narrows non-incremental work. QA must compare incremental and full results across nested dependencies and repeated control changes. |
| #13159 | BCFR-5742; opt dynamic | HIGH | Centralizes affected-view marking across initial and per-view execution and updates graph status when no dynamic selection is processed. Incorrect marking can skip recalculation, duplicate work, or return partial results. |
| #13206 | BCFR-5800; dynamic refine | HIGH | Threads a selection-change flag through document-instance and partial-update interfaces, changes recursive dynamic-control discovery for shared instances, and excludes dynamic controls from affected views. QA must cover partial JSON equivalence, shared working sets, nested dynamic controls, and interface compatibility. |

The five PRs are sequential changes in the same server subsystem rather than independent fixes. Their combined risk is state-machine interaction: derived-unit discovery determines what is executable, affected-view logic determines what is recalculated, cleanup determines what state survives, and partial-update discovery determines what is returned to the client.

## 7. Residual Risk Assessment

There are no open defects in the supplied data. Residual risks therefore reflect regression potential in the resolved scenarios and merged code paths.

| Risk | Severity | Likelihood | Mitigation |
|------|----------|------------|------------|
| BCFR-5705 / BCFR-5800: nested dynamic-filter chains resolve stale or incomplete elements | Critical | Medium | Compare all filter and grid results after each selection against a full non-incremental execution; include three-level chains and derived-unit dependencies. |
| BCFR-5719 / BCFR-5641: page-switch target views are blank or randomly empty | Critical | Medium | Repeatedly switch pages under cold/warm shared instances and concurrent access; assert node status, returned partial keys, and visible data. |
| BCFR-5742: dynamic selection causes data-model initialization failure | High | Low | Run initial and post-manipulation execution with feature flags on/off and capture server errors, graph status, and recovery behavior. |
| BCFR-5759 / BCFR-5794: reset or undo leaves invalid relations or incorrect grid results | High | Medium | Exercise reset-all and multi-step undo/redo after chained filter selections; compare relation size and result data to a fresh equivalent state. |
| BCFR-5645 / BCFR-5766: unaffected views or chapters recalculate | High | Medium | Instrument execution counts and verify only necessary views rerun during page/chapter switching. |
| BCFR-5707: contextual-link target initializes dynamic controls with incorrect elements | High | Low | Enter target dashboards through contextual links with varied source selections and compare against direct-open expected values. |

## 8. Recommended QA Focus Areas

### P0 — Must verify

- [ ] PR #13044 (HIGH): validate nodes with and without views, transitive derived-unit dependencies, and every parallel-access flag combination during repeated page switches for BCFR-5641 (High).
- [ ] PR #13103 (HIGH): reproduce BCFR-5705 (Highest) with dynamic filters on NDE/DA; compare necessary elements and derived-unit results between incremental and full execution after each switch.
- [ ] PR #13159 (HIGH): reproduce BCFR-5742 (High) and BCFR-5719 (Highest); verify affected-view sets, graph statuses, error-free initialization, and non-empty target-page results.
- [ ] PR #13206 (HIGH): reproduce BCFR-5800 (High) with Filter A to dynamic Filter B to dynamic Filter C to Grid; validate shared-instance partial keys and final grid values after every selection.
- [ ] BCFR-5759 (High) and BCFR-5794 (High): execute selection, reset-all, multi-step undo, and redo; assert relation generation succeeds and grids match a clean-session equivalent.

### P1 — Should verify

- [ ] PR #13065 (MEDIUM): force successful, partial, failed, canceled, and retried evaluations; verify view-status and dynamic add/remove collections clear only after the final required evaluation.
- [ ] BCFR-5645 (High) and BCFR-5766 (High): collect server execution counts while switching pages and chapters; verify previous/unaffected views do not recalculate.
- [ ] BCFR-5707 (High): open targets by contextual link using empty, single, and multiple source selections; verify target dynamic ICS elements match direct-open expectations.
- [ ] BCFR-5621 (High): target a first/last-N dynamic filter from another filter and verify boundary membership after source selections and data refresh.

### P2 — Nice to have

- [ ] Run extended page/chapter switch loops with concurrent shared-instance users to detect intermittent empty-view behavior beyond the focused P0 repetitions.
- [ ] Compare performance and memory for incremental versus full execution on large derived-unit graphs to detect over-evaluation without making performance a functional release gate.

## 9. Test Environment Recommendations

- Provision server builds with the merged PR sequence #13044, #13065, #13103, #13159, and #13206 and a control build without the sequence for result comparison.
- Run the supported combinations of `DssDocumentIncrementalExecution`, dynamic-selection resolution, `BI/IncrementalExecutionAfterManipulation`, and `BI/EnableParallelExecutionOnly` relevant to page/chapter switching and incremental target rendering.
- Create a dashboard fixture with at least three pages and two chapters containing ICS, OP selectors, NDE/DA nodes, grids, derived units with transitive dependencies, and the Filter A to dynamic B to dynamic C chain.
- Include contextual links into a target dashboard, first/last-N filter settings, large relations, and recorded expected results from full non-incremental execution.
- Exercise cold and reused shared instances with at least two concurrent users, fresh and warm caches, repeated navigation, and server-side execution/status tracing.
- Use the primary supported Library/Web client versions for the target release; no browser, locale, or client-version metadata was supplied, so the release matrix owner must bind exact versions before execution.

## 10. Verification Checklist for Release

- [ ] All 11 supplied Jira defects remain Done and their original reproduction steps pass on the release candidate.
- [ ] BCFR-5705 and BCFR-5800 dynamic-filter chains return the same elements and grids as full execution.
- [ ] BCFR-5719 and BCFR-5641 page-switch loops never return blank target views.
- [ ] BCFR-5742 dynamic selections complete without data-model initialization errors.
- [ ] BCFR-5759 and BCFR-5794 reset/undo scenarios generate valid relations and correct grid results.
- [ ] BCFR-5645 and BCFR-5766 execution traces show no recalculation of unaffected views or chapters.
- [ ] BCFR-5707 contextual-link targets initialize dynamic controls with correct elements.
- [ ] BCFR-5621 first/last-N boundaries remain correct when another filter targets the dynamic filter.
- [ ] Incremental and full execution produce equivalent result data for direct and transitive derived-unit dependencies.
- [ ] Shared-instance partial JSON contains all and only required affected keys after selection changes.
- [ ] Feature-flag and parallel-access combinations complete without stale state, race symptoms, or cross-user contamination.
- [ ] Server error logs, crash dumps, and memory checks show no new failure for the tested matrix.

There are no open High/Critical defects requiring individual release-blocker checklist entries in the supplied data.

## 11. Conclusion

**CONDITIONAL GO**

All 11 supplied defects are Done, including Highest-priority BCFR-5705 and BCFR-5719, but the release should proceed only after the P0 regression matrix confirms that the four HIGH-risk server PRs preserve dynamic-filter correctness, target rendering, state cleanup, and shared-instance partial updates.

## 12. Appendix: Defect Reference List

All defects are resolved, so ordering is by priority (Highest before High) and then key. Assignee data was not provided.

| Key | Title | Priority | Status | Assignee |
|-----|-------|----------|--------|----------|
| [BCFR-5705](https://strategyagile.atlassian.net/browse/BCFR-5705) | DDA+Dynamic \| Switch page and there is a dynamic filter on NDE/DA, the filter cannot get the correct element. | Highest | Done | Not provided |
| [BCFR-5719](https://strategyagile.atlassian.net/browse/BCFR-5719) | [Incremental Render] Target page shows no data after switching pages on a dashboard with an OP selector | Highest | Done | Not provided |
| [BCFR-5621](https://strategyagile.atlassian.net/browse/BCFR-5621) | DDA+Dynamic \| Dynamic Filter is targeted by another filter, the dynamic filter cannot get the correct first/last N elements. | High | Done | Not provided |
| [BCFR-5641](https://strategyagile.atlassian.net/browse/BCFR-5641) | DDA + Dynamic \| The viz is randomly empty after switch page. | High | Done | Not provided |
| [BCFR-5645](https://strategyagile.atlassian.net/browse/BCFR-5645) | DDA + Dynamic \| When the dashboard contains ICS with dynamic default, switch page leads the previous view to recalculate unnecessarily. | High | Done | Not provided |
| [BCFR-5707](https://strategyagile.atlassian.net/browse/BCFR-5707) | DDA+Dynamic \| Contextual linking to a target dashboard gives the dynamic ICS incorrect elements. | High | Done | Not provided |
| [BCFR-5742](https://strategyagile.atlassian.net/browse/BCFR-5742) | DDA+Dynamic \| ICS selection fails while initializing the data model from the document instance. | High | Done | Not provided |
| [BCFR-5759](https://strategyagile.atlassian.net/browse/BCFR-5759) | DDA+Dynamic \| Error generating a big relation after reset all filters and undo. | High | Done | Not provided |
| [BCFR-5766](https://strategyagile.atlassian.net/browse/BCFR-5766) | DDA+Dynamic \| Switching chapters recalculates all grids when the filter panel contains a dynamic filter. | High | Done | Not provided |
| [BCFR-5794](https://strategyagile.atlassian.net/browse/BCFR-5794) | DDA+Dynamic \| Grid result is incorrect after filter-panel selections and undo. | High | Done | Not provided |
| [BCFR-5800](https://strategyagile.atlassian.net/browse/BCFR-5800) | DDA+Dynamic \| Filter A to dynamic Filter B to dynamic Filter C to Grid returns incorrect Filter C and grid results. | High | Done | Not provided |
