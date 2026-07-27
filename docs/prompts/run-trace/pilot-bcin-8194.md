# PILOT — instrumented BCIN-8194 re-run

**Model: Opus, supervised.** Don't paste this and walk away. Per the plan it is ~1.6 h and the
pipeline **halts at every `SPAWN_MANIFEST`** waiting for you to dispatch the subagent — roughly 14
dispatches (see the wiki-compile note below). It is a session you sit with, not a job you queue.

**Prerequisites: S5, S6 and S10 all merged.** ✅ All merged as of `9dc37936` (S10 = PR #430).
S10 especially — if `--refine` is still dark, the baseline is invalidated by our own later change.

**Two things verified after S10 merged that the original prompt did not know:**

1. **BCIN-8194 has no persisted feature decision.** `references/parity-map/` is **empty** (0 files),
   so Phase 2.5 halts with **exit 5** (`HALT_ROUTING_UNCONFIRMED`) unless you declare on the
   invocation. The declaration that reproduces the original run's decision — verified by running
   `resolveFeatureDecision` + `validateDecisionCompleteness` against it — is in the fence below.
   Do **not** shorten it to `--feature-type parity-port`: that resolves `capability_applicability`
   to `required` by default with a **null** `legacy_reference`, which is *decided but incomplete*
   (`DECISION_REQUIRED_WITHOUT_REFERENCE`) and strands the run.
2. **Phase 7 now really collects and compiles.** S10 found that S0's run-scoping had left
   `rawCollector` reading `output/<source>/<key>/` — which since S0 holds only `latest` and `runs` —
   so wiki injection collected **zero files for every feature** and was silently inert. Fixed. The
   consequence for this pilot: it will emit a `qa-wiki-compiler` `SPAWN_MANIFEST` at the end of
   phase 7 that **no run before this branch produced**. That is the ~14th dispatch, and it is
   expected, not a fault.

Copy everything inside the fence below into a fresh session.

````
Run the PILOT from plans/2026-07-26-run-trace-observability.md (revision 3) in the qa-skills repo:
one instrumented BCIN-8194 re-run on the S0-S6 + S10 pipeline.

Prerequisites: S5, S6 and S10 all merged — they are, as of origin/main 9dc37936 (S10 = PR #430).
S10 especially — if --refine is still dark, the baseline is invalidated by our own later change.
`git fetch` and verify before starting.

This is a supervised session. The run pauses at every SPAWN_MANIFEST for subagent dispatch; expect
~1.6 h and roughly 14 dispatches. Do not try to automate past the pauses.

Read plans/2026-07-26-run-trace-observability.md (revision 3) and the S4/S5/S6/S10 handoffs under
docs/handoffs/ first.

THE FEATURE DECISION — SUPPLY IT ON THE INVOCATION
references/parity-map/ is EMPTY, so there is no persisted decision for BCIN-8194 and Phase 2.5
halts with exit 5 (HALT_ROUTING_UNCONFIRMED). ADR 0025 forbids inference; the decision comes only
from the operator declaration channel or a persisted shard.

The original run (runs/20260724T084616Z-bd9fc994/task.json) decided:

    feature_type            = "parity-port"
    legacy_reference        = "MicroStrategy Web History List subscription"
    capability_applicability = "required"

Reproduce it exactly — a different decision makes this a re-run of a different feature, and the
whole point is a comparable baseline:

    --feature-type "parity of MicroStrategy Web History List subscription"

Verified against resolveFeatureDecision + validateDecisionCompleteness: that friendly form yields
parity-port / required / the reference above, decided:true, complete:true. Do NOT shorten it to
"parity-port" — that yields a null legacy_reference and fails completeness with
DECISION_REQUIRED_WITHOUT_REFERENCE.

Because capability_applicability is `required`, the CAPABILITY LANE IS ON. Expect the
required-consumption gate (exit 6) as a second, legitimate halt, and read
SKILL.md "Capability evidence lane" before deciding how to satisfy it. Neither halt is a defect.

THE INVOCATION
Run from the MAIN CHECKOUT, not a worktree: qa-plan-orchestrator's run.sh resolves output to the
main root from anywhere since S0, but agentRegistry deliberately resolves .agent.md against the
RUNNING checkout, so a worktree with edited agent definitions records different models.

    bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 \
      --feature-type "parity of MicroStrategy Web History List subscription"

No --dry-run (this is the real baseline), and no --resume / --run-id: both existing BCIN-8194 runs
are finalized (2026-07-18 and 2026-07-24), so a fresh invocation MINTS a third run dir rather than
being refused. That minting is itself output requirement 4 — verify it before anything else.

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
- A qa-wiki-compiler SPAWN_MANIFEST at the END of phase 7. This is NEW since S10 and expected.
  S0's run-scoping had left rawCollector reading output/<source>/<key>/ — which now holds only
  `latest` and `runs` — so injection collected zero files for every feature and was silently inert.
  S10 fixed it, so this pilot is the first run whose lessons actually reach the wiki. Dispatch it
  like any other. If it does NOT appear, that is a finding worth chasing, not a relief.
- Phase 7 writes references/parity-map/<KEY>.json into the repo (parity-map persist), and the
  wiki collect stages files under knowledge/raw/qa-plan-orchestrator/BCIN-8194/. Check
  `git status` after the run — knowledge/raw is gitignored, references/parity-map is NOT.
- Status alone is never a health signal: `spawn_pause` is status:"ok" and `skipped` carries several
  distinct meanings. Read `reason` — its first token is the outcome code, on purpose.
- If the completeness gate reports zero violations, prove it is live rather than inert before
  believing it (see output requirement 2).

DECISION GATE
Decision 11: S7 (cross-run index), S8 (annotations) and S9 (dashboard) are scoped AFTER reading the
report this produces. Do not start them. End the session with a recommendation on whether they are
worth building, grounded in what the report actually shows — in particular blind spot 8's test, that
annotations are only worth it if lib/eval-harness ever consumes them.

Finish with a handoff at docs/handoffs/<date>-run-trace-pilot.md carrying the report's actual
numbers, the confluence answer, and the S7/S8/S9 recommendation.
````
