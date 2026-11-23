# SPEC: duplicate failures skip the hand repro; filed tickets carry the test login (2026-11-23)

Owner asks of 2026-11-23, answered the same day: (1) a filed defect fills in the test user's password — accepted with
the narrow scope below; (2) every failure is checked against the previous failures and a duplicate skips the hand
repro and is reported — look back 7 days. Defaults the owner did not override: same TC only; a newer product build
still counts as a duplicate; a changed spec forces a fresh hand check.

Also in this branch (done): `outcome add` re-renders the call's run; a person's verdict as new as or newer than the
run's hand check wins on the page and in the action gate (TC78888, afternoon 2026-11-21).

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
- Acceptance: create payload description has the line under Environment; comment payload has none; a temp-root run
  of `file` leaves no file containing the password; the empty / unknown / unresolved-user cases.

## D1. R-DUP: a duplicate of a recent failure (SPEC-rule-engine, new built-in)

- Runs in decide **after R-HAND and R-CARRY** (they win when they decide) and before the judge, on a case no
  terminal rule decided. Pack param `duplicateWindowDays: 7` (`rules/wdio-jenkins.json`).
- It matches the latest earlier call (history `calls`, an earlier run) of the **same caseKey** that has a result of
  its own (Jira key, owner, hand result; calls decided by R-HAND / R-DUP are passed over) when ALL hold:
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
