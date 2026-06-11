Verdict: PASS (with one advisory)

## Coverage table

| Functional change | Doc location | Status |
|---|---|---|
| C1 oracle — `invariants.json` sidecar, minted `inv_id` | CONTEXT.md:106-108 ("Vetted execution invariant", "Verification recipe") — defines sidecar shape and inv_id role | Covered |
| C1 oracle — `operation_class` field on XF article + projection | No CONTEXT.md glossary entry; but `operation_class` is implementation vocabulary, not a cross-skill term needing canonicalization. The two-stage binding *mechanism* is the key concept. | Covered (no glossary entry needed; it is a field name) |
| C1 oracle — **two-stage binding** (R4 shift: `operation_class` + runtime predicate, replacing scenario-id join) | CONTEXT.md:110-112 ("Source scenario ID") still says "Vetted execution invariants only bind through this exact identity." This is now **inaccurate**: binding is by `operation_class` + runtime predicate, not source scenario ID. The core anti-fuzzy principle (no title/semantic match) is still correct. | **Advisory** — wording is stale, not fully wrong; the no-fuzzy principle holds. See Manual fix path below. |
| C1 oracle — `relocation.md` C1-gate reframe | `skills/strategy-test/domain-skills/library/selector-catalog/relocation.md` (feature branch) lines 40-51: new "C1 invariant gate" subsection explicitly names `co_copied` predicate, lone-selector non-defect, `evaluateRuntimeGate`, cross-reference to `invariantOracle.mjs` | Covered |
| Persistence probe (scratch Save-As → direct-Save → reload) | CONTEXT.md:146-148 ("Persisting scenario"), 150-152 ("Probe precondition") cover the concepts. | Covered |
| Defect triage + flag-gated/precision-guarded filing | CONTEXT.md:158-164 ("Product defect", "Product-defect report-only boundary") still describe "does not create tickets / deferred." These entries are now slightly stale (filing machinery IS built; the boundary is precision-gated, not simply deferred). The added SKILL.md note (lines 392-398) adds the env-var precision gate detail. | Covered — SKILL.md note supplies the operational detail; CONTEXT.md entries describe the design intent accurately enough |

## Advisory (not a FAIL)

CONTEXT.md:110-112 — "Source scenario ID" glossary entry reads: _"Vetted execution invariants only bind through this exact identity; title or semantic similarity can explain mismatches but cannot apply an oracle."_

The R4 design deliberately replaced the id-join with a two-stage (`operation_class` + runtime predicate) binding because the id-join was non-injective. The core principle (no fuzzy/title binding) remains correct and still applies — the `operation_class` join is still a deterministic, non-fuzzy key, so the spirit of the entry holds. This is wording-currency, not a logic error.

**Manual fix path (advisory, not required for PASS):** In `CONTEXT.md`, update the "Source scenario ID" body at line 111 to note that as of Phase 2, binding uses `operation_class` + runtime predicate (not source scenario ID) — the ID is still the scenario's stable planning identity, but the oracle binding mechanism changed. Example: append _"Note: as of Phase 2, the oracle binding mechanism uses `operation_class` + a runtime predicate, not a direct id-join — the id remains the stable planning identity but is no longer the oracle join key."_
