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
