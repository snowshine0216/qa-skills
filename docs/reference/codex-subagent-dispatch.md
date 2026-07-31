# Codex subagent dispatch

This repository's scripts are orchestrators: they emit `SPAWN_MANIFEST: <path>`
and stop. Codex, not the shell script, performs the dispatch.

For every request in `manifest.requests`:

1. Forward `request.openclaw.args.task` verbatim. It is the complete task
   contract; do not summarize, trim, or rewrite it.
2. When `request.openclaw.agentName` is present, require the matching project
   role in `.codex/agents/<agentName>.toml`; if it is unavailable, stop rather
   than falling back to a general-purpose agent. Only an entry with no
   `agentName` uses a general-purpose Codex subagent. **Exception:** do not
   dispatch `qa-capability-summarizer` or `qa-capability-draft-resolver` through
   Codex. Their `tools: []` contracts are provenance trust boundaries, which
   Codex's inherited tools cannot enforce; keep those lanes on the existing
   hardened runtime until a parent-level tool denial is available.
3. Run independent requests concurrently, then wait for all of them.
4. If `request.openclaw.args.output_file` is present and the task expects a
   response handoff, write the response exactly there. If the task tells the
   subagent to create its own artifact, verify that artifact instead; do not
   overwrite it with a chat response.
5. Re-run the script with its documented `--resume`, `--post`, or
   `--llm-output` option only after all required outputs exist.

The existing `SUBAGENT_RUNTIME` setting remains a Copilot/Claude dispatch
setting. Do not set it to `codex` and do not add a Codex shell-out: Codex uses
its native subagent workflow and inherits the parent session's permissions and
available tools.
