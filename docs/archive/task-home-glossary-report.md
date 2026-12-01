# Home glossary resilience report

## Changes

- Moved glossary loading into bounded optional operations with validation, safe `{ entries: [] }` fallback, retry diagnostics, and recovery.
- Cleared injected optional timeout handles both when a timeout fires and when an operation settles.
- Rejected evaluation promotion arrays and envelopes containing non-object entries.
- Preserved valid glossary state and `glossaryDraft.expected_digest` initialization.

## Verification

- RED: focused controller/app tests reported 5 expected failures and 12 existing passes.
- GREEN: `npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs` — 2 files passed, 17 tests passed.
- `git diff --check` — passed.
- The broader suite was not run, per task instruction.
