# Unified wiki catalog with `type: cross_functional` as a third article kind

XF pattern articles live under `knowledge/cross_functional/` and share `knowledge/_catalog.json` with `type: domain` and `type: operational` articles via a new `type: cross_functional` value. We picked one catalog over a separate XF catalog so strategy-knowledge's indexing, search, and retrieval-log machinery is reused; the price is that strategy-knowledge gains type-aware filters so Phase 0 (prose context) excludes XF and Phase 4.5 (audit) retrieves only XF.

For XF articles, reindex persists catalog-normalized retrieval fields in `knowledge/_catalog.json` (`applies_to_keywords`, `tier`, and `minimum_keyword_overlap`) while the markdown frontmatter remains the source of truth. Compatibility fields such as `applies_to_feature_keywords` are normalized during catalog build so `cmd-retrieve` and `loadRelevantKnowledge()` consume the same deterministic catalog shape.

QPO Phase 4.5 runs `strategy-knowledge reindex` before XF reservoir retrieval. If the reindex preflight fails, Phase 4.5 fails the reservoir visibly and does not dispatch the auditor. This keeps the unified catalog as the retrieval surface without making successful QA plan creation depend on a manual reindex step.

## Boundaries baked into this decision

- Only `qa-plan-gap-miner` writes to `knowledge/cross_functional/`. QPO Phase 7 explicitly never does. Enforced at the API boundary: `strategy-knowledge compile --target <domain|operational>` rejects `cross_functional`.
- `knowledge/cross_functional/_template.md` carries the XF-specific schema; `knowledge/_template.md` stays as-is for the existing two types. Schema split is visible on disk.
- Article markdown is authoritative for authorship; `knowledge/_catalog.json` is authoritative for retrieval input after reindex.
- Phase 4.5 owns the reindex preflight for XF retrieval; stale catalog data must not silently shape the reservoir.

## Considered options

- **Separate `_xf_catalog.json` + parallel indexer.** Rejected: duplicates infrastructure for no real benefit.
- **Live under `knowledge/domain/` as a specially-tagged subset.** Rejected: snapshot articles and reusable templates have different lifecycles; co-locating them invites accidents.
