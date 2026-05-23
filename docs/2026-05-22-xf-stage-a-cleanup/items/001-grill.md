Verdict: PASS

Subagent: opus
Questions resolved: 10
Docs touched:
  - CONTEXT.md (commit 153141a)
Spec refined: items/001-spec.md (commit 153141a)

## Resolved decisions
- Q: Can `articleFrontmatter.parse` return object-shaped `source_evidence` entries given its YAML subset?
  A: No — the parser splits inline arrays on `,` and treats each element as a scalar string; an object written by today's append serializes as `"[object Object]"` and re-parses as that literal string. AC-1 must compare *serialized strings*, not parsed objects.
  Rationale: forced by the existing parser/serializer; spec forbids changing them.
  Doc impact: AC-1 superseded by AC-1' inline; CONTEXT.md term `**Source evidence**` added.

- Q: How does "same key, different content" conflict detection work when existing entries are opaque strings?
  A: Best-effort substring scan for `feature=<x>` and `plan_file=<y>` on each existing string; on a substring hit without exact-match, warn-and-skip. Skip the scan if candidate `feature`/`plan_file` is empty.
  Rationale: conservative; avoids implementing a JSON-in-YAML parser for one warn path.
  Doc impact: AC-4 superseded by AC-4' inline.

- Q: How do human-authored inline-template strings coexist with gap-miner-emitted serialized strings?
  A: Inline-template strings lack the `feature=`/`plan_file=` substring shape, so they fall through AC-1' and AC-4'; the append proceeds. The next resume sees the serialized candidate already in the array and no-ops via AC-1'.
  Rationale: simplest behavior consistent with the data on disk.
  Doc impact: AC-5 superseded by AC-5' inline.

- Q: Should the dedup helper signature be `findDuplicateEvidenceIndex -> number` or richer?
  A: Richer — `classifyEvidenceAgainstExisting(existingArray, candidateObject) -> { decision: 'append' | 'noop' | 'conflict', conflictIndex? }`. A bare index cannot distinguish noop from conflict.
  Rationale: API needs to express three outcomes for the applier loop.
  Doc impact: Constraints bullet revised inline in the spec.

- Q: Should CONTEXT.md gain a `**Source evidence**` term?
  A: Yes — it is referenced across the gap-miner pipeline and the on-disk round-trip-as-string behavior is non-obvious and load-bearing for any future XF consumer.
  Rationale: project-specific, not generic; meets the glossary bar.
  Doc impact: CONTEXT.md term added.

- Q: Should CONTEXT.md gain an `**Append idempotency**` term?
  A: No — idempotency is a generic programming concept, not project-specific language.
  Rationale: CONTEXT.md is a glossary, not a spec.
  Doc impact: none.

- Q: ADR for the warn-and-skip dedup-conflict policy?
  A: No — fails the hard-to-reverse leg of the three-of-three test (could flip to merge later without data loss).
  Rationale: a single `console.warn` branch is not architectural shape.
  Doc impact: none.

- Q: ADR for "dedup compares serialized form, not parsed object"?
  A: No — surprising, but trivially reversible the day the YAML serializer learns objects, and not a real trade-off (parser limit forces the choice). CONTEXT.md `**Source evidence**` covers the surprise.
  Rationale: fails hard-to-reverse and trade-off legs.
  Doc impact: none.

- Q: ADR for "no retro-cleanup of existing duplicates"?
  A: No — already documented as a non-goal in the spec; reversible with a one-off script.
  Rationale: non-goal documentation in the spec is the right home.
  Doc impact: none.

- Q: `successCount` accounting — bump on no-op or add a parallel `alreadyAppliedCount`?
  A: Bump `successCount` on no-op (AC-3 option a). Simpler, no exit-guard change.
  Rationale: spec already permits; absent a counter-argument, simpler wins.
  Doc impact: none.
