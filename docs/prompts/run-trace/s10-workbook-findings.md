# S10 — close the workbook findings

**Model: Opus.** Looks mechanical, isn't: `#3` (`--refine` → phase7 hooks) is a second
finalization path and `#9` needs a generator. Findings `#2/#4/#6/#7` *are* well-specified and can
be peeled off into a separate Sonnet session if you want to parallelise.

**S10 must land before the pilot**, or our own change invalidates the baseline.

Copy everything inside the fence below into a fresh session.

````
Implement step S10 of plans/2026-07-26-run-trace-observability.md (revision 3) in the qa-skills
repo. It must land BEFORE the pilot/backtest, or our own change invalidates the baseline.

Work in a worktree on a branch off origin/main. TDD per CLAUDE.md — tests before implementation.

STATE
- S0-S4 are on branch claude/run-trace-s4 (commit 1649b3aa, PR #424); S5/S6 may also be merged
  by now. `git fetch` and cut from origin/main.
- The main checkout at /Users/xuyin/Documents/Repository/qa-skills may be STALE. Always
  `git fetch` and branch from origin/main by name, never from the local main ref.
- Read plans/2026-07-26-run-trace-observability.md (revision 3) and
  docs/handoffs/2026-07-27-run-trace-s4.md first.

WHAT EXISTS
- lib/run-trace/: schema.mjs, events.mjs, digest.mjs (pure); writer.mjs (appendTrace,
  appendTraceSync, traceStep); paths/runId/runResolution/stickyFlag/provenance (S0).
- skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs — stage + declared-io rows.
- .../postValidate/validationTrace.mjs — gate rows + run.json.validation_history.
- .../trace/stepTrace.mjs — recordStep / recordFailedStep / traceOutcomeStep (S4). Use this
  for any new step record. It resolves the attempt via resolveTraceAttempt(runDir, phaseId)
  from workflowState/phaseLifecycle.mjs.

CONSTRAINTS
- Build every record through lib/run-trace/events.mjs. A record failing validateRecord is
  REFUSED, not written, and the refusal itself counts as a trace loss.
- cost_events.jsonl stays byte-stable; it is the completeness gate's independent oracle.
- Anything on a path preceding process.exit must use appendTraceSync.
- Ratchet: 200 lines/module, 50/function — `node test-support/qpo-ratchet/cli.mjs`.
  postValidate/validationRunner.mjs is at 197/200; split it before adding anything.
- EVIDENCE_SOURCE_FILES in fixtureGeneration/fixtureSnapshotWriter.mjs is a hand-maintained
  import closure. A new import reachable from runtimeSetup/runtimeEnv.mjs reds
  fixtureSnapshotWriter.test.mjs until the module is listed. It bit S3.
- Guard every file you author: `tr -cd '\000' < FILE | wc -c` must be 0.

ENVIRONMENT
- This worktree has no npm install. Symlink node_modules to the main install and REMOVE it
  before committing — .gitignore's `node_modules/` does not match a symlink of that name.
- Offline end-to-end harness (no Jira, no network):
    FQPO_RUN_DIR=/tmp/r1 \
    EVAL_FIXTURES_DIR="$PWD/skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCIN-7289" \
    SPAWN_BRIDGE=orchestrator FQPO_FEATURE_TYPE="net-new" \
    bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-7289 --dry-run --resume
  It writes references/parity-map/<KEY>.json into the repo — delete it between runs.
- Full suite: 3 pre-existing failures ONLY — qaSkillDocumentationDiagrams x2 and runPhase2_5 x1
  (30s timeout in "(a) matching digest -> spine reused"). To prove a failure is pre-existing do
  NOT git stash — use `git worktree add --detach <scratch> <sha>` plus a node_modules symlink.
- All four test-all.sh gates must pass: vitest, `npm run test:isolation`, `npm run test:bash`,
  `npm run test:bash:cleanup`.

SCOPE — six findings.
  #3 wire --refine to the phase7 finalization hooks
  #2 drop the stale unconditional advisory
  #4 merge the contradictory SKILL.md sections
  #6 persist retrieval score/matchedTerms
  #7 fix the single wrong sentence
  #9 GENERATE the Stage Legend + workflow HTML phase rows from PHASE_ORDER
  (#8 becomes an eval case, not code)

THREE CORRECTIONS I VERIFIED — the plan's line numbers have drifted
(a) #7 is at skills/qa-plan-orchestrator/SKILL.md:687, not :686. The wrong sentence is
    "Compiled articles start as `status: draft` and must be reviewed before retrieval surfaces
    them by default." The CORRECT one is skills/strategy-knowledge/SKILL.md:271 ("...are
    immediately retrieval-eligible"). Fix the qa-plan-orchestrator line to match the owning
    skill's doc. Do NOT change retrieval behaviour — wikiRetrieval.mjs excludes only
    `deprecated`, and 47 of 589 articles are draft, so the rejected alternative would cut 8% of
    the catalog.
(b) #3 confirmed and it is worse than one file: `grep -c "wiki\|injectKnowledge"` returns 0 for
    scripts/lib/refine.mjs AND for every module under scripts/lib/refine/. --refine is a
    genuinely separate finalization path that bypasses phase7's post-finalization hooks
    entirely. While you are in there, convert cli/phaseDispatch.mjs:108 — the outer catch that
    swallows an injectKnowledge failure. S4 deliberately left it because you rewire that
    surface; instrumenting it before you did would have instrumented code you change. Use
    skills/qa-plan-orchestrator/scripts/lib/trace/stepTrace.mjs's recordFailedStep.
(c) #9 is NOT the "16 stages vs 14" error the plan describes — that claim is about the dashboard
    MOCKUP. I checked the real doc: skills/qa-plan-orchestrator/docs/
    qa-plan-orchestrator-workflow.html contains only 12 distinct phase tokens and no literal
    "14 stages"/"16 stages" string at all. The actual defect is that it is MISSING phases.
    PHASE_ORDER has 14 (verified at runtime). Generating the rows from PHASE_ORDER is still the
    right fix and the only thing that stops #9 recurring — but write the finding down accurately
    rather than repeating the plan's version.
    NOTE: that HTML file is currently modified-but-uncommitted in the worktree
    .claude/worktrees/qa-orchestrator-wiki-phase7-e15f15. Check it before overwriting.

VERIFY (executed output in the same turn, nothing claimed done without it)
- Re-run each workbook evidence command and show the output:
  `grep -c "wiki\|injectKnowledge" scripts/lib/refine.mjs` returns non-zero;
  `knowledge/raw/qa-plan-orchestrator/BCIN-8194/` exists after a --refine finalize.
- A test asserting the generated phase rows equal PHASE_ORDER, so #9 cannot recur.
- A test that a --refine finalize runs the same post-finalization hooks phase7 does.
- npx vitest run green except the 3 known; node test-support/qpo-ratchet/cli.mjs exits 0.

Finish with commit + push + PR, and a handoff at docs/handoffs/<date>-run-trace-s10.md.
````
