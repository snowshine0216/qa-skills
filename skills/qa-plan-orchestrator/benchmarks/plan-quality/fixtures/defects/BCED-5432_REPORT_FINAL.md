# QA Risk & Defect Analysis Report

## 1. Report Header

**Feature Title:** Not provided in source facts

**Feature Key:** BCED-5432

**Release Version:** Not provided in source facts

**Report Date:** 2026-08-07

## 2. Executive Summary

BCED-5432 covers Change Journal comment capture and transaction recording across Save and Save As workflows for dashboards, documents, bots, reports, Hyper Cards, Auto Data Collection (ADC), Agent, Workstation, and Webstation.

| Priority | Total | Resolved | Open |
|----------|------:|---------:|-----:|
| Highest | 1 | 1 | 0 |
| High | 7 | 7 | 0 |
| Low | 5 | 3 | 2 |
| **Total** | **13** | **11** | **2** |

The recorded Highest and High defects are Done, but `BCED-6338` remains To Do for Workstation dashboard Save As after the local opt-out is selected, and `BCED-6536` remains To Do for cross-object DRC feedback. The open `BCED-6338` path is adjacent to HIGH-risk PRs #9833 and #23825, which change the local comment-enablement decision used by Save and Save As.

**Release Readiness Verdict: CONDITIONAL** - release can proceed only after the local opt-out/required-comment matrix and the remaining DRC expectations are explicitly validated and dispositioned.

## 3. Defect Breakdown by Status

| Status | Count |
|--------|------:|
| Done | 11 |
| To Do | 2 |
| **Total** | **13** |

## 4. Risk Analysis by Functional Area

| Functional Area | Total | Open | High-Priority Open |
|-----------------|------:|-----:|-------------------:|
| ADC and Agent Change Journal recording | 4 | 0 | 0 |
| Save / Save-As comment invocation and local opt-out | 3 | 1 | 0 |
| Prompted and specialized content save workflows | 3 | 0 | 0 |
| Save-As dialog layout and visual styling | 2 | 0 | 0 |
| Cross-object Change Journal DRC requirements | 1 | 1 | 0 |
| **Total** | **13** | **2** | **0** |

The main active hotspot is Save / Save-As comment invocation: `BCED-6338` is open while #9833 and #23825 alter whether local browser state suppresses the comment dialog. ADC and Agent recording has no open defect but remains a regression-sensitive integration area because #508 adds `DatasetContainer` to Workstation allowlists and the resolved history includes missing or duplicate records (`ACIT-6976`, `ACIT-7013`, `BCDS-3853`, `CGWS-7870`).

## 5. Defect Analysis by Priority

| Priority | Total | Open | Blocking keys |
|----------|------:|-----:|---------------|
| Highest | 1 | 0 | None |
| High | 7 | 0 | None |
| Low | 5 | 2 | None; open Low keys are `BCED-6338`, `BCED-6536` |
| **Total** | **13** | **2** | **No open High/Critical defects** |

No open High or Critical defect is present in the supplied data. `BCED-6338` and `BCED-6536` are both Low-priority To Do items, so they are conditional follow-ups rather than severity-based release blockers.

## 6. Code Change Analysis

### mstr-kiai/web-dossier

- **PR #23899 - MEDIUM:** Consolidates four comment-enablement methods on supported VI app instances and adds browser-local enablement to AI Data Collection mode. QA must verify that global enablement, required comments, local opt-out, and ADC authoring expose the same contract without changing existing object modes.
- **PR #23798 - MEDIUM:** Adjusts Library authoring Save As spacing for the user-comment group and incremental-fetch control, and sets the comment-dialog title background to white. This is adjacent to resolved layout defects `BCED-6318` and `BCED-6319`; test clipped navigation, Create Folder placement, responsive sizing, and the title treatment together.
- **PR #23825 - HIGH:** Separates server-level enablement from browser-local enablement, reads the opt-out through safe local storage, and routes report and RWD direct-save paths through the local decision. This directly intersects open `BCED-6338`; required comments must override the local suppression state without breaking optional-comment saves.

### mstr-kiai/mojojs

- **PR #9833 - HIGH:** Changes Save As dialog invocation from global `isUserCommentsEnabled` to browser-local `isUserCommentsEnabledLocally`. This is the central decision point for open `BCED-6338`; verify dialog presence and save callback execution across optional, required, opted-out, and storage-unavailable states.
- **PR #9816 - MEDIUM:** Emits incremental-fetch visibility changes from ObjectBrowser and toggles `has-inc-fetch` on SaveAsEditor so CSS can reserve space. QA must test the event lifecycle and layout transitions while fetch visibility changes, especially with a comment group and page navigation present.
- **PR #9837 - MEDIUM:** Destroys UserCommentDialog on both save and cancel close paths. Repeated Save/Save As cycles must not leak handlers or DOM, and destruction must not prevent later dialogs from opening with fresh comment and opt-out state.

### mstr-kiai/workstation-history

- **PR #508 - HIGH:** Adds `DatasetContainer` to two Workstation integration allowlists, enabling ADC Change Journal behavior. The change is small but governs feature availability at an object-type boundary; test ADC property history and one-and-only-one transaction record on both configured integration paths.

The PR risk levels are differentiated by behavior: #9833, #23825, and #508 are HIGH because they control dialog gating or object eligibility; #23899, #23798, #9816, and #9837 are MEDIUM because they refine contracts, layout, events, or lifecycle within already enabled flows.

## 7. Residual Risk Assessment

| Risk | Severity | Likelihood | Mitigation |
|------|----------|------------|------------|
| `BCED-6338`: Workstation dashboard Save As cannot collect a comment after "Don't ask me again" is selected | Low | Medium | Run the required/optional comment matrix with local opt-out set, then clear and retain storage across restarts; record product disposition before release. |
| `BCED-6536`: cross-object DRC feedback remains To Do | Low | Medium | Execute the agreed comment-dialog expectations for dashboard, document, bot, and report and obtain DRC disposition for any mismatch. |
| #9833 / #23825 local-enablement split suppresses or forces the dialog on the wrong save path | High | Medium | Cross-test Save and Save As under server off, optional, required, local opt-out, unavailable storage, and fresh browser profiles. |
| #508 ADC allowlist integration creates missing or duplicate journal records | High | Low | Save ADC once with a comment and inspect both the object property history and server transaction count for exactly one complete record. |
| #9816 / #23798 incremental-fetch layout obscures comment or navigation controls | Medium | Medium | Exercise fetch visible/hidden transitions at constrained heights and widths with long comments and multi-page object browsing. |

## 8. Recommended QA Focus Areas

### P0 - Must verify

- [ ] **PR #9833 (HIGH) / PR #23825 (HIGH), Save and Save As local-enablement matrix:** verify server comments off, optional, required, local opt-out set/unset, storage unavailable, new save, overwrite, and Save As for report, document, dashboard, and bot. Escalation note: `BCED-6338` is Low priority; this P0 is driven by two HIGH-risk PRs on the same decision path, not by the defect's open status alone.

### P1 - Should verify

- [ ] **PR #23899 (MEDIUM), shared VI/ADC contract:** compare global, local, required, and disable operations in standard authoring and AI Data Collection mode; confirm each caller sees the intended enablement value.
- [ ] **PR #9816 (MEDIUM) / PR #23798 (MEDIUM), Save As layout:** toggle incremental-fetch visibility with comment input, page navigation, and Create Folder controls at constrained viewport sizes; confirm no clipping or overlap.
- [ ] **PR #9837 (MEDIUM), dialog lifecycle:** repeat save, cancel, reopen, and switch-object cycles and verify a fresh dialog instance, one callback, and no retained comment or opt-out state.
- [ ] **PR #508 (HIGH), ADC integration:** verify ADC comment entry, property-dialog journal visibility, and exactly one server transaction; this is P1 rather than P0 because all supplied ADC/Agent defects are Done and no adjacent open defect is recorded.

### P2 - Nice to have

- [ ] **BCED-6338 (Low):** reproduce Workstation dashboard Save As after selecting "Don't ask me again" and document whether required comments correctly override the local choice.
- [ ] **BCED-6536 (Low):** compare dashboard, document, bot, and report dialog behavior with the outstanding DRC feedback and capture the final UX disposition.
- [ ] **BCED-6319 (Low, Done):** visually confirm the User Comment Dialog title background remains aligned with the approved design in normal and high-contrast display modes.

## 9. Test Environment Recommendations

- Configure Change Journal in three modes: disabled, enabled with optional comments, and enabled with required comments. Maintain separate clean and opted-out browser profiles so the **Save / Save-As comment invocation and local opt-out** area can be tested without state leakage.
- Cover Library/Web authoring plus Workstation and Webstation. Include dashboard, document, bot, standard report, prompted report, Hyper Card, FFSQL report, Python report, ADC, and Agent fixtures represented by the defect set.
- Provide object-browser fixtures with incremental fetch both visible and hidden, multiple pages of folders, and Create Folder available to exercise the **Save-As dialog layout and visual styling** area.
- Use the latest supported browser in a normal profile, a storage-restricted profile, and a fresh profile. Repeat Workstation tests across application restart to verify local suppression persistence.
- Enable access to Change Journal property/history views and server transaction records so missing comments, duplicate transactions, and one-record expectations can be checked independently of the UI.

## 10. Verification Checklist for Release

- [ ] Confirm the supplied dataset has no open High/Critical defect requiring a severity-based release hold.
- [ ] Pass the #9833/#23825 Save and Save As matrix for global off, optional, required, local opt-out, and unavailable local storage.
- [ ] Verify `BCED-6338` behavior and record an explicit accepted-deferral or fix disposition for the open Low-priority Workstation case.
- [ ] Verify `BCED-6536` scenarios and record DRC acceptance for dashboard, document, bot, and report behavior.
- [ ] Confirm prompted report, Hyper Card, FFSQL report, and Python report save flows match their intended comment-dialog behavior.
- [ ] Confirm ADC and Agent saves create exactly one journal transaction with the expected comment and expose it in the relevant property/history UI.
- [ ] Confirm Save As comment, incremental-fetch, page-navigation, Create Folder, and action controls remain visible without overlap at constrained sizes.
- [ ] Repeat comment dialog save/cancel/reopen cycles and confirm no duplicate callback, stale input, or orphaned dialog remains.

## 11. Conclusion

**CONDITIONAL GO** - all supplied Highest and High defects are Done, but release acceptance depends on explicit validation and disposition of open `BCED-6338` and `BCED-6536`, plus successful regression of the HIGH-risk local-enablement changes in #9833 and #23825.

## 12. Appendix: Defect Reference List

| Key | Title | Priority | Status | Assignee |
|-----|-------|----------|--------|----------|
| [BCED-6338](https://strategyagile.atlassian.net/browse/BCED-6338) | Workstation dashboard Save As has no comment path after "Don't ask me again" | Low | To Do | Not provided |
| [BCED-6536](https://strategyagile.atlassian.net/browse/BCED-6536) | DRC feedback for Change Journal comments before saving dashboard, document, bot, and report | Low | To Do | Not provided |
| [BCED-6336](https://strategyagile.atlassian.net/browse/BCED-6336) | Prompted report Save shows no comment dialog | Highest | Done | Not provided |
| [ACIT-6976](https://strategyagile.atlassian.net/browse/ACIT-6976) | ADC Save shows no Change Journal comment dialog | High | Done | Not provided |
| [ACIT-7013](https://strategyagile.atlassian.net/browse/ACIT-7013) | Agent Save creates duplicate transaction records | High | Done | Not provided |
| [BCED-6318](https://strategyagile.atlassian.net/browse/BCED-6318) | Save As page navigation is clipped when a Change Journal comment is present | High | Done | Not provided |
| [BCED-6337](https://strategyagile.atlassian.net/browse/BCED-6337) | Hyper Card Save shows no comment dialog | High | Done | Not provided |
| [BCSM-7435](https://strategyagile.atlassian.net/browse/BCSM-7435) | FFSQL and Python Report Save As show no comment section | High | Done | Not provided |
| [CGWS-7870](https://strategyagile.atlassian.net/browse/CGWS-7870) | ADC Change Journal entry is missing from the property dialog on Workstation/Webstation | High | Done | Not provided |
| [CGWS-8059](https://strategyagile.atlassian.net/browse/CGWS-8059) | Workstation Save/Save As shows no comment dialog when Change Journal is required | High | Done | Not provided |
| [BCDS-3853](https://strategyagile.atlassian.net/browse/BCDS-3853) | Agent Save stores two IServer records | Low | Done | Not provided |
| [BCED-6319](https://strategyagile.atlassian.net/browse/BCED-6319) | User Comment Dialog title background differs from UX design | Low | Done | Not provided |
| [BCED-6352](https://strategyagile.atlassian.net/browse/BCED-6352) | Limit "Don't show me again" to the Save workflow only | Low | Done | Not provided |
