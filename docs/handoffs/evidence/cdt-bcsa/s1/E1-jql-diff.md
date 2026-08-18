# E1 — Live vs sealed source JQL

Captured after Stage 1 A1–A3 on `codex/customer-defect-triage-bcsa-live-s1`.
Parent re-ran:

```bash
npx vitest run \
  skills/customer-defect-triage/scripts/test/jira-source-contract.test.mjs \
  skills/customer-defect-triage/scripts/test/jira-source.test.mjs \
  skills/customer-defect-triage/scripts/test/source-policy.test.mjs \
  skills/customer-defect-triage/scripts/test/operations/ingest.test.mjs \
  skills/customer-defect-triage/scripts/test/source-scope.test.mjs
```

Result: 5 files, 67 tests, exit 0.

`config/jira-source.json` is still the sealed five. `requireExactSourceScope` still throws
`Source scope must be exactly BCFR,BCED,BCDA,BCVE,BCIN`. Live ingest uses
`requireAllowedSourceScope` (five **or** `…,BCSA`). `BCEN`, `BHDE`, and `BCXX` stay rejected.

## Sealed five (committed config)

```
issuetype = "Defect" AND statusCategory != Done AND "cf[10355]" IS NOT EMPTY AND project IN (BCFR, BCED, BCDA, BCVE, BCIN) AND ("cf[10126]" = "Yes" OR "cf[10422]" = "Unscheduled" OR "cf[10422]" IS EMPTY) ORDER BY updated ASC, key ASC
```

## Live six (same config, `projects` overridden with `LIVE_SOURCE_PROJECTS`)

```
issuetype = "Defect" AND statusCategory != Done AND "cf[10355]" IS NOT EMPTY AND project IN (BCFR, BCED, BCDA, BCVE, BCIN, BCSA) AND ("cf[10126]" = "Yes" OR "cf[10422]" = "Unscheduled" OR "cf[10422]" IS EMPTY) ORDER BY updated ASC, key ASC
```

The only scope delta is `BCSA` once in the `project IN (…)` clause.
