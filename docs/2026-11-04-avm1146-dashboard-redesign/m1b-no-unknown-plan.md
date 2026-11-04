# AVM1146 M1b — every RTT day has a date, and no "Unknown gap" / "Unavailable"

Date: 2026-11-04 · Base: `claude/avm1146-m1-real-data` @ `063eada27` (M1, unmerged) · Parent plan: [`plan.md`](plan.md) §3, §7

## 1. Goal

On the 2026-10-22 → 11-04 view of the live data, no card or day shows **"Unknown gap"** or **"Unavailable"**.
- Every RTT record has a date.
- Every RTT day has a known status.
- An area with no installed source shows one line, "Not set up · <action>", instead of a grid of unknowns (D3).

Numbers must not move: RTT stays at 23 passes for 10-22 → 11-04 and 24 for 10-20 → 11-04, on the same Shanghai days (plan §7).

## 2. Why they show today (measured on WAL-consistent copies, M1 code)

| Where | Word on screen | Cause (code) |
| --- | --- | --- |
| RTT, every day | "Unknown gap" (`calendar-view.js:5` label for `status: 'unknown'`) | (a) **26 untimed records**: older copies of the same 24 issues from `daily-report:*`/`collection:*` (15, carry `metadata.issueId`) and `audit-supplement-20261026` (11, key only). They have `eventTime: null` and no bound Jira original, so `retained.mjs legacyEvents` marks them `verification-event-time-missing` + `immutable-identity-unproven`, and `calendar/rtt.mjs` sets every day to `UNTIMED_POPULATION_MEMBER`. (b) **No day-coverage proof**: `coverageForDay` (`calendar/coverage.mjs:88`) finds no claim for population `rtt-authoritative-verification-events`, so `COVERAGE_UNPROVEN` |
| Script fix | "Unknown gap" per day | No producer installed (#1119) |
| RCA stages | "Unavailable" / `gap` points | No four-stage source installed |
| Feature execution | "Unavailable", "Unknown" TCs | `QA_PLANS_ROOT` unset |
| Candidate quality | "Unavailable (no adjudicated denominator)" | Depends on Feature evidence |
| Attribution | "partial" | Last recorded run was `partial` before D4; clears on the next Sync |
| PR measures | "Partial evidence" | Needs owner confirmations (M4); not one of the two target words, so out of scope |

Every one of the 24 Jira issues has a free-text **"Verified fixed on build …"** comment, made 5–41 s before the `ai-fix-confirmation` label was added. Both instants fall on the same Shanghai day in all 24 cases.

## 3. Decisions

- **D5 (owner, 2026-11-04): the fix comment is the clock.** For a legacy `ai-fix-confirmation` pass with no `ai-verify:` line, the event time is the `created` time of the "Verified fixed…" comment. This supersedes D1 as the primary clock. The label-add changelog entry becomes corroborating trace, and the fallback when no fix comment exists. Event ID: `rtt:<site>:<issueId>:comment:<commentId>`, the existing comment family. Then `relevance.mjs`, `proof-refinement.mjs` and the record links work unchanged, and the M1 `label-history` IDs appear only for the fallback.
- **D6 (owner goal, 2026-11-04: "no unknown gap"): a complete current-label read proves day coverage.** A `jira-rtt` evidence source claims coverage for population `rtt-current-label-verifications` over its read window when all of these hold:
  - every search page is `complete` and `terminalReached`;
  - every observation's comments and history are complete;
  - there are no quarantined members.

  Window: `[Sync start, observedAt)` for a bounded read; `(-∞, observedAt)` for Backfill or a pre-M1 full read. The "current labels only, removed labels are invisible" limit moves from the day status into one footnote on the RTT card. *This changes the #1146 contract sentence "zero returned members cannot prove exhaustive historical coverage". Record it in `references/dashboard.md`.*
- **D3 (already accepted):** an area with no installed source collapses to one line with its action. That piece is pulled forward from M2.

## 4. Work (each step test-first: RED, then GREEN; one commit each)

1. **Fix-comment clock (D5).** New `lib/rtt/verification/fix-comment-fact.mjs`, used from `event.mjs eventContext` in place of `legacyLabelFact` (keep that one as the fallback).
   - A fix comment is a comment whose first text line matches `/^\s*verified\s+fixed\b/i` (ADF via `commentText`).
   - Eligibility is unchanged from M1: current labels include `ai-fix-confirmation`, there is no verdict label and no `ai-verify:` line, and comments are complete.
   - Choose the newest fix comment created at or before the label-add instant when label history proves one; otherwise choose the newest fix comment.
   - These stay gaps that withhold the time: two fix comments at the same instant (`verification-latest-tie`); a fix comment edited after creation (`verification-comment-edited`); a comment after observation; truncation; label conflict; a disagreeing `ai-verify:` line.
   - Trace: `{ kind: 'fix-comment', commentId, labelAdd: { historyId, at } | null }`.
   - Tests: extend `test/rtt/verification/legacy-label-time.test.mjs`, or add `fix-comment-time.test.mjs` beside it with the same fixture. Cover: comment chosen over label; fallback to label when there is no fix comment; each gap above.
2. **Heal M1/D1 records.** The `rtt:unproven:<digest>` rebind in `dashboard/rtt/retained.mjs` already covers records minted before any rule. Add a test that a record minted under the M1 `label-history` ID also rebinds to the same observation (match by `mintedId` or the M1 `label-history` ID of that observation).
3. **Bind the 26 legacy copies (no new clocks from them).** New `lib/dashboard/rtt/legacy-binding.mjs`, used by `retainedRttEvents` before `legacyEvents`.
   - A legacy RTT record with no retained Jira original becomes a **copy of the proven Jira event** for the same issue. It takes the Jira event's `eventId`, `identity` and `eventTime`, adds its own `proofRefs`, and the existing `eventCopies` `combineCopies` merges it into one issue.
   - Matching: a `daily-report`/`collection` item matches when `metadata.issueId` equals the Jira observation's `issue.id`. An `audit-supplement` item matches when its `key` equals the observation's current key or a proven alias, **and** its `sourceRef` is `https://<same site>/browse/<key>`, **and** its `observedAt` is at or before the Jira observation.
   - If the legacy outcome disagrees with the Jira outcome, keep both and add `legacy-copy-outcome-conflict`. A legacy record with no matching Jira observation stays exactly as today.
   - Tests in `test/dashboard/rtt/legacy-binding.test.mjs`:
     - an issueId match;
     - a key+site match;
     - a key match on another site is refused;
     - outcome conflict;
     - the live shape seen today, with the live copy expecting 0 untimed and 0 identity-unproven;
     - no change to span counts (still one per issue).
4. **RTT day coverage (D6).** Emit the claim where the RTT envelope is projected (`lib/dashboard/rtt/project.mjs` `coverage`), carrying `populationKey: 'rtt-current-label-verifications'`, `window`, `observedAt` and `proofRefs`. Teach `coverageForDay` to accept it for `stream: 'rtt'`.
   - A day partly after `observedAt` (for example today after the last Sync) gets status `partial`, reason `SYNCED_THROUGH`, and the label "Synced through HH:mm". Never "Unknown gap".
   - A day before a bounded read's start, with no other covering read, gets "Not synced · Sync this range" (status `not-synced`).
   - Add the footnote to the RTT card.
   - Tests in `test/dashboard/calendar/rtt-coverage.test.mjs`:
     - a complete bounded read covers its days;
     - an incomplete or quarantined read does not;
     - the after-observation day is `SYNCED_THROUGH`;
     - an uncovered day is `not-synced`.
5. **Collapse unconfigured areas (D3 slice).** When an area has no installed source, the card renders one line from `setup` (M1 `/api/calendar.setup`) or the area's own reason, and no per-day grid or trend. Applies to Script fix, RCA stages, Feature (until `QA_PLANS_ROOT` is set) and Candidate quality (until Feature exists). Remove the "Unavailable…" fallbacks in `feature-execution/view.js:6`, `quality/view.js:2,8,41,49` and `rca/view.js:2` for that state; record-detail "Unavailable" for a single missing field stays. Tests: JSDOM view tests for each area's one-line state, plus a calendar-view test that `unknown`-status days of an unconfigured area produce no "Unknown gap".
6. **Gate.**
   - `npx vitest run skills/qa-progress/scripts/test/dashboard skills/qa-progress/scripts/test/rtt`, then the full `npx vitest run` in the background (~25 min).
   - Fresh `VACUUM INTO` copies; serve the branch on port 8119 (temporary `.claude/launch.json` entry, reverted before commit). Don't press Sync.
   - Playwright desktop 1440 + mobile 390 on `?start=2026-10-22&end=2026-11-04`, saved to the primary `output/playwright/avm1146/m1b-<date>/`.
   - Assert the visible page text contains neither "Unknown gap" nor "Unavailable".
   - Append the results to `plan.md` as §8. Commit locally; no PR until the owner reviews.

## 5. Done when

- Live copies, 10-22 → 11-04:
  - RTT 23 passes on 10-22:3 10-23:2 10-24:4 10-27:6 10-28:7 10-31:1, and 10-20 → 11-04 gives 24;
  - `untimed` = 0 and 0 `identity-unproven` details;
  - every RTT day is `complete`, `complete-empty`, or `partial`/`SYNCED_THROUGH` for 11-04 only.
- Rendered page text (desktop and mobile) has no "Unknown gap" and no "Unavailable"; unconfigured areas show one "Not set up · …" line each.
- Attribution: unchanged here (the next real Sync clears its stale `partial`); note it in §8.
- Both vitest gates green.

## 6. Constraints (unchanged)

- Never take clocks from folders, file mtimes or intake time; comment and changelog `created` times are Jira's own history.
- External access is read-only.
- Never write the primary `output/qa-progress/dashboard/*.sqlite`; work on `VACUUM INTO` copies.
- Never use `git stash`. Leave the primary checkout's uncommitted owner work alone.
- No subagent may shell out to `claude`/`codex` (repo spawn-bridge rule).
- Branch: cut `claude/avm1146-m1b-no-unknown` from `claude/avm1146-m1-real-data`; don't commit onto M1 or #1179.
