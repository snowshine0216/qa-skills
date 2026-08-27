# When is scenario_end committed, and what envelope timeout unblocks a silent child?

Type: grilling
Status: resolved
Blocked by:

## Question

`scenario_end` today is appended at orchestrator commit (`commitUnit` / `commit-batch` / `--resume` consume of canonical `result.json`), not when `attempts/<gen>/result.json` lands. Harvest runs billed hours of post-agent lag as `duration_ms` (`timing_source: orchestrator_envelope`). Independent Stage 5 objects still create serially.

Resolve: what on-disk signal commits a unit and emits `scenario_end` (attempt `result.json` existence, canonical promotion, write-meta)? What envelope timeout releases a lane when no new attempt-result bytes arrive? Does usage duration follow dispatch→attempt-result or dispatch→commit? Do independent Stage 5 object-creators overlap up to lane count, and what still stays serial (I-Server login wall is fog on this map)? This ticket is not a rewrite that forces 5-wide from unit 01.

## Answer

Valid current-generation `output_path` closes the envelope. [[Silent-child stall]] unpins a child that never writes one. Independent Stage 5 creators overlap. `QA_BROWSER_LANES` is a concurrency cap (slot-fill), not a wave barrier. Not a 5-wide-from-01 rewrite. I-Server login wall stays fog.

**Completion signal.** A structurally valid result at the dispatch `output_path` (fenced: `attempts/<gen>/result.json`; serial Stage 6 / Stage 5: canonical `result.json`). Same validation `commitUnit` already uses. Scratch-only `attempts/<gen>/` does not count. Invalid `status` stays `RESULT_INVALID` (not a commit). That signal promotes canonical `result.json`, emits `scenario_end` / `object_end`, writes `meta.json` / `usage.json`, and frees the [[Execution lane]] slot. Do not wait for the Grok child to return.

**Duration.** Valid executor `started_at`/`completed_at` still wins (`timing_source: executor_span`). Else `orchestrator_envelope` with `timing_anomaly: true`; end is `output_path` mtime, or the stall instant if the file never appeared. Never late-CLI `nowIso()`.

**Silent-child stall.** 45 minutes with no size/mtime change on `output_path` only. Screenshots and `scratch/` do not reset it. A truncated/invalid file that has been still for 45 minutes is a stall; a changing invalid file is still being written. Name is [[Silent-child stall]] — not [[Dispatch envelope]], not a wave-journal lease, not unused `--scenario-timeout` (default 10 stays unused).

**Stall action.** `closeAndVerifyGone` the Playwright session, increment generation, redispatch, count against `MAX_SPAWN_ATTEMPTS` (3). After the budget: orchestrator writes a synthetic `result.json` (`status: blocked`, `status_reason.code: RETRY_EXHAUSTED`) and `commitUnit` — same author as the [[Dispatch gate]]. Not `fail`. Not `out_of_scope`. Dependents of an exhausted object stay `DEPENDENCY_UNMET`.

**Late child.** Already committed → `already_committed` (do not clobber meta/usage/canonical). Redispatched to a newer generation → `stale_generation` (do not promote). Do not wait for return to fill the next slot.

**Resume backstop.** `--resume` consume and `reconcileFromDisk` take the same `output_path` signal, including fenced `attempts/<gen>/result.json`. A parent crash after the file landed must commit it as dispatch→mtime, not as a 12-hour envelope.

**QBT poll.** Stage 5/6 waves override grok wait-all: spawn, poll each `output_path`, commit with `write-meta` / `write-object-meta` / `commit-batch` as soon as the file is valid. Do not block the stall clock on `get_command_or_subagent_output`. Other skills keep wait-all. No Node daemon.

**Slot-fill.** `QA_BROWSER_LANES` caps how many units run at once; it is not a batch barrier. A committed or stalled slot may take the next eligible unit immediately (`BATCH_IN_FLIGHT` must not pin the next unit). Stall-redispatch re-queues that unit; it does not hold the slot.

**Stage 5 overlap.** Pending non-matrix strategy objects overlap up to `QA_BROWSER_LANES` (default 5; `LANES=1` / `PARALLEL=false` stays today’s serial path), except same-object retry and unmet structured deps (`depends_on` / uncreated parent). No title heuristic. Sessions `qa-<basename>-o1`..`oN` — not `wN`, not shared `qa-<run>` unless serial. Authenticate as `QA_LIBRARY_DEFAULT_USER` (no `QA_LANE_*`, no second env var). Serialize open+login; overlap create work; close `o*` when Stage 5 completes. Matrix per-page stays serial (shared `DB1`). Standalone files may overlap (stall on `target_path` missing; no `write-object-meta`). Same stall contract as scenarios.

This ticket does not implement the contract.

## Comments

- 2026-08-24: claimed in worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-improvement-harvest-clusters` on `wayfinder/improvement-harvest-clusters`. Grilling opened on envelope commit + Stage 5 overlap. Facts already locked from destination: commit when the result lands, plus Stage 5 overlap; not a 5-wide-from-01 rewrite; I-Server login wall stays fog. Code today: `commitUnit` only starts from `write-meta` / `write-object-meta` / `commit-batch`; attempt `result.json` landing does not auto-commit; consume/reconcile emit `*_end` from canonical only and ignore `attempts/`; envelope `duration_ms` is dispatch→commit when executor timestamps are missing; no silent-child timeout in code (`--scenario-timeout` default 10 is parsed and unused); Stage 5 is documented sequential with no `QA_BROWSER_OBJECT_LANES`. Harvest: BCED-5250 scenario-63 billed 770 min (result at 12:55Z, `scenario_end` at 01:29Z) and pinned 64–65; BCIN-9016 six serial objects 112 min vs ~31 min long pole; BCVE-8232 three serial objects, I-Server out of this ticket.
- 2026-08-24: Round 1 agreed. Completion signal is a valid current-generation result at dispatch `output_path` (fenced attempt or serial/Stage 5 canonical); scratch-only dirs do not count; invalid status stays `RESULT_INVALID`. That signal promotes, emits `*_end`, writes meta/usage, releases the lane — do not wait for the Grok child to return. Missing executor timestamps: `duration_ms` is dispatch → that file’s mtime. Stall: 45 min with no new bytes (sharpen which bytes in round 2). Independent Stage 5 `qa-object-creator` units overlap up to `QA_BROWSER_LANES` (default 5), own Playwright sessions, still `QA_LIBRARY_DEFAULT_USER` (no `QA_LANE_*`, no second env var). Matrix per-page and same-object retry stay serial. Standalone files may overlap. I-Server stays fog.
- 2026-08-24: Round 2 agreed. Stall clock watches only `output_path` (not screenshots/`scratch/`). Name: **silent-child stall**, not Dispatch envelope. Stall action: `closeAndVerifyGone`, new generation, redispatch, `MAX_SPAWN_ATTEMPTS` 3, then `blocked` / `RETRY_EXHAUSTED` (not `fail`, not `out_of_scope`, no wave-journal lease). Late child: `already_committed` or `stale_generation`; do not wait for return. `--resume` consume and `reconcileFromDisk` take the same `output_path` signal, including fenced `attempts/`; `*_end` / `meta.completed_at` / envelope duration end at file mtime (or executor `completed_at`), never late-CLI `nowIso()`. Stage 5 independence: all pending non-matrix strategy objects overlap except same-object retry and unmet structured deps; no title heuristic.
- 2026-08-24: Round 3 agreed. Stage 5 overlap sessions are `qa-<basename>-o1`..`oN` (not `wN`, not shared `qa-<run>` unless serial one-object / `LANES=1`); serialize open+login as `QA_LIBRARY_DEFAULT_USER`; overlap create; close `o*` when Stage 5 completes. Silent-child stall applies to Stage 5 objects (canonical `objects/<name>/result.json`; standalone files stall on `target_path`). Dependents of an exhausted object stay `DEPENDENCY_UNMET`. QBT Stage 5/6 waves override grok wait-all: poll `output_path`, commit immediately, do not block the stall clock on child return; other skills keep wait-all; no daemon; `--scenario-timeout` stays unused. Invalid/truncated `result.json` that has not changed for 45 min is a stall (changing invalid file resets the clock). Orchestrator writes synthetic `blocked`/`RETRY_EXHAUSTED` `result.json` then `commitUnit`. `timing_source` stays `orchestrator_envelope` when executor timestamps are missing; valid executor span still wins.
- 2026-08-24: Round 4 agreed. Slot-fill: `QA_BROWSER_LANES` is a concurrency cap, not a wave barrier; a committed or stalled slot takes the next eligible unit immediately; stall-redispatch re-queues and does not hold the slot. Operator confirmed the lock. Glossary headword is [[Silent-child stall]]. Resolved.
