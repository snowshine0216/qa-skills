# Does undeclared feature-type halt before run-dir mint?

Type: grilling
Status: open
Blocked by:

## Question

ADR 0025 already asks once, never infers, and auto-applies a complete parity-map shard. Live code still halts at Phase 2.5 (`HALT_ROUTING_UNCONFIRMED`) after Phase 0–1 evidence. This map moves the gate to Phase 0, before evidence fan-out. `--feature-type` stays optional when a complete shard exists.

Does an unmapped feature halt before the run directory is minted, or after mint and before Phase 1 dispatch? What does the operator see (CLI flags, prompt text, exit 5, resume command)? A complete shard still auto-applies with no prompt. Do not infer type from the Jira summary. BCED-5250 / BCIN-9016 / BCVE-8232 have no committed shards today — first run of those keys must still ask.

## Comments
