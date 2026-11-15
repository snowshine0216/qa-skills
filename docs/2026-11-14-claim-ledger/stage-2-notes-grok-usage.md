# Stage 2 input: reading Grok session usage (model, tokens, cost)

Moved verbatim on 2026-11-14 from `skills/qa-wdio-fix-jobs/SKILL.md` (its "Recording" section)
when the qa-progress recorder was retired (ADR-0052). The field mapping was verified against
34 live Grok sessions on 2026-10-20 (grok 1.0.25).

Stage 2 (run receipts) will read `grok usage <session-id>` passively using these field rules.
The recorder-specific parts (`eventId`, `meterId`, `usageId`, `allocation`, the report and
fix-attempts view names) describe the old qa-progress event format and are kept only as history.

---

- `grok usage <session-id>` maps onto `usage` events with `status: reported`. It
  prints JSON whose session totals sit in the top-level `session` object; ignore the
  `turns` rows and `modelUsage`. Record each category with `cumulative: true`,
  one `meterId` per session (`meterId: grok:<session-id>`), `usageId: <session-id>:<category>`,
  `eventId: usage:<session-id>:<category>:<read>` (`<read>` is 1, then 2, 3 for each
  re-read), `allocation: { "task": "<taskKey>" }` and `unit`: `tokens` for token
  categories, `turns` for `turns` and `user-turns`, `USD` for `cost-usd`. Usage counts
  for an attempt only when the task has exactly one attempt; with more, the
  fix-attempts view shows it as not attributable. Always read `grok usage` once, after the session
  ends; an earlier complete total could otherwise survive a later incomplete one and
  look covered.
  - `costUsdTicks` / 1e10 → `cost-usd` with `unit: USD`, `costSource: reported` and `costModel` = `primaryModelId`
    (USD = `costUsdTicks` / 1e10); never price tokens yourself.
  - `primaryModelId` missing → skip `cost-usd`, so the fix counts as not covered for cost;
    still record tokens, turns and user-turns.
  - `modelCalls` → `turns`.
  - `turnCount` → `user-turns`, never `turns`.
  - `turns` and `user-turns` amounts are whole numbers (integer ≥ 0); a fraction is refused.
  - `inputTokens` → `input-tokens`, `outputTokens` → `output-tokens`,
    `cacheCreationTokens` → `cache-tokens`, `reasoningTokens` → `reasoning-tokens`;
    leave `totalTokens` out so no token is counted twice.
  - `cachedReadTokens` is inside `inputTokens` and `reasoningTokens` inside `outputTokens`;
    `cachedReadTokens` is not recorded, and the report's tokens = `input-tokens` + `output-tokens`,
    which equals grok's own `totalTokens`, so cached-read and reasoning tokens are never added to it;
    whether `cacheCreationTokens` sits inside `inputTokens` is unverified (it was 0 in all 34 live sessions).
  - `apiDurationMs` is not recorded.
  - `No usage recorded` (an error, exit 1) → record nothing for that session, not zeros.
  - `usageIsIncomplete: true` → record no usage for that session (no tokens, turns,
    user-turns or cost); the fix counts as not covered.
  - `costIsPartial: true` with complete usage → skip `cost-usd` but record tokens,
    turns and user-turns; `cost-usd` stays `reported` only, with no other status.
  - An absent `usageIsIncomplete` or `costIsPartial` means false (no live session has shown either;
    the flag-true path is checked in T11-05c (#1027)).
  - A missing or renamed field → no event for that category, never 0.
  - Resumed session (ruling L1): resume without `--fork-session` so the session id stays
    the same, then re-read `grok usage <session-id>` at the end of the resumed session
    under the same `meterId` and `usageId` (next `<read>`); a complete re-read replaces
    the earlier totals; it is never added to them. `usageIsIncomplete: true` on a re-read →
    record a valueless marker per category (`incomplete: true`, no `amount`, `status`,
    `unit` or cost fields), so the fix counts as not covered; never keep the earlier
    total or store a partial number. `costIsPartial: true` on a re-read → the same marker
    for `cost-usd` only.
  - The totals appear in the report: Turns to success, User turns per accepted fix,
    Tokens per accepted fix, Cost per accepted fix (USD) and the usage blockers; and in
    the fix-attempts view: `process.turns`, `user_turns`, `tokens_in`, `tokens_out`,
    `cost_usd`, `cost_source`, `cost_model`.
  - Live check (T11-05b): these names were checked against 34 live sessions on 2026-10-20
    (grok 1.0.25) and match, except `usageIsIncomplete` and `costIsPartial`, which no live session
    carried; if a field stops matching, skip it and report it.
