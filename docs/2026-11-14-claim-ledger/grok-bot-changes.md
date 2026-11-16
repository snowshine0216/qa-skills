# Grok bot setup changes (handoff step 3)

Status: **draft, not yet applied** (2026-11-16). The Review, Test and Fix Bots' setup text lives in
Grok, not in this repo, so the owner pastes each block below into that bot's setup. The example
formats are pinned by `skills/harness-scorecard/scripts/test/readers/grok/botContract.test.mjs`,
which runs every example through the real scorecard parsers. If a parser changes, that test fails
before the bots and the scorecard stop agreeing.

## Why

| Problem (2026-11-15 numbers) | Metric it hurts | Fixed by |
|---|---|---|
| 113 of 157 possible-prod calls were never hand-checked | `review.unchecked-prod` (72%) | Test Bot rule 1 |
| Known product issues were called "possible prod" again each day | `review.prod-precision`, the review queue | Review Bot rules 1–3 |
| Script fixes started on TCs still suspected to be product | `fix.precision`, `fix.false-fix` | Fix Bot rule 1 |
| 3 hand FAIL lines with no product/script class | `hand.*` (quarantined `AMBIGUOUS_FAIL`) | Test Bot rule 2 |
| Fix summaries with `_3.._7` and `6468_03` | `fix.*` (quarantined `NO_TC_ID`) | Fix Bot rule 3 |
| No Grok bot cost reaches this Mac (Stage 2) | `cost.*:review`, `cost.*:hand`, `cost.*:fix` | Usage receipt (all three bots) |

## Review Bot: paste into its setup

```text
Classification (every failed TC):
1. The Class cell holds exactly one of: POSSIBLE PROD, SCRIPT, IMAGE, ENV, KNOWN, NOT ASSESSED.
   In the summary JSON, use the same words for the class field.
2. KNOWN = the failure matches a product issue that already has a Jira defect, or that a hand
   check already confirmed as product. Write KNOWN with the key: "KNOWN (BCIN-10526)". Never put
   the words "product" or "prod" in a KNOWN cell: anything containing "prod" is read as
   POSSIBLE PROD.
3. Before you call POSSIBLE PROD, look for a hand check of the same TC in the last 3 days.
   - If the hand check found product (FAIL PRODUCT, with or without a key), classify KNOWN.
   - Otherwise keep your own class, and put the hand check in a separate "Hand check" column:
     "<YYYY-MM-DD> <verdict>", for example "2026-11-14 PASS". Leave it empty when there is none.
   Never put the hand check inside the Class cell.
4. List every TC id in full in the ids column (TC99187_04, TC99187_05), not "_04/_05" or "TC99187_*".
```

Example page rows (the parser finds columns by header name):

```html bot-contract:review-page
<table>
  <tr><th>Class</th><th>Job</th><th>Test IDs</th><th>Hand check</th><th>Notes</th></tr>
  <tr><td>POSSIBLE PROD</td><td>DefaultView_WDIO #66</td><td>TC70781_08</td><td></td><td>TypeError on drill</td></tr>
  <tr><td>KNOWN (BCIN-10526)</td><td>Subscription_WDIO #41</td><td>TC99187_04, TC99187_05</td><td>2026-11-14 FAIL PRODUCT</td><td>same TypeError</td></tr>
  <tr><td>SCRIPT</td><td>LibraryHome_WDIO #12</td><td>TC90864_08</td><td>2026-11-15 PASS</td><td>stale selector</td></tr>
</table>
```

## Test Bot: paste into its setup

```text
Hand checks:
1. Every POSSIBLE PROD TC gets a hand check within 2 calendar days of its review date. If you
   cannot finish one in time, still list the TC with BLOCKED (<reason>) or
   INCONCLUSIVE (<reason>). Never leave a POSSIBLE PROD TC out of the report.
2. Write a summary table with exactly these columns: | Case | IDs | Verdict | Class | Notes |
   - Verdict is one of: PASS, FAIL PRODUCT, FAIL SCRIPT, BLOCKED (<reason>),
     INCONCLUSIVE (<reason>), SKIPPED_KNOWN (<Jira key>).
   - Class is PRODUCT, SCRIPT or ENV, and is required on every FAIL. Use "—" for PASS, BLOCKED,
     INCONCLUSIVE and SKIPPED_KNOWN.
   - The reason is one of: credentials, fixture, sandbox, env, owner stop, or a short phrase.
3. IDs: every TC id written in full, one or more per row, comma-separated (TC99187_04, TC99187_05).
4. File: HAND-REPORT.md (or HAND-<topic>.md) with a line "**When:** YYYY-MM-DD" (the day you ran
   the check). Put it in the review day folder or a new dated folder. Never put it in a folder
   whose name ends in "validation", starts with "rfv", or is a Jira key: those folders are read
   as verification runs, not hand checks.
```

Example report:

```markdown bot-contract:hand-report
# HAND-REPORT — Afternoon review 2026-11-20

**When:** 2026-11-21

| Case | IDs | Verdict | Class | Notes |
|---|---|---|---|---|
| A | TC70781_08 | FAIL PRODUCT | PRODUCT | Drill throws a TypeError; BCIN-10526 |
| B | TC96197_04, TC96197_08 | BLOCKED (credentials) | — | No sanctioned password |
| C | TC90864_08 | FAIL SCRIPT | SCRIPT | Product works by hand; selector is stale |
| D | TC99187_04 | PASS | — | Passed 2/2 by hand |
| E | TC99187_05 | INCONCLUSIVE (no create path) | — | Fixture missing |
| F | TC85654_02 | SKIPPED_KNOWN (BCIN-10483) | — | Known issue |
```

## Fix Bot: paste into its setup

```text
Before a script fix:
1. Look up the TC's latest Review Bot class and hand verdict. If the class is POSSIBLE PROD and
   there is no hand verdict yet, do not start. Reply "WAITING FOR HAND CHECK: <TC id>
   (review <YYYY-MM-DD>)" and stop for that TC. If the hand verdict is FAIL PRODUCT, do not fix
   the script: mark the TC PRODUCT in the handoff Status column (a bounce).
2. The approval rules are unchanged: a wait, timeout, retry, skip, or any edit outside tests/
   needs the owner's approval for that change (qa-wdio-fix-jobs).
Summaries:
3. Write every TC id in full: TC6468_03, never 6468_03; TC90087_03, TC90087_04, …, never _3.._7.
   Title: "# IMPLEMENT_SUMMARY — <Job> <TC ids> — YYYY-MM-DD" (PUSH_SUMMARY the same way).
```

Example summary title and table:

```markdown bot-contract:fix-summary
# IMPLEMENT_SUMMARY — FolderLevelSharing_WDIO TC90087_03, TC90087_04 — 2026-11-21

| Gate | Result |
|---|---|
| approval | true |
| local wdio (TC90087_03, TC90087_04) | 3/3 |
| safety-scan | none |
```

## Usage receipt (all three bots): paste into each bot's setup

Paste the same block into the Review, Test and Fix Bot setups, with `<bot>` set to that bot's
role: `review`, `test` or `fix`. The scorecard reads model, tokens and cost only from these files
(SPEC-stage-2-receipts §4.4); it never runs `grok usage` itself and never prices tokens.

```text bot-contract:usage-text
Usage receipt (the last step of every run, after the report is written):
1. Your own session id is in the environment variable GROK_SESSION_ID. Run:
     grok usage "$GROK_SESSION_ID"
2. Save its stdout, unchanged, as usage/<bot>-<session-id>.json inside this run's report folder
   (the folder you wrote this run's report into). <bot> is your role: review, test or fix.
   <session-id> is the value of GROK_SESSION_ID.
3. If GROK_SESSION_ID is empty, longer than 128 characters, or holds anything other than the
   letters A-Z and a-z, the digits 0-9, ".", "_" and "-", treat it as unset: do not guess or look
   up an id. Write usage/<bot>-unknown.json containing exactly {"error":"GROK_SESSION_ID unset"}
   instead.
4. If grok usage fails (an error, or "No usage recorded"), save its error text as
   usage/<bot>-<session-id>.error.txt instead, and write no .json file.
5. Never edit, reformat, trim or summarize the JSON, and never copy its numbers into the report.
   From inside the report folder this does all of it (set bot= to your role):
     bot=review
     mkdir -p usage
     sid="$GROK_SESSION_ID"
     case "$sid" in *[!ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-]*) sid= ;; esac
     [ "${#sid}" -le 128 ] || sid=
     if [ -z "$sid" ]; then
       printf '%s\n' '{"error":"GROK_SESSION_ID unset"}' > "usage/$bot-unknown.json"
     elif grok usage "$sid" > "usage/$bot-$sid.json" 2> "usage/$bot-$sid.error.txt"; then
       rm -f "usage/$bot-$sid.error.txt"
     else
       rm -f "usage/$bot-$sid.json"
     fi
```

Example receipt paths (Review and Test Bot in the review-day folder, a failed `grok usage` from the
Fix Bot, and a Test Bot run where the id was unset):

```text bot-contract:usage-paths
20261120-afternoon/usage/review-0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03.json
20261120-afternoon/usage/test-0199f3d8-1b07-7c22-8f10-6a4e2d9b7c15.json
20261121-folderlevelsharing/usage/fix-0199f411-55aa-7e01-b3c4-0d9e8f7a6b21.error.txt
20261120-reporteditor/usage/test-unknown.json
```

Example receipt (the field names `grok usage` printed on grok 1.0.25; only the top-level `session`
object is read, `turns` and `modelUsage` are ignored):

```json bot-contract:usage-receipt
{
  "sessionId": "0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03",
  "session": {
    "inputTokens": 1843210, "cachedReadTokens": 1611904, "outputTokens": 41877, "reasoningTokens": 18342,
    "cacheCreationTokens": 0, "totalTokens": 1885087, "modelCalls": 63, "turnCount": 4, "apiDurationMs": 512340,
    "costUsdTicks": 21734500000, "primaryModelId": "grok-4.5",
    "modelUsage": { "grok-4.5": { "inputTokens": 1843210, "outputTokens": 41877, "costUsdTicks": 21734500000 } }
  },
  "turns": [{ "turnNumber": 1, "turnId": "t1", "inputTokens": 402113, "outputTokens": 9012 }]
}
```

The unset-id receipt, exactly:

```json bot-contract:usage-unset
{"error":"GROK_SESSION_ID unset"}
```

How the scorecard pays for each session: a Review Bot session pays for the review rows of its
folder's day and family (afternoon / reporteditor); a Test Bot session for the hand-checked rows of
that day and family; a Fix Bot session for the Fix Bot rows whose latest artifact is in its folder.
One report folder is one run.

## After pasting

1. Let one review day run through all three bots.
2. Run `bash skills/harness-scorecard/scripts/run.sh collect`, then `run.sh status`.
3. Check:
   - no new `UNKNOWN_TRIAGE_CLASS`, `AMBIGUOUS_FAIL` or `NO_TC_ID` quarantine entries;
   - `review.unchecked-prod` stops growing for calls made after the paste;
   - that day's archive has `usage/*.json` from each of the three bots (no `*-unknown.json`, no
     `*.error.txt`), and `run.sh status` shows a Grok session row (`session-usage:grok:<id>`) for each,
     with a reported cost or a named reason. The first real receipt also settles the open checks
     in SPEC-stage-2-receipts §8: the grok 1.0.62 field names and whether `cachedReadTokens` is still
     in `session`.
4. If a check fails, compare the bot's file with the examples above.
