# A self-describing `spine_contract_version` stamp gates v2 completeness enforcement; unstamped spines are grandfathered

Status: accepted

Item 002 gives `validateSpineShape` (`skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`)
real teeth — it now REQUIRES a `taxonomy_dispositions[]` block, a `source_accounting[]` block, and
a parity-evidence gate ([[Spine completeness contract]]). Those blocks only exist on spines authored
by the item-002 orchestrator; every spine authored before item 002 lacks them. Hard-enforcing the new
requirements on all spines would newly hard-fail every existing run's `--refine`/resume — the exact
refine-safety failure item 001 spent a fix round removing. We need enforcement on new spines AND
safe resumption of old ones.

## Decision

1. **A self-describing version field.** The orchestrator stamps `spine_contract_version = 2`
   (`SPINE_CONTRACT_VERSION`) onto `coverage_spine.json`. `validateSpineShape` hard-enforces the
   taxonomy/source/parity requirements **only when `spine.spine_contract_version >= 2`**; an
   unstamped spine is **grandfathered** — it returns a loud `SPINE_CONTRACT_PRE_002` warning and its
   `ok` stays governed solely by the pre-existing v1 checks (`;`-in-value lint, `SPINE_DISPOSITION_KEYS`
   reason enforcement). The `{ ok, errors }` return gains an additive `warnings[]` array, so existing
   `.ok`/`.errors` consumers (`runPhase2_5.mjs`, `refine.mjs:515`, the tests) are byte-unaffected.

2. **Stamp on the FRESH-authoring path, keyed on `!wasFinalized` — not on the dispatch branch.**
   Under `SPAWN_BRIDGE=orchestrator` the normal flow is dispatch → `OrchestratorSpawnSignal` → operator
   `--resume`; on resume `runPhase2_5` re-enters from the top and **loads** the resolver's just-written
   spine (`loadExistingSpineOrThrow`), so the `if (!spine)` dispatch sub-branch does NOT run that pass.
   Keying the stamp on "did the resolver get dispatched this invocation" would therefore miss the
   dominant resume path. Instead the stamp + the mechanically-derived `source_accounting` are applied
   whenever the phase-2.5 finalize gate has not yet been crossed (`!wasFinalized`): a first run and a
   `--resume` both stamp; a re-entry into an ALREADY-FINALIZED plan
   (`wasFinalized && rerunRequested`) does not — the loaded spine is grandfathered. This reuses the
   exact refine-safety boundary already coded at `runPhase2_5.mjs:56-66`. `refine.mjs`'s separate spine
   re-resolution leg never stamps a pre-002 spine — but (post ship-review fix round 1, P0-C) it DOES
   carry an existing v2 stamp forward from the stale spine and re-derives `source_accounting` from
   current inputs, because the original carry-nothing design let one `--refine` round silently strip
   the stamp and permanently revert the plan to pre-002 enforcement. The resolver remains forbidden
   from authoring either field; a genuinely pre-002 spine stays unstamped through refine (`ok`
   unchanged), which is what keeps item 002's "no refine regression" provable.

## Considered alternatives

- **Hard-fail all pre-002 spines.** Rejected: breaks every existing run's `--refine`/resume — the
  regression this design exists to avoid.
- **Stamp inside the `if (!spine)` resolver-dispatch branch.** Rejected: the `--resume` flow reloads
  the written spine and skips that branch, so the resolver's own fresh output would never be stamped.
- **Upgrade a loaded pre-002 spine in place (derive the blocks for it too).** Rejected: the
  `taxonomy_dispositions[]` REASONS for genuinely-uncovered axes are resolver-authored and cannot be
  mechanically synthesized after the fact, so an in-place upgrade of an old spine would either hard-fail
  on the uncovered-axis rule or fabricate reasons. Grandfathering is the honest degrade.

## Consequences

- **The version field is the enforcement toggle.** A future v3 spine contract extends this same
  gate; the grammar/score baselines that assume v2 shape (ADR 0013/0018) are versioned alongside it.
- **A finalized plan whose spine was deleted, re-entered via rerun, re-authors a fresh v2 spine but
  grandfathers it** (because `wasFinalized` is true). This is conservative — it degrades to a warning,
  never a false hard-fail — and is the rare "finalized plan, spine deleted, rerun" corner; a full
  re-author is a fresh run (`!wasFinalized`).

Extends: ADR 0013 (coverage-spine per-value expansion), ADR 0018 (declared iteration is credited
coverage — both assume the v2 spine shape), and item 001's refine-safety pattern
(`runPhase2_5.mjs:60-66`).
Glossary: `CONTEXT.md` — "Spine contract version", "Spine completeness contract", "Taxonomy
disposition", "Source accounting", "Parity evidence gate", "Taxonomy axis coverage".
