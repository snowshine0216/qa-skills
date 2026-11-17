# Delta spec: the real verify labels (2026-11-17)

Status: owner decisions taken 2026-11-17 (build session). It amends `METRICS-CATALOG.md` (Labels
row, `verify.decided`, `verify.fallback`) and `SPEC-by-function.md` §2 and §6.

## Problem

The scorecard reads only `ai-verify-block`, a label no ticket carries. The bots apply
`ai-verify-blocked` (5 tickets on 2026-11-17: BCFR-6784, BCIN-10645, BCIN-10815, BCIN-10816,
BCIN-10817) and `ai-verify-failed` (none yet). So every real block is missed: "Defects verified:
block" reads 0, and `verify.decided` and `verify.fallback` count passes only. BCFR-6784 and
BCIN-10645 carry no claim label, so the AI-label search never even fetches them.

## Owner decisions (2026-11-17)

1. **`ai-verify-failed` is a verdict.** The AI ran the check and the defect still reproduces.
   Owner, 2026-11-17: that means one of three things, and the label does not say which: the
   defect is not fixed, the test environment is not up to date, or the fix PR is not merged.
   So a fail says the verifier reached a result, not that the fix failed.
   - It reads as a new value, `fail`.
   - `verify.decided` = (pass + fail) ÷ (pass + fail + block). The question is "Could the
     verifier reach a verdict?", and a failure is one.
   - `verify.fallback` = block ÷ (pass + fail + block). It stays exactly 1 − `verify.decided`.
   - `verify.precision` stays pass-only: it asks whether AI passes hold.
   - New headline count on the RTT verify tab: "Defects verified: failed".
   - `cost.per-success:verify` uses `verify.decided`'s success, so a failed verdict is a paid-for
     success as well.
2. **`ai-verify-block` stays readable** as a legacy alias of `ai-verify-blocked` (value `block`).
3. **Precedence:** the verify label added last wins. Without changelog dates for the labels
   involved, take the cautious reading: fail over block over pass.

## Mapping

| Jira label | Value |
|---|---|
| `ai-verify-pass`, `ai-fix-confirmation` (legacy) | `pass` |
| `ai-verify-blocked`, `ai-verify-block` (legacy) | `block` |
| `ai-verify-failed` | `fail` |

`labelName` names the label that decided the value, so the label date (`labelAt`) and
`turnaround.verify` come from that label's changelog entry.

## Changes

- `readers/jira/query.mjs`: `AI_LABELS` adds `ai-verify-blocked` and `ai-verify-failed`, so the
  AI-label search fetches them.
- `readers/jira/changelog.mjs`: `VERIFY_LABELS` adds both, so their added-dates are read.
- `readers/jira/verify.mjs`: `verifyLabel` maps the three kinds by the table and the precedence
  rule above.
- `metrics/skills.mjs`: `verify.decided` success = pass or fail; `verify.fallback` = block.
- `ui/functionCounts.mjs`: a new `verified-fail` count; `verified-block` keeps counting `block`.
- `ui/defectLists.mjs`: outcome `still-reproduces` for a fail; `fell-back` for a block only.
- `ui/js/render/fnCounts.js`, `fnLists.js`: the new count, the "AI verify failed" chip and the
  new outcome. The block count and chip name `ai-verify-blocked`.
- `bots/jira-bot.md`, `METRICS-CATALOG.md`: name the real labels.

Not changed: the internal value `block` (the stored ledger rows keep reading); the genuineness
rule. `ai-verify-failed` is not evidence either way: it cannot tell a missed fix from a stale
environment or an unmerged PR (owner, 2026-11-17).

## Answer key

A short amendment with new fixtures for `fail` and `ai-verify-blocked`, for the owner to sign.
Every pinned number above it stays unchanged.

## Acceptance

- Unit tests (RED first): the label mapping and precedence, the search, the changelog dates,
  `verify.decided` / `verify.fallback` with a fail, the counts and the list outcome.
- Every existing test and answer-key number is unchanged; the forbidden-machinery gate is green.
- A real collect (scratch data root) counts the 5 blocked tickets in the span, and "Defects
  verified: block" and `verify.fallback` reflect them.
- Browser check of the RTT verify tab, desktop and mobile.
