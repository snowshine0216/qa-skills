# PILOT — instrumented BCIN-8194 re-run

**Model: Opus, supervised.** Don't paste this and walk away. Per the plan it is ~1.6 h and the
pipeline **halts at every `SPAWN_MANIFEST`** waiting for you to dispatch the subagent — roughly 13
dispatches. It is a session you sit with, not a job you queue.

**Prerequisites: S5, S6 and S10 all merged.** S10 especially — if `--refine` is still dark, the
baseline is invalidated by our own later change.

Copy everything inside the fence below into a fresh session.

````
Run the PILOT from plans/2026-07-26-run-trace-observability.md (revision 3) in the qa-skills repo:
one instrumented BCIN-8194 re-run on the S0-S6 + S10 pipeline.

Prerequisites: S5, S6 and S10 all merged. S10 especially — if --refine is still dark, the baseline
is invalidated by our own later change. `git fetch` and verify before starting.

This is a supervised session. The run pauses at every SPAWN_MANIFEST for subagent dispatch; expect
~1.6 h and roughly 13 dispatches. Do not try to automate past the pauses.

Read plans/2026-07-26-run-trace-observability.md (revision 3) and the S4/S5/S6/S10 handoffs under
docs/handoffs/ first.

WHAT IT HAS TO PRODUCE
1. The first real run_report.json, and the durable runs/qa-plan-orchestrator/BCIN-8194/<id>.json.
2. The completeness gate exercised end to end on a real run, with its violations READ rather than
   assumed. If it reports zero violations, prove the gate is live rather than inert — the plan's
   own "gate-inertness proof" practice.
3. THE ANSWER: which path produces BCIN-8194's null confluence_page_title. S4 made this answerable
   and proved all eight paths in isolation, but has NOT answered it for BCIN-8194 — that is this
   run's job. BCIN-8194's task.json DOES have a seed_confluence_url, so no_seed_url is probably not
   it; the likely candidates are missing_env or no_page_id (the seed may be a tinyui link). Report
   what ACTUALLY fired, not what was expected.
4. S0's run boundary working for real: the re-run must MINT A NEW RUN DIRECTORY and leave the
   existing BCIN-8194 record untouched. Verify that BEFORE anything else — if it clobbers, stop and
   fix S0 rather than continuing. The nine hand-made backup directories exist because this failed
   silently before.

WATCH FOR
- A `version_drifted` tag: the root VERSION file bumps several times a day and non-monotonically,
  and BCIN-8194's original run straddled three bumps. Both version stamps are recorded on purpose.
- Trace-write loss: it is non-fatal by design, so check run.json's sticky flag and grep the phase
  logs under logs/ for `WARN [run-trace]` rather than assuming the trace is complete.
- The eval-fixture harness writes references/parity-map/<KEY>.json into the repo. Check
  `git status` after the run.

DECISION GATE
Decision 11: S7 (cross-run index), S8 (annotations) and S9 (dashboard) are scoped AFTER reading the
report this produces. Do not start them. End the session with a recommendation on whether they are
worth building, grounded in what the report actually shows — in particular blind spot 8's test, that
annotations are only worth it if lib/eval-harness ever consumes them.

Finish with a handoff at docs/handoffs/<date>-run-trace-pilot.md carrying the report's actual
numbers, the confluence answer, and the S7/S8/S9 recommendation.
````
