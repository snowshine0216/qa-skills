# Item 003 — ship step-9 verdict BREAKS — findings routed to fix round 1

Source: /ship steps 8+9 (code review + silent-failure hunter + adversarial), 2026-07-13.
Orchestrator triage: fix 1–9; accept+record 10–11.

## P0

1. **Mode not stamped per-run; sticky task fields corrupt baselines across flag flips** (adversarial 1+5).
   `resolvePreviousDraftPath` keys phase4b's preservation baseline off `Array.isArray(task.compress_groups)`
   (presence = "4c ran"), and `resolvePhaseSpawnOutputFiles`'s phase4a branch reuses a stale
   `task.phase4a_shards` slug list against the CURRENT round, inflating attempts toward a premature
   OrchestratorMaxAttemptsError. One transient flag-ON resume permanently flips baselines even after
   the flag reverts. Fix: stamp `task.drafting_mode = 'exhaustive'|'legacy'` ONCE at phase-4a start;
   all mode-sensitive sites read the stamp, never live env (env only seeds the stamp on first stamp);
   a resume whose env contradicts the stamp → loud warning + honor the stamp. Baseline/before-draft
   selection resolves via resolveDraftPath/findLatestPhaseDraftPath (actual artifacts), never field
   presence; shard-slug list keyed per-round. Tests: flag on→off→on resume cycle keeps baseline and
   attempt accounting correct; contradiction warning fires.
2. **postValidatePhase4c uses phase4c's round counter to reconstruct phase4a's draft path**
   (code review; runPhase.mjs:1433-1435). Multi-round 4a → wrong/nonexistent "before" file: silent
   wrong-baseline compare or hard Missing-required-file. Fix: resolve via
   resolveDraftPath('phase4a')/findLatestPhaseDraftPath, same as spawnPhase4cAgents. Test: 4a at
   round 2, 4c at round 1 → correct candidate path.
3. **Failed shard folded into the assembled draft as an empty section** (hunter; runPhase.mjs:1072).
   `fragments = results.map(r => ({slug, content: r.output || ''}))` ignores r.status/r.error —
   a whole ledger section can vanish unlogged ("nothing may be dropped"). Fix: any shard with
   status failed/missing/empty output → hard error naming shard slug + agentId + error; never
   assemble incomplete. Also: 4c disposition JSON.parse failures must surface r.agentId/r.error in
   the thrown message. Tests: failed-shard fixture → named error; malformed disposition → error
   carries agent identity.
4. **Cross-shard duplicate scenario titles crash phase 4c** (adversarial 2; REFINE_APPLY_AMBIGUOUS_TITLE).
   Per-shard prompts only enforce intra-shard uniqueness. Fix: assembler mechanically detects
   cross-shard title collisions and deterministically disambiguates (append " — <section slug>" to
   the later shard's colliding titles), recording every rename in the assembly log/telemetry;
   collision within one shard stays that shard's own contract violation (parse-lint). Tests:
   cross-shard collision → both survive, deterministic rename recorded, 4c apply succeeds.

## P1

5. **`new_applies_to` documented + shape-validated but never applied** (code review; compressEngine).
   Fix: apply it — rewrite the survivor's `Applies to:` line analogous to rewriteSurvivorIterates
   when present. Test: disposition with new_applies_to → survivor line rewritten.
6. **Zero-groups 4c path: resume/archive machinery points at a never-written file** (hunter;
   promptBuilders.mjs:624 vs runPhase.mjs:1107-1109). Fix: make resolvePhaseSpawnOutputFiles return
   the actual zero-groups artifact (qa_plan_phase4c_r{round}.md) for phase4c, so isCachedOutputResume
   and archiveFailedRoundOutputs are truthful; correct the false "output was archived" feedback line
   when nothing was archived. Tests: zero-groups resume recognized as cached; archive no-op not
   claimed as archived.
7. **Dead phase5a description builder calls formatDuplicateCandidatesBlock without the overflow
   sidecar** (hunter) → unbounded inline list if ever wired. Fix: thread overflowSidecarPath there
   too. Test.
8. **4c disposition membership unvalidated** (adversarial 3). survivor_title/merged_titles may
   reference titles outside the agent's own group. Fix: validate membership ⊆ group titles in
   validateCompressDispositionShape (or a sibling check) → hard error naming the stray title. Test.
9. **No defensive ceiling on per-shard candidate counts** (adversarial 6). Per-axis expansion
   (10 values × 2 axes per row) can explode a shard. Fix: loud warning + telemetry note when a
   shard's ledger-row-value count exceeds a defensive threshold (no truncation — never drop);
   threshold exported constant. Test: over-threshold fixture warns.

## P2

10. **ITERATES_LINE_RE matches coincidental step text** (adversarial 7). Fix: constrain the match to
    the scenario's metadata position (dedicated top-level bullet in the metadata block, before the
    Steps section), not any line in the block. Test: step text containing "Iterates: x = y" untouched.
11. **mergeFixtureGroup assumes header+separator on every shard's repeat table** (code review note +
    adversarial 2b). Fix: defensive header-consistency check — differing header rows → loud warning
    naming the fixture + shards, keep first header, record in assembly log. Test.

## Accepted by design (recorded, no code change)

- G2 steps-identical rule is agent-judged with downstream nets (grill RD adjudicated; preservation +
  per-value + 5a challenge are the backstops).
- Mechanical re-verification that 5a overflow-sidecar pairs were merged is out of item scope (the
  duplicate gate threshold still gates post-4c; 5a is an LLM review phase by design).
