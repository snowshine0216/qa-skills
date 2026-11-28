# Codex subagent dispatch

This repository's scripts are orchestrators: they emit `SPAWN_MANIFEST: <path>`
and stop. Codex, not the shell script, performs the dispatch.

For every request in `manifest.requests`:

1. Forward `request.dispatch.args.task` verbatim. It is the complete task
   contract; do not summarize, trim, or rewrite it.
2. When `request.dispatch.agentName` is present, require the matching project
   role in `.codex/agents/<agentName>.toml`; if it is unavailable, stop rather
   than falling back to a general-purpose agent. Only an entry with no
   `agentName` uses a general-purpose Codex subagent. Every named role is eligible
   for native dispatch through the active Codex session's matching project role;
   no role requires a different model provider. A source `tools: []` declaration remains a
   behavioral contract when the native runtime inherits parent tools: the child
   must stay response-only and the parent remains the sole artifact/receipt writer.
3. Before publishing any subagent response, write the parent-attested receipt
   at `request.dispatch.args.dispatch_receipt_path`. The child must not author
   this file. Write JSON with exactly these coordinates and provenance fields:
   `schema_version: 1`, `runtime: "codex"`, `agent_id` from `args.label`,
   `agent_type` from `dispatch.agentName` (or `"default"` when absent), the actual `model`,
   `model_source: "parent_attested_runtime"`, `profile_digest` as the SHA-256
   of the selected `.codex/agents/<agentName>.toml` when available (otherwise
   `""`; the runtime/model coordinates remain valid and the digest is reported
   as unavailable provenance), `dispatched_at` as an ISO
   timestamp, and `output_path` copied byte-for-byte from `args.output_file`.
   If the parent cannot attest the runtime/model, leave the receipt absent; the
   dashboard will report honest unknown rather than borrowing a Claude model.
   A fresh receipt-aware verification run will fail its provenance gate until
   the parent writes and validates this receipt. Legacy manifests that never
   requested `dispatch_receipt_path` remain outside that gate.
   Receipt intent is persisted on the trace call as `receipt_required`; folding
   is monotonic (`true` outranks unknown, which outranks `false`), so rewriting
   a manifest after dispatch cannot downgrade the gate. Exit verification uses
   this durable call evidence and never reinterprets a mutable manifest.
4. Run independent requests concurrently, then wait for all of them.
5. If `request.dispatch.args.output_file` is present and the task expects a
   response handoff, write the response exactly there. If the task tells the
   subagent to create its own artifact, verify that artifact instead; do not
   overwrite it with a chat response.
6. Re-run the script with its documented `--resume`, `--post`, or
   `--llm-output` option only after all required outputs exist.
   For automation-review, wait until `bash skills/automation-review/scripts/run.sh pending --run <run folder>`
   reports `summary.ready: true` (a plain exists-check passes too early in repair and retry rounds;
   `pending` compares each output's mtime with the dispatch time), or until every child has returned:
   `resume` turns missing judge or synth outputs into their repair round, and `hand-resume --finalize`
   dispatches a missing hand output once more, then closes the batch. A sequential (hand) manifest is
   dispatched one request at a time, each waited for (`written-since-dispatch`) before the next; a
   restarted batch skips requests already `written-since-dispatch`.

Role effort: `scripts/generate-codex-agents.mjs` sets each role's
`model_reasoning_effort` from its source tier (`haiku` low, `sonnet` medium,
`opus` high; ADR 0038). An `effort:` line (`low`, `medium` or `high`) in the
source `.claude/agents/<name>.agent.md` overrides the tier. For example,
`automation-review-hand` and `automation-review-fix` are `sonnet` with `effort: high`.
The routing rules: [Effort outside Magpie](magpie-routing.md#effort-outside-magpie).

The existing `SUBAGENT_RUNTIME` setting remains a Copilot/Claude dispatch
setting. Do not set it to `codex` and do not add a Codex shell-out: Codex uses
its native subagent workflow and inherits the parent session's permissions and
available tools.
