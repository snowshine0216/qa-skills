# design-map

One shard per feature: `<ISSUE_KEY>.json`, written by
`scripts/lib/design/designMapStore.mjs` and read by the phase-0 design-link gate.

Each shard records this feature's answer to a single question — **where is the
design document, or was ingestion deliberately skipped?** — so the question is
asked once ever rather than once per run.

```json
{
  "schema_version": 1,
  "feature_key": "BCIN-8194",
  "entry": {
    "design_ingestion": "ingest",
    "seed_confluence_url": "https://…/wiki/spaces/TPAC/pages/6479348189/Design",
    "decided_by": "someone@example.com",
    "decided_at": "2026-07-28T09:14:02.113Z"
  }
}
```

`design_ingestion` is `ingest` (a `seed_confluence_url` is required) or `skipped`
(an operator decided to proceed with no design evidence). `decided_by` and
`decided_at` are required on both — a skip is a coverage decision and is signed
as one. **No agent may write a skip.**

Shards are committed. They are read fail-closed: a corrupt shard throws rather
than degrading to "never asked", because degrading would silently re-ask, or
silently proceed with no design at all.

Point `FQPO_DESIGN_MAP_DIR` elsewhere to keep tests and benchmarks off these
files.
