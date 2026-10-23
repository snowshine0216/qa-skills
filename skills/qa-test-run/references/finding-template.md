# Finding file

Write one self-contained file as soon as each issue, blocker, excluded case, or recovered tool problem appears. Store issue records (including tool and automation issues) in `findings/issues/`, blockers in `findings/blockers/`, and deliberately unrun or out-of-scope cases in `findings/excluded/`. Put every additional case stopped by a shared cause in the issue file's `Stopped cases` list, with the step reached and exact resume instruction.

```markdown
# <Finding ID>: <short description>

- Kind/state: <product (suspected)|product (confirmed)|automation|tool|blocker|excluded> / <state>
- Cases: <case IDs that encountered this finding>
- Seen: <N of M observations or attempts; M is 3 only for a product reproduction gate>
- Stopped cases: <case ID, step reached, and exact resume instruction for each; or none>

## Where

- Environment: <name and URL>
- Build: <build>
- Project: <project>
- Browser: <name and version>
- User env var: `<ENV_VAR>`
- Role: <role>
- URL: <full page URL>
- Object paths: <full folder, project, and object paths>

## Before you start

- Plan: <approved plan path and relevant case>
- Objects: <full paths reopened and matched to the plan, or exact gap>
- Permissions: <role/right checked against the plan and result>
- Other prerequisites: <verified data, setup, and state>

## Steps
For an excluded case, list every intended action from the plan and label each `Action: not attempted`. Record `Actual: not observed`; do not invent observations or screenshots. Its attempt count is `0` and the exclusion reason is explicit.

1. Action: <not attempted — intended action, for an excluded case; otherwise the observed action>
   - Expected: <observable result and acceptance criterion, design, or linked defect source>
   - Actual: <not observed for excluded cases; otherwise the observed result>
   - Evidence: <relative screenshot path or none and why>

## Attempts
- <timestamp>: <observed result and attempt N of M, or state that no product attempt was made>

## Reproduction gate checklist (product issues)

- 3 of 3 tries, including the fresh-session sign-out/in and hard reload: <yes/no; link each attempt>
- Setup ruled out: objects reopened and matched to the plan, and user rights checked: <yes/no; evidence>
- Expected result traced to an acceptance criterion, design, or linked defect: <yes/no; source>
- Jira-ready record complete: <yes/no; list any missing fields>
- Control case: <passing neighboring case and result, or none exists>
- Gate result: <product (confirmed) only when all four checks are yes; otherwise product (suspected)>

For this product gate only, make at most three tries. One must be a fresh session: sign out, sign back in, and hard reload the page. Mark that attempt in Attempts.

## Limits
- <what could not be verified, or none>

## Next action
- <specific missing check, follow-up, and owner; suspected issues remain out of Defect candidates>
```

For suspected issues, state each unmet check and its limit in the record and the Findings row, then give the next action. Blocked and excluded records do not use a product gate checklist. Keep human Verdict, Reason, and Jira cells blank until a person decides.
