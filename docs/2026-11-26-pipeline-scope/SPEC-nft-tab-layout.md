# SPEC: New feature test tab layout and thinking effort (2026-11-27)

Owner asks (2026-11-27, seven items) on the scorecard's New feature test tab, with the decisions taken the same day.
Stacked on `claude/task-metrics-phase9` (records-only cost). Plan: [todo-metrics.md](todo-metrics.md) Phase 10.

## Diagnosis (items 3 and 5)

- **Cost · time · model was empty** on the page served from the primary checkout (main code). There, plan, run and author
  are still priced from the usage lanes, which hold no rows, so Spend reads `NO_SESSIONS` and every per-skill cell
  `NO_ELIGIBLE_SESSIONS`. Phase 9 (records only) fills it. On the t43 sandbox: Spend $543.16 from 11 records, AI time
  partial (2 of 11 records report it), and the per-skill table has values. **No code change. It is fixed by merging phase 9
  and running the first collect** (see the phase 9 handoff).
- **Cost by step was empty** for the same reason (no record rows on main). With phase 9 it has 11 runs. But 9 of the 11 records are
  backfills with no step trace, so $525.23 of $543.16 sits in the `(not recorded)` row.

## L1. Section order (items 1, 2, 6)

The New feature test tab renders in this order:

1. intro and headline counts (unchanged)
2. Test plan
3. Test run: the tiles only (its "New-feature defects found by AI" list moves to 10)
4. Exploration
5. Automation
6. Cost · time · model
7. Cost by step
8. By feature (L4)
9. Escapes: the tiles and the escape lists
10. **New-feature defects found by AI (n)**, its own section, where n is the list length (the same number as the headline count)

The other tabs' HTML does not change. The order is data in `fnConfig.js` (a per-tab layout), not code branches.

## L3. Cost by step note (item 5)

Cost by step stays, directly under Cost · time · model. When a `(not recorded)` row exists, one note under the table
says what it is, with its share: "(not recorded) is the cost of N records that carry no step trace: $X of $Y. Today that
is the backfilled history; runs that write a stage trace split into steps." The numbers come from the data and are never
hard-coded. If there is no such row, there is no note.

## L4. One "By feature" table (item 4)

- One section, "By feature", replaces both "By feature" and "Cost by feature → round".
- The table is today's by-feature table (/api/features: Jira columns, metrics, cost cells, AI time, models, All
  features footer), with its filters, sorting and pager.
- A row whose feature has rounds (/api/functions → `featureRounds`) gets a control in its key cell: a radio
  (`fr-pick`, no script) to show its rounds. Choosing it shows a detail row right under it, across all columns, with:
  - a facts line with the rounds-only columns: plan folders, Explore USD, TLA+ USD, PBT USD, machine time, owner minutes,
    plan gate, run gate, and "k of n priced" (unknown reads "not recorded"; a partly priced USD keeps "$X+ (k of n priced)");
  - the round bars (`measureBlocks`, `timeBlock`) as today.
- The Measure toggle and the legend sit above the table, and the round-step table fallback (`roundStepTable`) below it, once each.
- A rounds feature with no by-feature row (including the no-feature group, key null) is appended as a row with its
  key, "—" in the other cells, and its rounds.
- The old `feature-rounds` sort id is dropped. A saved URL that still carries it is ignored.
- Mobile: the detail stays readable inside the scroll box (the sticky inner wrapper, as today).

## L5. Thinking effort (item 7), end to end

- **Contract** (`lib/task-metrics/schema.mjs`, `validate.mjs`): `ATTEMPT_OPTIONAL_KEYS` gains `thinking_effort`. The
  value is a string: one effort level, or the distinct levels in first-seen order joined by `/` (for example
  `high` or `high/xhigh`). Each level matches `^[a-z]{2,10}$`. When the effort is unknown the key is absent, never null.
  Validation rejects any other value.
- **Pure reader** (`lib/task-metrics/thinkingEffort.mjs`): `thinkingEffortOf(lines)` gives a string or null.
  - Claude Code: lines with `type: "api-request"` and a string `params.effort`.
  - Codex: `type: "turn_context"` with `payload.effort`, or else `payload.collaboration_mode.settings.reasoning_effort`.
  - Bad JSON, null values and values that are not a level are skipped. Only the level is returned, never any other
    text from the line.
- **I/O**: `readSessionUsage` (ownCostIo) and `costSession` (costIo) also return `thinkingEffort`, from the main
  transcript and then the subagents, in first-seen order.
- **Writers**: every attempt a skill builds from a session it read sets `thinking_effort` when it is known. This covers
  qa-test-plan, qa-test-run, qa-test-explore, qa-wdio-author, qa-wdio-fix-jobs, defect-verify, automation-review and
  `stampedSessionsIo`. Backfilled records keep no effort. The backfill is not re-run.
- **Scorecard**: `attemptView` adds `thinkingEffort`. For each function and each skill, the distinct attempt efforts
  across the records in the filter, with coverage (k of n records). The UI shows them:
  - a "Thinking effort" stat in the Cost · time · model strip: chips plus "k of n records", or "not recorded";
  - an "Effort" column in the per-skill table;
  - the effort under the model in "Records behind this" and in the run Cost panel's attempts.
- **Not in scope**: the writers read Claude transcripts only, as they do today. The parser understands Codex lines so
  a later Codex reader can reuse it.

## Acceptance

- The unit tests below pass, and `npx vitest run skills/harness-scorecard lib/tests lib/task-metrics` has no new failures.
- The sandbox server (t43 sandbox) shows the L1 order and the L4 table, with desktop and mobile Playwright under
  `output/playwright/nft-layout/` and 0 console errors.
- No number on the page changes, apart from the new effort displays.
