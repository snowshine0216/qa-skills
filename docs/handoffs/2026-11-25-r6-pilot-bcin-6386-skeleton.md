# Handoff: R6 pilot, BCIN-6386-formal skeleton approved; Bombadil run, results and scorecard next (2026-11-25)

Supersedes [2026-11-24-formal-coverage-r6-pilot.md](2026-11-24-formal-coverage-r6-pilot.md).

## Active work

- **Goal and accepted scope:** [SPEC-r6-pilot.md](../plans/2026-11-24-formal-coverage-scorecard/SPEC-r6-pilot.md)
  (owner-approved 2026-11-24): the first live behavior-model step, measured end to end. Items 1–4 are done; 5–7 remain.
  The detailed stage and qa-test-run of the pilot plan stay out of scope unless the owner asks.
- **Ticket:** [BCIN-6386](https://strategyagile.atlassian.net/browse/BCIN-6386); design = comment
  [1090191](https://strategyagile.atlassian.net/browse/BCIN-6386?focusedCommentId=1090191) + react-report-editor #1871
  developer spec rev. 5.
- **Branch:** `feat/r6-pilot-bcin-6386-formal` (local, not pushed), at this commit. `main` has moved on
  (`72d794ea4`, #1270): merge or rebase `main` into the branch before a PR. The primary checkout was on `main` when
  this was written; check out the branch before resuming (`main` lacks BG-16..18 and the pilot spec's blind rule).
- **Plan folder (gitignored, primary checkout):** `output/qa-test-plan/BCIN-6386-formal/`: `test-plan.md`
  (`Status: skeleton-approved`), `briefing.md`, `model/` (`XButtonRemoveOnBase.tla`, `.cfg`, `view-xbutton.ts`,
  `coverage.md`), `draft.frozen.{md,json}`, `formal/{runs.jsonl,coverage.json}`, `trace.jsonl`, `receipts/`.

## Evidence and decisions

**Done (SPEC items 1–4):**

| Item | Evidence |
|---|---|
| 1 Blind | Read only: Jira description/fields, comments ≤ 1090191, the seven PRs that comment lists (body, #1871 spec, diffs; no PR review comments). Not read before the freeze: `output/qa-test-plan/BCIN-6386/`, Linked Issues, later comments, issues/PRs after 1090191. Four strategy-test topics citing the old run were skipped (`report-authoring/panels-and-grid.md`, `editor-entry-and-app-context.md`, `save-commit-oracle.md`, `interaction-skills/network-injection.md`). **Leak to record:** a `grep -o` used to find them printed one line of them (an application name `APP_BCIN6386_ReportMode` and a run path); noted in the plan's Context. |
| 2 Full skill path | `feature-dir.mjs`, stamps start/end, stage trace on every step. `check-model-coverage` exit 0 (120 arrows, 62 to cases, 58 Not tested, cases and runs checked); `check-briefing` exit 0; freeze records `model` (surface `report-editor`, contract R1, sha256 of 4 feature + 3 base files); 27 cases frozen. |
| 3 Owner review | One review at the gate: **1 minute** (owner), Context + `stage.mjs --close --minutes 1`. Approved in chat by xuyin, 2026-11-25, after two changes (below). Q1–Q10 answered one at a time and moved to Assumptions. |
| 4 Base loop | `BG-16` (no standalone Template session), `BG-17` (no application/host context), `BG-18` (no Report Objects vs grid split) in `report-editor/backlog.md`, commit `5f0bd701a`; `check-base-registry` exit 0; registry vitest 59/59. |

**Model results:** feature rule `INV_GONE_STAYS_GONE` breaks (3 steps: open editor URL, Remove from Report, session
timeout → object back) → Q4. Base rules INV_NOLOSS (BG-11) and INV_ASK (BG-10) break as on the base. Reach targets →
TC-17 (paused), TC-09 (last metric), TC-19 (after executed unsaved template edit). Able-to-fail: removal arms Undo →
`INV_RFR_RESETS_UNDO` breaks in 2 steps
(`output/qa-test-plan/models/XButtonRemoveOnBase/20261124T104028Z-XButtonRemoveOnBase/`).

**TLC machine time:** check run `20261124T103858Z-XButtonRemoveOnBase` 8.9 s wall (17 states before the first break;
statechart bounds later reruns at 100,000 states, so it lists six rules "not checked"). Full run of those six rules
`20261124T104022Z-XButtonRemoveOnBaseHolds`: 229,095 distinct states, ~5 s, all hold, no deadlock. Able-to-fail run
~6 s. Coverage graph dump ~19 s per `check-model-coverage` call.

**Stage trace (wall minutes between stage calls):** sources 11.5 (includes the 2026-11-24 first session's failed
5.7-min attempt), draft 1.5, model-author ~0, model-run 3.2, coverage 2.9, freeze 0, questions 0.8, briefing 0.7,
owner-review open overnight (owner minutes: 1). Caveat for `r6-results.md`: authoring thought happens between REPL
calls, so model-author reads ~0 and the time lands in neighbouring stages; use the scorecard's token/USD split per step.

**Owner decisions (2026-11-25, all in the plan's Assumptions):**
- Q1 no Figma (ticket screenshot + adjusted strings); Q2 not a legacy port; Q3 environment `tec-l-1183620` (option
  not yet seen in its UI); Q4 a removal from the report is a working-instance edit (Save commits; Don't Save, Back,
  reload, timeout discard; Save As leaves the original); Q5 available while paused, applies at once; Q6 drag-out
  stays available, gated by 219, grid-only; Q7 "Clear all" in grid mode arms Undo; Q8 custom-group subtype is a
  TC-08 variant, failure = known limitation; Q9 hosts without the setting stay grid (known limitation); Q10 base
  gaps accepted for this plan.
- Approval changes: settings cases run in **WebStation**, not Workstation (browser-only testing); **Accessibility not
  applicable** (report editor has no accessibility support yet), TC-27 retired.

**Known gaps and questions:**
- TC-25 (Workstation desktop report editor) still needs the desktop client; owner to say whether to retire it.
- TC-06 (older Library server) may be moot in WebStation (an older server's WebStation lacks the code); settle in
  the detailed stage.
- Developer alignment rows 1, 2, 3, 6, 8 in `briefing.md` are unanswered (fallback wording in PR #1871 body vs
  code/comment; drop-record residual; AC8–9 unverified; failure-path final state; custom-group subtype).
- The two failed early check runs (exit 2: a TLC record/string error, then an unlabelled hidden step) stay in
  `formal/runs.jsonl`; only the latest check run counts.

## Resume

**Remaining work, in order:**
1. **Owner:** answer TC-25 (keep or retire).
2. Check out `feat/r6-pilot-bcin-6386-formal`; merge `main` in.
3. **SPEC item 5, Bombadil run** on `tec-l-1183620` (ask first before any other environment):
   - confirm the option in WebStation (Library application > Report Settings > Remove Objects); set it to
     "Remove from the report" on a dedicated application (a shared-config write: confirm with the owner first);
   - copy a Tutorial report into `QA_LANE_1`'s My Reports, never the source; inventory diff before/after; password scan;
   - 10 minutes, D6 defaults plus one feature rule named after the model: **`INV_GONE_STAYS_GONE`** (within one editor
     session, after "x" with Remove from the report, the object is not in Report Objects until re-added; Q4 makes
     leaving out of scope for the rule), with `--allow-url` bound to the copy;
   - triage every violation; any user-visible one goes through the 2-of-3 human-paced replay gate; leads stay leads
     (ask before sending anything to developers);
   - `node skills/qa-test-plan/scripts/pbt-summary.mjs <run-dir> --surface report-editor --target <copy> --feature-key BCIN-6386 --triage ... --replay ...`.
4. **SPEC item 7:** `bash skills/harness-scorecard/scripts/run.sh collect && bash skills/harness-scorecard/scripts/run.sh read skills --dry-run`;
   confirm `BCIN-6386-formal` is listed (baseline `output/qa-formal-spike/2026-11-24/r6/scorecard-baseline.json`:
   357 `plan-scenario` rows, 13 plan folders). Then check the Formal verification tab on real data with Playwright,
   desktop and mobile, evidence under `output/playwright/`.
5. **SPEC item 6:** write `docs/plans/2026-11-24-formal-coverage-scorecard/r6-results.md`. The comparison may now read
   the old plan `output/qa-test-plan/BCIN-6386/`, the linked defects BCIN-10864..10936 and PRs #25667/#25675: which
   model-derived combinations (the 120 arrows, Results table) the old plan covers, which it lacks, and the reverse;
   cases, questions, alignment rows and BG rows the model produced; per-step tokens/USD/AI time/owner minutes from
   the scorecard; TLC time (above); the PBT run; an empty owner judgement line.
6. PR only when the owner asks.

**Environment (names only):** `QA_ENV_TEC_L_1183620_LIBRARY_URL`, project `B7CA92F04B9FAE8D941C3E9B7E0CD754`, lane
`QA_LANE_1`. Node REST to this host needs `node --use-system-ca`. Bombadil v0.8.0 (`~/.local/bin/bombadil`), TLC/Java
via mise, the statechart skill.

**Next action (owner, new session on the branch):**

```text
Continue the R6 pilot per docs/handoffs/2026-11-25-r6-pilot-bcin-6386-skeleton.md: do the Bombadil run (SPEC item 5)
on tec-l-1183620, then the scorecard collect and Formal-tab check (item 7), then r6-results.md (item 6).
```
