# Phase-by-phase dashboard eyeball — does every stage show its real inputs, outputs and reasoning?

Paste the block below as a session brief. It is self-contained.

**Model:** Opus. **The operator drives this one** — the agent runs the phases and prepares each
check, the human looks at the screen and rules. See "Why a person has to look" below; this is not
delegable in its current form.

**Runs before [`model-tier-ab.md`](model-tier-ab.md).** There is no point A/B-testing which model
drafts a phase until we can see what each phase actually consumed and produced.

---

Eyeball every phase of a live `qa-plan-orchestrator` run in the run-trace dashboard, one phase at a
time, and rule on whether the run is HONESTLY REPRESENTED: are the inputs it really read shown, are
the artifacts it really wrote shown and browsable, and does the page say how that evidence was
USED. All six stages of `plans/2026-07-30-bcin-8194-annotation-fixes.md` are implemented and merged
— Stage 6 is [PR #544](https://github.com/xuyin_mstr/qa-skills/pull/544), merge commit `ebf43b2e`.
**There is no Stage 7.** This is a new verification phase added after the fact, because the six
stages fixed the declaration machinery and nobody has yet watched it work end to end.

**Read `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` before you touch anything** —
particularly Gotchas 5, 6, 16, 19, 20 and 21, which are the ones that decide whether something you
see on screen is a defect or the design. Cut a fresh worktree from `origin/main`; run `npm ci` if
`node_modules` is empty.

## This rides on the run that eye-checks Phase 2 already needs

**Do not budget a second run for this.** [`eye-checks.md`](eye-checks.md) Phase 2 needs one
end-to-end run to close checks 1.6, 3.9 and 3.7. This eyeball is that same run, executed one phase
at a time with a pause after each. Doing them together is the whole point: 1.6 asks "does the
dashboard look right with real artifacts loaded", and that question is answered phase by phase, not
by one screenshot at the end.

Budget, measured from the 2026-07-28 run: **~6.4 hours wall clock, ~270k tokens, and 5 of its 14
stage attempts errored and needed intervention.** Add the pauses. **Confirm the feature with the
operator before starting** — it costs hours.

## Why a person has to look

Handoff Gotcha 6: **screenshot capture through the browser pane returns blank frames against this
dashboard.** Stage 1's own visual polish check was never performed for exactly this reason; layout
was verified numerically instead (element widths, overflow, row heights). An agent can read the DOM
and assert that a row exists. It cannot tell you the page is confusing, that a heading lies, or
that a table is unreadable at the width it renders at. That judgment is the deliverable here.

So: the agent runs each phase, then states which URL to open and what to look for. The operator
looks and rules. Record the operator's verdict, not the agent's inference from the DOM.

## Setup

The dashboard on **port 4317 is the operator's own long-running instance — use it, do not restart
it and do not take the port.** If the agent needs its own instance for DOM inspection, use 4318:

```bash
node tools/run-dashboard/server.mjs --port 4318
```

The run's own URL is `http://localhost:4317/#qa-plan-orchestrator/<FEATURE>/<RUN_ID>`.

Drive the run one phase at a time rather than end to end — `scripts/run.sh` is the phase-order
authority, and `scripts/lib/runPhase.mjs <phase> <FEATURE> <RUN_DIR>` runs a single phase. After
each phase returns, STOP and do the three checks below before starting the next. A phase that
halts (exit 2/3/5/7/8) is itself a case worth eyeballing: the halt document and the failed step
should both be visible on the page.

## The three checks, at every phase

These generalize the operator's original framing, which used PR analysis as the example.

**1. Are the phase's INPUTS saved and shown?** Everything the phase read should appear under
`inputs`, and every row should open. For a dispatching phase that means two rows per subagent call,
not one — the prompt AND the dispatch manifest are both inputs (a deliberate Stage 1 decision).

**2. Are the phase's declared ARTIFACTS saved, shown, and browsable?** Compare three things and say
which disagree: what the phase DECLARES, what the page RENDERS, and what is actually on disk in the
run dir. Click through to each artifact and confirm it opens as text rather than downloading or
erroring.

**3. Does the page document HOW the evidence was USED?** This is the one that is not mechanical and
the reason a person is looking. A phase can list every file it read and still leave a reader unable
to say what it did with them.

### Worked example — phase 1, the GitHub leg

This is the operator's own example, spelled out. Do the equivalent for every other phase.

1. **Input saved?** The GitHub fetch is a subagent dispatch, so `inputs` must show the rendered
   prompt AND the dispatch manifest for the `qa-evidence-github` call. Open the prompt and confirm
   it NAMES every linked Jira key it resolved — Stage 3 step 3 made that a requirement, and a
   prompt that names none is the regression it was written against.
2. **The three artifacts saved and shown?** Phase 1's GitHub family declares four paths:
   `github_diff_<KEY>.md`, `github_raw_diff_<KEY>/index.md`, `github_traceability_<KEY>.md` and
   `evidence_state_<KEY>.json`. All four should render under `outputs` and all four should open.
   **`github_raw_diff_<KEY>/` is where check 3.9 gets answered** — open an actual `.patch` and
   confirm it renders readably rather than downloading. Stage 1 added `.diff`/`.patch` to the
   server's `TEXTUAL` set; no run has emitted one yet, so this is the first look.
3. **How was the PR used?** From the page alone, can a reader say which PRs were found, why each
   earned its row, and what was concluded from its diff? The traceability table should carry one
   row per change with a `state` column, and the raw-diff index should map every `change_id` to its
   patch file and its traceability row. If the page shows four artifacts but a reader still cannot
   trace one PR from "found" to "this is what it changes", that is a finding.

## Per-phase checklist

Fourteen phases, in `PHASE_TO_GATE` order. For each: run it, then answer the three checks.

Where a row says "read the declared list off the page", that is deliberate — the point of the
exercise is to compare declaration against reality, and handing you a list to tick off would let a
wrong declaration pass unnoticed. The anchor facts below are the ones verified in source.

| # | Phase | Anchor facts to check against | The "how was it used" question |
|---|---|---|---|
| 0 | `phase0` runtime setup | Writes `task.json` and `run.json`; these are the one input EVERY phase declares. Also writes `runtime_setup_<KEY>.json`. Phase 0 is the only phase where absent state files are normal, not missing. | Does the page show which credentials resolved and which did not? Stage 2 made phase 0 stop claiming success on missing env — a `missing_env` step should be visible as a failed STEP, and should be counted in `errors_recorded`. |
| 0.5 | `phase0_5` UX preflight | Gates on Figma/UX evidence when a design link is supplied. Halts with exit 3. | If it halted, is the halt readable on the page — which link, which tier failed, what the escape hatch is? If it passed, is it visible that it ran at all? |
| 1 | `phase1` evidence gathering | Declares PER REQUESTED FAMILY, never a flat list (Gotcha 16). jira → `jira_issue_`, `jira_related_issues_`; confluence → `confluence_design_`, `design_contracts_`; github → the four above; figma → `figma_metadata_`. Plus `phase1_<family>_output.md` per dispatch, and the supporting-issue pair when requested. On the 2026-07-28 run this was **13 declared outputs, up from 4**. | Per family, the same three questions as the GitHub worked example. For jira: does the page show the `## Linked Key Inventory` table and the harvested comment stream, or just a file name? |
| 2 | `phase2` artifact index | Writes exactly `context/artifact_lookup_<KEY>.md`. | Does the index actually list what phase 1 produced, and does the page make it clickable through to each one? |
| 2.5 | `phase2_5` coverage spine | Writes `coverage_spine.json`. **This is where a collapse can halt with exit 8** and write `halt_phase2_5_collapse.md`. | If it halted: is the halt document reachable FROM THE DASHBOARD, not just from the terminal? Check 6.7 already ruled the document readable on its own; this asks whether an operator who lives in the dashboard ever sees it. |
| 3 | `phase3` coverage mapping | Writes `coverage_ledger_<KEY>.json` and `.md`. READS `coverage_spine.json` — one of the shared inputs Stage 4 made visible. | Does the page show the ledger deriving from the spine, or do the two look unrelated? Check `coverage_spine.json`'s `touched_by` count on the artifact panel — Stage 4 took it from 1 to 9. |
| 4a | `phase4a` subcategory draft | Reads `coverage_spine.json`. Dispatches `qa-subcategory-drafter`. | Can a reader see which ledger rows became which scenarios? |
| 4c | `phase4c` compress | **Conditional** — only when `task.json` carries `drafting_mode: exhaustive`. A run without it has no 4c attempt, and that is correct, not a gap (this is why `phase4c` was legitimately absent from Stage 4's measurement). | If it did not run, does the page say "did not run" rather than rendering an empty phase that reads like a failure? |
| 4b | `phase4b` top-category draft | Reads `coverage_spine.json`. | Is the regrouping visible as a transformation of 4a's output, or does 4b look like it started from nothing? |
| 4.5 | `phase4_5` XF audit | Writes `xf_audit.json`, which Stage 4 declared as a shared input for `phase5b` too. | Does the page show one verdict per reservoir pattern — APPLIED / ALREADY_COVERED / SKIPPED — or only that the audit ran? |
| 5a | `phase5a` review & refactor | Reads `coverage_spine.json` AND `xf_audit.json`. Writes `review_notes_<KEY>.md`, `review_delta_<KEY>.md`, `phase5a_round_feedback.md`. Often MULTIPLE attempts — the 2026-07-28 run had `phase5a::1` and `phase5a::2`. | With more than one attempt, can a reader tell the rounds apart and see what changed between them? Each attempt keeps its own invocation row for exactly this. |
| 5b | `phase5b` checkpoint refactor | Reads `xf_audit.json`. Writes `checkpoint_audit_<KEY>.md`, `checkpoint_delta_<KEY>.md`, `phase5b_round_feedback.md`. | Same as 5a. Are the checkpoints and their verdicts legible? |
| 6 | `phase6` quality refactor | Reads `coverage_spine.json`. Writes `quality_delta_<KEY>.md`. | Does the delta show what the layering pass changed, or only that it ran? |
| 7 | `phase7` finalization | Writes `qa_plan_final.md`. Reads `coverage_spine.json` AND `objects_to_create.json`. Also writes `finalization_record_<KEY>.md`, `final_plan_summary_<KEY>.md`. | Does the page connect the final plan back to the spine it is supposed to cover? |

## Four things that will look like bugs and are not

Check these against the handoff before filing any of them.

1. **The page scrolls sideways** (Gotcha 5). Pre-existing, and it is the "Run record" card, not the
   tables — A/B'd against an unmodified instance. Real, but already known and not this run's doing.
2. **A declared INPUT that is absent is not a violation; a declared OUTPUT that is absent is**
   (Gotcha 19). Shared reads were all declared optional on purpose.
3. **`touched_by` counts optional reads too** (Gotcha 20). A file with a high touch count is not
   necessarily required by all of them; `declared` on the entry is what marks a requirement.
4. **An old run re-reported shows OLD numbers** (Gotcha 21). Declarations are recorded into
   `trace.jsonl` at run time, so regenerating `run_report.json` over a finished run proves nothing
   about current code. This eyeball must be done against a LIVE run for that reason.

## What to record

For each phase, one line per check: **PASS / FINDING**, and for a finding, what the operator saw
and what they expected. A finding is anything a reader of the page would get wrong — a missing
artifact, an unclickable row, a heading that misdescribes what is under it, or a phase whose
reasoning cannot be reconstructed from the page.

Group findings by whether they are a **declaration** defect (the phase does not say what it did),
a **rendering** defect (it says it but the page does not show it), or an **explanation** defect
(both are correct and a reader still cannot follow the reasoning). Those three have different
owners: `scripts/lib/cli/phaseDeclaredIo.mjs` and its two feeder modules, then
`lib/run-trace/dashboard/viewModel.mjs` and `tools/run-dashboard/static/dashboard.html`, then the
phase's own artifact requirements under `scripts/lib/promptDrafting/`.

**Do not fix anything mid-run.** A code change halfway through invalidates every phase already
eyeballed, and the run costs six hours. Collect, then fix in one pass afterwards.

## Verification and filing

Any fix that follows must pass the scoped gate (~70s):

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

Dashboard changes additionally need `npx vitest run tools/run-dashboard/ lib/run-trace/`. Check
`ps aux | grep -c "[v]itest"` before believing any subprocess failure — handoff Gotcha 28.

Update the "Remaining (ordered)" section of
`docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` with the per-phase verdicts and what you
could not check. **Do not delete the worktree.**
