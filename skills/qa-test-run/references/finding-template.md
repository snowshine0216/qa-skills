# Finding file

Write one self-contained file as soon as each issue, blocker, excluded case, or recovered tool problem appears. Use the run root resolved in [execution rules](execution-rules.md): a separate data repository for normal production, or an explicitly injected fixture root that may be under primary output. Store issue records (including tool and automation issues) in `findings/issues/`, blockers in `findings/blockers/`, and deliberately unrun or out-of-scope cases in `findings/excluded/`. Put every additional case stopped by a shared cause in the issue file's `Stopped cases` list, with the step reached and exact resume instruction.

```markdown
# <Finding ID>: <short description>

- Kind/state: <product (suspected)|product (confirmed)|automation|tool|blocker|excluded> / <state>
- Cases: <case IDs that encountered this finding>
- Seen: <N of M actual attempts; zero attempts means 0 of 0>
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

For a never-started case, retain every intended action as `Action: not attempted`, with `Actual: not observed`, zero attempts, and the reason. Use `not run` for an exclusion; a setup blocker can be `blocked` with zero actions and attempts. Record no invented observations or screenshots.

For a partially executed case that is blocked or stopped, preserve every performed action, timestamps, observed Actual, screenshots, and actual attempt count. Mark only untouched remaining actions `Action: not attempted` and `Actual: not observed`; explain why and how to resume in Stopped cases and Next action. If an expectation already failed, retain `fail`; use `blocked` only when no expectation failure was observed and remaining work cannot continue, including deliberate exclusion of that work. Record the appropriate blocker or issue and link the Results row with that case result. Never zero existing attempts or replace observed Actual with `not observed`.

1. Action: <performed action, or not attempted — intended action only if untouched>
   - Expected: <observable result and acceptance criterion, design, or linked defect source>
   - Actual: <observed result, or not observed only if untouched>
   - Evidence: <relative screenshot path or none and why>

## Attempts
- <timestamp>: <actual attempt number, observed outcome, and session freshness; or zero attempts and reason>

Report Seen N of M: N is reproductions and M is the actual number of attempts. For the product gate M is at most three; list missing tries when fewer than three were attempted. Count performed tries only. Confirmation still requires completed 3 of 3 plus every check below.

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
