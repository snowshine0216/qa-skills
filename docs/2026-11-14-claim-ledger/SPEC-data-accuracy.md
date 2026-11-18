# Spec: Every number correct and explainable

Status: **draft for owner review** (2026-11-18). Parent: `METRICS-CATALOG.md`, `SPEC-nft-authentic.md`.
Skill: `skills/harness-scorecard/` (reader, metrics, queue, UI) and `lib/qa-plans/run-reader` (read only).
Prototype: `docs/2026-11-14-claim-ledger/prototype-da/index.html`.

## 1. Objective

Every number on the scorecard should hold up for eval: you can click it, see every defect or finding
behind it with the reason it counts, and open the evidence behind each one. This session covers
areas 2 (metric calculations) and 3 (UI). Area 1 (cost and time) follows in a later session.

**What the owner asked (2026-11-18):**
- Paginate every defect table, 10 per page, newest change first.
- Explain "Reported findings confirmed real 8 / 8" and "Defects the run caught 23 / 24 · 10 corrected":
  where the numbers come from and how to check them.
- Drill down to the missed scenarios.
- Prepare for eval: evidence of why a case was missed, why the AI failed to test it, or why it
  classified a product issue wrongly.

## 2. Owner decisions (2026-11-18)

1. **Won't Fix wins over a confirmed escape.** A defect that is archived or Won't Fix leaves every
   recall, even when you confirmed it as an escape. BCIN-10464 leaves run recall and escape recall.
2. **A reported finding is every product issue in the run's report:** each `findings/issues/I-xx.md`
   whose kind is product (confirmed, suspected or intermittent). Blockers (`B-xx`) and excluded
   items (`X-xx`) are not findings.
3. **An issue with no Jira key gets a suggested match.** The scorecard proposes the closest Jira
   defects on the same feature by title; you confirm one, or say none was filed.
4. **Evidence opens in the page,** in a read-only viewer limited to `output/qa-test-run/` and
   `output/qa-test-plan/`.
5. **Default, not asked:** a unit is tagged "corrected" only when your answer changed its outcome.

## 3. Findings (checked on the live ledger, collected 2026-11-18 09:55)

| # | Symptom | Cause |
|---|---|---|
| A1 | "Reported findings confirmed real" is 8 / 8 · 3 pending, from only 11 findings | The reader reads only the filing table (`DC-n`). Runs list 36 issues (`I-xx`). BCIN-10482's run has 10 and none are read; BCIN-9416's has 14 and 2 are read. Precision counts only what someone filed, which flatters it. |
| A2 | Run recall counts BCIN-10464 as its one miss | Confirmed escapes skip the genuineness rule. BCIN-10464 is Won't Fix, fix version "Never". The same applies to `escape.recall`. |
| A3 | "10 corrected" overstates your influence | `corrected` means "has any answer on file". Five of the ten are old "rejected" answers that the `ai-discovered` label now overrides, so they change nothing. |
| A4 | Some "missed at plan" escapes may be "found but not filed" | Title overlap suggests BCIN-9416 I-09 matches BCFR-6572 ("This report type is not supported"), and I-05 or I-03 match one of the BCGM schema-loading or unknown-error defects. If confirmed, the run found them and the miss was at filing, not plan. |
| A5 | No way to check a number | `/api/rows` exists but the page never calls it, and it gives no reason per unit. |
| A6 | Defect tables show every row in Jira key order | `dataTable` has no paging, and the Jira query does not fetch `updated`. |
| A8 | Older run folders are never read and never mentioned | 10 run folders have no `test-results.md` (older formats: `findings.json`, `findings.jsonl`). BCIN-9416's r2 folders hold 1 finding, and BCIN-152's r2 run holds 98 lines. They are skipped silently. |
| A7 | The evidence exists but is not linked | Each run keeps `audit/cases/TC-xx.md` (steps, expected, actual, times, screenshots), `audit/I-xx.md`, `findings/issues/I-xx.md`, `work/lane-brief.md` (the lane prompt), and `receipts/session-*.json` (the session id that names the transcript). Nothing connects an escape or finding to them. |

## 4. Changes

### 4.1 Read every issue a run reported (A1, decision 2)

- The run reader emits one `run-finding` row per `findings/issues/I-xx.md`. Its id becomes
  `run-finding:<runFolder>:<run>:I-xx` (no owner answers exist on the old `DC-n` ids, checked
  2026-11-18).
- **Facts on each row:**
  - `issueId`
  - `title`, from the `# I-xx:` heading
  - `issueKind`: confirmed, suspected or intermittent (`kind` stays `finding`)
  - `severity`
  - `cases`: the TC ids
  - `seen`
  - `jiraKey`
  - `jiraKeySource`: `issue-file` (a `- Jira: KEY` line), `filing-table` (the `DC-n` row that
    links to this `I-xx`) or `owner` (a confirmed match, §4.3)
  - `sourceRef`, `auditRef`
- A `DC-n` row that names no `I-xx` file stays as its own finding, as today (older reports).
- A run folder with no `test-results.md` is listed in Data coverage as `RUN_FORMAT_UNREAD`, with its
  path (A8). Reading the older formats is a later decision.
- **Precision:** a finding is real or a false alarm by the existing order: your answer, the run's
  own verdict, then the genuineness of its Jira defect. It stays pending while it has no key and no
  answer.
- **Expected after the fix:** 10 findings settle at once (7 on BCIN-6386, 3 on BCIN-1140), with 26
  pending. The pending count falls as you answer the match cards.
- **Measured 2026-11-18 (T3):** 6 / 10 with 26 pending. BCIN-10867 to BCIN-10870 were closed Won't
  Fix (fix version "Never") in Jira that day, so by decision 4 of SPEC-nft-authentic they count as
  false alarms.

### 4.2 Won't Fix leaves every recall (A2, decision 1)

- `run.detection.recall-observed` and `escape.recall` check genuineness for confirmed escapes too.
  Not real means left out, and unconfirmed means pending.
- **Expected:** run recall 23 / 23, escape recall 23 / 28.
- The leaked count and the escape step split still list BCIN-10464, tagged "Won't Fix, not counted".
  It is still your recorded answer.

### 4.3 Suggested Jira matches for unlinked issues (A4, decision 3)

- **Card:** a finished run's issue with no key and no answer, 7 days after the run, becomes a
  "Which Jira defect is this?" card in Needs your input. A run paused for 7 days or more counts as
  finished (default 2026-11-18: BCIN-9416's run paused on 2026-10-23 and never resumed).
- **Candidates on the card:** up to 3 defects on the same feature, ranked by title overlap. The
  `[Area]` prefix is ignored, and only defects with a score of 0.3 or more are shown.
- **Answers:**
  - one of the candidates → a `facts.jiraKey` correction on the finding;
  - "Another key", typed in;
  - "Not filed, but real" or "Not real" → a `verdict` correction.
- **Re-step check:** once a finding is linked to a defect that is a confirmed escape missed at plan
  or run, a second card asks "The run reported this as I-xx. Change missed-at to filing?" Yes
  writes `facts.missedAt = filing`. Your earlier answer is never changed without asking. Only a run
  dated on or before the defect's creation counts, and not a finding you or the run called not real
  (default 2026-11-18): a later run that reports an already-filed defect did not find it first.
- **Trial on today's data:** 13 of 33 unlinked issues have a candidate at 0.75 or higher, and
  BCIN-9416 has most of the ambiguous ones.

### 4.4 "Corrected" means your answer changed the outcome (A3, decision 5)

- A unit is corrected when its outcome on the corrected row differs from its outcome on the row
  before corrections.
- The tooltip on the "corrected" tag lists the answers on file, including the ones that changed
  nothing.
- **Expected:** run recall drops from 10 corrected to 3: BCIN-10445, BCIN-10667 and BCIN-10776,
  the Won't Fix defects you marked real.

### 4.5 "Show the units" on every rate (A5)

- Every rate on the New feature test tab (plan recall and precision, run precision and recall,
  escape recall) and on Automation review gets a "Show the N behind this" link. Exception:
  `defect.precision`, which the tabs scope by workflow and `/api/rows` cannot split that way. It opens a panel
  with up to four groups:
  - **Counted as a hit**
  - **Counted as a miss**
  - **Pending:** what it waits for
  - **Left out:** why. This group appears for run recall and escape recall only, e.g. "missed at
    plan, so the run could not catch it", "Won't Fix", "rejected escape".
- **Each row shows:**
  - the key or id, title, feature and date;
  - a one-line reason, e.g. "ai-discovered label, real (Done)" or "confirmed escape, missed at
    run";
  - a "corrected" tag only per §4.4;
  - an Evidence button (§4.7).
- **API:** `/api/rows` gains `reason`, `title`, `feature`, `leftOut[]` and `evidenceId` per unit,
  and the panel reads it. The metric functions return the reason; the UI never derives it.

### 4.6 Paginated defect tables (A6)

- `dataTable` shows 10 rows per page with Prev / Next and "Page 1 of 3 · 24 rows".
- Changing a filter or sort returns to page 1, and the page is kept in the URL (`tp`).
- **Default order:** Jira last updated, newest first. The Jira query adds `updated` (GET only), and
  rows without it fall back to created. A header sort replaces the default.
- An "Updated" column joins the defect tables. Every `dataTable` gets paging, including the
  feature table, which pages only when it has more than 10 rows.

### 4.7 Evidence for eval (A7, decision 4)

**One evidence bundle per escape-population defect and per run finding.** It is built when you open
it (`GET /api/evidence-bundle?id=<row id>`), from the ledger rows and a listing of the run and plan
folders. The ledger schema does not change. Sections, each listing what exists
and saying "none" when nothing does:
- **Plan:**
  - the frozen draft and its provenance, else the current plan's case files, labelled "current
    plan, not frozen" (BCIN-9416 was planned before the freeze step);
  - the case that should cover the defect: the linked issue's `cases`, else the closest frozen
    case by title, labelled "closest by title, not confirmed";
  - the plan session receipt, when stamped.
- **Run:** for each run of the feature (date, state):
  - the linked issue file and `audit/I-xx.md`;
  - the case audits `audit/cases/TC-xx.md` for the issue's cases or the closest case;
  - the screenshots those files cite;
  - excluded items (`X-xx`) whose title overlaps 0.3 or more, labelled "the run saw something
    similar and excluded it", which is evidence of a misclassification.
- **Session:**
  - `receipts/session-*.json`: the session id and model, with cost when present;
  - the lane brief (`work/lane-brief.md`, the prompt the lane got);
  - the transcript location (`~/.claude/projects/…/<session>.jsonl`), shown as a path to copy. It
    is never served: transcripts are outside the allowed roots and can hold anything.

**Viewer:**
- `GET /api/evidence-file?path=<relative path>` serves a file under the data root's
  `output/qa-test-run/` or `output/qa-test-plan/`.
- The resolved real path must stay inside one of those roots (symlinks included).
- Allowed files (narrowed after the security review, 2026-11-18): `.md` files, session receipts
  (`…/receipts/session-*.json`), frozen drafts (`qa-test-plan/<KEY>/draft.frozen.json`) and images
  (`.png .jpg .jpeg .webp`). No dotfiles. Other run artifacts can hold auth tokens and are never
  served. Size caps: 2 MB for text, 10 MB for images.
- Markdown is shown as escaped text. A relative image link in it is shown as an image through the
  same route. Nothing from a file is ever inserted as HTML.
- The server is loopback-only by default; `serve --public` (§4.10) opens it to the LAN read-only.

**Where it opens:** the evidence panel opens from the units panel, from the leaked and escapes
tables, and from the by-feature "Leaked" cell.

### 4.9 Evidence for plan cases (owner ask after sign-off, 2026-11-18)

The owner asked for the same evidence on the plan rates: how many expected cases the AI draft
covered, how many it did not, and the traces.

- **Units panel, every rate:** a "By feature" table above the groups gives hit, miss, pending, left
  out and the rate per feature. Clicking a feature filters every group to it; "All features" clears
  it. For plan recall that reads "covered" and "not covered" per plan.
- **Evidence button on every plan case** (`plan-scenario` scenario rows; the plan row is not a target).
  `GET /api/evidence-bundle?id=plan-scenario:…` returns `kind: 'scenario'`:
  - **header:** the case's standing in plan recall and plan precision, with the same reason the
    units carry (`planScenarioStanding` in `metrics/skills.mjs`), or "not counted" with why.
  - **coverage of the plan folder:** approved cases, covered (in the frozen draft), the ids not
    covered, drafted, the ids dropped, pending; and from the run folders: how many approved cases
    have a case audit, and the ids no run executed. A case audit whose own `Result:`/`Status:`
    line says "not run" (or not started, skipped) does not count as executed.
  - **the case in the plan:** its text in `draft.frozen.md` and in the approved plan
    (`cases/*.md`, then `test-plan.md`), from its case line to the next case or heading, capped at
    4,000 characters; each side says "Not in …" when absent. Plus the frozen draft (with provenance)
    and `briefing.md`.
  - **plan sessions:** the plan folder's receipts plus any session the cost ledger attributes to a
    row of that plan, once each, oldest first, with model, cost, start time and transcript
    location. The session whose time window contains the draft's `frozenAt` is tagged "wrote the
    frozen draft"; later ones "after the frozen draft".
  - **runs of the feature:** each run says executed (with the audit's result: pass, fail,
    blocked, partial), "case audit says not run", "not executed", or not read. An unread folder
    with session receipts "has no test-results.md yet"; without receipts it is "an older format".
    Each run lists its report, the case audit, issues whose `cases` name the case, the case's
    screenshots (cap 6) and its session and lane brief.
- **Reason wording:** plan recall's miss now reads "in the approved plan, not in the frozen AI
  draft (added in review or a later revision)" and precision's miss "in the frozen AI draft, not
  in the approved plan (noise)". "Added by a person" was a claim the data cannot back: BCIN-6386
  TC-31 to TC-55 came from the AI's own round-2 revision after run 1.
- **Known gap the panel shows:** only BCIN-6386 has plan session receipts. BCVE-11350 and
  BCIN-152 show "No plan session was recorded for this plan".

### 4.10 LAN read-only (owner ask, 2026-11-18)

The owner asked to make the site visible to everyone, not only 127.0.0.1, and chose LAN read-only
over full access or an internet tunnel.

- `serve --public [--port N]` binds `0.0.0.0` and prints `lanUrls` (one per external IPv4 address)
  and a note. Without `--public` nothing changes: loopback bind and the DNS-rebinding Host guard.
- Reading: every page, API route, units panel, evidence bundle and evidence file is served to any
  Host. The evidence file allow-list (§4.7) is unchanged, so auth-token run artifacts stay unserved.
- Writing: `/api/refresh` and `/api/corrections` (and the Jira `ai-missed` label write that follows
  an answer) need a loopback peer address **and** a loopback Host, plus the existing page marker and
  origin checks. Anyone else gets `403 READ_ONLY`, including this machine through its LAN address.
- `GET /api/access` → `{ readOnly, public }`. A read-only viewer sees a note under the freshness line;
  Refresh, the answer buttons, reasons, typed keys and the local start hint are hidden.
- Not done: login, HTTPS, an internet tunnel. Anyone who can reach the port can read Jira titles,
  customer names in plans and test account names; that was the owner's choice.

### 4.8 Out of scope

- Area 1, cost and time: next session.
- Evidence for Automation review triage calls. Their sources are in `~/Work/qa-runs`, and the TC
  drill-down already shows each source path. They are a later slice of the same viewer.
- Opening transcripts in the page.
- Changing any answer you already gave.

## 5. Success criteria

1. Run recall reads 23 / 23 and escape recall 23 / 28 on the live ledger, and BCIN-10464 is listed
   as left out (Won't Fix).
2. Run precision counts 36 findings: 10 settled (6 real and 4 Won't Fix on the 2026-11-18 data) and
   26 pending, each pending one with a card or a reason.
3. Every rate on the New feature test tab, except the workflow-scoped `defect.precision`, opens a
   units panel whose hit, miss and pending counts equal the number shown.
4. "Corrected" on run recall reads 3.
5. Every defect table shows 10 rows per page, newest update first, and the page survives a reload.
6. For BCIN-10464 and BCFR-6572 the evidence panel opens:
   - the frozen draft;
   - the closest case's audit;
   - the run's issue list;
   - one screenshot;
   - the session id.

   A path outside the two roots, a `..` path or a symlink out of them returns 403.
7. The answer-key amendment for decisions 1, 2 and 5 is signed by the owner.

## 6. Risks

- **Ambiguous matches.** Title matching is weak on BCIN-9416, so the card always offers "Another key"
  and "Not filed". A wrong match would move a verdict, and every match is your answer, never
  automatic.
- **Pending grows.** Run precision goes from 3 pending to 26. That is the honest state, and the
  cards settle it.
- **Serving files.** This is the first route that reads files outside the ledger. The path checks
  get their own tests, and the security review checks them.
