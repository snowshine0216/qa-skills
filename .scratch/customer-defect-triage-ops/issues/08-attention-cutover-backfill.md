# Do we Teams-notify tickets already in Attention at cutover, or only new entries after ship?

Type: grilling
Status: resolved
Blocked by:

## Question

Attention Teams fires on **entry** (material delta), not every hour while a ticket sits in Needs AI or human schedule.

On the first hour after this ships, many tickets are already in Attention. Options:

1. **New entries only** — cards start at the first hour that observes an enter vs the previous projection. Current Attention rows stay silent until they leave and re-enter.
2. **One-shot backfill** — one card per ticket that is in Attention at cutover, then entry-only after that.
3. **Operator-triggered backfill** — an explicit command/flag, not the default hour.

Which, and does the backfill still obey CSS-lead + ≥80% `proposedQePOC` mention rules?

## Answer

Operator approved 2026-08-27: **new entries only**. First hour after ship compares to the previous projection; tickets already in Attention stay silent until they leave and re-enter. No one-shot or operator-triggered backfill in this effort.
