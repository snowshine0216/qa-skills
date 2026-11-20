# SPEC: No silent pending (New feature test)

Status: **approved by the owner 2026-11-20** (yes to every recommendation in §6). Branch `harness-scorecard-no-silent-pending` from `main` cf270b7df.

## 1. Problem

The New feature test tab shows 147 pending units under "Draft scenarios kept (not noise)" and 18 under
"Reported findings confirmed real", while Needs your input holds 6 cards (1 of them for these units).
A pending unit that no card, no date and no data event will ever settle is invisible debt: the owner
can't act on it and the rate never completes. The owner also can't tell from a finished qa-test-run
whether each issue was filed, without reading the run's prose.

## 2. What the live ledger shows (read-only, server on 8126, 2026-11-20)

### plan.coverage.precision: 147 pending, all one folder

- All 147 are draft cases of `qa-test-plan/blind-BCIN-9416-20261020`: a blind experiment folder,
  status `skeleton-approved` since 2026-10-20. BCIN-9416 has its own approved plan (2026-10-25).
- `planKeyOf` falls back to "any Jira key in the name", so the experiment counts as a BCIN-9416 plan.
- qa-test-plan has no status to close a plan that will never be approved: `parsePlan` accepts only
  `skeleton | skeleton-approved | detailed | approved`. The scorecard reads `superseded`/`abandoned`,
  but the skill can never write them. Any unapproved plan stays pending forever.

### run.detection.precision: 18 pending, all "no Jira key and no answer"

| Group | Units | Why no key | Who can settle it |
|---|---|---|---|
| BCIN-6386 run 20261118-0952 I-01..I-04, I-06, I-07 | 6 | Recurrences of run 1's issues, filed as BCIN-10864, 10866..10870. The run says "recurs BCIN-10866" in prose, but writes no `- Jira:` bullet: the template says the bullet is for a defect filed from *this* run's candidates. | The data: same title as a keyed issue of an earlier run of the same feature |
| BCIN-6386 run 0952 I-08, I-13, I-14, I-15 | 4 | Suspected or intermittent: by the rules only confirmed issues enter Defect candidates, so they never get a verdict or a key. The run wrote "Owner decides". | The owner (a card), or the run (a fresh try) |
| BCVE-11350 run 20261118-1132 I-01, I-06, I-08, I-13, I-14, I-23, I-25 | 7 | Same: suspected, no filing decision. The run is paused. | The owner, or the run when it resumes |
| BCIN-1140-web run 20261112-1011 I-01 | 1 | No key | Already a card in Needs your input |

The 11 suspected ones become cards only on 2026-11-25 (7 days after the run), and then as "Which Jira
defect is this?", which is the wrong question for an issue nobody filed.

## 3. Rule (applies to every New feature test unit)

**Every pending unit names what settles it and when.** It is one of:

1. **Settled by data now**: the scorecard decides it, no person involved.
2. **Waiting for a dated event**: the reason names the event and date (e.g. "card on 2026-11-25",
   "30-day window ends 2026-12-14"). Not a person's work yet.
3. **Owner decision**: a Needs your input card exists now, one card per distinct issue or per plan,
   never per case.

A unit in none of these is a **stuck** unit: an invariant violation shown on the page, not a quiet
pending count.

## 4. Changes

### 4.1 qa-test-run: every issue records its filing decision (enforced at run time)

Each reader issue `findings/issues/I-NN.md` carries exactly one disposition bullet after `- Audit:`:

- `- Jira: [KEY](…)`: filed by this run **or a recurrence of an existing ticket** (template text
  widened to say so).
- `- Filing: not filed: false alarm (<why>)` or `not filed: by design (<source>)`.
- `- Filing: owner decides (<what is missing>)`: the run hands the decision to the owner.
- `- Filing: open (<next step>)`: allowed only while the run is running.

`validate-run` (lib/qa-plans) adds:
- `filing-missing`: a product issue with neither `- Jira:` nor `- Filing:`.
- `filing-open`: `- Filing: open` when the run is finished or paused.
- Before a run is finished or paused, the run must try to settle each suspected issue (a fresh-session
  try → confirmed → candidate, or drop with a reason). `owner decides` is what's left after that.

The SKILL.md step 7 line already requires `validate-run` to be clean before finishing, so no new
SKILL.md line is needed (it's near its line budget); the rule goes in `finding-template.md` and
`execution-rules.md`.

### 4.2 qa-test-plan: a plan can be closed

- Add `superseded` (with `- Superseded by: <folder>`) and `abandoned` to the accepted statuses.
- The skill sets `superseded` when a plan is split into platform folders or replaced by a new folder,
  and `abandoned` when the owner stops it.

### 4.3 harness-scorecard reader and metrics

- **Plan folders:** a folder that isn't a feature folder (`featureFolderKey` is null, e.g. `blind-*`)
  is left out of the plan rates as "experiment folder, not a feature plan". An unapproved plan whose
  feature has a later approved plan is left out as "superseded by <folder>" (covers old folders with
  no status).
- **Run issues:** read the `- Filing:` bullet into `facts.filing`: `false alarm`/`by design` →
  the run's verdict false-alarm; `owner decides` → a card right away (no 7-day wait).
- **Recurrence link (safety net for old runs):** an issue with no key whose normalised title equals a
  keyed issue of an earlier run of the same feature takes that key (`jiraKeySource: 'earlier-run'`,
  reason "same issue as <run> I-NN, linked KEY").
- **Card for an unfiled issue:** "The run did not file this issue. Is it real?" (Real / Not real),
  instead of "Which Jira defect is this?" when the issue says `owner decides` or is suspected or
  intermittent with no key.
- **Pending reasons with a date:** a run issue waiting for its card says "asked in Needs your input on
  <date>" (run end + 7 days, paused runs too).
- **Stuck invariant:** `metrics/invariants.mjs` flags a pending New feature test unit with no card,
  no date and no data event.

### 4.4 Run page: filing status per run

The run's units show "filed KEY / recurs KEY / not filed: reason / owner decides / no decision
recorded". "No decision recorded" on a run started after this change is a skill contract break and
counts as a data gap for the run (like `RUN_FORMAT_UNREAD`).

## 5. Expected numbers on today's data

| Metric | Pending now | After | How |
|---|---|---|---|
| Draft scenarios kept | 147 | 0 | Experiment folder left out; rate stays 108 / 116 |
| Reported findings confirmed real | 18 | 12, each with a card or a date | 6 recurrences linked by title (BCIN-10864/10866 real; 10867..10870 Will Not Fix count as false alarms, per the earlier owner note) |
| Needs your input | 6 | 6 now, +11 on 2026-11-25 at most | The 11 suspected issues are real owner decisions in legacy runs. From now on the run settles most of them itself (4.1). |

## 6. Owner decisions (all answered yes, 2026-11-20)

1. **Suspected and intermittent issues stay in the precision population** (recommended: they're what the
   AI reported, and you have answered several as real). Alternative: leave them out until decided.
2. **Cards for `owner decides` issues appear at run end**, not 7 days later (recommended). Legacy runs
   with no disposition keep the 7-day wait.
3. **Old runs:** apply the title match only (recommended), or also backfill `- Filing:` bullets into
   the BCIN-6386 and BCVE-11350 run folders by hand.
4. **Plan statuses `superseded` / `abandoned`** go into qa-test-plan, and the
   `blind-BCIN-9416-20261020` folder is left out by name (recommended) and also gets a
   `superseded` status.

## 7. Acceptance

- RED → GREEN tests for each change in 4.1–4.3 (lib/qa-plans, qa-test-run, harness-scorecard).
- Gate: `npx vitest run skills/harness-scorecard skills/qa-test-plan skills/qa-test-run lib/tests/noBridgeSelector.test.mjs lib/run-receipt lib/qa-plans` green.
- Scratch-copy collect: the numbers of §5; every pending unit on the New feature test tab has a card
  or a date; 0 stuck units; desktop + 390 px screenshots under `output/playwright/harness-scorecard/`.
- `validate-run` reports `filing-missing` on the live BCIN-6386 run 0952 (proves the check bites).

## 8. Deferred and defaults

- **§4.4 deferred** (review 2026-11-20): the per-run filing status row and "no decision recorded" as a
  run data gap are not built. Today the unit reasons carry the filing state, and `validate-run`
  blocks a finished or paused run with an undecided issue.
- **Default taken (reversible):** a wait with no card (a run still "running", a plan still open) is
  stuck 14 days after its date (`STALE_DAYS`, the same span as an idle fix being abandoned).
- **Review fixes (2026-11-20):** a decided issue (`- Filing: …`) is never title-linked; inferred
  "superseded" applies only to the bare-key folder and only to feature-folder replacements; platform
  siblings never close each other; explicit `abandoned` stays a miss; approved plans are never
  closed; `needs-info` in the candidates table does not hide the Filing decision.

- **Owner follow-up (2026-11-20, after the merge):** decision 2 widened. Every issue nobody filed
  (suspected or intermittent with no key, or `owner decides`) is asked at once when its run is finished
  or paused, legacy runs too: nobody will file it, so the 7-day wait settled nothing and the 11 cards
  sat at 2026-11-25. A confirmed issue with no key keeps the 7-day wait before its match card. The New
  feature test tab drops "Run-filed defects confirmed real" (`defect.precision` for qa-test-run): it
  repeated "Reported findings confirmed real", whose filed findings already take their defect's verdict.

## 9. Out of scope (seen in the sweep)

Automation review metrics (`review.prod-precision` 45, `fixdirect.*` 29, `hand.product-precision` 12)
have pending units with no reason code at all. Same rule, separate change.
