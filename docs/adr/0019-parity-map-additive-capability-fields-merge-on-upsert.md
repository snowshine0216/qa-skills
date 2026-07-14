# Parity-map entries carry additive capability fields; upsert merges to preserve them across finalize re-persist (extends ADR 0014)

Status: accepted

ADR 0014 defines a `references/parity-map.json` entry as `{feature_type, legacy_reference}`,
written by the phase-2.5 spine resolver at phase-7 finalize, with T0 operator declarations
overriding and "rewriting" a stale entry so the cache can never trap a wrong routing value.
Item 001 hand-authors two **additive** fields onto BCIN-8337's entry — `capability_matrix` (a
[[Capability-matrix article]] slug the spine resolver dereferences) and `sources[]` (legacy
citations). The problem: phase-7 finalize re-persists only `{feature_type, legacy_reference}`,
and the original `upsertParityMap` set `features[key] = entry` — a **wholesale replace** of the
target entry (verified: `featureTypeRouting.mjs:79-82`; persist site `runPhase.mjs:783-786`). So
a routine re-run of BCIN-8337 would silently drop the hand-authored capability pointer, breaking
the very lane item 001 exists to build.

## Decision

1. **Extend the entry shape** to `{feature_type, legacy_reference, capability_matrix?, sources?}`.
   The two additive fields are optional and hand-authored; tier-T1 routing (`classifyFeatureType`)
   still reads only `feature_type`/`legacy_reference`, so the routing contract is unchanged.
2. **Make `upsertParityMap` merge** — spread the existing entry under the incoming one
   (`features[key] = { ...existing[key], ...entry }`) — so a finalize re-persist of only
   `{feature_type, legacy_reference}` preserves `capability_matrix`/`sources`. Covered by a
   dedicated invariant test (spec item 7): "a routing re-persist never drops a hand-authored
   capability pointer."

## Why this does not contradict ADR 0014's T0-override guarantee

ADR 0014's "T0 always overrides and rewrites a stale entry / the cache can never trap a wrong
value" is about the **routing fields** `feature_type` and `legacy_reference`. Those are always
present in the incoming entry, so on merge they always overwrite — a fresh T0 declaration still
corrects a stale route. Only additive fields the incoming entry **omits** are retained. The merge
therefore narrows "rewrite" to "rewrite the routing fields, retain unmentioned additive fields,"
which preserves the guarantee's intent while making the hand-authored pointer durable.

## Considered alternative

Keep replace semantics and re-author `capability_matrix` on every finalize (write the 4-field
entry at phase 7). Rejected: phase 7 has no legacy-source provenance to author from (benchmark
integrity forbids deriving it from the golden), so it could only echo a value it does not own —
fragile, and it couples the finalize path to capability authoring it should not perform.

## Consequences

- The `runPhase.mjs` comment describing upsert as "never a wholesale rewrite" (previously true
  only for *other* features' entries) becomes literally true for the target entry too.
- Edge case, enforcement deferred: a genuine re-classification of a feature away from
  `parity-port` leaves a now-stale `capability_matrix` in place (the merge retains it). This is
  out of item 001's scope (BCIN-8337 is pinned parity-port); a future clear-on-type-change guard
  can address it if it ever arises.

Extends: ADR 0014 (feature-type routing + parity-map), ADR 0009 (committed-artifact pattern).
Glossary: `CONTEXT.md` — "Parity-map", "Capability-matrix article".
