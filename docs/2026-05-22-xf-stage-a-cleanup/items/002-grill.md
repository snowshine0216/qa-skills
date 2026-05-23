Verdict: PASS

**Item:** 002 — Atomic writes for source-of-truth JSON and Markdown artifacts
**Spec:** `docs/2026-05-22-xf-stage-a-cleanup/items/002-spec.md`
**Grill mode:** Autonomy override (no live operator; all recommendations auto-accepted)
**Date:** 2026-05-22

## Scope grilled

The spec extends `lib/json-io.mjs` with three new exports (`writeFileAtomic`, `writeJsonAtomicSync`, `writeFileAtomicSync`) and strengthens the existing `writeJsonAtomic` with fsync + try/finally cleanup. Swaps 12 call sites across `qa-plan-orchestrator` (Phase 4.5 + Phase 5b) and `qa-plan-gap-miner`. Adds a state-mutation sequencing fix in `runPhase5bReconciliation.mjs` (move `ctx.state.task.latest_draft_path` assignment to AFTER all three artifact writes).

## Questions raised and resolved

10 grill questions, all resolved and captured as RD-1..RD-10 in the spec's new `## Resolved decisions` section.

| RD | Question | Resolution |
|----|----------|------------|
| RD-1 | Does the spec preserve the existing `writeJsonAtomic` contract? | YES — verified line-by-line against `lib/json-io.mjs` HEAD; 6 existing callers in `qa-browser-test` see no behavior change other than added durability. |
| RD-2 | Sync helpers — pragmatic exception or permanent? | Pragmatic exception for gap-miner; documented as a future-deprecation candidate via code comment, not blocked on item 002. |
| RD-3 | Try/finally: handles partial-write-then-throw correctly? | NO — original `tmpCreated` flag was set AFTER `writeFile`, missing the partial-write case. Renamed to `tmpMayExist`, set BEFORE write. Original line struck through in Constraints. |
| RD-4 | Test recipe sharpened? | YES — AC-H-5 now uses `mkdtempSync` + `vi.spyOn(fsPromises,'writeFile').mockRejectedValueOnce(...)` and asserts target unchanged + zero `*.tmp.*` files + original error rethrown. Strictly stronger than mocking `fs.rename`. |
| RD-5 | Other state mutations in `runPhase5bReconciliation` to sequence? | NO — single mutation (`latest_draft_path`) at line 88; move-to-end is exhaustive. Verified by reading lines 22–93 end-to-end. |
| RD-6 | Parent-dir fsync default? | OFF, no opt-in flag added in item 002. Threat model = process crash, not OS crash; parent-dir fsync targets OS-crash durability. If a future Linux post-mortem shows a lost rename, add `{ parentDirFsync: true }` opt-in + ADR in a follow-up item. |
| RD-7 | Same-filesystem guarantee for the 3 Phase 5b writes? | YES — all three target paths under `runDir` (verified by tracing path construction); temp files in `dirname(target)` per AC-H-7 → same FS by construction at every site. |
| RD-8 | CONTEXT.md term for "atomic write"? | NO — fails the project-specific filter. Standard POSIX terminology. Affirms OQ-11. |
| RD-9 | ADR? | NO — three-of-three test scored 1.5/3. Hard-to-reverse = NO, surprising = PARTIALLY, real-trade-off = PARTIALLY. Affirms OQ-11. |
| RD-10 | Cross-skill usage documented? | YES — code comment at the top of `lib/json-io.mjs` (added in implementation) explains the rename+fsync sequence, same-FS invariant, parent-dir-fsync omission, and sync-variants caveat. Replaces what would otherwise be an ADR or glossary term. |

## Edits applied to the spec

1. **AC-H-5** — appended sharpened test recipe (RD-4): `mkdtempSync` + `mockRejectedValueOnce` + assert three invariants (error rethrown / target unchanged / zero tmp files).
2. **Constraints — Failure cleanup code block** — renamed `tmpCreated` → `tmpMayExist`; moved the flag-set to BEFORE the writeFile call (RD-3); old `tmpCreated` description struck through.
3. **New `## Resolved decisions` section** appended at end of spec, capturing RD-1..RD-10 with cross-references back to ACs and OQs.

## Edits NOT applied

- **CONTEXT.md** — no new term. "Atomic write" is standard POSIX systems terminology; fails the project-specific filter (RD-8).
- **No new ADR** — three-of-three test fails at 1.5/3 (RD-9). If a future item adds the `parentDirFsync` opt-in, that follow-up SHOULD ship with an ADR (platform reasoning is non-obvious; opt-in is harder to reverse).

## Verdict

PASS. The spec is internally consistent, cross-references the codebase accurately (all line numbers verified post-item-001), and the autonomy-override resolved decisions are captured inline. Item 002 is ready for the plan phase.

## Next phase

`autodev` plan phase reads `002-spec.md` (including the new `## Resolved decisions` section) and produces `002-plan.md`.
