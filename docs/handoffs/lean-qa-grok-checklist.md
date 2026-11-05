# Lean QA Grok handoff checklist

Status: **pending human verification**. No Grok check or pilot has passed in this build.

After confirming the build PR has merged, update the chosen qa-skills source checkout and use its `bots/` sources. The primary checkout is `/Users/xuyin/Documents/Repository/qa-skills`; preserve any local changes when updating it. Store plans under `output/qa-test-plan/<FEATURE>/` and runs under `output/qa-test-run/<FEATURE>/runs/<RUN_ID>/` in that checkout. Keep all checks in an explicit synthetic test folder. Do not point the bot at a real feature or issue.

The reviewed integration sources remain available at `/Users/xuyin/.codex/worktrees/e05d/qa-skills/bots/` for checking the build before the main checkout is updated.

| Check | Expected observation | Evidence to report | Status |
| --- | --- | --- | --- |
| Point QA-Plan Bot at `bots/qa-plan-bot.md` with a synthetic feature | It names only `qa-test-plan`, writes a skeleton, then waits until a person sets `Status: skeleton-approved` before detail | Bot reply and synthetic plan status before/after | Pending |
| Point QA-Test Bot at `bots/qa-test-bot.md` with a closed plan | It names only `qa-test-run` and refuses unless the shared reader sees `Status: approved` | Bot refusal and closed plan status | Pending |
| Approve the synthetic plan and dispatch QA-Test | It starts one run, leaves the approved plan unchanged, and records the active `code-engine status` as Runner | Run header and plan diff | Pending |
| Point QA-Automation-Author Bot at a closed/unapproved row, then an approved actionable row | It refuses the closed row; on approval it uses `qa-wdio-author`, validates the real author input, and writes only the resulting Spec path | Refusal, approved row, and before/after table | Pending |
| Point Jira Bot at closed, non-real, and already-keyed rows | It creates nothing; only a human `Verdict: real` row with blank Jira is eligible | Bot reply and unchanged synthetic results | Pending |
| Point Orchestrator at synthetic gates | It dispatches approved-plan → QA-Test, actionable approved rows → Author, actionable real rows → Jira; it skips nonblank Jira/Spec and doesn't loop on active, paused, or unchanged completed plans | Dispatch transcript and synthetic table | Pending |
| Check QA-Automation-Fix Bot | It names only `qa-wdio-fix-jobs` and retains its existing approval behavior | Bot reply | Pending |
| Exercise `code-engine status`, `code-engine on`, `code-engine use cursor`, and `code-engine off` for a bot following its source | The reported engine changes as requested; `use cursor` works after `cursor-agent login`; a QA-Test run header records the status | Command/result transcript and synthetic run header | Pending |

Keep actual pilot #1092, hold #1093, and deletion #1094 as separate work. Report observed behavior and evidence before changing any Grok setup text.
