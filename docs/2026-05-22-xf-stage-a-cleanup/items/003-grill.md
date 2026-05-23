Verdict: PASS

**Item:** 003 — `safeReservoirRetrieve` no longer silently swallows errors
**Spec:** `docs/2026-05-22-xf-stage-a-cleanup/items/003-spec.md`
**Grill mode:** Autonomy override (no live operator; all recommendations auto-accepted per autodev directive)
**Date:** 2026-05-22

## Scope grilled

The spec rewrites `safeReservoirRetrieve` (37 ACs across 9 sections) to categorize retrieval failures into 4 buckets (TIMEOUT | PARSE_ERROR | MISSING | PROGRAMMING_ERROR), adds a `reservoir_status: 'ok' | 'empty' | 'failed'` field + optional `reservoir_failure` object to `xf_audit.json`, surfaces failures via stderr, and provides an opt-in `FQPO_XF_RESERVOIR_OPTIONAL=1` env var to restore the pre-fix silent-degrade behavior.

## Questions raised and resolved

10 new grill questions (this pass), all resolved and captured as RD-11..RD-20 in the spec's new `## Resolved decisions (item-003 grill pass)` section. Two prior OQ answers reversed (OQ-19's "no CONTEXT.md, no ADR" — both now YES).

| RD | Question | Resolution |
|----|----------|------------|
| RD-11 | CONTEXT.md entry for `reservoir_status` enum? | YES — added `reservoir_status` AND `Reservoir failure category` entries. Reverses OQ-19's no-CONTEXT answer. Enum values have project-specific meanings that collide with general English (`'empty'` overloaded, `'failed'` ≠ phase-failed). |
| RD-12 | ADR for the schema_version policy? | YES — wrote `docs/adr/0006-xf-audit-schema-version-policy.md`. The decision (stay on v1 despite a value rename, gated on zero-external-consumers grep) is hard-to-reverse, surprising-without-context, and a real trade-off. Reverses OQ-19's no-ADR answer. |
| RD-13 | PROGRAMMING_ERROR vs UNKNOWN — keep the name? | YES — PROGRAMMING_ERROR signals concrete operator action ("file a bug"); UNKNOWN is vague. The bucket includes known programming-error types AND the catch-all; same operator response, one bucket. Affirms RD-4. |
| RD-14 | MISSING — failure or empty-result? | BOTH — depends on operator intent. `FQPO_XF_RESERVOIR_OPTIONAL=1` env var draws the line: opted-out → `'failed'` + category MISSING; opted-in → `'empty'` + no category. AC-SRR-3 already encodes this. |
| RD-15 | Env var precedence — degenerate values? | Strict `{'true','1'}` per AC-ENV-3. `'yes'`, `'on'`, `'maybe'`, `'0'`, `'false'` all evaluate to false → fail-loud. Matches existing FQPO_XF_* convention. Strengthened AC-T-6a with explicit unit cases. |
| RD-16 | Pre-fix `'unavailable'` rename — value or property? Backward-compat impact? | VALUE rename, not property. Grep across `skills/`, `lib/`, `docs/` shows ZERO in-repo readers of `reservoir_status === 'unavailable'`. Option C (rename outright + document) auto-accepted. lib/wiki-retrieval.mjs's in-memory `status: 'unavailable'` contract stays (AC-X-3); lift happens at the consumer boundary. |
| RD-17 | Where does `safeReservoirRetrieve` live? | `runPhase4_5.mjs:170-184` — confirmed by direct file read. Private to the skill. lib/wiki-retrieval.mjs untouched (AC-X-3 stands). Plan scope is local to the skill. |
| RD-18 | Test cleanup — `afterEach` env restore? | Promoted to explicit AC-T-8. Every env-mutating test captures `savedEnv = { ...process.env }` in `beforeEach` and restores in `afterEach`. Matches the pattern in `runPhase4_5.empty.test.mjs:30-39`. |
| RD-19 | xf_audit.json schema delta vs `validateAuditShape`? | Validator reads schema_version, feature_key, reservoir_size, verdicts[]; does NOT read reservoir_status or reservoir_failure. New fields don't trip validation. Affirms AC-SCH-4 + RD-7. |
| RD-20 | Categorizer location — in-file or extracted? | EXTRACTED — `skills/qa-plan-orchestrator/scripts/lib/xfReservoirCategorize.mjs` (new file). Reverses OQ-9's "in-file unless > 250 LOC" because post-fix runPhase4_5.mjs ≈ 284 LOC. Sharpens AC-CAT-1 from "or" to a hard choice. |

## Edits applied to the spec

1. **OQ-19** — struck through (markdown `~~...~~`); a new bullet immediately follows it pointing at RD-11 + RD-12.
2. **New `## Resolved decisions (item-003 grill pass)` section** appended at end of spec, capturing RD-11..RD-20 with cross-references to ACs and to the new ADR / CONTEXT.md entries.
3. **AC text revisions** (collected inside the new section under `Updates to AC text`): AC-CAT-1, AC-SRR-1, AC-ENV-1, AC-SCH-4. Original lines stay in their original sections; the revisions are explicit append-or-replace instructions to the implementer.
4. **AC additions** (collected inside the new section under `Additions to test plan`): AC-T-6a (env helper degenerate values), AC-T-8 (env restore discipline).

## Edits applied outside the spec

- **`CONTEXT.md`** — added two new terms under "Skills and phases": `reservoir_status` (the closed enum + project-specific meanings of each value) and `Reservoir failure category` (the 4-bucket enum). Documents why `'ok'` ≠ no-error, `'empty'` overloads true-zero-match with silent-degrade, `'failed'` ≠ exit-non-zero.
- **`docs/adr/0006-xf-audit-schema-version-policy.md`** — new ADR locking the policy: stay on schema_version 1 for strictly additive changes AND value renames with zero in-repo consumers (gated on a recorded grep); bump only on field removal / meaning-change / known external consumer. Captures the grep-as-gate practice for future items.

## Key findings to relay

- **`safeReservoirRetrieve` location:** `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:170-184` (NOT in `lib/wiki-retrieval.mjs`). Plan scope is local to the skill. The shared facade is untouched per AC-X-3.
- **`'unavailable'` is a VALUE, not a property name.** Property is `reservoir_status`. Value rename `'unavailable' → 'failed'` is the contract change. Zero in-repo readers — confirmed by grep — so the rename is safe within `schema_version 1` per ADR-0006.
- **ADR written:** ADR-0006 on `xf_audit.json` schema_version policy — locks "additive-without-bump + value-rename-without-bump-if-zero-consumers" rule for this and future items.

## Verdict

PASS. The spec is internally consistent, cross-references the codebase accurately (all line numbers verified against the current `runPhase4_5.mjs` and `lib/wiki-retrieval.mjs`), and the autonomy-override resolved decisions are captured inline. Two prior decisions (OQ-19's no-CONTEXT, no-ADR) reversed with explicit justification; downstream consumers (none today) are gated by ADR-0006 going forward. Item 003 is ready for the plan phase.

## Next phase

`autodev` plan phase reads `003-spec.md` (including the new `## Resolved decisions (item-003 grill pass)` section, the updated AC text, ADR-0006, and the CONTEXT.md additions) and produces `003-plan.md`.
