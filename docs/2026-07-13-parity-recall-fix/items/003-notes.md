# Item 003 — implementation notes / deviations

- **Task 4 (qa-compress agent doc):** added a `keep-separate` JSON example block to
  `.github/agents/qa-compress.agent.md` (mirrored to `.claude/agents/`). The plan's own agent-content
  sample only showed a `merge` JSON example and referenced `keep-separate` in backticked prose, but
  `qaCompressAgent.test.mjs`'s own assertion (`expect(md).toMatch(/"keep-separate"/)`) requires a
  literal quoted occurrence. Conservative — additive doc content, no schema/behavior change.

- **Task 5 (phase4aShards.mjs `splitFragment`):** the plan's reference `splitFragment` only returns to
  `'body'` mode on encountering another `## ` heading. Since a shard fragment has no heading marking
  the return from `## Common Setup` / `## Pre-Requisites` back to the subcategory tree, the literal
  plan pseudocode would swallow every trailing scenario line into the last `### CS-N` / fixture block —
  breaking the plan's own test fixture (Common Setup would wrongly absorb `- Sorting` / `- Filtering`
  scenario content and falsely collide on divergent trailing content). Fix: a top-level (column-0)
  `- ` bullet encountered while in prereq/setup mode is itself the return-to-body signal. Aggressive —
  changes parsing behavior beyond the plan's literal snippet, but is the only reading under which the
  plan's own test (Task 5 Step 1) passes.

- **Task 5 (phase4aShards.mjs Pre-Requisites merge):** added `mergePreRequisiteBlocks` /
  `mergeFixtureGroup` as a fixture-ROW-level union merge, distinct from `mergeNamedBlocks`'s
  whole-block dedup-or-halt (used for Common Setup). The plan's single generic `mergeNamedBlocks`
  function, applied to both sections, would throw `HALT_PHASE4A_SHARD_COLLISION` on two shards
  independently declaring `### Test Users` with *different* fixture rows (the plan's own test fixture
  exercises exactly this and expects a union, not a halt). Resolution: Pre-Requisites blocks union by
  each row's first-cell fixture name (same-name-different-row genuinely collides; different-name rows
  union); Common Setup blocks stay whole-block dedup-or-halt (a `CS-N` id is one atomic setup script,
  not an independently-keyed table). Aggressive — a real design decision, but the only reading
  consistent with criterion 6's "fixture-name collision" language and the plan's own test.

- **Task 6 (phase4aExhaustive.mjs wording):** the shard-builder prompt avoids the literal substring
  "Journey Synthesis Table" (uses "the post-compress synthesis table" instead), because
  `phase4aExhaustive.test.mjs` asserts `expect(p).not.toMatch(/Journey Synthesis Table/)` — the plan's
  own draft prose used the literal phrase in the "do NOT author... a `## Journey Synthesis Table`"
  bullet, which would have failed its own test. Conservative — wording-only, no behavior change.

- **Task 7/8 (compressEngine.mjs `applyCompressGroups` audit-row title stripping):** `removed_title` /
  `target_title` in the phase-4c audit sidecar are recorded TAG-STRIPPED (via `stripPriorityTag`), not
  verbatim-with-`<P#>` as the plan's Task 7 pseudocode and its own test originally expected. Root
  cause: `validateDraftCoveragePreservation`'s `auditedRemovals()` keys off `parseDraftScenarioEntries`'
  tag-stripped `.title` field (pinned by the pre-existing `qaPlanValidators.mergeAware.test.mjs`) — a
  verbatim-with-tag `removed_title` would never match, turning every real 4c merge into an unaudited
  "silent coverage regression" failure at `postValidatePhase4c`, defeating criterion 11 (the item's
  headline assertion). Fixed `applyCompressGroups` and updated the already-committed Task 7 test
  expectation in a new commit (not amended) per repo convention. Aggressive — corrects a bug the plan
  itself would have shipped, but necessary for the criterion-11 guarantee to actually hold.

- **Item 19 (live BCIN-8337 acceptance):** SKIPPED per dispatch instructions — this leg requires a live
  orchestrated run (`SPAWN_BRIDGE=orchestrator`) and is explicitly marked ORCHESTRATOR-DRIVEN /
  deferred-to-verify in the plan (Task 13 Step 5), certified in Item 005's acceptance-run doc per the
  spec's own §19, not here.

- **Task 13 Step 6 (shared run `docs/2026-07-13-parity-recall-fix/PROGRESS.md`):** not edited. My
  dispatch instructions scope the write-up to this file (`003-notes.md`) only; the shared cross-item
  PROGRESS.md is out of scope for this single-item dispatch and is left for the run orchestrator /
  a follow-up to update.

No other deviations. All 19 acceptance criteria's executable checks pass (see Task 13 Step 4's mapping
in `docs/2026-07-13-parity-recall-fix/items/003-plan.md`); `phase4a.mjs`, `phase4b.mjs`, and
`references/phase4a-contract.md` are confirmed byte-untouched (`git diff --stat` empty against them).

## Orchestrator triage (2026-07-13)

- keep-separate JSON example → triage: accepted — plan sample lacked the literal its own test required.
- splitFragment top-level-bullet return-to-body → triage: accepted — plan's heading-only mode reset would swallow trailing scenarios.
- mergePreRequisiteBlocks fixture-row-level union → triage: accepted — same-named blocks with different fixture rows must union, not collide.
- applyCompressGroups tag-stripping fix → triage: accepted — without it criterion 11 (unaudited-disappearance detection) silently never fires; verified by updated Task-7 test.
- Live BCIN-8337 leg → triage: deferred per spec — certified in item 005's acceptance run; item 003 verify covers the mechanical + subprocess criteria.

## Fix round 2 (2026-07-13, re-review findings)

- **Finding 1 (P1, poison-cache wedge) — FIXED.** Hard errors thrown from
  `spawnPhase4cAgents`/`spawnPhase4aShards` over CACHED spawn results (PHASE_4C_AGENT_FAILED,
  PHASE_4C_INVALID_DISPOSITION, membership errors, HALT_PHASE4A_SHARD_COLLISION,
  HALT_PHASE4C_SURVIVOR_NOT_FOUND) bypassed the repair protocol — no attempt increment, no
  archive, no round feedback → every `--resume` re-threw identically forever. New
  `repairPoisonedCacheOnError` wrapper archives the offending cached output file(s), consumes
  one attempt (bounded by `FQPO_PHASE_MAX_ATTEMPTS` → `OrchestratorMaxAttemptsError`), and
  writes round feedback so the next resume re-dispatches. Test:
  `runPhase.poisonCacheRepair.test.mjs` (seeded poison disposition: archive+increment on first
  resume, SPAWN_MANIFEST re-dispatch on second, ceiling bound).
- **Finding 2 (P1, run.sh env fallback) — FIXED.** The phase4c gate's live-env fallback for an
  unstamped task.json was only reachable on the corrupting path (pre-003 in-flight run resumed
  with the env var set). Unstamped now means LEGACY (skip 4c) with a loud warning when
  `FQPO_EXHAUSTIVE_DRAFT=1` disagrees; dispatch happens only on an explicit `exhaustive` stamp.
  bats: `tests/bash/qa-plan-phase4c-gate.bats`.
- **Finding 3 (P1, rename re-check) — FIXED.** `disambiguateCrossShardTitles` now re-checks
  every `${title} — ${slug}` rename against the full title set (native across all shards +
  already-renamed); residual collisions (e.g. slug colliding with a native " — <value>" suffix
  title) take deterministic ordinals " (2)", " (3)"…; intra-shard duplicates of a colliding
  title get distinct ordinals per occurrence. All renames recorded in the assembly log.
  Tests: native-collision and intra-shard-dup cases in `phase4aShards.test.mjs`.
- **Finding 4 (P2, live-env default) — FIXED.** `buildSinglePhaseAgent`'s
  `options.exhaustiveDraft ?? resolveExhaustiveDraft(process.env)` default now defaults to
  legacy (`false`); callers pass the task's drafting_mode stamp explicitly. The
  `resolveExhaustiveDraft` import is gone from `promptBuilders.mjs`. Test in
  `phaseDescriptions.byteIdentical.test.mjs`.
- **Finding 5 (note, dangling sidecar reference) — FIXED.** `buildPhaseTaskText` threads the
  duplicate-overflow sidecar path into the (dead) phase5a description-builder path only when
  the sidecar file actually exists on disk — no more prompt references to a file nothing on
  that path writes. Without a sidecar, all pairs render inline (never dropped). Tests in
  `phaseDescriptions.phase5aDuplicateGate.test.mjs`.
- **Finding 6 (note, non-atomic log write) — FIXED.** `writePhase4aAssemblyLog` switched from
  `writeJson` to `writeJsonAtomic` (temp-file + rename). Source-pin test in
  `runPhase.phase4aAssemblyLog.test.mjs`.

## Fix round 3 (pr-review)

- **Finding 1 (latent bug, missing registries) — FIXED.** phase4c was wired into
  `PHASE_ORDER`/`PHASE_TO_GATE` but missing from the three round-tracked registries:
  `workflowState.mjs` `ROUND_TRACKED_PHASES` (`*_disk_round` bookkeeping) and
  `DRAFT_DISCOVERY_ORDER` (lost-task.json disaster recovery), plus `phaseLifecycle.mjs`
  `ROUND_TRACKED` (cost-tracker attempt numbering). Recovery of a run that died right after 4c
  silently fell back to the pre-compress phase4a candidate; 4c attempt numbers were pinned at 1.
  Registered in all three (pipeline slot between 4a and 4b) and widened the two draft-name
  regexes (`[ab]?` → `[abc]?` in `listLatestDraftsByPhase`/`updateLatestDraftMetadata`) so the
  scanner actually sees `qa_plan_phase4c_r<N>.md`. Tests: `phase4cRoundRegistries.test.mjs`.
- **Finding 2 (latent bug, blind retries) — FIXED.** `repairPoisonedCacheOnError` wrote
  `context/<phaseId>_round_feedback.md` but shard/compress-group prompts never read it —
  re-dispatched agents retried blind toward the attempts ceiling. New
  `loadSpawnRoundFeedback`/`prependSpawnRoundFeedback` mirror the legacy `prependRoundFeedback`
  preamble ("PRIOR ROUND FEEDBACK — FIX THESE FIRST"), gated on file presence (same-round
  re-dispatch), wired into `spawnPhase4aShards` + `spawnPhase4cAgents`. Tests: prompt sidecars
  asserted in `runPhase.poisonCacheRepair.test.mjs` + `runPhase.phase4aAssemblyLog.test.mjs`.
