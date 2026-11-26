# Grok subagent dispatch

This repository's scripts are orchestrators: they emit `SPAWN_MANIFEST: <path>`
and stop. Grok, not the shell script, performs the dispatch.

For every request in `manifest.requests`:

1. Forward `request.dispatch.args.task` verbatim. It is the complete task
   contract; do not summarize, trim, or rewrite it.
2. When `request.dispatch.agentName` is present, dispatch with
   `spawn_subagent({ subagent_type: agentName, prompt: task, description: label })`.
   When `agentName` is absent, use a general-purpose Grok child. **Exception:**
   do not dispatch `qa-capability-summarizer` or `qa-capability-draft-resolver`
   through an unconstrained Grok child. Their `tools: []` contracts are
   provenance trust boundaries; keep those lanes on the existing hardened
   runtime.
3. Before publishing any subagent response, write the parent-attested receipt
   at `request.dispatch.args.dispatch_receipt_path`. The child must not author
   this file. Write JSON with exactly these coordinates and provenance fields:
   `schema_version: 1`, `runtime: "grok"`, `agent_id` from `args.label`,
   `agent_type` from `dispatch.agentName` (or `"default"` when absent), the
   actual parent model slug (`grok-4.5` or `grok-4.6`),
   `model_source: "parent_attested_runtime"`, `profile_digest` as `""` (Grok
   has no separate child profile file; the runtime/model coordinates remain
   valid and the digest is reported as unavailable provenance), `dispatched_at`
   as an ISO timestamp, and `output_path` copied byte-for-byte from
   `args.output_file`. Do not copy a Claude or Codex pin onto a Grok receipt.
   If the parent cannot attest the runtime/model, leave the receipt absent; the
   dashboard will report honest unknown rather than borrowing a Claude model.
   A fresh receipt-aware verification run will fail its provenance gate until
   the parent writes and validates this receipt. Legacy manifests that never
   requested `dispatch_receipt_path` remain outside that gate.
   Receipt intent is persisted on the trace call as `receipt_required`; folding
   is monotonic (`true` outranks unknown, which outranks `false`), so rewriting
   a manifest after dispatch cannot downgrade the gate. Exit verification uses
   this durable call evidence and never reinterprets a mutable manifest.
4. Run independent requests concurrently, then wait for all of them
   (parallel manifests).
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

Keep step 4's concurrent-independent-requests path for parallel manifests.
Step 6 still applies after a parallel batch: `--resume` once all required
outputs exist.

Model: if the parent session model is `grok-4.5` or `grok-4.6`, pass that slug
as `model`. Otherwise omit `model`. Never pass `haiku`, `sonnet`, `opus`,
`gpt-5.6-terra`, `gpt-5.6-sol`, or any other slug. Do not pick a cheaper child.

Thinking effort: do not set any effort field. Grok has none on spawn. The child
keeps the parent session's thinking effort.

The existing `SUBAGENT_RUNTIME` setting remains a Copilot/Claude dispatch
setting. Do not set it to `grok` and do not add a Grok shell-out: Grok uses
orchestrator dispatch and inherits the parent session's model and thinking
effort.
