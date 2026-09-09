**Purpose:** Durable notes for release governance on library.
**Related:** [./README.md](./README.md)

## RISK-019: Ready For Validation after M2021 merges is not a closed residual list — live-check child stories, linked defects, feature-flag/waiver, and incomplete a11y rows before go/no-go.

```text
bash skills/jira-cli/scripts/jira-run.sh issue view an earlier run --raw   # status Ready For Validation; issuelinks []; M2021 RFV comment
bash skills/jira-cli/scripts/jira-run.sh issue view BCED-6961 --raw   # In Progress, parent an earlier run, fixVersions 26.09
bash skills/jira-cli/scripts/jira-run.sh issue view BCED-5201 --raw   # In Progress (frozen plan said To Do), parent an earlier run, fixVersions 26.12
confluence read 6598656040 --format markdown   # §2.4 No feature flag; §3.3.3 focus-return and contrast/DPI incomplete
# Do not treat RFV as go. Do not mutate CubeReport.
```

Evidence: Live 2026-08-19T12:27:35Z jira-cli: an earlier run Feature status Ready For Validation, issuelinks=[], parent PRD-189, fixVersions 26.09, comment by Qiong Wu 2026-08-17 'We have merged all PRs to M2021, this feature is Ready For Validation.' Child BCED-6961 Story In Progress parent an earlier run fixVersions 26.09 issuelinks=[]. Child BCED-5201 Story In Progress parent an earlier run fixVersions 26.12 issuelinks=[] (frozen QA plan said To Do). confluence read 6598656040: §2.4 'No feature flag'; §3.3.3 row 7 focus-return after Save/Cancel incomplete; row 8 Contrast/DPI incomplete. Jira labels only 26.09_Doc_Plan; no waiver field. Lane 5 Library 11.6.0900.01170 still signed in as ai-admin-5; CubeReport name unchanged; Authoring closed.
## Child BCED-5201 remains open on 26.12 (live In Progress, frozen To Do, not Done); keep in-editor object-properties out of this 26.09 validation set.

```text
bash skills/jira-cli/scripts/jira-run.sh issue view BCED-5201 --raw   # In Progress (frozen plan said To Do), parent an earlier run, fixVersions 26.12
# Do not treat To Do vs In Progress as closed. Do not open /edit. Do not mutate CubeReport.
```

Evidence: Live 2026-08-19T12:48:18Z jira-cli: BCED-5201 Story status In Progress, parent an earlier run, fixVersions [26.12], issuelinks []. Frozen QA plan said To Do. Qingling Dong comment asks to support view/edit description within Dashboard/report editor. Not Done. Lane 4 Library 11.6.0900.01170 still signed in as ai-admin-4; CubeReport name unchanged; Authoring closed.
## Library home chrome does not display Jira status, design-approval owners, productstrings PRs, or client PR numbers; master go/no-go facts must be transcribed from the plan, and open client PRs plus an empty modeling privilege list are not a waiver to start save-filter.

```text
playwright-cli --raw eval '() => [...document.querySelectorAll("body *")].filter(e => e.children.length===0 && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName) && e.offsetParent && /an earlier run|BCIN-9696|BCGM-9488|PR-6478|PR-1710|productstrings/i.test(e.textContent||"")).map(e => e.textContent.trim().slice(0,80))'
# => []  then transcribe Checks facts from the plan; do not goto Jira/GitHub; do not open a report fixture
```

Evidence: On leftover qa-an earlier run-w3 at https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app title Strategy-Default, Home aria-selected=true, Browse Folders false, .ReactVirtualized__Grid tiles present, no report editor, no Save As. Visible leaf-text scan for an earlier run|BCIN-9696|BCGM-9488|PR-6478|PR-1710|productstrings returned jiraHitCount=0. Screenshot 001-library-home.png shows Home (44) tiles only.
## an earlier run has no named product feature flag, canary threshold, post-deploy smoke, or rollback procedure; 26.10 offers are Enabled by default — do not invent rollout oracles on this null/null unit.

```text
# null/null named-flag / canary / rollback unit — do not open Library
# Do not flip a product flag, canary, or rollback control
# Do not invent a named flag, canary threshold, post-deploy smoke, or rollback procedure
# Closed oracle: none exist; listed 26.10 offers are Enabled by default (not-this-feature)
# Menu presence without a flag flip is scenario-81
# Frontend §1.2: MCE AWS/Azure VM, MEP OnPrem, MCG FedRAMP, MCE GCP/Azure 2024,
#   VMWare internal-testing, CMC 2024, MCP VM — all Enabled by default; no feature-flag row filled
# Frontend §3.10 Feature Flag is an unfilled template
# Gating is showSaveFilter / disableSaveFilter (privilege + report-kind), not a named flag
# Merged modeling PR-6478 / PR-6506: No product feature flag
# Merged productstrings PR-16752: No runtime flag
# Jira an earlier run: Fix Versions 26.10; no flag/canary/rollback fields or comments
# NOT a product flag: open-PR helper feature `save-report-filter` (maps privilege 46)
# NOT a product rollback: changeset 'failure rollback' on failed MD save
```

Evidence: Document search of frozen an earlier run evidence (qa_plan_input.md, confluence_design frontend §1.2 and §3.10, design_contracts CT15, github_diff PR-6478/6506/16752, jira_issue_an earlier run.md, coverage_brief RISK-016 / lens rollout-rollback). Frontend §1.2 marks every listed 26.10 offer Enabled by default with no feature-flag row filled. Frontend §3.10 Feature Flag is an unfilled template; gating is privilege + report-kind (showSaveFilter / disableSaveFilter). Merged modeling PR-6478 and PR-6506 record No product feature flag. Merged productstrings PR-16752 records No runtime flag. Jira an earlier run Fix Versions 26.10 has no flag/canary/rollback text. Do not treat open-PR helper name save-report-filter (privilege 46) or changeset failure rollback as a named product flag or rollback procedure. This unit did not open library.default.url and did not flip a flag. Menu presence without a flag flip is scenario-81.
