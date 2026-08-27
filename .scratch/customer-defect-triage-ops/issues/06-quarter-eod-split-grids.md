# What does the quarter-span End-of-day view look like with split AI-proposal and QE-processing grids?

Type: prototype
Status: resolved
Blocked by:

## Question

End-of-day today is one Shanghai day `00:00–18:00`, one QE matrix mixing AI proposed / correctness / human processed, no per-ticket QE review, and hour ingest often empty `movements`.

Agreed product: default Quarter summary window (current Asia/Shanghai quarter start 00:00 → now), filterable to one day; two grids.

Produce a cheap HTML/markdown mock of:

1. Default quarter span with a day filter control (and whether a quarter picker is needed).
2. **AI proposal grid** — proposed QE, confidence, why, accepted/abstain, later correct/incorrect vs `processedBy` and vs Assign-to when a dashboard Assign exists.
3. **QE processing grid** — one row per processing event: issue key, ticket summary, processor, short review (latest comment excerpt and/or assignment note), `firstProcessedAt` / `lastProcessedAt`.
4. What happens to today’s cards (Tickets assigned, Meaningful progress, Entered/left) — keep, window to the quarter, or drop.

Use existing row fields (`summary`, `processedBy[]` timestamps, `latestComment`, `assignmentNote`, `proposedQePOC`). Do not invent a third owner.

Prototype: [06-quarter-eod-split-grids.html](../prototypes/06-quarter-eod-split-grids.html) — `?variant=A|B|C` (arrow keys).

## Answer

Operator approved 2026-08-27: stacked grids with modifications:

1. QE processing table **on top**, AI proposal below.
2. Processing rows **grouped by processor**, ordered by processor displayName (`localeCompare`).
3. Processor is the **leftmost** column.

Keep windowed metric cards, quarter picker, day filter, short review = assignment note else latest comment.
