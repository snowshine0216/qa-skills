# S6 — reducer, metrics, completeness gate

**Model: Opus.** The highest-stakes step in the plan. A circular gate poisons every later reading,
and "same input → byte-identical output" is a design property, not a test you bolt on afterwards.

Copy everything inside the fence below into a fresh session.

````
Implement step S6 of plans/2026-07-26-run-trace-observability.md (revision 3) in the qa-skills repo.

Work in a worktree on a branch off origin/main. TDD per CLAUDE.md — tests before implementation.

STATE
- S0-S4 are on branch claude/run-trace-s4 (commit 1649b3aa, PR #424); S5 may also be merged by
  now. `git fetch` and cut from origin/main.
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
- traceStep keeps a synchronous call synchronous. stepTrace.mjs is async-only (its attempt
  source reads the run dir) — a sync target needs a sync attempt source first.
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

SCOPE
- lib/run-trace/report.mjs (pure), metrics/ extractor registry, status.mjs (run-status
  predicates) -> run_report.json + the durable runs/<skill>/<feature>/<run-id>.json.

WHAT WILL BITE YOU
(a) THE GATE MUST NOT BE CIRCULAR, and this is the whole point of the step. Expectations come
    from PHASE_ORDER x cost_events.jsonl ONLY, never from trace.jsonl — a lost write and a stage
    that never ran are the same absence in the trace. PHASE_ORDER has 14 entries (verified at
    runtime), and the entries are GATE ids like "phase_4a_subcategory_draft", NOT the phase ids
    like "phase4a" that trace records and cost events carry. workflowState/phaseLifecycle.mjs
    has the PHASE_TO_GATE map; the join needs it in reverse. Getting this backwards silently
    produces 14 "untraced stage" violations on a perfect run.
(b) A SPAWN IS A PAUSE, NOT A CRASH. S3 writes `open` + a `spawn_pause` step + no terminal stage
    row for every spawning phase, because run.sh exits 0 without calling the close hook. The
    median run pauses at every SPAWN_MANIFEST, so this is the NORMAL state. If you read
    open-with-no-close as a violation, every live run looks broken.
(c) A `skipped` STEP IS NOT A HEALTH SIGNAL ON ITS OWN. S4 emits four distinct `skipped`
    confluence paths meaning very different things (already_present, no_seed_url, no_page_id,
    missing_env) and four `failed` ones. The REASON carries the outcome code as its first token
    specifically so you can group by path without parsing prose. Do not aggregate on status
    alone.
(d) tracePurity.test.mjs's PURE_ENTRY_POINTS is ['schema.mjs','events.mjs','digest.mjs'] — I
    checked. It is NOT automatic: report.mjs, metrics/ and status.mjs must be ADDED to that array
    or the purity gate silently does not cover them. Note node:crypto is deliberately allowed
    (hashing is deterministic); node:os and node:process are not.
(e) `measured(null)` vs `unmeasurable(reason)` must never collapse. The confluence fetcher running
    and producing null is a FACT about the run; nobody having looked is a hole in the
    instrumentation. schema.mjs documents this and S4 depends on it.
(f) Mid-flight and abandoned runs are first-class (decision 13). Three runs on disk have
    finalized_at:null and have been untouched for months. Enumerate runs/*/ by DIRECTORY, never
    via the `latest` pointer, and render `not_yet_evaluated` for in_progress — never
    `violations`, or every live run looks broken.

VERIFY (executed output in the same turn, nothing claimed done without it)
- Determinism: same trace -> byte-identical run_report.json twice.
- Independence, two ways: import analysis showing the gate module never reads trace.jsonl for
  its expectations, AND a fixture where a stage is present in cost_events.jsonl and absent from
  the trace, which MUST raise a violation.
- Table-driven: truncated trailing JSONL, duplicate stage opens, an llm record whose output was
  deleted, a spawning phase with no close (must NOT violate).
- Status: finalized_at:null + stale trace tail -> abandoned; fresh tail -> in_progress.
- Run it against the run dir the offline end-to-end produces, and against BCIN-8194's real run
  dir if one survives.
- npx vitest run lib/run-trace/tests/ green; node test-support/qpo-ratchet/cli.mjs exits 0.

Finish with commit + push + PR, and a handoff at docs/handoffs/<date>-run-trace-s6.md.
````
