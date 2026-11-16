# Implementation Plan: harness-scorecard Stage 2 (model and cost receipts)

Status: **approved 2026-11-16**. The owner approved [SPEC-stage-2-receipts.md](../SPEC-stage-2-receipts.md),
which covers this plan (CLAUDE.md: one plan approval covers its tasks).
Branch: `harness-scorecard-stage2-receipts`. Progress is tracked in [todo.md](todo.md).

## How the pieces fit

```
skill run ──stamp.mjs──▶ <run-dir>/receipts/session-<runtime>-<id>.json      (task 1, 6)
                                   │
collect ─ usage source ─┬─ stamps (output/<skill>/**/receipts/session-*.json)  (task 3)
                        ├─ Claude log  ~/.claude/projects/**/<id>.jsonl        (task 2)
                        ├─ Codex log   ~/.codex/sessions/**/rollout-*.jsonl    (task 7)
                        └─ Grok receipt in the qa-runs archive  usage/*.json    (task 8)
                                   │  readings cached: output/harness-scorecard/cache/usage/
                                   ▼
            ledger lane `session-usage` (one row per session, the runs it stamped)  (task 3)
                                   │  settle: §4.3 rules, fill run rows' `model`
                                   ▼
            metrics cost.* / tokens.per-success + model breakdown  (task 4) ──▶ page (task 5)
```

`session-usage` rows are **not** in the retire families (`collector/families.mjs`). When a log is
deleted, its last reading stays in the cache and in the ledger.

## Tasks

Each task: RED → GREEN → refactor → commit. Tests go in `test/` folders that mirror the source
paths (repo CLAUDE.md).

### 1. `lib/run-receipt/` stamp + CLI
- **Files:**
  - `lib/run-receipt/stamp.mjs`: the CLI, the only I/O.
  - `lib/run-receipt/session.mjs`: pure. `runtimeOf(env)` and `buildStamp({ skill, env, now, cwd, prior })`.
  - Tests: `lib/run-receipt/tests/*.test.mjs`.
- **Behaviour:**
  - Runtime, in this order: `CLAUDE_CODE_SESSION_ID` → claude; `CODEX_THREAD_ID` / `CODEX_SESSION_ID`
    → codex; else `unknown` with `sessionId: null`.
  - `--phase start` writes `startedAt`.
  - `--phase end` keeps `startedAt` and adds `endedAt`.
  - File name: `session-<runtime>-<id|unknown>.json`.
  - The skill name must match `^[a-z0-9-]+$`, and the run dir must exist. Otherwise it exits 2.
- **Accept:** spec §7.1. A subprocess smoke test covers the main guard.
- **Verify:** `npx vitest run lib/run-receipt`.

### 2. Claude usage reader + cache
- **Files:**
  - `skills/harness-scorecard/scripts/lib/readers/usage/claude.mjs`: pure. Turns lines of
    `cost-state` JSON into a reading.
  - `readers/usage/claudeFiles.mjs`: I/O. Finds `<id>.jsonl` under a projects root and passes
    through only the lines that contain `"type":"cost-state"`.
  - `readers/usage/cache.mjs`: I/O. Reads and writes `cache/usage/<runtime>-<id>.json`.
- **Reading shape:**

  ```
  { runtime, sessionId, status, costUsd, costSource, costSkipReason, tokens, models, primaryModel, readAt }
  ```

  - `status` is `reported`, `tokens-only` or `not-covered`.
  - `tokens` holds input, output, cacheRead and cacheCreation.
  - `models` is a list of `{ id, costUsd, outputTokens }`.
- **Rules** (spec §4.2):
  - Ignore zero records. Use the last nonzero record.
  - Nonzero totals that go down → `not-covered`, `COST_NOT_MONOTONIC`.
  - `hasUnknownModelCost` → `tokens-only`.
  - No record → `not-covered`, `NO_USAGE`.
  - The primary model is the one with the largest `costUSD`.
- **The cache:**
  - It never replaces a complete reading with a worse one.
  - A missing log returns the cached reading.
- **Accept:** spec §7.3 (Claude part) and §7.4. A test shows that a log line with message text
  leaves no text in the reading.
- **Verify:** `npx vitest run skills/harness-scorecard/scripts/test/readers/usage`.

### 3. Usage source → `session-usage` rows, stamp join, §4.3 attribution, `model` fill
- **Stamps:** `readers/usage/stamps.mjs` (I/O) reads `output/<skill>/**/receipts/session-*.json`
  for the four skills.
- **Rows:** `readers/usage/index.mjs` builds one `session-usage:<runtime>:<id>` row per stamped
  session.
  - `facts` = the reading plus `runs: [{ skill, runDir }]`.
  - Source kind `usage-<runtime>`, receipt `usage`.
- **Plumbing:**
  - Add the lane to `ledger/schema.mjs`.
  - Add the source `usage` to `collector/sources.mjs`.
- **Settle:** `collector/settle/usage.mjs` (pure).
  - It maps each stamped `runDir` to its run rows by `source.ref`: the fix-jobs folder, the
    author run, the plan or run folder.
  - It applies the §4.3 classes: `single`, `shared-skill`, `shared-cross-skill`.
  - It sets the run rows' `model`. A row with sessions on different models gets `mixed`, with
    `facts.models`.
  - It sets `facts.usage = { sessions, costUsd|null, covered }` on the run rows.
- **Accept:** spec §7.5. A collect on a temp output tree writes the expected rows, and
  re-collecting writes 0 changes.

### 4. Metrics + catalog + answer key
- **Metrics:** `metrics/cost.mjs` adds `cost.coverage`, `cost.per-success`,
  `tokens.per-success` and `cost.per-run` for each skill in spec §5.1, using the success
  metric's hit and pending state. Pending runs are left out.
- **States:** `unavailable` with no covered success; `partial` below 100% coverage.
- **Model breakdown:** reuse `metrics/filters.mjs`. A model with fewer than 5 settled runs is
  marked `tooFew`.
- **Docs:** `METRICS-CATALOG.md` §5.1, plus a new `answer-key.md` amendment with hand-computed
  fixture values.
- **Accept:** spec §7.6.

### 5. Page: cost columns + model breakdown
- **Files:** `ui/api.mjs` and the page assets. They show cost per success, coverage %, the
  "cost not reported" and "before receipts" states, and the model table.
- **Accept:** spec §7.8, with Playwright desktop and mobile shots in
  `output/playwright/harness-scorecard/s2-*.png`.

### 6. Stamps in the four skills
- qa-wdio-fix-jobs and qa-wdio-author: `run.sh` calls the stamp at start and end, best effort.
  A stamp failure never fails the run.
- qa-test-plan and qa-test-run: a two-line step in each SKILL.md (start and end).
- **Accept:** spec §7.2. Each skill's existing tests pass, and a `tests/*.sh` bash test checks
  that `run.sh` writes a stamp.

### 7. Codex usage reader
- **File:** `readers/usage/codex.mjs` (pure) plus a file finder.
  - It matches `session_meta` `id` or `session_id`.
  - It takes the last `token_count.total_token_usage`.
  - `status: tokens-only` and `costSkipReason: COST_NOT_REPORTED`.
- **Accept:** spec §7.3 (Codex part).

### 8. Grok bot receipt text + archive reader
- **Bot text:** a paragraph in `grok-bot-changes.md`, pinned by `botContract.test.mjs`.
- **Reader:** `readers/usage/grok.mjs` applies the rules in `stage-2-notes-grok-usage.md` to
  `usage/*.json` found in the extracted archives.
- **Linking:** a Review or Test Bot session goes to that bot's review day; a Fix Bot session
  goes to the fix rows its artifacts name.
- **Accept:** spec §7.3 (Grok part) and §7.7. Waiting on the owner to paste the text (it doesn't
  block 1-7).

### 9. Live check
- Real collect, then `status`.
- One real stamped run per local skill. Its USD must equal Claude Code's own session total.
- Record the numbers in HANDOFF.

## Checkpoints

- **A (after 1-3):** a real collect writes `session-usage` rows for any stamped session. Full
  `npx vitest run skills/harness-scorecard lib/run-receipt` passes.
- **B (after 4-5):** the page shows the cost columns, and the Playwright evidence is saved.
- **C (after 6-9):** the live numbers are recorded, then review (`code-review-and-quality`)
  before the PR.

## Order and parallelism

1 ∥ 2 (separate folders), then 3, then 4, then 5. 6 needs only 1. 7 needs 2's shape. 8 needs the
owner's paste for its live part.
