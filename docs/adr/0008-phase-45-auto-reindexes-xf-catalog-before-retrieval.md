# Phase 4.5 auto-reindexes the XF catalog before retrieval

QPO Phase 4.5 runs `strategy-knowledge reindex` from the repository root before it retrieves the cross-functional reservoir. The reindex step is mandatory whenever the audit is enabled.

Article markdown in `knowledge/cross_functional/` remains the authoring source of truth, but `knowledge/_catalog.json` is the deterministic retrieval surface. Because catalog-normalized XF fields are produced during reindex, Phase 4.5 must not depend on an operator remembering to refresh the catalog after adding or editing articles.

If reindex is unavailable, times out, or exits non-zero, Phase 4.5 fails visibly through the existing reservoir-failure path: it writes `xf_audit.json` with `reservoir_status: failed`, sets `reservoir_failure.source` to `catalog_reindex_failed`, includes a safe command/error excerpt, and does not dispatch `qa-xf-auditor`.

`FQPO_XF_RESERVOIR_OPTIONAL=1` does not downgrade reindex failure. Optional empty-reservoir behavior is only available after the catalog preflight succeeds.

## Consequences

- New or edited XF markdown can participate in the next QA plan run without a manual reindex step.
- Stale `_catalog.json` can no longer silently hide otherwise eligible `draft` or `published` XF articles.
- Broken catalog generation blocks the XF auditor visibly instead of creating a false empty reservoir.
- Bootstrap/CI fixtures that opt into optional reservoir behavior still need an empty-but-valid knowledge directory that can be reindexed.

## Considered options

- **Manual reindex.** Rejected because it makes successful retrieval depend on operator memory and leaves no obvious signal when the catalog is stale.
- **Best-effort reindex with warning.** Rejected because a failed reindex followed by retrieval from a stale catalog can silently produce the wrong reservoir.
- **Auto-reindex only when mtimes are newer than `_catalog.json`.** Deferred. It may be a future optimization, but unconditional preflight is simpler and safer for Stage A/default-on rollout.
