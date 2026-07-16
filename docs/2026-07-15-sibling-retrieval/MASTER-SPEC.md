# MASTER-SPEC — qa-plan-orchestrator Sibling-Plan Retrieval & XMind Ingestion

- **Mode:** spec (single feature; goals / acceptance / interfaces; user-authored, pre-grilled)
- **Project type:** non-web (Node.js ESM skills monorepo — post-ship verifier is `/verify`, not `/qa`)
- **Approved spec:** `docs/superpowers/specs/2026-07-15-qa-plan-orchestrator-sibling-retrieval-design.md` (commit 5a84d46e on main)
- **Verbatim copy:** `items/001-spec.md`

## Scope classification

| # | Item | Scope | Rationale |
|---|------|-------|-----------|
| 001 | Deterministic pertinent sibling-plan retrieval + XMind ingestion + provenance-validated Phase 2.5 consumption + frozen offline eval gate | **IN** | The entire approved design. Single coherent feature. |

No OUT-scope items — the spec's own "Non-goals" (§2) are explicitly excluded by the design and require no work:
- Reusing an existing QA plan for the current key (separate workflow)
- Treating sibling evidence as authoritative
- LLM-based ranking/judging
- Crawling all Confluence spaces
- Arbitrary attachment types beyond `.xmind`

## Acceptance criteria (from spec §12)

1. A `BCIN-8171`-shaped run backfills summary/labels before retrieval (no `filter: []`).
2. A `BCIN-8337`-shaped run does not select 5 generic `report`/`modern grid` pages to fill the cap.
3. A page whose own key equals the current Jira key is never selected.
4. Every pertinent selected page contributes page Markdown + every successfully converted current XMind attachment.
5. The live-shape 522 KB XMind download-endpoint + parser path is supported.
6. A failed attachment is visible and does not discard another usable artifact from the same page.
7. A forced refresh cannot expose an old Markdown file to the resolver.
8. The resolver reads only manifest-selected artifact paths.
9. `source_accounting.sibling_plans = used` is impossible without a valid surviving sibling provenance token in the spine.
10. The frozen evaluation passes all gates (retrieval, exclusion, XMind, freshness, provenance) and reports the legacy `includes(anyTerm)` baseline for comparison.

## Eval shipping gates (from spec §9) — enforced by `npm run eval:sibling-retrieval` and `npm test`

- current-key exclusion: 100%
- pertinent-plan Recall@5: 100% (unrounded == 1)
- NDCG@5: ≥ 0.85
- Precision@5: ≥ 0.60
- empty/weak metadata causing a generic corpus sweep: 0 cases
- no-pertinent-result cases incorrectly filled: 0 cases
- selected XMind discovery and conversion: 100%
- stale files exposed after force refresh: 0
- invalid sibling provenance credited as consumed: 0
