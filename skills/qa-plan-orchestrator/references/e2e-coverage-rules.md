# E2E Coverage Rules

## When E2E Is Mandatory

An end-to-end journey is mandatory for `user_facing` features. In the script-driven XMindMark format, that can be expressed as a full nested scenario chain even when the top-level categories are severity or risk buckets instead of a literal `EndToEnd` heading.

## Minimum Journey Types

For every `user_facing` feature the `EndToEnd` section MUST include **at least one scenario for each of the three required journey types**. Mark each scenario with its journey label so the validator can detect it:

- `[happy-path]` — primary success workflow from entry to visible completion
- `[interruption]` — exit / pause / state-transition mid-flow with verifiable resume or persisted state
- `[error-recovery]` — recoverable failure that surfaces a visible recovery path

If a journey type is genuinely not applicable to this feature, do not omit it silently. Add a `## Journey Synthesis` row with `N/A` and a concrete justification (e.g. "no recoverable error path — every failure routes to a non-recoverable terminal screen, see <evidence>"). Otherwise the phase4b → phase6 advisory will recur on every round.

Example (priority tag stays on the scenario bullet):

```
- EndToEnd
    * <P0> [happy-path] Create report from entry point and save to library
    * <P1> [interruption] Resume an interrupted save and confirm the draft persists
    * <P1> [error-recovery] Network drops during save and the user retries via the surfaced recovery banner
```

## Common E2E Anti-Patterns

1. The draft has categories and subcategories but no scenario chain that reaches a visible completion outcome
2. The journey covers only entry and not completion
3. The journey omits the relevant completion, exit, or interruption outcome
4. The journey duplicates functional cases without describing a full user workflow

## Examples

- Create report end-to-end from entry point through saved outcome
- Resume interrupted workflow and verify the final recovered state
- Trigger recoverable failure and verify visible recovery path
