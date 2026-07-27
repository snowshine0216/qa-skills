# S5 — LLM call records

**Model: Opus.** The whole step is a judgment call about what is derivable versus structurally
`unmeasurable`. Decision 7 forbids the easy path (subagent receipts), so much of the work is
resisting it correctly.

Copy everything inside the fence below into a fresh session.

````
Implement step S5 of plans/2026-07-26-run-trace-observability.md (revision 3) in the qa-skills repo.

Work in a worktree on a branch off origin/main. TDD per CLAUDE.md — tests before implementation.

STATE
- S0-S4 are on branch claude/run-trace-s4 (commit 1649b3aa, PR #424). If #424 is merged,
  `git fetch` and cut from origin/main. If not, cut from claude/run-trace-s4.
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
- lib/run-trace/agentRegistry.mjs — manifest `openclaw.agentName` -> .agent.md `model:`.
- lib/run-trace/llm.mjs — assemble the record.
- Hooks in spawnAgents.mjs / spawn/runSpawnPhase.mjs.
- Convert spawnAgents.mjs:26 (the `.prompt.txt` sidecar write) — S4 deliberately left it to
  you, because that sidecar is one leg of the triple your llm record joins, so a step there
  had no reader until now.

WHAT I VERIFIED FOR YOU
(a) The plan's three registry claims are CORRECT — I checked the files, not the plan:
      .claude/agents/qa-spine-resolver.agent.md  -> model: sonnet
      .claude/agents/qa-xf-auditor.agent.md      -> model: claude-sonnet-4-6
      .claude/agents/qa-reviewer.agent.md        -> NO model: field  => inherited
    Two more worth pinning: qa-compress -> sonnet, qa-refactor -> opus. Note the model values
    are inconsistent in form ("sonnet" vs "claude-sonnet-4-6"); the registry must report the
    DECLARED STRING verbatim, not normalize it. Normalizing invents a fact.
(b) Agent definitions are MIRRORED at .claude/agents/ and .github/agents/. Both exist for every
    agent I checked and agreed. Decide which is authoritative and say so; a registry that
    silently prefers one will be wrong the first time they drift.
(c) Decision 7 is a HARD no on subagent receipts. `stop_reason` and `retry_count` are not
    missing hooks — they are unobservable from node, and buildLlmRecord in events.mjs ALREADY
    hard-codes both to unmeasurable() with that reason. Do not add a receipt, do not add a flag
    to enable one, and do not let a token count reported by an agent become the authoritative
    source for a dashboard field.
(d) buildLlmRecord already exists and is tested. Its `model` param defaults to unmeasurable(...)
    when absent, and `call_id` is the ONLY field schema.mjs validates for kind:"llm". That is
    thin on purpose — do not widen the schema without a migration argument, since records accrue
    on disk.
(e) The LLM call happens OUTSIDE node: node emits SPAWN_MANIFEST and exits, the agent dispatches,
    --resume re-enters a fresh process. S3 models this as a stage PAUSE — `open`, a `spawn_pause`
    step naming the manifest, and NO terminal stage row, byte-matching cost_events'
    open-with-no-close. Your llm record has to bracket ACROSS that process boundary: the open
    half is written by the process that emits the manifest, the close half by the resumed one.
    Decide how they join (call_id derivation is the obvious lever) and prove a resumed run
    produces ONE joined record, not two halves.

VERIFY (executed output in the same turn, nothing claimed done without it)
- Fixture test over BCIN-8194's real .orch-phase4a-* manifest + phase4a_output_r1.md +
  .prompt.txt -> one complete llm record.
- Registry test asserting the five model claims in (a), including qa-reviewer -> inherited.
- Absence test: every unsourced field renders unmeasurable WITH a reason, never guessed and
  never zero. `tokens: 0` is a real zero; `tokens: null` is "nobody looked" — the same trap
  buildIoRecord documents for `bytes`.
- A resumed-across-processes test proving the two halves join into one record.
- The offline end-to-end reaches phase2_5 and spawns — use it to show a real llm record from a
  real manifest.
- npx vitest run lib/run-trace/tests/ green; node test-support/qpo-ratchet/cli.mjs exits 0.

Finish with commit + push + PR, and a handoff at docs/handoffs/<date>-run-trace-s5.md.
````
