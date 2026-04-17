# Review Notes — BCIN-7289 (Phase 5a)

## Context Artifact Coverage Audit

| Artifact | Status | Coverage Contribution | Notes |
|----------|--------|----------------------|-------|
| `confluence_design_BCIN-7289.md` | Read ✓ | Primary — architecture, menu mapping, SDK API, UI differences, testing areas | Fully consumed |
| `jira_issue_BCIN-7289.md` | Read ✓ | Feature context, 33 child defects | All defects mapped |
| `jira_related_issues_BCIN-7289.md` | Read ✓ | QA relevance per child/linked issue; 5 open To Do defects | Open defects represented |
| `artifact_lookup_BCIN-7289.md` | Read ✓ | Traceability index | Verified |
| `coverage_ledger_BCIN-7289.md` | Read ✓ | 68 scenario units, 30 mandatory coverage candidates | All candidates verified against draft |

## Supporting Artifact Coverage Audit

No supporting issues configured. This section is N/A.

## Deep Research Coverage Audit

No deep research topics configured. This section is N/A.

## Coverage Preservation Audit

| Node | Prior Round | Current Round | Evidence | Disposition | Reason |
|------|------------|---------------|---------|-------------|--------|
| EndToEnd > Editor Selection and Preference Toggle | New | Present | confluence §2.2.2.1, BCIN-7603 | pass | Preference + version gate fully covered |
| EndToEnd > Blank Report Creation | New | Present | confluence §2.2.3, BCIN-7674, BCIN-7806 | pass | Two entry points covered; flash regression included |
| EndToEnd > Template-Based Report Creation | New | Present | BCIN-7667, BCIN-7730, confluence §2.2.3 | pass | No prompt and pause-mode prompt paths covered |
| EndToEnd > Report Editing | New | Present | BCIN-7733, confluence §4 | pass | Double-click and context menu paths |
| EndToEnd > Save and Save As | New | Present | confluence §4, multiple defects | pass | Core save flows covered |
| EndToEnd > Close / Discard | New | Present | BCIN-7709, BCIN-7708, BCIN-7691, confluence §4 | pass | All close variants covered |
| EndToEnd > Convert to Intelligent Cube | New | Present | BCIN-7673, confluence §4 | pass | Library-style dialog and `\n` regression |
| EndToEnd > Convert to Datamart | New | Present | BCIN-7673, confluence §4 | pass | Library-style dialog covered |
| EndToEnd > Link Drill and Report Linking | New | Present | BCIN-7680, confluence §2.2.3 | pass | Running mode + save regression |
| Core Functional Flows > Intelligent Cube Creation | New | Present | confluence §2.2.3, BCIN-7799 | pass | All subset entry points covered |
| Core Functional Flows > Python/FFSQL | New | Present | confluence §2.2.3 | pass | Create and edit paths both covered |
| Core Functional Flows > Save Operations (templates/theme) | New | Present | BCIN-7688, confluence §4 | pass | Privilege gate scenarios included |
| Core Functional Flows > Format/View Menu | New | Present | BCIN-7704, confluence §2.2.2.3 | pass | Both new and classic checked |
| Core Functional Flows > SDK API Contract | New | Present | confluence §2.2.2.2, §2.2.4.2 | pass | All 8 SDK functions represented |
| Error Handling / Recovery | New | Present | BCIN-7693, BCIN-7799, BCIN-7698, confluence §4 | pass | Mojo vs Library error split; session expiry; loading regression |
| Regression / Known Risks | New | Present | BCIN-7687, BCIN-7669, BCIN-7806, BCIN-7804, classic sweep | pass | Done defects covered; classic regression sweep |
| Compatibility | New | Present | confluence §2.2.2.1, BCIN-7803 | pass | Version gate and dual-session |
| Security | New | Present | confluence §2.2.1 | pass | Origin check covered |
| i18n | New | Present | BCIN-7722, BCIN-7721, BCIN-7720, BCIN-7674, BCIN-7719 | pass | Window titles, Object Browser, dialog buttons |
| Performance / Resilience | New | Present | BCIN-7675, BCIN-7668 | pass | Creation time baseline and loading indicator |

**Missing from Phase 4b draft — identified in Phase 5a review**:
1. `Accessibility` section — not present; no evidence in source artifacts supports any specific accessibility requirement; mark Out of Scope with reason.
2. Defect BCIN-7727 (prompt folder double-click) — present in Phase 4a but was merged into "Load Prompt Elements" in Phase 4b under Core Functional Flows without explicit priority or defect reference. Acceptable; BCIN-7727 ID must be added to scenario note.
3. Defect BCIN-7733 (double-click edit → empty native top menu) — in Phase 4b under "Edit report via double-click" but the observable verification leaf should explicitly call out "not empty" assertion. Add explicit verification.
4. `isGeneratedReport = true` scenario — in Phase 4b SDK section but missing `isGeneratedReport = false` (normal report) path verification. Add to distinguish the two paths.

## Knowledge Pack Coverage Audit

No active knowledge pack. This section is N/A.

## Cross-Section Interaction Audit

No knowledge pack interaction pairs. Manual cross-section checks:

| Interaction | Plan Representation | Assessment |
|-------------|---------------------|------------|
| Create report → prompt dialog (pause mode template) | Core Functional Flows: Template-Based Report Creation > pause mode | Present ✓ |
| Create report → version gate → classic fallback | Compatibility > Version gate | Present ✓ |
| Close with unsaved changes → confirm dialog → delete instance | EndToEnd > Close / Discard | Present ✓ |
| Link drill → running mode | EndToEnd > Link Drill | Present ✓ |
| Session expiry → error dialog → no infinite load | Error Handling: Session expiry | Present ✓ |

## Section Review Checklist

| Section | Status | Notes |
|---------|--------|-------|
| EndToEnd | ✓ Pass | All major E2E flows covered |
| Core Functional Flows | ✓ Pass | All feature-specific functional paths covered |
| Error Handling / Recovery | ✓ Pass | Mojo vs Library split; session expiry; data retrieval error |
| Regression / Known Risks | ✓ Pass | Done defects; classic regression sweep |
| Compatibility | ✓ Pass | Version gate; dual-session; older server |
| Security | ✓ Pass | Origin enforcement |
| i18n | ✓ Pass | Window titles, Object Browser (zh-CN), dialog buttons |
| Accessibility | ⚠ Missing | No evidence in source artifacts; added to Out of Scope |
| Performance / Resilience | ✓ Pass | Creation time baseline; loading indicator |
| Out of Scope / Assumptions | ⚠ Empty in current draft | Must be added in 5a refactor |

## Blocking Findings

1. **BLOCKING-01**: `Out of Scope / Assumptions` section is absent from Phase 4b draft. Required by canonical taxonomy. Must be added with at least: Accessibility (no source evidence), GitHub diff (not requested as source family), Figma mockups (not requested), dossier plugin side effects (design note only — no explicit test requirement identified).
2. **BLOCKING-02**: BCIN-7727 defect reference missing in "Load prompt elements" scenario. Must be traced to source defect.
3. **BLOCKING-03**: Phase 4b draft is missing the explicit `isVisible` command routing check for classic vs embedding window — the "isVisible condition: embedding window shows editEmbeddedReport" scenario from Phase 4a was omitted in Phase 4b grouping. Must be re-added under Core Functional Flows > Report Editing.

## Advisory Findings

1. **ADVISORY-01**: BCIN-7719 (window title updates after save) is in i18n section but is partly a functional correctness check (not only locale). Consider also referencing it from Core Functional Flows.
2. **ADVISORY-02**: `isGeneratedReport = true` → save-as path is present. Consider adding `isGeneratedReport = false` (normal case) to make the distinction explicit.
3. **ADVISORY-03**: Performance section notes "≤ 5 seconds" target — this should have a test data qualifier (Platform Analytics Project) to be reproducible.

## Rewrite Requests

| ID | Request | Disposition |
|----|---------|-------------|
| RW-01 | Add `Out of Scope / Assumptions` section with Accessibility, GitHub diff, Figma, dossier plugin scope note | rewrite_required |
| RW-02 | Add BCIN-7727 reference to "Load prompt elements" scenario | rewrite_required |
| RW-03 | Re-add `isVisible condition: embedding window shows editEmbeddedReport` under Core Functional Flows > Report Editing | rewrite_required |
| RW-04 | Add `isGeneratedReport = false` verification leaf to SDK contract section | advisory |
| RW-05 | Add "Platform Analytics Project" qualifier to performance scenario verification | advisory |
