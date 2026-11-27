# Handoff: New feature test tab layout and thinking effort (Phase 10, 2026-11-27)

Spec: [SPEC-nft-tab-layout.md](../2026-11-26-pipeline-scope/SPEC-nft-tab-layout.md). Plan and proof: [todo-metrics.md](../2026-11-26-pipeline-scope/todo-metrics.md) Phase 10.

## State

- Shipped as one PR from `claude/nft-tab-layout` (stacked on phase 9, which was merged as #1295, and merged with main after #1296).
- The New feature test tab order is: Test plan → Test run → Exploration → Automation → Cost · time · model (with Records behind this grouped by feature) →
  Cost by step → By feature (one table, each row expands into its rounds) → Escapes → New-feature defects found by AI (n).
- Thinking effort: `attempts[].thinking_effort` (optional) is read from the transcript by every writer. The scorecard shows a stat, an Effort column
  and the effort beside each record's model. Existing records have none ("not recorded · 0 of n records") until new runs write it.

## After the merge

- The primary checkout's server (port 8126) runs whatever main it was started from. Pull main and restart `run.sh serve` to see this.
- The phase 9 step still holds: back up the ledger, then run the first collect on the primary checkout (it retires the usage rows).

## Follow-ups (not blocking)

1. The effort recorded for an attempt is the whole session's (main thread and subagents joined), not each subagent's own.
2. The run Cost panel lists every attempt of the record, not only the attempts its share pays (automation-review hand and file runs).
3. `fnFeatures.js` `withAllRow` inserts the footer at the first `</table>`, which is fragile if a detail row ever renders a table.
4. Re-running the backfill would now add effort to backfilled records (the spec says they keep none). Do not re-run it as a migration.
5. The earlier phase 9 follow-ups (docs/handoffs/2026-11-27-phase9-metrics.md) are still open.
