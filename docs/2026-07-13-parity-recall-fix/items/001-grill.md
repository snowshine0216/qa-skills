Verdict: PASS

Subagent: opus
Questions resolved: 10
Docs touched:
  - CONTEXT.md (commit 82b0b336)
  - docs/adr/0019-parity-map-additive-capability-fields-merge-on-upsert.md (commit 82b0b336)
Spec refined: items/001-spec.md (commit 82b0b336)

Grill scope: item-level residual decisions (OQ-A…OQ-H) plus spec-implicit gaps, cross-referenced
against live code and load-bearing ADRs (0009/0012/0013/0014/0018). Source-plan G1–G6 / D1–D6 / Q1–Q4
treated as FIXED and not reopened. No original spec line was factually wrong — the grill sharpened and
filled gaps, so no strike-throughs were needed (provenance preserved). PASS: no unresolvable contradiction
with any load-bearing ADR or current code. Two apparent contradictions were reconciled by doc updates
(both non-FAIL): parity-map merge-upsert vs ADR 0014's "rewrites" language (→ ADR 0019), and the new
`sanitizeSpineValue` vs the existing ADR-0018 `;`-in-value lint (→ layered, lint byte-intact).

## Resolved decisions

- Q: parity-map entry extension + upsert merge semantics vs ADR 0014's "rewrites a stale entry" (OQ-C/item 7).
  A: Additive entry `{feature_type, legacy_reference, capability_matrix?, sources?}`; `upsertParityMap`
     merges (spread existing under incoming) so finalize's 2-field re-persist never drops the hand-authored
     pointer. T0 override preserved because the routing fields are always present in the incoming entry.
  Rationale: verified real drop risk (upsert replaces target entry; phase-7 writes only 2 fields); merge
     keeps ADR 0014's guarantee, which is about the routing fields only.
  Doc impact: ADR-0019 + CONTEXT.md "Parity-map".

- Q: Exit code + control flow for HALT_ROUTING_UNCONFIRMED (items 15/OQ-H, left implicit).
  A: Pure routingHalt.mjs renderer mirroring uxPreflightHalt.mjs; fire before resolver dispatch in
     runPhase2_5; new distinct exit code 5, kept distinct from exit 3 (UX) and exit 4 (parse-lint).
  Rationale: reuses the established halt pattern so resume tooling can tell the three halts apart.
  Doc impact: CONTEXT.md "Routing-unconfirmed halt".

- Q: Where the resumed operator answer is written back to parity-map (item 16).
  A: No new persist site — the FQPO_FEATURE_TYPE re-run resolves T0, reaches phase-7 finalize, and the
     existing persistFeatureTypeResolution writes the T1 entry that suppresses the next halt.
  Rationale: "asked at most once ever" holds because the halt only fires on the T3/no-map state phase-7 clears.
  Doc impact: none.

- Q: sanitizeSpineValue vs the existing ADR-0018 `;`-in-value lint (item 12/OQ-D).
  A: Layer them — sanitize as a mechanical pass over dimensions[].values before validateSpineShape; the
     lint is unchanged and becomes the hard backstop, so ADR 0018 stays byte-intact.
  Rationale: sanitizer is a NEW upstream layer; space-replacement is correct because values are atomic
     post `|`-split.
  Doc impact: CONTEXT.md "Spine value sanitizer" (+ note on "Spine `;`-in-value lint").

- Q: Machine-liftable section format — fenced stanza block vs markdown table (OQ-B).
  A: Fenced stanza block (id / values `|`-sep / axes / source), uncited values in a separate unconfirmed block.
  Rationale: a table can't hold `|`-separated values (pipe collides with the column delimiter).
  Doc impact: CONTEXT.md "Capability-matrix article".

- Q: New capability article vs extend the feature-keyed one (OQ-A).
  A: New knowledge/domain/capability-matrix-advanced-sort.md (legacy-source-only provenance); feature-keyed
     article backlinks to it (verified it already has a `## Related` wikilink section).
  Rationale: feature-keyed provenance is golden-adjacent; scoped trust + benchmark integrity need clean provenance.
  Doc impact: CONTEXT.md "Capability-matrix article".

- Q: Scoped trust of the capability-matrix article (item 10).
  A: `## Capability matrix` section trusted for dimension/value enumeration ONLY; rest + wiki_knowledge stay UNTRUSTED.
  Rationale: source-plan FIXED (Decisions table) — glossary-pinned, not re-decided.
  Doc impact: CONTEXT.md "Scoped trust".

- Q: Sibling-plan fetch feasibility + outcome recording (items 13-14/OQ-F).
  A: Local lane via `confluence children 4895441192` (verified the verb exists); pure selection separated
     from the I/O edge; outcome recorded at context/sibling_plans_<KEY>/_fetch.json even on empty/unreachable.
  Rationale: makes criterion 19 item-1 verifiable without item 002.
  Doc impact: CONTEXT.md "Sibling-plan lane".

- Q: Knowledge-dir resolution (OQ-G).
  A: process.env.KNOWLEDGE_DIR || join(repoRoot,'knowledge'), repoRoot = join(getSkillRoot(),'..','..');
     pure resolver degrades to [] (never throws) when entry/file absent.
  Rationale: verified it matches strategy-knowledge's own default and getSkillRoot resolution.
  Doc impact: none.

- Q: Per-axis dimension-id expansion vs ADR 0018 grammar (item 11, G3).
  A: Per-axis ids are just different <dimension-id> strings in the unchanged grammar; byte-pinned string untouched.
  Rationale: source-plan FIXED (G3); taxonomy values verified verbatim; 10 values × 2 axes = 20 rows matches golden.
  Doc impact: none.
