# Test baseline before Milestone 1 (Task 1)

Taken 2026-11-14 on branch `worktree-sprightly-jumping-barto` at `0c4e4af5a` (HEAD plus docs only),
after a fresh `npm ci`, with `npx vitest run --reporter=json`.

| Files | Tests | Passed | Failed | Skipped |
|---|---|---|---|---|
| 3,581 | 15,395 | 15,383 | **3** | 9 |

## Red at HEAD (not caused by this work)

| File | Failing test | Cause |
|---|---|---|
| `lib/qa-plans/tests/skillBudget.test.mjs` | "qa-test-run execution skill … routes detail to three references" | `skills/qa-test-run/SKILL.md` links 4 references; the test expects 3. Reproduced alone. Out of scope. |
| `skills/qa-progress/scripts/test/dashboard/sync/compact-bar.test.mjs` | 1 test | qa-progress; deleted by Task 2 |
| `skills/qa-progress/scripts/test/history/capture.test.mjs` | 1 test | qa-progress; deleted by Task 2 |

Checkpoint rule: after each phase, `npm test` may fail only in files listed here (or none).
