# Historical Stage 1/2 Chain Disposition

**Date:** 2026-08-09

**Scope:** Non-destructive disposition of the dangling chain `513405ba` → `ac43c1db` → `da6e218a` → `3b799893` → `9522c489` before revised Customer Defect Triage implementation planning.

## Evidence inspected

- Each named object exists and the five commits form the stated direct-parent chain.
- The chain tip `9522c4898abcf9b9725dc19050184e42d0c5e79e` and root `513405ba649bf631677f26e587599ae17d9c6048` are not ancestors of `codex/customer-defect-triage` at planning-session `HEAD` `15dd85a9`.
- The chain and the active Stage 1 v1 integration commit `71c1f7ea521d3ee51b717c0974a73489b4e601b4` diverge before either line's Customer Defect Triage work; `git cherry -v HEAD 9522c489` reports all five historical patches as absent from the active branch.
- The active branch contains the approved revised contracts in `f2eff748`, `b96f2686`, `92652770`, `822c69e0`, and `15dd85a9`, plus the persisted-evidence hardening in `728c4a66`.
- No reset, rebase, cherry-pick, force-move, branch/tag creation, commit deletion, or working-tree reconciliation was performed.

## Commit-by-commit disposition

| Commit | Historical contribution | Disposition in the revised chain |
|---|---|---|
| `513405ba649bf631677f26e587599ae17d9c6048` | Comment-author policy and pure provenance classifier | **Preserve as non-authorizing design/test evidence.** Revised Stage 2 reintroduces this behavior only after the revised Stage 1 A1–A5/E1–E2 gate; it is implemented test-first against the approved outer-orchestrator contract rather than cherry-picked. |
| `ac43c1db7b815fa8dbc74d81d7d13c7f28e137a0` | Preserved comment author type in normalized source records | **Preserve as a regression requirement.** Revised Stage 1 source-shape tests retain the account-ID/type evidence required by Stage 2 author classification, but the historical patch cannot authorize revised Stage 1 or Stage 2. |
| `da6e218a67f9e3de9a08b1decd885e4b6864cb4b` | Six-project source-scope sampling and reconciliation | **Superseded.** Its sampling/query assumptions conflict with the approved exact scope `BCFR`, `BCED`, `BCDA`, `BCVE`, `BCIN`; `BCEN` and `BHDE` remain excluded. Revised Stage 1 A1–A5/E1–E2 replaces this path with complete five-project pagination, pure predicate evaluation, migration/rebuild evidence, and a fresh exact-`HEAD` live reconciliation. |
| `3b799893dd79ae9ae44d3a9c690138d0e467e44c` | Hardening for the superseded scope-sample selector | **Superseded with its parent behavior.** The failure modes remain useful historical review evidence, but the selector itself is not carried forward. |
| `9522c4898abcf9b9725dc19050184e42d0c5e79e` | Recorded the old source-scope blocker in design/progress/handoff files | **Preserve as historical blocker evidence; superseded as active authority.** The approved 2026-08-09 canonical specification, roadmap, stage contracts, handoff, and closeout review are the active authorities. |

## Binding outcome

The active revised dependency chain is:

```text
revised Stage 1 A1–A5 + E1–E2 on exact promoted HEAD
  → Stage 2 A1–A4 + E1 + real authenticated-outer-orchestrator E2
  → Stage 3
```

Historical Stage 1 v1 and every commit in the dangling chain remain non-authorizing evidence. No historical code or gate may be grandfathered into revised Stage 1, Stage 2, or a downstream stage. Useful provenance/type behavior is re-expressed through new failing tests on the revised chain; incompatible scope-sampling behavior is not reintroduced.

This disposition changes no Git history and does not discard the named objects. Any later request to create a durable Git ref, cherry-pick code, or otherwise alter reachability requires separate authority and a fresh conflict/scope review.
