# Finding file

Write one file immediately for every issue, blocker, excluded case, or recovered tool problem. The file must stand alone and include all details needed to resume or reproduce it. Use one action per numbered step and state expected and actual results at the failing step. Include exact UI labels, a timestamp for every attempt, known limits, and a concrete next action. For a shared cause, name every stopped case.

```markdown
# <Finding ID>: <short description>

- Kind/state: <product (suspected)|tool|blocker|excluded> / <state>
- Cases: <case IDs that encountered this finding>
- Stopped cases: <every additional case stopped by this shared cause, or none>
- Environment: <name and URL>
- Build: <build>
- Project: <project>
- Browser: <name and version>
- User env var: `<ENV_VAR>`
- Role: <role>
- URL: <full page URL>
- Object paths: <full folder/project/object paths>
- Prerequisites: <verified state and permissions>

## Steps
1. Action: <one action using exact UI labels>
   - Expected: <observable result and source>
   - Actual: <observed result at this step>
   - Evidence: <relative screenshot path or none and why>

## Attempts
- <timestamp>: <result, session freshness, and recovery attempt count>

## Limits
- <what could not be verified, or none>

## Next action
- <specific follow-up and owner>
```
