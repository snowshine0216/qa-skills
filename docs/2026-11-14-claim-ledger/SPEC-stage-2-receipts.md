# SPEC: Stage 2, model and cost receipts per run

Status: **APPROVED by the owner 2026-11-16.** Plan: [tasks/plan-stage-2.md](tasks/plan-stage-2.md).
Parent: `METRICS-CATALOG.md` §5 "Cost per success, model comparison". Skill: `skills/harness-scorecard/`.

## 1. Objective

The scorecard shows, for each skill: what its runs cost, the cost per success, and how success
and cost compare across models. The numbers come from the cost each tool reports itself.
Nobody types them in, and we never estimate them.

Who uses it: the owner, to judge whether a skill or model is worth its cost. As in Stage 1,
it is for measuring the harness, never for reviewing people.

## 2. Owner decisions (2026-11-16)

| # | Question | Answer |
|---|---|---|
| 1 | Which runs get receipts first? | All four groups: the Grok bots (Review, Test, Fix), qa-wdio-fix-jobs, qa-test-run / qa-test-plan, qa-wdio-author |
| 2 | How does Grok bot cost reach this Mac? | The bots write a receipt: each bot saves the output of `grok usage <session-id>` into its reports, so it arrives with the report archive |
| 3 | Cost source | **Reported cost only.** A run with no reported USD shows tokens and "cost not reported". We never price tokens ourselves |
| 4 | What "per success" means | Each skill's existing success metric. Spend on failed runs counts too (§5.3) |

## 3. What exists today (survey, 2026-11-16)

- **Model coverage in the ledger:** 8 of 1,464 latest rows have a model: author-pr 3/8
  (`opus`), fix 3/132 (`gpt-6.1-sol`), run-finding 2/13 (`claude-opus-5-5`). No row has a cost.
- **Claude Code session logs** (`~/.claude/projects/**/<session-id>.jsonl`): 32 sessions since
  2026-10-01 have a `{"type":"cost-state"}` record. It holds `totalCostUSD`, and its `modelUsage`
  gives tokens and `costUSD` per model. The cost is reported by Claude Code itself.
  `CLAUDE_CODE_SESSION_ID` is set in every Bash call the agent makes.
- **Codex session logs** (`~/.codex/sessions/**/rollout-*.jsonl`): `token_count` events with
  `total_token_usage` (input, cached input, output, reasoning) and the model. **No cost.**
- **Grok:** this Mac has 3 local sessions and `grok usage` says "No usage recorded" for all
  three. The bots run remotely (`/workspace/reports`). The reports reach this Mac as tarballs
  in `~/Work/qa-runs` (`readers/grok/archives.mjs`). How to read `grok usage` is set out in
  `stage-2-notes-grok-usage.md` (checked on grok 1.0.25; this Mac has 1.0.62).
- **run-trace `cost_events.jsonl`** (45 qa-wdio-author runs): stage open/close timings only.
  Its token numbers are text estimates (`lib/cost-tracker/tokenEstimator.mjs`), which decision 3
  rules out.
- **Joining session logs to runs by path doesn't work.** Only ~10 local sessions mention an
  `output/qa-wdio-fix-jobs/<run>` path. Two of them are scorecard development sessions that
  mention 51 and 70 runs while *reading* them. Joining by path would charge the scorecard's own
  development to the fix runs. A run has to say which session ran it.

## 4. Design

### 4.1 Session stamp (written by each local skill run)

A shared helper `lib/run-receipt/` (pure builders plus one I/O writer) and a CLI:

```
node lib/run-receipt/stamp.mjs --skill <name> --run-dir <dir> [--phase start|end]
```

It writes `<run-dir>/receipts/session-<runtime>-<session-id>.json`:

```json
{ "schema": 1, "skill": "qa-wdio-fix-jobs", "runtime": "claude", "sessionId": "…",
  "startedAt": "…", "endedAt": "…" }
```

- **Runtime and session id**, taken from the environment, in this order: Claude Code
  (`CLAUDE_CODE_SESSION_ID`), Codex (`CODEX_THREAD_ID`, then `CODEX_SESSION_ID`; both are
  in the codex binary, §8), Grok (found during the build, §8). With none found, it writes `runtime: "unknown"` and no session id. The run then counts
  as "not covered", never as zero.
- **A run worked on in several sessions writes one stamp per session.** Its cost is the sum of
  those sessions (subject to §4.3).
- **Where it's called:**
  - qa-wdio-fix-jobs and qa-wdio-author: `run.sh`, at start and end.
  - qa-test-plan and qa-test-run (doc-only skills): one line in each SKILL.md, at the start and
    end of a run.
- **The stamp has no model or cost.** Those come from the runtime's own record (§4.2), so a run
  can't misreport them.

### 4.2 Usage readers (in the scorecard, read-only)

Each reader parses only usage records. It stores numbers and model ids, never prompt or
message text. Session logs hold whole conversations, so the parser drops every other line
without keeping it.

| Runtime | Source | Cost | Tokens | Model |
|---|---|---|---|---|
| Claude Code | last `cost-state` record in `<session-id>.jsonl` | `totalCostUSD`, `costSource: reported` | `modelUsage` summed: input, output, cache read, cache creation | each `modelUsage` key; primary = largest `costUSD` |
| Codex | last `token_count` in the rollout whose `session_meta` id matches | none: "cost not reported" | `total_token_usage` | the session's model |
| Grok bot | the bot's receipt from the archive (§4.4) | `costUsdTicks / 1e10` under the rules in `stage-2-notes-grok-usage.md` | same notes | `primaryModelId` |

- `hasUnknownModelCost: true` (Claude) or `costIsPartial: true` (Grok) → keep the tokens and
  skip the cost.
- **Claude `cost-state` totals** (checked 2026-11-16, 37 sessions): a session can hold several
  records, and records with `totalCostUSD: 0` come from processes that made no calls. Ignore the
  zero records and take the last nonzero one. If the nonzero totals ever go down (1 of 37
  sessions: 52.66 then 21.11), the session counts as `COST_NOT_MONOTONIC`: it is not covered,
  with no cost and no tokens. A session with only zero records has no usage.
- `usageIsIncomplete: true` or a missing field → no usage for that session (not zeros).
- **Logs get deleted.** Claude Code deletes session logs after its cleanup period (30 days by
  default). The daily collect saves each usage reading to
  `output/harness-scorecard/cache/usage/<runtime>-<session-id>.json`. A log that disappears later
  leaves the cached reading in place.
- **Cache rules** (review 2026-11-16):
  - *Claude and Codex logs* only grow. A fresh reading replaces the cached one at an equal or
    better status, and never at a worse one. If a later reading shows a lower total than the
    cache, the session is marked `COST_NOT_MONOTONIC` (`TOKENS_NOT_MONOTONIC` for Codex), the
    same as a decrease within one log.
  - *Grok receipts* never change once written. The newest receipt (by report day, then path)
    wins outright. An incomplete newest receipt makes the session not covered, and a partial one
    keeps the tokens but not the cost (Stage 2 notes, re-read rules).
  - *Only plain values are stored.* Timestamps must be strict ISO UTC, and model ids must match
    a plain id pattern. Anything else becomes null with a warning, so no free text from a stamp
    or receipt reaches the ledger.

### 4.3 Who pays for a session

| A session stamped... | Per-run cost | Counts toward skill spend |
|---|---|---|
| exactly one run | yes | yes |
| several runs of one skill | no ("shared session") | yes |
| runs of more than one skill | no | no. Listed under Data coverage as "shared across skills" |

This follows the old rule in the Stage 2 notes: cost belongs to an attempt only when
attributing it is unambiguous. Skill-level cost per success (§5) doesn't need per-run cost, so
a shared session still counts.

### 4.4 Grok bot receipts

- **Paste-ready text** for each bot's setup is added to `grok-bot-changes.md` and pinned by
  `botContract.test.mjs`. It tells the bot: at the end of each run, run
  `grok usage <own-session-id>` and save the output, unchanged, as
  `usage/<bot>-<session-id>.json` next to that day's report.
- **The archive reader** picks up `usage/*.json` and checks it against the Stage 2 notes.
- **Linking cost to runs:**
  - A Review or Test Bot session covers one review day, so its spend goes to that bot for that
    day.
  - A Fix Bot session goes to the fix rows that its fix artifacts name for that session.
  - The §4.3 rules apply in both cases.

### 4.5 The `model` field

- **The ledger's `model` column is filled from usage**: the primary model of the session that
  paid for the run.
- **A run with sessions on different primary models** gets `model: "mixed"`, with the list kept
  in `facts`.
- **The existing hints** (`code_engine`, `model-routing-receipt.json`, receipt `model`) are used
  only when a row has no usage, and they are marked `modelSource: declared`.

## 5. Metrics (added to `METRICS-CATALOG.md` on approval)

### 5.1 Cost columns (for the skills in §2 decision 1)

| id | Question | Population (n) | Value |
|---|---|---|---|
| `cost.coverage` | How many runs have a reported cost? | runs on or after the stamp ship date | runs whose spend is fully reported ÷ n |
| `cost.per-success` | What does one success cost? | covered runs (all sessions reported) | reported USD of those runs ÷ success hits among them |
| `tokens.per-success` | Same, in tokens (Codex runs count here too) | runs with reported tokens | tokens ÷ success hits |
| `cost.per-run` | Average spend per run | covered runs | USD ÷ runs |

- **What counts as success**, per skill:
  - Fix Bot: `fix.success`.
  - qa-wdio-fix-jobs: `fixdirect.success`.
  - qa-test-plan: `plan.approved`.
  - qa-wdio-author: `author.merged`.
  - qa-test-run: confirmed findings in `run.detection`.
  - Review Bot: `review.coverage` (TCs triaged).
  - Test Bot: `hand.conclusive`.
- **Each skill is judged on its own sessions** (review 2026-11-16). Coverage, completeness and
  spend count only sessions whose stamped runs belong to the skill. A Review Bot day and a Test
  Bot day can touch the same rows, and neither one's receipt changes the other's numbers.
- **What counts as a run:** "runs" (the divisor of `cost.per-run`) means distinct stamped run
  folders. A session of the skill that matched no success unit still counts its spend, with 0
  successes. One example is a qa-test-run run with no findings.
- **Pending runs are left out** of both the spend and the success count, as Stage 1 does with
  pending units. That way an unsettled run doesn't raise or lower the cost per success.
- **These are ratios of sums**, so there's no Wilson CI. The tile shows USD, the success count
  and the run count.
- **States:**
  - `unavailable` when no covered run has a success.
  - `partial` when `cost.coverage` < 100%, with the coverage % shown, as Stage 1 does.

### 5.2 Model comparison

There's a breakdown by `model` for each skill's success rate, `cost.per-success` and
`tokens.per-success`. Runs whose model is `mixed` or missing are their own groups. The tables
always show n. A model with fewer than 5 settled runs is shown but marked "too few runs".

### 5.3 Rules

- **Spend on failed runs counts.** Cost per success is all spend on covered settled runs
  divided by their successes (decision 4).
- **No cost before the stamp exists.** Runs before the ship date are outside the population and
  shown as "before receipts", so old runs don't drag coverage down. There's no backfill (§9).
- **Units are separate.** Tokens and USD are never added together. A Codex run never adds to
  USD.

## 6. Boundaries

- **Always:**
  - Read-only reads.
  - Parse usage records only.
  - Keep the reported cost exactly as reported.
  - "Not covered" over zero.
  - Test-first.
  - Data under the primary checkout's `output/harness-scorecard/`.
- **Ask first:**
  - Any change to the Grok bot text after the owner has pasted it.
  - Adding the stamp to a skill outside the four.
  - Any new metric beyond §5.
- **Never:**
  - Price tokens or estimate cost.
  - Store prompt or message text from session logs.
  - Shell out to `claude`/`codex` or call a hosted API.
  - Edit `corrections.jsonl`.
  - Change the system proxy.

## 7. Acceptance criteria

1. Running the stamp under Claude Code writes a stamp with the real `CLAUDE_CODE_SESSION_ID`.
   With no runtime variable it writes `runtime: "unknown"`.
2. The four skills write stamps at the points in §4.1. Their existing tests still pass.
3. The Claude, Codex and Grok readers turn fixture logs into the readings in §4.2, including the
   cases where cost is skipped (`hasUnknownModelCost`, `costIsPartial`, incomplete, missing
   field). A test shows that no message text reaches their output.
4. The usage cache keeps a reading after its source log is deleted.
5. The rules in §4.3 are unit-tested: one run, shared within a skill, shared across skills.
6. The metrics in §5 are added to the catalog and the answer key, with hand-computed fixture
   values. Their definition tests pass.
7. `grok-bot-changes.md` carries the receipt paragraph, and `botContract.test.mjs` pins it.
8. The page shows the cost columns and the model breakdown, checked on desktop and mobile with
   Playwright (`output/playwright/harness-scorecard/s2-*.png`): 0 console errors, English only,
   no sideways scroll.
9. Live check: after one real run of each local skill, `status` shows a reported cost for it,
   and the USD matches Claude Code's own session total.

## 8. Open items, checked during the build (not owner decisions)

- **Codex session id: answered 2026-11-16.** The codex binary has `CODEX_THREAD_ID` and
  `CODEX_SESSION_ID`, and the rollout's `session_meta` has both `id` and `session_id`. The stamp
  reads `CODEX_THREAD_ID` first, and the reader matches either id. One real Codex run confirms
  which one matches.
- **Claude subagents: answered 2026-11-16.** Subagent logs have no `cost-state` of their own,
  and the parent's `modelUsage` lists the models its subagents ran on (haiku and sonnet in
  `512aeefa`). So the parent total includes subagents. The reader never reads `subagents/`.
- **Codex child threads (open, 2026-11-16):** 12 of 23 local rollouts are child threads, with
  their own `id` and the parent's `session_id`. The reader matches a stamp only by the rollout's
  own `id`, never through `session_id`, so a child thread never stands in for a whole session.
  Open question: does a root rollout's `total_token_usage` include its child threads? One real
  Codex run with subagents will answer it. If it doesn't, the reader sums the children, and the
  `token_usage_record` lines with `thread_token_usage` may be the better source.
- **Grok session id:** whether a Grok bot can learn its own session id from inside the run.
  This is checked when the owner pastes the text. If it can't, the paragraph tells the bot to
  save `grok usage` for the session listed in its report header instead.
- **Grok field names:** `grok usage` field names on 1.0.62, checked against the first real bot
  receipt. A field that changed is skipped and reported (Stage 2 notes rule).

## 9. Out of scope

- Estimated cost.
- Backfilling runs from before the stamp ship date.
- Cursor-agent runs. They have no usage record here, so they show as "not covered".
- Stage 3 golden sets.
- Budgets or alerts.

## 10. Build order (refined in `tasks/plan-stage-2.md` after approval)

1. `lib/run-receipt/` stamp + CLI.
2. The Claude reader + usage cache.
3. The §4.3 rules + `model` fill.
4. Cost metrics + catalog + answer key.
5. Page columns + model breakdown.
6. Stamps in the four skills.
7. The Codex reader.
8. The Grok receipt text + archive reader.
9. Live check.

Each step is a thin slice with its own tests. Steps 1-5 give an end-to-end result for Claude
Code runs first.
