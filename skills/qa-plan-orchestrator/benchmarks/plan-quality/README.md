# QPO Frozen-Evidence Backtest

This is a documentation-only campaign skeleton. No executable benchmark harness exists yet.

## Cohort

The approved cohort contains exactly three cases: `BCVE-6124`, `BCFR-4963`, and `BCED-5432`.

## Campaign surface

The future command surface is limited to the following commands. Every command is **not implemented until Stage 3**.

| Command | Status |
| --- | --- |
| `prepare` | not implemented until Stage 3 |
| `verify` | not implemented until Stage 3 |
| `run` | not implemented until Stage 3 |
| `resume` | not implemented until Stage 3 |
| `evaluate` | not implemented until Stage 3 |
| `report` | not implemented until Stage 3 |

## Lanes

- `cutoff_clean` is the primary historical lane.
- `design_shadow` is a retrospective diagnostic lane and never replaces `cutoff_clean`.

## Stop points

Stop after each approved stage. Stage 1 ends with this documentation and model-policy alignment; do not prepare live evidence or run benchmark trials before later stage approval.

## Sibling plans

Sibling-plan input remains default-off. This campaign does not enable or add a sibling-plan constraint.
