# SPEC: duplicate failures skip the hand repro; filed tickets carry the test login (2026-11-23)

Owner asks of 2026-11-23, answered the same day: (1) a filed defect fills in the test user's password — accepted with
the narrow scope below; (2) every failure is checked against the previous failures and a duplicate skips the hand
repro and is reported — look back 7 days. Defaults the owner did not override: same TC only; a newer product build
still counts as a duplicate; a changed spec forces a fresh hand check.

Also in this branch (done): `outcome add` re-renders the call's run (any failure after the outcome is appended is
exit 1 `RENDER_FAILED`, the outcome kept); a person's verdict wins on the page and in the action gate over the run's
hand check when it is conclusive and as new or newer, or inconclusive (BLOCKED / INCONCLUSIVE) and strictly newer
(TC78888, afternoon 2026-11-21; review 2026-11-23).

## L1. Login in a new Jira ticket (`run.sh file`, SPEC-actions F4 amended)

- On a **create** (no open ticket names the TC), `file` appends one line to the ticket's **Environment** section:
  `Login: <user> / <password>` from the case file's `account.user` and `account.password` — the test's own login
  account (the spec's constant, or the console's CI password standing in for it: `derived:account.ciPassword`).
  - empty password → `Login: <user> (no password)`; unresolved password → `Login: <user> (password not known)`;
    unresolved user → no line.
  - Never `ciPassword` / `webServerPassword` as such, never any other secret field.
- The password is added by the script at send time, after `ticket.json` is validated. The agent never sees or writes
  it (`ticket.json` still refuses any password or secret value: `FILE_FAILED`), so it never enters a transcript.
- Nothing `file` writes or prints holds the password: the JSON line, `<slug>.result.json`, `<slug>.attempt.json`,
  the jira-linked Outcome. Only the Jira create payload carries it (a refused create's Jira error text has it
  replaced by `[redacted]`). The report page's Login row and `{{login}}` steps show it as before (SPEC-report-render
  "Login row", unchanged); `file` re-rendering the page adds it nowhere else.
- The **linked** path (one evidence comment on an existing ticket) is unchanged: no login.
- The password is passed to the Jira create call as an extra secret: a refused create's error text has it redacted
  (raw and JSON-escaped) before the 300-character cut, so no part of it survives the cut; `withoutPassword` stays as
  a second net.
- Note (review 2026-11-23): a person FAIL PRODUCT with no hand evidence (REPRO.md) in this run: `file` refuses (no
  hand evidence); report a hand check or let a hand check run.
- Acceptance: create payload description has the line under Environment; comment payload has none; a temp-root run
  of `file` leaves no file containing the password; the empty / unknown / unresolved-user cases.

## D1. R-DUP: a duplicate of a recent failure (SPEC-rule-engine, new built-in)

- Runs in decide **after R-HAND and R-CARRY** (they win when they decide) and before the judge, on a case no
  terminal rule decided. Pack param `duplicateWindowDays: 7` (`rules/wdio-jenkins.json`).
- It matches the latest earlier call (an earlier run) of the **same caseKey** that has a result of its own (Jira key,
  owner, hand result). **Rule-decided calls never become the subject:** a call decided by R-HAND,
  R-CARRY or R-DUP is passed over even when it is KNOWN with a ref, unless it has its own jira-linked key, its own
  settlement or its own hand record (a hand file naming its caseId, or an `outcome add` record whose `settles` names
  it). So a person's BLOCKED / INCONCLUSIVE on the latest call is that call's result, and R-DUP decides nothing.
- **Rules see every call in the window:** history keeps the shown five calls per caseKey (`calls`, for R-CARRY, the
  judge and history readers) and adds `windowCalls`: those plus every earlier call reviewed within
  `duplicateWindowDays`. R-DUP reads `windowCalls`, so five daily rule-decided calls never hide the checked call.
- The match holds when ALL of these hold:
  - reviewed at most `duplicateWindowDays` days before the review date;
  - the **same signature** (both non-null);
  - spec and helpers unchanged since that call (`specChangedSince` is `[]`; null / unknown → no match);
  - the TC was not seen passing since (no clearance Outcome on that call or a later call of the TC);
  - Library / iServer build changes are ignored.
- The earlier call's result decides (else no decision and the case goes on to the judge and the hand check):

  | earlier call | R-DUP decision |
  |---|---|
  | a Jira key (jira-linked outcome, hand `jira`, KNOWN ref) | KNOWN, that key |
  | settled by the owner | the owner's class and ref |
  | hand FAIL PRODUCT, no key | POSSIBLE PROD, already checked (handTo null: no hand repro) |
  | hand FAIL SCRIPT | SCRIPT |
  | PASS, BLOCKED, INCONCLUSIVE, no hand result | no decision |

- **A duplicate carries the earlier hand result:** the case gets the subject call's hand result as `hand` (the
  record of its hand settlement, or its own latest conclusive hand record behind an owner settlement; the same shape
  R-HAND's recent hand result has), so the ticket state follows it: a duplicate of a hand FAIL PRODUCT is
  `awaiting-approval` (approved once the owner approves `--for jira`; approvals match by caseKey), never
  `pending-hand` for a hand check that will not come. An owner settlement with no hand record carries nothing.
- Note: `Duplicate of <runId> (<reviewDate>, <class>): same signature <sig>, <what decided it>; hand repro skipped.`
  `decidedBy` `rule:R-DUP`, `rulesFired` names R-DUP.
- **The user is told:** the run's JSON line lists `duplicates: [{ caseId, tcId, of, ofDate, decided, jira? }]`; the
  report card note says it; SKILL.md tells the calling agent to name the duplicates to the owner. A duplicate is
  not in the hand selection (handTo null; the qa-test gate refuses `rule:R-DUP`), so no packet, no manifest entry.
  A later run's `hand` does not re-check an earlier open call decided by R-DUP or R-HAND either (already checked:
  skipped with a note in run.json `hand.notes`).
- A rule POSSIBLE PROD decision carries the Open / Expect steps the case contract requires (`rules/ruleProse.mjs`;
  before this, `validateCase` dropped every R-HAND POSSIBLE PROD decision).
- Known gap: a run resumed after a crash at `decided-by-rules` re-renders without `duplicates` in its JSON line.
- The scorecard's areview reader keeps working (an unknown rule id is a rule decision).
- Acceptance: unit table for every row and every blocker (8 days old, other signature, spec changed, spec unknown,
  cleared, PASS earlier); decide order (R-HAND / R-CARRY first); a pipeline test: a re-run within 7 days of a FAIL
  PRODUCT hand check with the same signature hands nothing and lists the duplicate.
