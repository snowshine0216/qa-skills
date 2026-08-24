# When is scenario_end committed, and what envelope timeout unblocks a silent child?

Type: grilling
Status: open
Blocked by:

## Question

`scenario_end` today is appended at orchestrator commit (`commitUnit` / `commit-batch` / `--resume` consume of canonical `result.json`), not when `attempts/<gen>/result.json` lands. Harvest runs billed hours of post-agent lag as `duration_ms` (`timing_source: orchestrator_envelope`). Independent Stage 5 objects still create serially.

Resolve: what on-disk signal commits a unit and emits `scenario_end` (attempt `result.json` existence, canonical promotion, write-meta)? What envelope timeout releases a lane when no new attempt-result bytes arrive? Does usage duration follow dispatch→attempt-result or dispatch→commit? Do independent Stage 5 object-creators overlap up to lane count, and what still stays serial (I-Server login wall is fog on this map)? This ticket is not a rewrite that forces 5-wide from unit 01.

## Comments
