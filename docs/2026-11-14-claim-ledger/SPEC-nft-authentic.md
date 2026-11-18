# Spec: New feature test metrics you can trust

Status: **draft for owner review** (2026-11-17). Parent: `METRICS-CATALOG.md`, `SPEC-stage-3.md`.
Skill: `skills/harness-scorecard/`, plus one rule each in `skills/qa-test-plan/` and `skills/strategy-test/`.
Prototype: `docs/2026-11-14-claim-ledger/prototype-nft/index.html`.

## 1. Objective

The New feature test numbers must hold up before Stage 4 (knowledge center) and Stage 5 (eval)
build on them. This spec does three things:

- It fixes the bugs that skip plans, double-count defects and hide your answers.
- It adopts the owner's rules of 2026-11-17 for what counts.
- It shows escapes wherever AI-found defects are shown.

**What the owner reported (2026-11-17):**
- "Expected defects the run found" reads 0 / 1 with 44 pending.
- "Run-filed defects confirmed real" has 2 pending.
- The by-feature escapes are all zero.
- BCVE-11350 has no frozen draft.

## 2. Owner decisions (2026-11-17)

1. **TC ids are never reused.** An edited case keeps its id. A new or split case gets the next
   unused id, and a deleted id is retired. Plan coverage keeps matching by id; nothing compares
   content.
2. **Run detection is counted per feature,** and a miss is a confirmed escape (§4.4).
3. **Tables get Summary, Project, Release (Jira Fix Version/s), Assignee and Labels,** each with a
   dropdown filter, and every column sorts.
4. **A defect is real unless it is archived or resolved Won't Fix.** Open, Duplicate and Not
   Reproducible defects all count as real; nothing is pending for being open.
5. **BCVE-11350 gets a frozen draft** rebuilt from the planning session that wrote its first draft.
6. **No separate escape card on Overview.** The leaked count on the New feature test card is
   enough.

## 3. Findings this spec fixes (checked on the live ledger, 2026-11-17)

| # | Symptom | Cause |
|---|---|---|
| F1 | BCIN-6386 has no plan-coverage rows | `draft.frozen.md` lists cases as bullets (`- TC-01 …`). The reader reads headings only, so it finds 0 cases and skips the plan silently. `draft.frozen.json` has the 30 ids, but the reader never opens it. |
| F2 | BCVE-11350 has no plan coverage | The plan was written without the freeze step. The first AI draft survives in the planning session transcript (2026-11-13 08:39:36 UTC, before the owner's first answer at 08:49). |
| F3 | `escape.recall` stays 11 / 17 after the `ai-discovered` labels | Your answer `rejected` overrides the settled state `ai-found` on read, so the label is never seen. |
| F4 | Run recall 0 / 1 · 44 pending | (a) Run findings carry no verdict, so a found defect counts as *misclassified* (BCIN-10815). (b) One unit per run: the iOS feature's 4 runs count BCIN-10815 four times. (c) Every expected defect not reported waits 30 days. |
| F5 | Run precision unavailable (8 pending) | Findings never get a verdict; a finding's Jira defect is not used. |
| F6 | By-feature "Escapes" all zero | The column is `escape.rate` (customer escapes, 0 / 72), and the table never reads defect rows. |
| F7 | 2 pending in each "confirmed real" count | Open tickets were pending by rule 3: BCED-8036, BCVE-11686 (pipeline); BCIN-10665, BCFR-6617 (run). Fixed by decision 4. |
| F8 | RTT verify has no cost or model | The scorecard reads `output/rtt-verify/<KEY>/<run>/receipts/`, but nothing writes there. `strategy-test`'s cost helper writes a report the scorecard doesn't read. |

## 4. Changes

### 4.1 Plan coverage reads every frozen draft (F1)

- The case parser accepts bullet cases (`- TC-01 [P0] ★ Title (surface…)`) as well as headings, in
  both the draft and the plan.
- If `draft.frozen.md` yields no cases, the reader uses `draft.frozen.json` `caseIds` (with no
  titles, so ids match by id only).
- If it still has no cases, the folder is quarantined as `FROZEN_DRAFT_EMPTY` and shown in Data
  coverage, instead of being skipped silently.
- **Expected after the fix:**
  - BCIN-6386: precision 29 / 30, recall 29 / 34. Deleted: TC-30. Added: TC-31 to TC-35.
  - BCVE-11350 (after 4.2): precision 31 / 34, recall 31 / 53. Deleted: TC-04, TC-22, TC-34.
    Added: TC-35 to TC-56. Most of those are the Stage 2 export cases you asked for.

### 4.2 BCVE-11350 rebuilt freeze (F2)

- A one-off command writes:
  - `draft.frozen.md`: the verbatim first draft from the planning transcript;
  - `draft.frozen.json`: `schema qa-test-plan-frozen-draft/v1`, sha256,
    `frozenAt 2026-11-13T08:39:36.227Z`, the case ids, and
    `provenance: { kind: "rebuilt-from-transcript", session, line, rebuiltAt }`.
- It refuses to run if a freeze already exists.
- The reader copies `provenance.kind` onto the plan row. The plan-coverage drill shows a
  "rebuilt" chip, so a rebuilt freeze is never mistaken for a normal one.

### 4.3 TC id rule in qa-test-plan (decision 1)

- `skills/qa-test-plan/SKILL.md` gains one rule: never reuse or repurpose a TC id. A new or split
  case takes the next unused number, and a deleted id is retired.
- The plan check reports an error when a frozen-draft id that was deleted later reappears with a
  different title.
- No content comparison in the scorecard.

### 4.4 Run detection per feature (decision 2; F4, F5)

- **Finding verdict:** the run's own verdict when set. Otherwise it is the genuineness of the Jira
  defect the finding names. A finding of a finished run that names no Jira key, 7 days after the
  run, becomes a question in Needs your input (real / not real).
- **Expected defects:** one unit per (feature, defect). The population is the escape population of
  `SPEC-stage-3` on features `qa-test-run` tested:
  - **found:** escape state `ai-found` and real;
  - **missed:** a confirmed escape with missed-at = `run`;
  - **misclassified:** a confirmed escape with missed-at = `misclassified`.

  Escapes missed at `plan`, `filing` or `out-of-reach` are not the run's misses and stay out of
  this metric. No 30-day timer.
- `run.detection.recall-observed` = found ÷ (found + missed + misclassified). Its label becomes
  "Defects the run caught (of those it could catch)".
- This replaces the SPEC-stage-3 deferral "Re-scoring `run.detection.recall-observed` with
  confirmed escapes".

### 4.5 Genuineness (decision 4; F7)

New order. The first rule that matches wins:
1. Your correction.
2. Archived: real with positive evidence, otherwise not real.
3. Resolution Won't Fix **with** positive evidence: unconfirmed, in the review queue.
4. Resolution Won't Fix: not real.
5. Anything else: real. That includes open defects, Done, Duplicate and Not Reproducible.

This drops "unresolved = pending", "Done without evidence = unconfirmed" and "Duplicate or Not
Reproducible = not real". It changes every metric that uses genuineness: `defect.precision`, the
expected defects and `escape.recall`.

### 4.6 A label beats an old "rejected" answer (F3)

- When settle finds an AI claim label in Jira (`ai-discovered` or `ai-filed`) on an escape that
  you answered `rejected`, the row reads `ai-found`.
- Your answer and its reason stay in `corrections.jsonl` and in the row's history.
- A `confirmed` answer is never overridden; a confirmed escape with an AI label stays a label
  conflict, as today.

### 4.7 Escapes shown beside AI-found defects (F6)

- **New feature test, top counts:** "New-feature defects leaked" (confirmed escapes) sits next to
  "New-feature defects found by AI", with the split "plan N · run N · other N".
- **Overview:** the New feature test card shows the same leaked count. No separate escape card
  (decision 6).
- **Escape recall** (unchanged from SPEC-stage-3) = AI-found real ÷ (AI-found real + confirmed
  escapes), over defects on features `qa-test-run` tested:
  - numerator: defects there with an AI claim label (`ai-discovered` / `ai-filed`), Regression =
    Found by new feature testing, that are real (§4.5);
  - denominator: those plus the escapes you confirmed (`ai-missed`).
  - Candidates you haven't answered are pending; rejected candidates are left out.
- **By feature:**
  - new columns: AI-found real, Leaked (confirmed escapes on that feature, keyed by
    `escapeFeature`) and Escape recall;
  - `escape.rate` keeps its own column, renamed "Customer escapes".

### 4.8 Summary, Project, Release, Assignee with filters (decision 3)

- **Defect rows** additionally store:
  - `summary` (plain text, capped at 200 characters, escaped on render);
  - `assignee` (Jira display name or null);
  - `fixVersions`, which is already stored.
- **Feature rows:** the Jira reader also fetches each feature key seen on the plan, run and author
  lanes (GET by key, the same fields), into a new `feature` lane. Features are not defects, so
  they are never counted as one.
- **Every defect and feature table** shows Feature/Defect, Summary, Project, Release, Assignee,
  Status, Labels, then the existing columns. Defect labels are already stored; feature labels come
  with the feature fetch.
- **Filters:** one dropdown each for Project, Release, Assignee, Status and Labels (and Feature on
  defect tables), with the options taken from the table's rows. The Labels filter keeps rows that
  carry the chosen label.
- **Sorting:** every column header sorts. One click sorts ascending, a second descending, a third
  returns to the default order. Empty values sort last, and rates sort by value.
- Filters and sorts are per table and kept in the URL; "Clear filters" resets the filters.
- **Tables covered:**
  - the regression and new-feature AI-defect lists;
  - the escape list, the verified-defect list and the no-TC to-do;
  - the by-feature table.
- **Privacy note:** this widens the ledger from minimal Jira fields to include a person's name. The
  ledger stays local (primary checkout only), and the page stays loopback-only.

### 4.9 RTT verify cost and model through strategy-test (F8)

- `skills/strategy-test` gains a topic, `interaction-skills/rtt-verify-receipt.md`. When you
  verify an RTT defect with strategy-test:
  1. Create `output/rtt-verify/<KEY>/<yyyymmddThhmmZ>-<runtime>/`.
  2. Run `node lib/run-receipt/stamp.mjs --skill rtt-verify --run-dir <dir> --phase start`, and
     `--phase end` when done.
- The existing usage readers price the session and take its model. `rtt-verify` is already a
  stamp skill.
- The bots keep the `evidence.json` contract. No bot change in this spec.

## 5. Success criteria

1. On the live ledger, BCIN-6386 and BCVE-11350 have plan-scenario rows matching §4.1.
   `plan.coverage` includes both, and the BCVE-11350 drill shows "rebuilt".
2. `escape.recall` = 16 / 22 after a collect. The 5 relabelled defects count as AI-found.
3. Run recall shows no 30-day pending. Each (feature, defect) counts once. BCIN-10815 is
   *found*, not *misclassified*.
4. Run precision has a value. Findings with a Jira key take that defect's verdict.
5. "Confirmed real" shows 0 pending for open tickets. BCED-8036, BCVE-11686, BCIN-10665 and
   BCFR-6617 count unless corrected. Duplicate and Not Reproducible defects count as real.
6. By-feature Leaked for BCIN-9416 = 6. The New feature test count and its Overview card show 6
   leaked.
7. Each listed table shows the five columns. Each dropdown filters its rows, including by label.
   Each header sorts. The URL restores the filters and sorts.
8. A strategy-test RTT verify session writes a stamp under `output/rtt-verify/`. After a collect,
   its USD and model appear on the RTT verify tab.
9. The answer key and catalog are amended for §4.4 to §4.6 and signed by the owner.
   Every existing test passes, with fixtures updated only where this spec changes a rule.

## 6. Boundaries

- **Always:** keep reads read-only except the one existing `ai-missed` write; escape every Jira
  text field on render; keep corrections append-only.
- **Ask first:** any new Jira write; any change to the escape-candidate rules; storing more Jira
  fields than §4.8.
- **Never:** answer `corrections.jsonl` for the owner; overwrite an existing `draft.frozen.*`;
  estimate a date or a cost.

## 7. Proposed defaults (say if any is wrong)

1. A finished run's finding with no Jira key becomes a question after 7 days, not "not real"
   automatically.

## 8. Out of scope

- Content comparison of plan cases. Decision 1 makes ids stable instead.
- Stage 4 (knowledge center) and Stage 5 (eval).
- Changing the Jira Bot or QA-Test Bot.
