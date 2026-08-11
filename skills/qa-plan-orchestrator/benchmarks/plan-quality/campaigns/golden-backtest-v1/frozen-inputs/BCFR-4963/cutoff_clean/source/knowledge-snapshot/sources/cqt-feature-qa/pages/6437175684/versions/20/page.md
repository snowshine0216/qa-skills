# Feature Overview

| | |
| --- | --- |
| **Feature** | BCFR-3565 — Enhance dashboard incremental rendering to further improve performance |
| **Release** | 26.08 |
| **QA Owner** | Lingping Zhu |
| **SE Design - Backend** | |
| **SE Design - Frontend** | N/A |
| **UX Design** | N/A |

# Background

This feature exists to solve a specific customer problem: **Nuqleous dashboards take too long to load.** The dashboards that suffer most are those built with **DDA and dynamic selections**.

The feature is to improve dashboard rendering performance for those dashboards, with **Incremental Dashboard Rendering** setting enabled.

Beyond the initial load, incremental rendering is now also supported **after most manipulations in consumption mode** — switch page, change filter, re-prompt, selector changes, drill and so on — so the same responsiveness applies while the user is interacting with the dashboard, not only when they open it.

# Test Coverage

## End-to-end testing

Key user journeys covered:

- **Dashboard consumption** — initial run, switch page (nav bar / contextual link / navigation control / keyboard), change filter (filter panel, view filter, Keep Only / Exclude, clear), re-prompt, selectors (attribute element, metric, object/parameter, ICS, cascading), drill, sort, panel-stack switching, Info Windows, Show Data, transactions.
- **Dashboard authoring** — out of scope. Tested basic user journey to ensure no regression introduced, including enter/exit edit mode, seamless edit, add/edit pages, datasets, visualizations, panel stacks, text fields, filters; undo / redo across all of the above.
- **Customer scenarios** — Nuqleous typical dashboards plus internally rebuilt equivalents, and National Instruments pre-built-instance embedding (REST pause-mode + iFrame v2).
- **Cross-functions** — live-connect and in-memory datasets, large dashboards (100k+ rows, 8 pages / ~70 visualizations), progressive-render UX (loading toast, progress %, not-ready state), stability and memory under sustained manipulation, mobile (Android) and embedding.

## Component testing

- **Dashboard functionality test** — BCFR-3201
- **Stability test** — Dashboard stability test to ensure no iserver crash is introduced by this feature.
- **ABA automation** — **Full regression test** on dashboard rendering and manipulations to ensure no regression/no data mismatch is introduced.

# QA Summary

**Overall Result: Low pass**

Highest- and High-priority defect are closed. However, the feature carries materially more residual risk than its defect-closure numbers suggest, for the reasons detailed in **Risk Analysis** below. QA's recommendation is to **ship with the flag off by default and enable per customer after validation**, rather than to enable it broadly at GA.

**E2E Testing & Functionality: Low pass**

Key user flows validated include:

- Dashboard consumption — initial run, switch page (navigation bar, contextual link, navigation control, keyboard), change filter (filter panel, view filter, Keep Only / Exclude, clear), re-prompt, selectors (attribute element, metric, object / parameter, ICS, cascading), drill, sort, panel-stack switching, Info Windows, Show Data and transactions.
- Incremental re-render after manipulation — verified that only the affected visualizations re-render and that unaffected ones are left untouched, using a per-manipulation re-rendered-vs-unchanged comparison.
- Customer scenarios — Nuqleous typical dashboards, internally rebuilt equivalents, and the National Instruments pre-built-instance embedding workflow.

**Data Correctness: Fail **

- BCFR-5613 Defect closed with a mitigation plan from product team.

**Performance: Pass**

- Nuqleous dashboards — the primary target of the feature — improved substantially, up to 61% faster.
- Filter and selector manipulations are 49–58% faster on 26.08 than on 26.07.
- No performance improvement on some dashboards - dashboard with only in memory datasets or dashboards without dynamic selection.
- Enabling incremental rendering costs approximately +1.9 GB peak memory on heavy dashboards, tracked in BCFR-5814 .

**Stability: Pass**

- Intelligence Server ran 47 hours with 0 restarts under sustained manipulation.
- 8 crash-class defects found during the testing, including three distinct I-Server crash signatures, are fixed and verified.

**Upgrade & Compatibility: Low pass**

- The behaviour is gated by a deployment flag and by a per-dashboard "Enable incremental dashboard rendering" setting.
- Dashboards without the setting execute on the existing path with no behaviour change after upgrade.
- Dashboard with incremental rendering setting enabled might have some data different compared with previous version( BCFR-5814 ).

**Internationalization: N/A**

- The feature changes execution and render timing rather than rendered content, so existing locale behaviour is inherited. No dedicated cases were run.

**Security: N/A**

- The feature does not change the ACL or data-visibility path, so existing behaviour is inherited. No dedicated cases were run.

**Accessibility: N/A**

- Keyboard navigation and screen-reader behaviour are unchanged from existing dashboard consumption. No dedicated cases were run.

# Risk Analysis

This section is the important part of this summary. The defect table below looks healthy — 0 open High or Highest, 90% closed — but that reading understates the real exposure. The risks below are ordered by QA's judgement of residual severity.

The reason this feature warrants a risk section at all is its scope: it changes **how every dashboard executes and renders**, not how one new capability behaves. A regression here is not confined to dashboards that opt into a new feature — it can reach any dashboard, which is why the risks below are weighted more heavily than the defect counts alone would suggest.

## Risk register

| ID | Risk | Likelihood | Impact | Evidence |
| --- | --- | --- | --- | --- |
| **R1** | **Test-driven feature — no adequate risk assessment during development** | High | High | Quality was driven almost entirely from the QA side rather than from design-time risk analysis. The consequence is visible in the defect volume: **126 defects on a single feature**, 87 of them High or Highest. The direct implication is that the defect population reflects **what QA thought to test**, not the full behaviour space — risks outside QA's test knowledge may simply never have been probed |
| **R2** | **High density of random / intermittent defects — residual randomness almost certainly remains** | High | High | **16 defects closed Not Reproducible, 9 of them High or Highest**; 11 more carry `[Random]` / "sometimes" / "rapidly" in the title. In a feature whose failure modes are dominated by timing and race conditions, "cannot reproduce" is not evidence of absence. Even after exhaustive testing, intermittent defects that surface only under specific timing, or load are expected to reach the field |
| **R3** | **ABA coverage is stale — the puKeys fixes were never re-validated by ABA** | High | High | The ABA round with the flag ON ( BCFR-5646 ) ran **early** in the cycle. Afterwards, the puKeys defect family was patched repeatedly — **11 incremental-render defects touching puKeys were filed between 07-18 and 07-31** (BCED-6421, BCED-6423, BCFR-5709, BCFR-5740, BCFR-5753, BCFR-5762, BCFR-5780, BCED-6563, BCED-6599, BCED-6607, BCFR-5852) — and those fixes **introduced random data inconsistency**, captured as BCFR-5840 "*[Random] Data mismatch sometimes*" (closed **Will Not Fix**). **No new ABA round has been run since that issue was fixed.** |
| **R4** | **Crash surface was characterised very late** | Low | **Very High** | 8 crash-class defects, 6 at Highest, including three distinct I-Server crash signatures (`CDSSXTabIndices::CFastItem`, `CDSSGlobalXTabHeader::GetBaseRow`, `CDSSTemplateUnit::IterateMetadataDependents`). Almost all were filed inside a two-week window at the end of the cycle. |
| **R5** | **The performance premise is only partly delivered** | Medium | Medium | The feature exists to improve performance. It clearly does on the Nuqleous shape (+61%), but there is no performance improvement on some dashboards, and BCFR-5814 measures **+1.9 GB peak memory** on heavy dashboards. Enabling it broadly might make some customers' dashboards worse |
| **R6** | **Issues depend on the combination of dashboard setting, dashboard content and manipulation — with no fixed pattern** | High | High | Across the cycle, different combinations of dashboard setting, dashboard content and manipulation produced a wide variety of different issues, and no stable pattern ever emerged. The same manipulation produced completely different failures on different dashboards: changing a filter alone produced a blank dashboard (BCED-6423), a visualization stuck on the loading animation (BCFR-5782), a negative loading percentage (BCED-6587), a dashboard that never finishes loading (BCED-6637), blank NLG (BCED-6664), an unresolved dynamic-text macro (BCED-6668) and other filters' selections being cleared (BCED-6607). Conversely, the same symptom was reached through completely different manipulations: a blank visualization occurred after change filter, drill / sort (BCED-6563), panel switch (BCED-6562), switch page (BCFR-5652), undo (BCFR-5780), selector change (BCFR-5852) and entering authoring mode (BCED-6564). Many defects are specific to one content type — Modern Grid (BCFR-5813), Google Map (BCFR-5753), Panel Stack (BCFR-5650), Microchart (BCFR-5728), Key Driver / Forecast / Trend Line (BCFR-5589), NLG, transactions (BCFR-5715) — or to one dashboard setting: BCFR-5623 only reproduces with the "Load all chapters and pages" execution mode, BCED-6402 shows page switch not entering the incremental workflow on one particular dashboard, and BCFR-5814 is titled "[Environment/Dashboard specific]" outright. The consequence is that **passing one combination does not predict any other combination**. What was tested is a sample of a combinatorial space rather than a representative cross-section of it, so coverage cannot be extrapolated from the combinations that passed, and the number of untested setting &times; content &times; manipulation combinations that could still hold an issue is effectively unbounded |

# Defects

**126 defects** were filed against BCFR-3565 (as of 2026-08-03). **114 are closed; 12 defects remain open.**

## By priority

| Priority | Total | Open |
| --- | --- | --- |
| Highest | 16 | 0 |
| High | 71 | 0 |
| Low | 37 | 12 |
| Lowest | 2 | 0 |
| **Total** | **126** | **12** |

## Highest-priority defects

| Defect | Summary | Status / Resolution |
| --- | --- | --- |
| BCFR-5613 | Data mismatch occurs | Done / Done |
| BCFR-5677 | Selector change throws "Cannot read properties of null" | Done / Done |
| BCED-6422 | Selectors stay interactive during the loading toast, allowing a mid-render change | Done / Done |
| BCED-6423 | Dashboard goes completely blank after changing filter | Done / Done |
| BCED-6430 | Target page never renders after switching page | Done / Duplicate |
| BCFR-5697 | I-Server crashes on a Nuqleous dashboard | Done / Done |
| BCFR-5698 | MSTRSvr2_64 crash in `CDSSGlobalXTabHeader::GetBaseRow` | Done / Done |
| BCFR-5748 | Dashboard fails to execute on open — "Document execution fails" | Done / Duplicate |
| BCFR-5751 | Page empty after clear filter panel and apply (gone with flag off) | Done / Not Reproducible |
| BCFR-5782 | Visualization stuck on the loading animation after applying a filter | Done / Done |
| BCFR-5787 | Nuqleous dashboard fails to open — "(Index out of range)" | Done / Done |
| BCFR-5813 | I-Server crash when part of the Modern Grid is re-calculated | Done / Done |
| BCFR-5818 | I-Server crash in Local MCP | Done / Done |
| BCFR-5823 | I-Server crashes in build 11.6.0800.0146 | Done / Duplicate |
| BCFR-5824 | MSTRSvr2_64 crash in `CDSSTemplateUnit::IterateMetadataDependents` | Done / Duplicate |
| BCFR-5827 | Embedding for the NI workflow does not work | Done / Done |

## Open defects

| Defect | Summary | Status |
| --- | --- | --- |
| BCED-6517 | Logout is unresponsive while a dashboard is initializing | To Do |
| BCED-6520 | Text field shows an incorrect loading animation | To Do |
| BCED-6571 | A selector renders blank with no loading animation during re-render | To Do |
| BCED-6572 | Top-right visualization renders blank with no loading animation | To Do |
| BCED-6627 | No rendering icon on a partially updated visualization after drill | To Do |
| BCED-6636 | Dashboard is blank after changing a filter | To Do |
| BCED-6651 | Text stays at not-ready status after switch page | To Do |
| BCED-6655 | Sends a request to update page data after drilling within a grid | To Do |
| BCED-6710 | A dashboard hangs at 91% loading progress | To Do |
| BCED-6727 | Report element-list parameter option is mismatched | To Do |
| BCFR-5814 | Enabling incremental rendering increases peak memory (+1.9 GB, environment/dashboard specific) | In Progress |
| BCFR-5857 | Outline-mode expand/collapse state is not kept while doing manipulations | To Do |

# Automation Status

**In progress **

| Item | Owner | Status |
| --- | --- | --- |
| BCFR-3564 — Test / Automation, I-Server, Enhanced Incremental Rendering | Bingjie Zhu | **In Progress** |

# Known Issues & Limitations

- **Authoring-mode workflows are de-scoped** for this release.
- **Data Correctness ** —
- **Performance on specific dashboards** — ; memory overhead tracked in BCFR-5814 .